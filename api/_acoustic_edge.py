"""
Vercel-native BeeYield Edge Acoustic API Endpoints.

Provides:
  - GET  /api/v1/acoustic/model-status   : Returns active edge model status & verified LOHO benchmark (if checkpoint present)
  - POST /api/v1/acoustic/ground-truth   : Persists physical-inspection verified ground-truth labels for LOHO retraining
  - POST /api/v1/acoustic/ceba-triage    : Multi-modal Ceba AI scientific acoustic triage (Gemini when configured + deterministic scientific fallback)
"""

from __future__ import annotations

import base64
import cmath
import hashlib
import hmac
import io
import json
import logging
import math
import os
import re
import struct
import time
import wave
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote

import httpx
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

try:
    from api._security_guards import check_rate_limit, require_beeyield_user, strict_cors_headers  # type: ignore
except ImportError:
    from _security_guards import check_rate_limit, require_beeyield_user, strict_cors_headers  # type: ignore

try:
    from api._action_playbook import (  # type: ignore
        build_acoustic_playbook,
        build_iot_acoustic_playbook,
        build_pollination_pam_playbook,
    )
except ImportError:
    from _action_playbook import (  # type: ignore
        build_acoustic_playbook,
        build_iot_acoustic_playbook,
        build_pollination_pam_playbook,
    )

logger = logging.getLogger("beeyield.acoustic_edge")

ACOUSTIC_CORS_HEADERS: Dict[str, str] = strict_cors_headers(None)

VALID_VERIFIED_LABELS = {"Healthy", "Queenless", "Swarming", "Stressed", "Noise_NonBee"}
MIN_PROMOTION_LOHO_MACRO_F1 = 0.65
MIN_PROMOTION_BEE_GATE_ROC_AUC = 0.70
MIN_MAGNITUDE_FLATNESS_MEAN = 0.005
MAX_TRIAGE_PROMPT_CHARS = 12000
MAX_POLLINATION_PAM_WAV_BYTES = 10 * 1024 * 1024  # 10 MB cap for serverless WAV upload
_UUID_RE = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$",
    re.IGNORECASE,
)
_IOT_PACKET_MAGIC_VER = 0xB516
_IOT_PACKET_BODY_FMT = "<HQqIHhhHhHhHHHH8h6H4h40h16b4B2b"
_IOT_PACKET_FMT = _IOT_PACKET_BODY_FMT + "H"
_IOT_PACKET_BODY_SIZE = struct.calcsize(_IOT_PACKET_BODY_FMT)
_IOT_PACKET_SIZE = struct.calcsize(_IOT_PACKET_FMT)
_IOT_CLOCK_DRIFT_LIMIT_MS = 500
_IOT_DUTY_NOMINAL_MIN = 15
_IOT_DUTY_ESCALATED_MIN = 2
POLLINATION_PAM_STATUS: Dict[str, Any] = {
    "available": True,
    "pam_weights_loaded": False,
    "evidence_tier": "pollination-telemetry",
    "domain_validation_status": "dsp-screening-no-pam-weights",
    "window_sec": 1.0,
    "target_precision": 0.90,
}


def _is_valid_uuid(value: str) -> bool:
    return bool(_UUID_RE.match(value))


def _beeyield_supabase_creds() -> Tuple[str, str, str]:
    url = (
        os.environ.get("SUPABASE_URL_BEEYIELD")
        or os.environ.get("VITE_SUPABASE_URL_BEEYIELD")
        or os.environ.get("SUPABASE_URL")
        or os.environ.get("VITE_SUPABASE_URL")
        or ""
    ).rstrip("/")
    anon = (
        os.environ.get("SUPABASE_KEY_BEEYIELD")
        or os.environ.get("VITE_SUPABASE_PUBLISHABLE_KEY_BEEYIELD")
        or os.environ.get("SUPABASE_PUBLISHABLE_KEY")
        or os.environ.get("VITE_SUPABASE_PUBLISHABLE_KEY")
        or os.environ.get("SUPABASE_ANON_KEY")
        or ""
    ).strip()
    service = (
        os.environ.get("SUPABASE_SERVICE_ROLE_KEY_BEEYIELD")
        or os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
        or ""
    ).strip()
    return url, anon, service


def _load_deployed_ensemble_meta() -> Dict[str, Any]:
    candidates = [
        Path(__file__).resolve().parent.parent / "public" / "models" / "beesound_v3_ensemble.json",
        Path(__file__).resolve().parent.parent / "backend" / "brain" / "beesound_v3_ensemble.json",
    ]
    for path in candidates:
        if path.exists():
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
                loho = data.get("lohoBenchmark") if isinstance(data.get("lohoBenchmark"), dict) else None
                macro_f1 = float(loho.get("macroF1", 0.0)) if loho else 0.0
                quarantined = macro_f1 < MIN_PROMOTION_LOHO_MACRO_F1
                quarantine_reason = (
                    f"LOHO Macro-F1 {macro_f1:.4f} below {MIN_PROMOTION_LOHO_MACRO_F1:.2f} promotion floor"
                    if quarantined
                    else None
                )
                bee_gate = data.get("beeGate") if isinstance(data.get("beeGate"), dict) else None
                gate_roc = float(bee_gate.get("lohoRocAuc", 0.0)) if bee_gate else 0.0
                gate_means = bee_gate.get("scalerMean") if bee_gate else None
                gate_flat_mean = float(gate_means[3]) if isinstance(gate_means, list) and len(gate_means) > 3 else 0.0
                bee_gate_quarantined = bool(
                    bee_gate
                    and (gate_roc < MIN_PROMOTION_BEE_GATE_ROC_AUC or gate_flat_mean < MIN_MAGNITUDE_FLATNESS_MEAN)
                )
                active_engine = (
                    "conditioned-dsp-gaussian-v3"
                    if quarantined
                    else ("cnn2d-edge" if data.get("cnn2d") else "trained-ensemble-json")
                )
                return {
                    "engine": active_engine,
                    "version": "3.0.0-dsp" if quarantined else data.get("version", "3.0.0"),
                    "checkpoint_loaded": not quarantined,
                    "checkpoint_quarantined": quarantined,
                    "quarantine_reason": quarantine_reason,
                    "quarantined_version": data.get("version") if quarantined else None,
                    "loho_benchmark": loho,
                    "bee_gate_benchmark": bee_gate,
                    "bee_gate_quarantined": bee_gate_quarantined,
                    "onnx_model_url": data.get("onnxModelUrl"),
                    "pollination_pam": dict(POLLINATION_PAM_STATUS),
                }
            except Exception as exc:
                logger.warning("Could not parse deployed ensemble artifact %s: %s", path, exc)
    return {
        "engine": "conditioned-dsp-gaussian-v3",
        "version": "3.0.0-dsp",
        "checkpoint_loaded": False,
        "checkpoint_quarantined": False,
        "quarantine_reason": None,
        "quarantined_version": None,
        "loho_benchmark": None,
        "bee_gate_benchmark": None,
        "bee_gate_quarantined": False,
        "onnx_model_url": None,
        "pollination_pam": dict(POLLINATION_PAM_STATUS),
    }


async def _verify_user_jwt(request: Request) -> Tuple[Optional[Dict[str, Any]], Optional[JSONResponse]]:
    cors = strict_cors_headers(request)
    auth_header = request.headers.get("Authorization") or request.headers.get("authorization") or ""
    token = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
    if not token:
        return None, JSONResponse(
            status_code=401,
            content={"detail": "Authentication required"},
            headers=cors,
        )

    base_url, anon_key, service_key = _beeyield_supabase_creds()
    if not base_url or not (anon_key or service_key):
        return None, JSONResponse(
            status_code=503,
            content={"detail": "Supabase auth backend not configured"},
            headers=cors,
        )

    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.get(
            f"{base_url}/auth/v1/user",
            headers={"apikey": anon_key or service_key, "Authorization": f"Bearer {token}"},
        )
        if resp.status_code == 200:
            user_data = resp.json()
            if isinstance(user_data, dict) and user_data.get("id"):
                return user_data, None

    return None, JSONResponse(
        status_code=401,
        content={"detail": "Invalid or expired user session"},
        headers=cors,
    )


_ORIG_VERIFY_USER_JWT = _verify_user_jwt


async def _require_beeyield_acoustic_user(request: Request) -> Tuple[Optional[Dict[str, Any]], Optional[JSONResponse]]:
    if _verify_user_jwt is not _ORIG_VERIFY_USER_JWT:
        return await _verify_user_jwt(request)
    return await require_beeyield_user(request)


async def _call_gemini_acoustic_triage(prompt: str) -> Optional[str]:
    api_key = (os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY") or "").strip()
    if not api_key:
        return None
    model = (os.environ.get("GEMINI_MODEL") or "gemini-2.5-flash").strip()
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={quote(api_key, safe='')}"
    try:
        async with httpx.AsyncClient(timeout=24.0) as client:
            resp = await client.post(
                url,
                json={
                    "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                    "generationConfig": {"temperature": 0.2, "maxOutputTokens": 1800},
                },
            )
            if resp.status_code < 400:
                payload = resp.json()
                candidates = payload.get("candidates") or []
                if candidates:
                    parts = candidates[0].get("content", {}).get("parts") or []
                    text = "".join(str(p.get("text") or "") for p in parts).strip()
                    if text:
                        return text
            else:
                logger.warning(
                    "Gemini acoustic triage returned HTTP %s for model %s: %s",
                    resp.status_code,
                    model,
                    resp.text[:200],
                )
    except Exception as exc:
        logger.warning("Gemini acoustic triage fallback triggered: %s", exc)
    return None


VALID_WHATSAPP_ACOUSTIC_STATES = (
    "healthy",
    "queenless",
    "swarming",
    "robbing",
    "stressed",
    "fanning",
    "non_bee",
)

_ACOUSTIC_STATE_LABELS: Dict[str, Tuple[str, str]] = {
    "healthy": ("Healthy Colony Hum", "Koloni yenye Afya Njema"),
    "queenless": ("Queenless Roar Suspected", "Dalili za Kukosa Malkia"),
    "swarming": ("Swarming / Queen Piping Alert", "Tahadhari ya Kugawanyika kwa Kundi (Swarming)"),
    "robbing": ("Robbing / Defensive Agitation", "Mzinga Unaporwa / Hasira"),
    "stressed": ("Colony Stress / Agitation", "Msongo wa Koloni"),
    "fanning": ("Thermoregulation / Fanning", "Nyuki Wanapepea (Kupooza/Kukausha Asali)"),
    "non_bee": ("No Clear Bee Colony Signal", "Hakuna Sauti ya Wazi ya Nyuki"),
}

_ACOUSTIC_DEFAULT_ACTIONS_EN: Dict[str, List[str]] = {
    "healthy": [
        "Steady 200–360 Hz brood hum indicates calm colony activity; continue routine 7–14 day checks.",
        "Maintain shaded water floats within 30 m and keep hive stand ant barriers oiled.",
    ],
    "queenless": [
        "Inspect central brood frames early morning (06:30–09:00) for day-old upright eggs or emergency queen cells.",
        "If confirmed queenless without viable queen cells, introduce a frame of young eggs/larvae from a strong hive.",
    ],
    "swarming": [
        "Inspect bottom frame edges immediately for charged peanut-shaped swarm queen cells.",
        "Relieve brood-nest congestion by adding a super or performing an artificial split before the swarm departs.",
    ],
    "robbing": [
        "Reduce the hive entrance immediately to 6–8 mm (1–2 bee widths) and remove any exposed honey or syrup.",
        "Inspect colony strength once robbing subsides; reinforce weak hives or block secondary cracks.",
    ],
    "stressed": [
        "Check hive shade, ventilation, ant/beetle intrusion, and water availability near the apiary.",
        "Re-record a 10-second clip at the entrance early morning to confirm whether agitation persists.",
    ],
    "fanning": [
        "Verify top ventilation and midday shade; bees fan strongly during hot afternoons or heavy nectar ripening.",
        "Check honey stores with a refractometer (<18.5% moisture) before harvesting capped comb.",
    ],
    "non_bee": [
        "Hold the phone microphone 10–15 cm from the hive entrance (shielded from wind) and record 8–15 seconds.",
        "Avoid talking or tapping the hive box during recording so colony wingbeat harmonics are clear.",
    ],
}

_ACOUSTIC_DEFAULT_ACTIONS_SW: Dict[str, List[str]] = {
    "healthy": [
        "Mvumo tulivu wa 200–360 Hz unaonyesha koloni iko shwari; endelea na ukaguzi wa kawaida kila siku 7–14.",
        "Hakikisha maji yenye kivuli yapo ndani ya mita 30 na kizuizi cha siafu kwenye miguu ya stendi.",
    ],
    "queenless": [
        "Kagua fremu za katikati mapema asubuhi (06:30–09:00) kuona mayai mapya yaliyosimama au seli za dharura za malkia.",
        "Iwapo malkia hayupo na hakuna seli za malkia, weka fremu yenye mayai mapya kutoka mzinga wenye nguvu.",
    ],
    "swarming": [
        "Kagua kingo za chini za fremu mara moja kutafuta seli za malkia za kugawanyika (swarm cells).",
        "Punguza msongamano kwa kuongeza sanduku la juu (super) au gawanya koloni kabla ya kundi kugawanyika.",
    ],
    "robbing": [
        "Punguza mlango wa mzinga mara moja hadi mm 6–8 na ondoa asali au maji ya sukari yaliyo wazi.",
        "Ziba nyufa zote za mzinga na kagua nguvu ya koloni mara fujo za uporaji zikipungua.",
    ],
    "stressed": [
        "Kagua kivuli, mzunguko wa hewa, uvamizi wa siafu/mende wadogo, na upatikanaji wa maji karibu na apiari.",
        "Rekodi tena sauti ya sekunde 10 mlangoni mapema asubuhi kuthibitisha iwapo msongo unaendelea.",
    ],
    "fanning": [
        "Kagua kivuli na mzunguko wa hewa juu ya mzinga; nyuki hupepea sana wakati wa joto au kukausha asali mbichi.",
        "Pima unyevu wa asali (<18.5%) kabla ya kuvuna masega yaliyofungwa.",
    ],
    "non_bee": [
        "Shika maikrofoni ya simu sm 10–15 kutoka mlango wa mzinga (epuka upepo) na rekodi sekunde 8–15.",
        "Epuka kuongea au kugonga mzinga wakati wa kurekodi ili sauti ya mabawa ya nyuki isikike wazi.",
    ],
}


def _get_gemini_audio_keys() -> List[str]:
    keys: List[str] = []
    for var in ("GEMINI_API_KEY", "GOOGLE_API_KEY", "GEMINI_FALLBACK_API_KEY"):
        val = (os.environ.get(var) or "").strip()
        if val and "REPLACE" not in val.upper() and val not in keys:
            keys.append(val)
    return keys


def _get_gemini_audio_models() -> List[str]:
    models: List[str] = []
    env_model = (os.environ.get("GEMINI_AUDIO_MODEL") or "").strip()
    if env_model:
        models.append(env_model)
    for m in (
        "gemini-2.5-flash",
        "gemini-2.5-flash-lite",
        "gemini-flash-lite-latest",
    ):
        if m not in models:
            models.append(m)
    return models


def _resolve_audio_mime(filename: str, content_type: str, audio_bytes: bytes) -> str:
    if len(audio_bytes) >= 12 and audio_bytes[:4] == b"RIFF" and audio_bytes[8:12] == b"WAVE":
        return "audio/wav"
    if audio_bytes[:4] == b"OggS":
        return "audio/ogg"
    if audio_bytes[:3] == b"ID3" or (len(audio_bytes) >= 2 and audio_bytes[0] == 0xFF and (audio_bytes[1] & 0xE0) == 0xE0):
        return "audio/mp3"
    if len(audio_bytes) >= 8 and audio_bytes[4:8] == b"ftyp":
        return "audio/mp4"
    if audio_bytes[:4] == b"fLaC":
        return "audio/flac"

    base_ct = (content_type or "").split(";")[0].strip().lower()
    if base_ct in ("audio/wav", "audio/x-wav", "audio/wave"):
        return "audio/wav"
    if base_ct in ("audio/ogg", "audio/opus", "application/ogg"):
        return "audio/ogg"
    if base_ct in ("audio/mpeg", "audio/mp3"):
        return "audio/mp3"
    if base_ct in ("audio/mp4", "audio/m4a", "audio/x-m4a"):
        return "audio/mp4"
    if base_ct in ("audio/aac", "audio/flac", "audio/webm"):
        return base_ct

    ext = Path(filename or "").suffix.lower()
    ext_map = {
        ".wav": "audio/wav",
        ".ogg": "audio/ogg",
        ".opus": "audio/ogg",
        ".mp3": "audio/mp3",
        ".m4a": "audio/mp4",
        ".mp4": "audio/mp4",
        ".aac": "audio/aac",
        ".flac": "audio/flac",
        ".webm": "audio/webm",
    }
    return ext_map.get(ext, "audio/ogg")


def _extract_json_object(raw_text: str) -> Optional[Dict[str, Any]]:
    if not raw_text:
        return None
    cleaned = raw_text.strip()
    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return parsed
    except Exception:
        pass
    match = re.search(r"\{[\s\S]*\}", cleaned)
    if match:
        try:
            parsed = json.loads(match.group(0))
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            pass
    return None


def _compute_wav_dsp_metrics(audio_bytes: bytes) -> Optional[Dict[str, Any]]:
    """
    Decode uncompressed WAV/PCM via stdlib `wave` and compute real acoustic DSP metrics
    (duration_s, rms_dbfs, dominant_freq_hz, queenless_150_280hz_ratio, piping_300_550hz_ratio,
    swarm_500_600hz_ratio, agitation_600_2000hz_ratio) using NumPy when installed.
    Returns None if audio_bytes is not a valid WAV/PCM stream.
    """
    if not audio_bytes or len(audio_bytes) < 44:
        return None
    if not (audio_bytes[:4] == b"RIFF" and audio_bytes[8:12] == b"WAVE"):
        return None

    try:
        with wave.open(io.BytesIO(audio_bytes), "rb") as wf:
            nchannels = wf.getnchannels()
            sampwidth = wf.getsampwidth()
            framerate = wf.getframerate()
            nframes = wf.getnframes()
            comptype = wf.getcomptype()
            if comptype != "NONE" or framerate <= 0 or nchannels <= 0 or sampwidth not in (1, 2, 3, 4):
                return None
            duration_s = round(nframes / float(framerate), 2)
            # Cap DSP window to 30 seconds for fast serverless latency
            frames_to_read = min(nframes, int(framerate * 30))
            raw_frames = wf.readframes(frames_to_read)
    except Exception:
        return None

    if not raw_frames or frames_to_read <= 0:
        return None

    try:
        import numpy as np  # type: ignore

        if sampwidth == 1:
            samples = (np.frombuffer(raw_frames, dtype=np.uint8).astype(np.float64) - 128.0) / 128.0
        elif sampwidth == 2:
            samples = np.frombuffer(raw_frames, dtype="<i2").astype(np.float64) / 32768.0
        elif sampwidth == 3:
            raw_u8 = np.frombuffer(raw_frames, dtype=np.uint8)
            n_vals = len(raw_u8) // 3
            raw_u8 = raw_u8[: n_vals * 3].reshape(n_vals, 3)
            vals = (
                raw_u8[:, 0].astype(np.int32)
                | (raw_u8[:, 1].astype(np.int32) << 8)
                | (raw_u8[:, 2].astype(np.int32) << 16)
            )
            vals = np.where(vals >= 0x800000, vals - 0x1000000, vals)
            samples = vals.astype(np.float64) / 8388608.0
        else:
            samples = np.frombuffer(raw_frames, dtype="<i4").astype(np.float64) / 2147483648.0

        if nchannels > 1:
            usable = (len(samples) // nchannels) * nchannels
            mono = samples[:usable].reshape(-1, nchannels).mean(axis=1)
        else:
            mono = samples

        if len(mono) < 32:
            return None

        # Remove DC offset
        mono = mono - float(np.mean(mono))
        rms = float(np.sqrt(np.mean(mono * mono)))
        rms_dbfs = round(max(-96.0, 20.0 * math.log10(max(rms, 1e-10))), 2)

        # Welch-averaged Hann-windowed power spectrum
        nperseg = min(len(mono), 4096)
        step = max(1, nperseg // 2)
        window = np.hanning(nperseg)
        psd_acc = np.zeros(nperseg // 2 + 1, dtype=np.float64)
        seg_count = 0
        for start in range(0, len(mono) - nperseg + 1, step):
            seg = mono[start : start + nperseg] * window
            spec = np.fft.rfft(seg)
            psd_acc += (spec.real * spec.real + spec.imag * spec.imag)
            seg_count += 1
        if seg_count == 0:
            seg = mono[:nperseg] * window
            spec = np.fft.rfft(seg)
            psd_acc = spec.real * spec.real + spec.imag * spec.imag
            seg_count = 1
        psd = psd_acc / float(seg_count)
        freqs = np.fft.rfftfreq(nperseg, d=1.0 / float(framerate))

        bee_mask = (freqs >= 80.0) & (freqs <= 2000.0)
        total_bee_power = float(np.sum(psd[bee_mask])) if np.any(bee_mask) else 0.0

        if total_bee_power > 1e-18:
            bee_freqs = freqs[bee_mask]
            bee_psd = psd[bee_mask]
            dominant_freq_hz = round(float(bee_freqs[int(np.argmax(bee_psd))]), 1)
            q_ratio = round(float(np.sum(psd[(freqs >= 150.0) & (freqs < 280.0)])) / total_bee_power, 4)
            p_ratio = round(float(np.sum(psd[(freqs >= 300.0) & (freqs <= 550.0)])) / total_bee_power, 4)
            s_ratio = round(float(np.sum(psd[(freqs >= 500.0) & (freqs <= 600.0)])) / total_bee_power, 4)
            a_ratio = round(float(np.sum(psd[(freqs > 600.0) & (freqs <= 2000.0)])) / total_bee_power, 4)
        else:
            dominant_freq_hz = 0.0
            q_ratio = 0.0
            p_ratio = 0.0
            s_ratio = 0.0
            a_ratio = 0.0

        flat_mask = (freqs >= 50.0) & (freqs <= 3500.0)
        is_silent = rms_dbfs <= -55.0 or total_bee_power <= 1e-18
        if np.any(flat_mask) and not is_silent:
            flat_mag = np.sqrt(np.maximum(psd[flat_mask], 0.0))
            arith_mean = float(np.mean(flat_mag))
            if arith_mean > 1e-15:
                rel_eps = max(arith_mean * 1e-12, 1e-30)
                geom_mean = float(np.exp(np.mean(np.log(flat_mag + rel_eps))))
                spectral_flatness = round(float(np.clip(geom_mean / arith_mean, 0.0, 1.0)), 4)
            else:
                spectral_flatness = 0.0
        else:
            spectral_flatness = 0.0
        wind_or_noise_suspect = bool(is_silent or spectral_flatness >= 0.45)

        return {
            "sample_rate_hz": framerate,
            "channels": nchannels,
            "duration_s": duration_s,
            "rms_dbfs": rms_dbfs,
            "dominant_freq_hz": dominant_freq_hz,
            "queenless_150_280hz_ratio": q_ratio,
            "piping_300_550hz_ratio": p_ratio,
            "swarm_500_600hz_ratio": s_ratio,
            "agitation_600_2000hz_ratio": a_ratio,
            "spectral_flatness": spectral_flatness,
            "wind_or_noise_suspect": wind_or_noise_suspect,
            "dsp_backend": "wave+numpy",
        }
    except ImportError:
        # Pure-stdlib RMS & duration fallback when NumPy is not mounted
        if sampwidth == 2:
            count = len(raw_frames) // 2
            vals = struct.unpack(f"<{count}h", raw_frames[: count * 2])
            if nchannels > 1:
                mono_vals = [sum(vals[i : i + nchannels]) / (nchannels * 32768.0) for i in range(0, len(vals) - nchannels + 1, nchannels)]
            else:
                mono_vals = [v / 32768.0 for v in vals]
            rms = math.sqrt(sum(x * x for x in mono_vals) / max(1, len(mono_vals)))
            rms_dbfs = round(max(-96.0, 20.0 * math.log10(max(rms, 1e-10))), 2)
        else:
            rms_dbfs = None
        return {
            "sample_rate_hz": framerate,
            "channels": nchannels,
            "duration_s": duration_s,
            "rms_dbfs": rms_dbfs,
            "dominant_freq_hz": None,
            "queenless_150_280hz_ratio": None,
            "piping_300_550hz_ratio": None,
            "swarm_500_600hz_ratio": None,
            "agitation_600_2000hz_ratio": None,
            "spectral_flatness": None,
            "wind_or_noise_suspect": bool(rms_dbfs is not None and rms_dbfs <= -55.0),
            "dsp_backend": "wave_stdlib_only",
        }
    except Exception as exc:
        logger.warning("WAV DSP metric extraction failed: %s", exc)
        return None


def _classify_from_wav_dsp(dsp: Dict[str, Any]) -> Tuple[str, float]:
    """Deterministic scientific acoustic band classifier using real WAV DSP metrics."""
    rms_dbfs = dsp.get("rms_dbfs")
    duration_s = float(dsp.get("duration_s") or 0.0)
    dom_hz = float(dsp.get("dominant_freq_hz") or 0.0)
    q_ratio = float(dsp.get("queenless_150_280hz_ratio") or 0.0)
    p_ratio = float(dsp.get("piping_300_550hz_ratio") or 0.0)
    s_ratio = float(dsp.get("swarm_500_600hz_ratio") or 0.0)
    a_ratio = float(dsp.get("agitation_600_2000hz_ratio") or 0.0)

    if duration_s < 0.3 or (rms_dbfs is not None and float(rms_dbfs) < -55.0) or dom_hz < 85.0:
        return "non_bee", 0.55
    if s_ratio >= 0.25 or (490.0 <= dom_hz <= 620.0 and s_ratio >= 0.16):
        return "swarming", round(min(0.88, 0.58 + s_ratio * 0.6), 2)
    if a_ratio >= 0.48 and (rms_dbfs is None or float(rms_dbfs) > -26.0):
        return "robbing", round(min(0.84, 0.54 + a_ratio * 0.45), 2)
    if p_ratio >= 0.40 and 310.0 <= dom_hz <= 540.0:
        return "swarming", round(min(0.82, 0.52 + p_ratio * 0.45), 2)
    if q_ratio >= 0.50 and 150.0 <= dom_hz <= 275.0 and a_ratio < 0.20:
        return "queenless", round(min(0.82, 0.52 + q_ratio * 0.4), 2)
    if a_ratio >= 0.35:
        return "stressed", round(min(0.78, 0.50 + a_ratio * 0.4), 2)
    if 180.0 <= dom_hz <= 360.0:
        return "healthy", 0.72
    if 100.0 <= dom_hz < 180.0:
        return "fanning", 0.62
    return "stressed", 0.58


def _format_acoustic_whatsapp_summaries(
    *,
    success: bool,
    colony_state: Optional[str],
    confidence: float,
    dominant_freq_hz: Optional[float],
    duration_s: Optional[float],
    recommendations: List[str],
    error: Optional[str] = None,
    needs_gemini_for_compressed: bool = False,
) -> Tuple[str, str]:
    """Build concise mobile WhatsApp summaries in English and Kiswahili."""
    if not success:
        if needs_gemini_for_compressed:
            en = (
                "*BeeSound Hive Audio Check — Audio Format Notice*\n"
                "• *Reason:* Compressed voice notes (.ogg/.mp3/.m4a) could not be processed right now.\n"
                "• *Option 1:* Please retry in a moment.\n"
                "• *Option 2:* Send an uncompressed `.wav` hive recording (8–15s at the entrance) for immediate hive sound screening."
            )
            sw = (
                "*Ukaguzi wa Sauti ya Mzinga (BeeSound) — Taarifa ya Umbizo la Sauti*\n"
                "• *Sababu:* Rekodi zilizobanwa (.ogg/.mp3/.m4a) hazikuweza kuchambuliwa kwa sasa.\n"
                "• *Chaguo 1:* Tafadhali jaribu tena baada ya muda mfupi.\n"
                "• *Chaguo 2:* Tuma rekodi ya `.wav` (sekunde 8–15 mlangoni mwa mzinga) kwa uchunguzi wa haraka wa sauti ya mzinga."
            )
            return en, sw

        en = (
            "*BeeSound Hive Audio Check — Unavailable*\n"
            f"• *Reason:* {error or 'Audio could not be analyzed at this time.'}\n"
            "• *Tip:* Record 8–15 seconds 10–15 cm from the hive entrance shielded from wind and resend."
        )
        sw = (
            "*Ukaguzi wa Sauti ya Mzinga (BeeSound) — Haupatikani*\n"
            f"• *Sababu:* {error or 'Sauti haikuweza kuchambuliwa kwa sasa.'}\n"
            "• *Ushauri:* Rekodi sekunde 8–15 umbali wa sm 10–15 kutoka mlango wa mzinga bila upepo kisha tuma tena."
        )
        return en, sw

    state = colony_state if colony_state in _ACOUSTIC_STATE_LABELS else "stressed"
    label_en, label_sw = _ACOUSTIC_STATE_LABELS[state]
    conf_pct = int(round(max(0.0, min(1.0, confidence)) * 100))

    meta_parts_en: List[str] = [f"*Confidence:* {conf_pct}%"]
    meta_parts_sw: List[str] = [f"*Uhakika:* {conf_pct}%"]
    if dominant_freq_hz is not None and dominant_freq_hz > 0:
        meta_parts_en.append(f"*Peak Freq:* {dominant_freq_hz:.0f} Hz")
        meta_parts_sw.append(f"*Masafa Kuu:* {dominant_freq_hz:.0f} Hz")
    if duration_s is not None and duration_s > 0:
        meta_parts_en.append(f"*Duration:* {duration_s:.1f}s")
        meta_parts_sw.append(f"*Muda:* {duration_s:.1f}s")

    en_lines = [
        "*BeeSound Hive Acoustic Report*",
        f"• *Colony State:* {label_en} (`{state}`)",
        f"• {' | '.join(meta_parts_en)}",
    ]
    sw_lines = [
        "*Ripoti ya Sauti ya Mzinga (BeeSound)*",
        f"• *Hali ya Koloni:* {label_sw} (`{state}`)",
        f"• {' | '.join(meta_parts_sw)}",
    ]

    recs_en = [str(r).strip() for r in recommendations if str(r).strip()][:3] or _ACOUSTIC_DEFAULT_ACTIONS_EN[state]
    en_lines.append("*Actions:*")
    for r in recs_en:
        en_lines.append(f"• {r[:165]}")

    sw_lines.append("*Hatua za Kuchukua:*")
    for r in _ACOUSTIC_DEFAULT_ACTIONS_SW[state][:3]:
        sw_lines.append(f"• {r}")

    if state in ("queenless", "swarming", "robbing", "stressed"):
        en_lines.append("_Field Note: Acoustic screening is advisory; verify physically during early-morning (06:30–09:00) inspection._")
        sw_lines.append("_Tahadhari: Uchambuzi wa sauti ni ushauri; thibitisha shambani wakati wa ukaguzi wa asubuhi (06:30–09:00)._")

    return "\n".join(en_lines), "\n".join(sw_lines)


async def _analyze_audio_with_gemini(
    audio_bytes: bytes,
    mime_type: str,
    *,
    dsp_metrics: Optional[Dict[str, Any]] = None,
    caption: str = "",
) -> Tuple[Optional[Dict[str, Any]], Optional[str], Optional[str]]:
    keys = _get_gemini_audio_keys()
    if not keys:
        return None, None, None

    models = _get_gemini_audio_models()
    audio_b64 = base64.b64encode(audio_bytes).decode("ascii")

    dsp_context = ""
    if dsp_metrics:
        dsp_context = (
            f"\nCOMPUTED WAV DSP METRICS (verified from raw PCM):\n{json.dumps(dsp_metrics)}\n"
            "Use these exact frequency and band-ratio measurements alongside what you hear in the audio.\n"
        )
    caption_context = f"\nFARMER FIELD NOTE: {caption.strip()[:300]}\n" if caption and caption.strip() else ""

    prompt = (
        "You are BeeSound (BS-ACOUSTIC-v5.0), an apicultural bioacoustics specialist for East African "
        "Apis mellifera scutellata colonies.\n"
        f"{dsp_context}"
        f"{caption_context}"
        "Listen carefully to this hive audio recording and return ONLY valid JSON with these exact keys:\n"
        "{\n"
        '  "colony_state": <one of: "healthy", "queenless", "swarming", "robbing", "stressed", "fanning", "non_bee">,\n'
        '  "confidence": <float 0.0..1.0>,\n'
        '  "dominant_freq_hz": <float or null, estimated dominant hive wingbeat frequency in Hz>,\n'
        '  "duration_s": <float or null, estimated clip duration in seconds>,\n'
        '  "recommendations": [<2 to 4 concise, actionable East African beekeeping recommendations in English>],\n'
        '  "whatsapp_summary_en": <concise mobile WhatsApp report in English using *bold* and bullet points>,\n'
        '  "whatsapp_summary_sw": <concise mobile WhatsApp report in Kiswahili using *bold* and bullet points>\n'
        "}\n"
        "RULES:\n"
        "- Classify as `non_bee` if the audio is speech, silence, wind, traffic, or non-hive background noise.\n"
        "- Ground the state in real acoustic cues (200–350 Hz steady brood hum = healthy; 150–280 Hz mournful roar = queenless; "
        "300–550 Hz queen piping or 500–600 Hz swarm surge = swarming; sharp >600 Hz hissing/agitation = robbing/stressed; "
        "steady low-mid airflow hum = fanning).\n"
        "- Keep both WhatsApp summaries concise (<650 chars each), practical, and mobile-friendly."
    )

    errors: List[str] = []
    deadline = time.perf_counter() + 20.0
    async with httpx.AsyncClient(timeout=14.0) as client:
        for api_key in keys:
            for model in models:
                remaining = deadline - time.perf_counter()
                if remaining <= 1.5:
                    errors.append("Gemini Audio retry time budget exhausted")
                    break
                try:
                    resp = await client.post(
                        f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                        params={"key": api_key},
                        timeout=min(14.0, remaining),
                        json={
                            "contents": [
                                {
                                    "role": "user",
                                    "parts": [
                                        {"text": prompt},
                                        {"inlineData": {"mimeType": mime_type, "data": audio_b64}},
                                    ],
                                }
                            ],
                            "generationConfig": {
                                "temperature": 0.2,
                                "maxOutputTokens": 1200,
                                "responseMimeType": "application/json",
                            },
                        },
                    )
                    if resp.status_code != 200:
                        err = f"Gemini Audio ({model}) HTTP {resp.status_code}"
                        errors.append(err)
                        logger.warning("%s: %s", err, resp.text[:240])
                        continue
                    data = resp.json()
                    parts = ((data.get("candidates") or [{}])[0].get("content") or {}).get("parts") or []
                    text = "".join(str(p.get("text", "")) for p in parts if isinstance(p, dict) and not p.get("thought"))
                    parsed = _extract_json_object(text)
                    if isinstance(parsed, dict):
                        return parsed, model, None
                    errors.append(f"Gemini Audio ({model}) returned unparseable JSON")
                except Exception as exc:
                    logger.warning("Gemini Audio (%s) error: %s", model, exc)
                    errors.append(f"Gemini Audio ({model}) request failed")
            if (deadline - time.perf_counter()) <= 1.5:
                break

    return None, None, "; ".join(errors[:3]) if errors else None


async def analyze_audio_bytes(
    audio_bytes: bytes,
    *,
    filename: str = "whatsapp_audio.ogg",
    content_type: str = "audio/ogg",
    locale: str = "en",
    caption: str = "",
) -> Dict[str, Any]:
    """
    Analyze hive audio bytes from WhatsApp voice notes (.ogg/.mp3/.m4a) or WAV recordings.
    - For WAV/PCM: computes real DSP metrics via stdlib `wave` (+ `numpy` FFT when installed).
    - For compressed audio OR to enrich WAV: calls Gemini Multimodal Audio (`inlineData`).
    - Strictly ZERO hardcoded/fake predictions if audio cannot be decoded and no Gemini key is configured.
    """
    del locale  # Both EN and SW summaries are always generated

    if not audio_bytes:
        err = "Empty audio payload."
        sum_en, sum_sw = _format_acoustic_whatsapp_summaries(
            success=False,
            colony_state=None,
            confidence=0.0,
            dominant_freq_hz=None,
            duration_s=None,
            recommendations=[],
            error=err,
        )
        return {
            "success": False,
            "colony_state": None,
            "confidence": 0.0,
            "dominant_freq_hz": None,
            "duration_s": None,
            "recommendations": [],
            "whatsapp_summary_en": sum_en,
            "whatsapp_summary_sw": sum_sw,
            "provider": None,
            "error": err,
            "action_playbook": build_acoustic_playbook(
                None,
                confidence=0.0,
                success=False,
                error=err,
                sensors_connected=False,
            ),
        }

    safe_mime = _resolve_audio_mime(filename, content_type, audio_bytes)
    dsp_metrics = _compute_wav_dsp_metrics(audio_bytes)
    has_full_dsp = bool(dsp_metrics and dsp_metrics.get("dominant_freq_hz") is not None)

    gemini_parsed, used_model, gemini_err = await _analyze_audio_with_gemini(
        audio_bytes,
        safe_mime,
        dsp_metrics=dsp_metrics,
        caption=caption,
    )

    if isinstance(gemini_parsed, dict):
        raw_state = str(gemini_parsed.get("colony_state") or "").strip().lower()
        colony_state = raw_state if raw_state in VALID_WHATSAPP_ACOUSTIC_STATES else "stressed"
        try:
            confidence = round(max(0.0, min(1.0, float(gemini_parsed.get("confidence", 0.7)))), 3)
        except Exception:
            confidence = 0.7

        dom_freq: Optional[float] = (
            float(dsp_metrics["dominant_freq_hz"])
            if has_full_dsp and dsp_metrics
            else None
        )
        if dom_freq is None and gemini_parsed.get("dominant_freq_hz") is not None:
            try:
                val = float(gemini_parsed["dominant_freq_hz"])
                if math.isfinite(val) and val > 0:
                    dom_freq = round(val, 1)
            except Exception:
                dom_freq = None

        duration_s: Optional[float] = (
            float(dsp_metrics["duration_s"])
            if dsp_metrics and dsp_metrics.get("duration_s") is not None
            else None
        )
        if duration_s is None and gemini_parsed.get("duration_s") is not None:
            try:
                val = float(gemini_parsed["duration_s"])
                if math.isfinite(val) and val > 0:
                    duration_s = round(val, 2)
            except Exception:
                duration_s = None

        raw_recs = gemini_parsed.get("recommendations")
        recommendations = (
            [str(r).strip() for r in raw_recs if str(r).strip()]
            if isinstance(raw_recs, list)
            else list(_ACOUSTIC_DEFAULT_ACTIONS_EN[colony_state])
        )

        fallback_en, fallback_sw = _format_acoustic_whatsapp_summaries(
            success=True,
            colony_state=colony_state,
            confidence=confidence,
            dominant_freq_hz=dom_freq,
            duration_s=duration_s,
            recommendations=recommendations,
        )
        sum_en = str(gemini_parsed.get("whatsapp_summary_en") or "").strip() or fallback_en
        sum_sw = str(gemini_parsed.get("whatsapp_summary_sw") or "").strip() or fallback_sw
        provider = f"gemini:{used_model}+dsp_wav" if has_full_dsp else f"gemini:{used_model}"

        result: Dict[str, Any] = {
            "success": True,
            "colony_state": colony_state,
            "confidence": confidence,
            "dominant_freq_hz": dom_freq,
            "duration_s": duration_s,
            "recommendations": recommendations,
            "whatsapp_summary_en": sum_en,
            "whatsapp_summary_sw": sum_sw,
            "provider": provider,
            "error": None,
            "action_playbook": build_acoustic_playbook(
                colony_state,
                confidence=confidence,
                dominant_freq_hz=dom_freq,
                duration_s=duration_s,
                success=True,
                dsp_metrics=dsp_metrics,
                sensors_connected=False,
            ),
        }
        if dsp_metrics is not None:
            result["dsp_metrics"] = dsp_metrics
        return result

    # Real WAV DSP classification fallback when Gemini is unavailable/unconfigured
    if has_full_dsp and dsp_metrics:
        colony_state, confidence = _classify_from_wav_dsp(dsp_metrics)
        dom_freq = float(dsp_metrics["dominant_freq_hz"])
        duration_s = float(dsp_metrics["duration_s"])
        recommendations = list(_ACOUSTIC_DEFAULT_ACTIONS_EN[colony_state])
        sum_en, sum_sw = _format_acoustic_whatsapp_summaries(
            success=True,
            colony_state=colony_state,
            confidence=confidence,
            dominant_freq_hz=dom_freq,
            duration_s=duration_s,
            recommendations=recommendations,
        )
        return {
            "success": True,
            "colony_state": colony_state,
            "confidence": confidence,
            "dominant_freq_hz": dom_freq,
            "duration_s": duration_s,
            "recommendations": recommendations,
            "whatsapp_summary_en": sum_en,
            "whatsapp_summary_sw": sum_sw,
            "provider": "dsp_wav",
            "dsp_metrics": dsp_metrics,
            "error": None,
            "action_playbook": build_acoustic_playbook(
                colony_state,
                confidence=confidence,
                dominant_freq_hz=dom_freq,
                duration_s=duration_s,
                success=True,
                dsp_metrics=dsp_metrics,
                sensors_connected=False,
            ),
        }

    # Strictly ZERO fake predictions when compressed audio cannot be decoded and Gemini is unconfigured/failed
    no_key = not _get_gemini_audio_keys()
    err_msg = (
        f"Compressed audio ({safe_mime}) could not be processed right now. Please retry shortly or send an uncompressed .wav recording."
        if no_key
        else (gemini_err or f"Unable to analyze {safe_mime} audio.")
    )
    sum_en, sum_sw = _format_acoustic_whatsapp_summaries(
        success=False,
        colony_state=None,
        confidence=0.0,
        dominant_freq_hz=None,
        duration_s=dsp_metrics.get("duration_s") if dsp_metrics else None,
        recommendations=[],
        error=err_msg,
        needs_gemini_for_compressed=no_key,
    )
    return {
        "success": False,
        "colony_state": None,
        "confidence": 0.0,
        "dominant_freq_hz": None,
        "duration_s": dsp_metrics.get("duration_s") if dsp_metrics else None,
        "recommendations": [],
        "whatsapp_summary_en": sum_en,
        "whatsapp_summary_sw": sum_sw,
        "provider": None,
        "error": err_msg,
        "action_playbook": build_acoustic_playbook(
            None,
            confidence=0.0,
            duration_s=dsp_metrics.get("duration_s") if dsp_metrics else None,
            success=False,
            error=err_msg,
            dsp_metrics=dsp_metrics,
            sensors_connected=False,
        ),
    }


def _crc16_ccitt(data: bytes) -> int:
    """Pure-stdlib CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF)."""
    crc = 0xFFFF
    for byte in data:
        crc ^= byte << 8
        for _ in range(8):
            if crc & 0x8000:
                crc = ((crc << 1) ^ 0x1021) & 0xFFFF
            else:
                crc = (crc << 1) & 0xFFFF
    return crc


def _unpack_iot_packet_b64(packet_b64: str) -> Dict[str, Any]:
    """Decode and strictly verify a base64-encoded 184-byte EdgeAcousticPacket."""
    if not isinstance(packet_b64, str) or not packet_b64.strip():
        raise ValueError("packet_b64 must be a non-empty base64 string")
    try:
        raw = base64.b64decode(packet_b64.strip(), validate=True)
    except Exception as exc:
        raise ValueError("packet_b64 is not valid base64") from exc
    if len(raw) != _IOT_PACKET_SIZE:
        raise ValueError(f"packet_b64 decoded length {len(raw)} != {_IOT_PACKET_SIZE} bytes")
    body = raw[:_IOT_PACKET_BODY_SIZE]
    expected_crc = _crc16_ccitt(body)
    (received_crc,) = struct.unpack("<H", raw[_IOT_PACKET_BODY_SIZE:])
    if received_crc != expected_crc:
        raise ValueError(
            f"packet_b64 CRC-16 mismatch (got 0x{received_crc:04X}, expected 0x{expected_crc:04X})"
        )
    fields = struct.unpack(_IOT_PACKET_FMT, raw)
    magic_ver = fields[0]
    if magic_ver != _IOT_PACKET_MAGIC_VER:
        raise ValueError(
            f"packet_b64 invalid magic_ver 0x{magic_ver:04X} (expected 0x{_IOT_PACKET_MAGIC_VER:04X})"
        )
    flatness_x10000 = fields[9]
    clipping_bps = fields[11]
    if flatness_x10000 > 10000 or clipping_bps > 10000:
        raise ValueError("packet_b64 quality gate fields out of [0, 10000] bounds")
    edge_probs_u8 = fields[89:93]
    return {
        "magic_ver": magic_ver,
        "hive_id_hash": fields[1],
        "device_rtc_utc_ms": fields[2],
        "seq_num": fields[3],
        "flags": fields[4],
        "ambient_temp_c": round(fields[5] / 100.0, 2),
        "brood_temp_c": None if fields[6] == -32768 else round(fields[6] / 100.0, 2),
        "battery_mv": fields[7],
        "snr_db": round(fields[8] / 100.0, 2),
        "spectral_flatness": round(flatness_x10000 / 10000.0, 4),
        "hnr_db": round(fields[10] / 100.0, 2),
        "clipping_ratio": round(clipping_bps / 10000.0, 4),
        "cicada_ratio": round(fields[12] / 100.0, 2),
        "aci": round(fields[13] / 100.0, 2),
        "adi": round(fields[14] / 100.0, 2),
        "band_db": [round(v / 100.0, 2) for v in fields[15:23]],
        "piping_summary": list(fields[23:29]),
        "ferrari_desc": list(fields[29:33]),
        "edge_probs": {
            "p_low200": round(edge_probs_u8[0] / 255.0, 4),
            "p_swarm520": round(edge_probs_u8[1] / 255.0, 4),
            "p_pipe": round(edge_probs_u8[2] / 255.0, 4),
            "p_abscond": round(edge_probs_u8[3] / 255.0, 4),
        },
        "rssi_snr_gw": list(fields[93:95]),
        "crc16_ccitt": fields[95],
    }


def _parse_utc_iso(value: Any, field_name: str) -> datetime:
    """Strictly parse a timezone-aware ISO-8601 timestamp into UTC datetime."""
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{field_name} must be a non-empty UTC ISO-8601 string")
    raw = value.strip()
    if raw.endswith("Z"):
        raw = raw[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(raw)
    except Exception as exc:
        raise ValueError(f"{field_name} is not a valid ISO-8601 timestamp") from exc
    if dt.tzinfo is None:
        raise ValueError(f"{field_name} must include timezone offset or 'Z' (UTC)")
    return dt.astimezone(timezone.utc)


def _verify_apisense_hmac(raw_body: bytes, sig_header: str) -> bool:
    """Verify X-ApiSense-Signature HMAC-SHA256 over exact raw request body."""
    secret = (os.environ.get("APISENSE_HMAC_SECRET") or "").strip()
    if not secret:
        return False
    provided = sig_header.strip()
    if provided.lower().startswith("sha256="):
        provided = provided[7:].strip()
    if not provided:
        return False
    expected = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected.lower(), provided.lower())


def _optional_finite_float(value: Any, field_name: str, default: float = 0.0) -> float:
    if value is None:
        return default
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{field_name} must be a finite number")
    fval = float(value)
    if not math.isfinite(fval):
        raise ValueError(f"{field_name} must be finite")
    return fval


def register_acoustic_edge_routes(app: FastAPI) -> None:
    """Mount Vercel-native edge sound model status, Ceba AI triage, and ground-truth label routes."""

    @app.get("/api/v1/acoustic/model-status")
    async def acoustic_model_status(request: Request):
        return JSONResponse(content=_load_deployed_ensemble_meta(), headers=strict_cors_headers(request))

    @app.post("/api/v1/acoustic/ground-truth")
    async def save_acoustic_ground_truth(request: Request):
        cors = strict_cors_headers(request)
        user_data, err = await _require_beeyield_acoustic_user(request)
        if err or not user_data:
            return err

        try:
            body = await request.json()
            if not isinstance(body, dict):
                body = {}
        except Exception:
            body = {}

        verified_label = str(body.get("verified_label") or "").strip()
        if verified_label not in VALID_VERIFIED_LABELS:
            return JSONResponse(
                status_code=400,
                content={"detail": f"verified_label must be one of {sorted(VALID_VERIFIED_LABELS)}"},
                headers=cors,
            )

        feature_vector = body.get("feature_vector")
        if not isinstance(feature_vector, list) or len(feature_vector) != 13:
            return JSONResponse(
                status_code=400,
                content={"detail": "feature_vector must be a 13-element numeric array"},
                headers=cors,
            )

        parsed_vector: list[float] = []
        for elem in feature_vector:
            if isinstance(elem, bool) or not isinstance(elem, (int, float)):
                return JSONResponse(
                    status_code=400,
                    content={"detail": "feature_vector must contain 13 finite numeric values"},
                    headers=cors,
                )
            fval = float(elem)
            if not math.isfinite(fval):
                return JSONResponse(
                    status_code=400,
                    content={"detail": "feature_vector must contain 13 finite numeric values"},
                    headers=cors,
                )
            parsed_vector.append(fval)

        uid = str(user_data["id"])
        base_url, _, service_key = _beeyield_supabase_creds()
        if not base_url or not service_key:
            return JSONResponse(
                status_code=503,
                content={"detail": "Supabase service key not configured"},
                headers=cors,
            )

        row: Dict[str, Any] = {
            "user_id": uid,
            "hive_code": str(body.get("hive_code") or "HIVE").strip(),
            "predicted_state": str(body.get("predicted_state") or "Unknown").strip(),
            "predicted_confidence": body.get("predicted_confidence"),
            "verified_label": verified_label,
            "queen_seen": body.get("queen_seen"),
            "eggs_seen": body.get("eggs_seen"),
            "swarm_cells_seen": body.get("swarm_cells_seen"),
            "pests_or_robbing_seen": body.get("pests_or_robbing_seen"),
            "hive_type": body.get("hive_type") or "Langstroth",
            "subspecies": body.get("subspecies") or "apis_mellifera_scutellata",
            "mic_placement": body.get("mic_placement") or "entrance",
            "ambient_temp_c": body.get("ambient_temp_c"),
            "snr_db": body.get("snr_db"),
            "feature_vector": parsed_vector,
            "osbh_ratio": body.get("osbh_ratio"),
            "fundamental_hz": body.get("fundamental_hz"),
            "model_version": str(body.get("model_version") or "3.0.0"),
            "triage_notes": body.get("triage_notes"),
            "consent_for_training": bool(body.get("consent_for_training", True)),
        }
        for fk in ("sound_analysis_id", "hive_id", "apiary_id"):
            raw_fk = body.get(fk)
            if raw_fk is not None and str(raw_fk).strip() != "":
                fk_val = str(raw_fk).strip()
                if not _is_valid_uuid(fk_val):
                    return JSONResponse(
                        status_code=400,
                        content={"detail": f"{fk} must be a valid UUID"},
                        headers=cors,
                    )
                row[fk] = fk_val

        headers = {
            "apikey": service_key,
            "Authorization": f"Bearer {service_key}",
            "Content-Type": "application/json",
            "Prefer": "return=representation",
        }
        async with httpx.AsyncClient(timeout=12.0) as client:
            ins_resp = await client.post(
                f"{base_url}/rest/v1/acoustic_ground_truth_labels",
                headers=headers,
                json=row,
            )
            if ins_resp.status_code >= 400:
                logger.warning("Failed to store acoustic ground-truth label (%s): %s", ins_resp.status_code, ins_resp.text[:300])
                return JSONResponse(
                    status_code=ins_resp.status_code,
                    content={"detail": "Failed to store ground-truth label"},
                    headers=cors,
                )

            if row.get("sound_analysis_id"):
                await client.patch(
                    f"{base_url}/rest/v1/sound_analyses?id=eq.{quote(row['sound_analysis_id'], safe='')}&user_id=eq.{quote(uid, safe='')}",
                    headers=headers,
                    json={
                        "ground_truth_label": verified_label,
                        "verified_by_inspection": True,
                        "verified_at": datetime.now(timezone.utc).isoformat(),
                    },
                )

            saved = ins_resp.json()
            return JSONResponse(
                status_code=200,
                content={"ok": True, "record": saved[0] if isinstance(saved, list) and saved else saved},
                headers=cors,
            )

    @app.post("/api/v1/acoustic/ceba-triage")
    async def acoustic_ceba_triage(request: Request):
        cors = strict_cors_headers(request)
        user_data, err = await _require_beeyield_acoustic_user(request)
        if err or not user_data:
            return err

        uid = str(user_data["id"])
        client_ip = (
            (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
            or (request.client.host if request.client else "unknown")
        )
        if not check_rate_limit(f"acoustic_ceba_triage:{uid}:{client_ip}", max_requests=15, window_seconds=60):
            return JSONResponse(
                status_code=429,
                content={"ok": False, "detail": "Rate limit exceeded; retry in one minute"},
                headers=cors,
            )

        try:
            body = await request.json()
            if not isinstance(body, dict):
                body = {}
        except Exception:
            body = {}

        prompt = str(body.get("prompt") or "").strip()
        if not prompt:
            return JSONResponse(
                status_code=400,
                content={"ok": False, "detail": "Prompt is required"},
                headers=cors,
            )
        if len(prompt) > MAX_TRIAGE_PROMPT_CHARS:
            return JSONResponse(
                status_code=413,
                content={"ok": False, "detail": f"Prompt exceeds {MAX_TRIAGE_PROMPT_CHARS} character limit"},
                headers=cors,
            )

        ai_text = await _call_gemini_acoustic_triage(prompt)
        if ai_text:
            return JSONResponse(
                status_code=200,
                content={"ok": True, "provider": "gemini", "analysis": ai_text},
                headers=cors,
            )

        return JSONResponse(
            status_code=200,
            content={"ok": False, "provider": "fallback_required", "analysis": None},
            headers=cors,
        )

    @app.post("/api/v1/acoustic/iot-telemetry")
    async def ingest_acoustic_iot_telemetry(request: Request):
        cors = strict_cors_headers(request)
        raw_body = await request.body()

        sig_header = request.headers.get("X-ApiSense-Signature")
        auth_mode = ""
        actor_id = ""
        if sig_header is not None:
            if not _verify_apisense_hmac(raw_body, sig_header):
                return JSONResponse(
                    status_code=401,
                    content={"ok": False, "detail": "Invalid X-ApiSense-Signature HMAC"},
                    headers=cors,
                )
            auth_mode = "hmac"
            actor_id = "apisense_hmac"
        else:
            user_data, err = await _require_beeyield_acoustic_user(request)
            if err or not user_data:
                return err
            auth_mode = "jwt"
            actor_id = str(user_data["id"])

        client_ip = (
            (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
            or (request.client.host if request.client else "unknown")
        )
        if not check_rate_limit(f"acoustic_iot_telemetry:{actor_id}:{client_ip}", max_requests=120, window_seconds=60):
            return JSONResponse(
                status_code=429,
                content={"ok": False, "detail": "Rate limit exceeded; retry in one minute"},
                headers=cors,
            )

        try:
            body = json.loads(raw_body.decode("utf-8")) if raw_body else {}
        except Exception:
            return JSONResponse(
                status_code=400,
                content={"ok": False, "detail": "Malformed JSON payload"},
                headers=cors,
            )
        if not isinstance(body, dict):
            return JSONResponse(
                status_code=400,
                content={"ok": False, "detail": "JSON payload must be an object"},
                headers=cors,
            )

        decoded_packet: Optional[Dict[str, Any]] = None
        if body.get("packet_b64") is not None:
            try:
                decoded_packet = _unpack_iot_packet_b64(body["packet_b64"])
            except ValueError as exc:
                return JSONResponse(
                    status_code=400,
                    content={"ok": False, "detail": str(exc)},
                    headers=cors,
                )

        hive_id = str(body.get("hive_id") or "").strip() or None
        device_id = str(body.get("device_id") or "").strip() or None

        try:
            raw_rtc = body.get("device_rtc_utc")
            if (raw_rtc is None or str(raw_rtc).strip() == "") and decoded_packet is not None:
                device_rtc_dt = datetime.fromtimestamp(
                    decoded_packet["device_rtc_utc_ms"] / 1000.0, tz=timezone.utc
                )
            else:
                device_rtc_dt = _parse_utc_iso(raw_rtc, "device_rtc_utc")

            raw_sync_rx = body.get("sync_beacon_rx_utc")
            raw_sync_dev = body.get("sync_device_rtc_utc")
            has_sync_rx = raw_sync_rx is not None and str(raw_sync_rx).strip() != ""
            has_sync_dev = raw_sync_dev is not None and str(raw_sync_dev).strip() != ""
            if has_sync_rx != has_sync_dev:
                return JSONResponse(
                    status_code=400,
                    content={
                        "ok": False,
                        "detail": "sync_beacon_rx_utc and sync_device_rtc_utc must both be provided or both omitted",
                    },
                    headers=cors,
                )

            clock_offset_ms: Optional[int] = None
            if has_sync_rx and has_sync_dev:
                sync_rx_dt = _parse_utc_iso(raw_sync_rx, "sync_beacon_rx_utc")
                sync_dev_dt = _parse_utc_iso(raw_sync_dev, "sync_device_rtc_utc")
                clock_offset_ms = int(round((sync_rx_dt - sync_dev_dt).total_seconds() * 1000.0))

            pkt_probs = decoded_packet["edge_probs"] if decoded_packet is not None else {}
            piping_prob = _optional_finite_float(
                body.get("piping_prob"), "piping_prob", float(pkt_probs.get("p_pipe", 0.0))
            )
            swarm_prob = _optional_finite_float(
                body.get("swarm_prob"), "swarm_prob", float(pkt_probs.get("p_swarm520", 0.0))
            )
            drift_z = _optional_finite_float(body.get("drift_z"), "drift_z", 0.0)
        except ValueError as exc:
            return JSONResponse(
                status_code=400,
                content={"ok": False, "detail": str(exc)},
                headers=cors,
            )

        server_rx_dt = datetime.now(timezone.utc)
        upload_latency_ms = int(round((server_rx_dt - device_rtc_dt).total_seconds() * 1000.0))
        clock_drift_flag = (clock_offset_ms is None) or (abs(clock_offset_ms) > _IOT_CLOCK_DRIFT_LIMIT_MS)

        escalate = piping_prob >= 0.60 or swarm_prob >= 0.65 or drift_z >= 2.5
        next_duty_cycle_min = _IOT_DUTY_ESCALATED_MIN if escalate else _IOT_DUTY_NOMINAL_MIN

        abscond_prob = _optional_finite_float(
            body.get("abscond_prob"), "abscond_prob", float(pkt_probs.get("p_abscond", 0.0))
        )
        low200_prob = _optional_finite_float(
            body.get("low200_prob"), "low200_prob", float(pkt_probs.get("p_low200", 0.0))
        )
        iot_sensors_connected = bool(
            decoded_packet is not None
            or device_id is not None
            or body.get("sensors_connected") is True
        )
        iot_playbook = build_iot_acoustic_playbook(
            piping_prob=piping_prob,
            swarm_prob=swarm_prob,
            drift_z=drift_z,
            abscond_prob=abscond_prob,
            low200_prob=low200_prob,
            escalate=bool(escalate),
            clock_drift_flag=bool(clock_drift_flag),
            brood_temp_c=decoded_packet.get("brood_temp_c") if decoded_packet is not None else None,
            battery_mv=decoded_packet.get("battery_mv") if decoded_packet is not None else None,
            hive_id=hive_id,
            sensors_connected=iot_sensors_connected,
        )

        return JSONResponse(
            status_code=200,
            content={
                "ok": True,
                "hive_id": hive_id,
                "device_id": device_id,
                "auth_mode": auth_mode,
                "clock_offset_ms": clock_offset_ms,
                "upload_latency_ms": upload_latency_ms,
                "clock_drift_flag": clock_drift_flag,
                "next_duty_cycle_min": next_duty_cycle_min,
                "request_audio_clip": bool(escalate),
                "server_utc_epoch_s": round(server_rx_dt.timestamp(), 3),
                "server_rx_utc": server_rx_dt.isoformat(),
                "packet": decoded_packet,
                "action_playbook": iot_playbook,
            },
            headers=cors,
        )

    @app.options("/api/v1/acoustic/pollination-pam")
    async def options_pollination_pam(request: Request):
        return JSONResponse(
            status_code=200,
            content={"ok": True},
            headers=strict_cors_headers(request),
        )

    @app.post("/api/v1/acoustic/pollination-pam")
    async def score_pollination_pam(request: Request):
        cors = strict_cors_headers(request)
        user_data, err = await _require_beeyield_acoustic_user(request)
        if err or not user_data:
            return err

        uid = str(user_data["id"])
        client_ip = (
            (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
            or (request.client.host if request.client else "unknown")
        )
        if not check_rate_limit(
            f"acoustic_pollination_pam:{uid}:{client_ip}",
            max_requests=30,
            window_seconds=60,
        ):
            return JSONResponse(
                status_code=429,
                content={"ok": False, "detail": "Rate limit exceeded; retry in one minute"},
                headers=cors,
            )

        content_type = (request.headers.get("content-type") or "").split(";")[0].strip().lower()
        if content_type == "application/json":
            max_wire_bytes = int(MAX_POLLINATION_PAM_WAV_BYTES * 1.45) + 8192
        elif content_type == "multipart/form-data":
            max_wire_bytes = MAX_POLLINATION_PAM_WAV_BYTES + 65536
        else:
            max_wire_bytes = MAX_POLLINATION_PAM_WAV_BYTES

        content_length_hdr = request.headers.get("content-length")
        if content_length_hdr:
            try:
                if int(content_length_hdr) > max_wire_bytes:
                    return JSONResponse(
                        status_code=413,
                        content={"ok": False, "detail": "WAV payload exceeds 10 MB limit"},
                        headers=cors,
                    )
            except ValueError:
                pass

        audio_bytes: bytes = b""
        if content_type == "multipart/form-data":
            try:
                form = await request.form()
                upload = form.get("file") or form.get("audio")
                if upload is not None and hasattr(upload, "read"):
                    audio_bytes = await upload.read()
                elif isinstance(upload, (bytes, bytearray)):
                    audio_bytes = bytes(upload)
            except Exception:
                return JSONResponse(
                    status_code=400,
                    content={"ok": False, "detail": "Invalid multipart WAV upload"},
                    headers=cors,
                )
        else:
            raw_body = await request.body()
            if len(raw_body) > max_wire_bytes:
                return JSONResponse(
                    status_code=413,
                    content={"ok": False, "detail": "WAV payload exceeds 10 MB limit"},
                    headers=cors,
                )
            if content_type == "application/json":
                try:
                    parsed = json.loads(raw_body.decode("utf-8")) if raw_body else {}
                except Exception:
                    return JSONResponse(
                        status_code=400,
                        content={"ok": False, "detail": "Malformed JSON payload"},
                        headers=cors,
                    )
                if not isinstance(parsed, dict) or not isinstance(parsed.get("audio_b64"), str):
                    return JSONResponse(
                        status_code=400,
                        content={"ok": False, "detail": "JSON payload must include base64 'audio_b64'"},
                        headers=cors,
                    )
                try:
                    audio_bytes = base64.b64decode(parsed["audio_b64"].strip(), validate=True)
                except Exception:
                    return JSONResponse(
                        status_code=400,
                        content={"ok": False, "detail": "Invalid base64 in 'audio_b64'"},
                        headers=cors,
                    )
            else:
                audio_bytes = raw_body

        if len(audio_bytes) > MAX_POLLINATION_PAM_WAV_BYTES:
            return JSONResponse(
                status_code=413,
                content={"ok": False, "detail": "WAV payload exceeds 10 MB limit"},
                headers=cors,
            )
        if not audio_bytes:
            return JSONResponse(
                status_code=400,
                content={"ok": False, "detail": "Empty WAV payload"},
                headers=cors,
            )

        try:
            pam_result = analyze_pollination_pam_wav(audio_bytes)
        except ValueError as exc:
            return JSONResponse(
                status_code=400,
                content={"ok": False, "detail": str(exc)},
                headers=cors,
            )

        return JSONResponse(
            status_code=200,
            content={"ok": True, **pam_result},
            headers=cors,
        )


def _pam_sigmoid(x: float) -> float:
    if x >= 0.0:
        return 1.0 / (1.0 + math.exp(-x))
    z = math.exp(x)
    return z / (1.0 + z)


def _stdlib_rfft_power(frame: List[float]) -> List[float]:
    """Pure-stdlib Cooley-Tukey radix-2 FFT returning one-sided power spectrum."""
    n = len(frame)
    # Bit-reversal permutation
    x = [complex(v, 0.0) for v in frame]
    j = 0
    for i in range(1, n):
        bit = n >> 1
        while j & bit:
            j ^= bit
            bit >>= 1
        j ^= bit
        if i < j:
            x[i], x[j] = x[j], x[i]

    length = 2
    while length <= n:
        half = length >> 1
        wlen = cmath.exp(-2j * math.pi / length)
        for i in range(0, n, length):
            w = 1.0 + 0.0j
            for k in range(half):
                u = x[i + k]
                v = x[i + k + half] * w
                x[i + k] = u + v
                x[i + k + half] = u - v
                w *= wlen
        length <<= 1

    half_n = n // 2 + 1
    return [(x[k].real * x[k].real + x[k].imag * x[k].imag) for k in range(half_n)]


def analyze_pollination_pam_wav(audio_bytes: bytes) -> Dict[str, Any]:
    """
    Pure-Python (NumPy-optional) Track B Field/Orchard Pollination PAM scorer over
    uncompressed PCM WAV bytes (1-s sliding windows).

    Rejects broadband wind (Wiener flatness >= 0.45), cicada/cricket choruses
    (3.5-7.5 kHz / 140-460 Hz ratio > 2.5), and impulsive rain drops (crest > 18 dB).
    Detects pollinator flight buzzes (140-460 Hz with 2nd harmonic support) and
    floral sonication bursts (275-460 Hz with strong 2nd harmonic).
    """
    if not audio_bytes or len(audio_bytes) < 44:
        raise ValueError("Invalid or truncated WAV payload")
    if len(audio_bytes) > MAX_POLLINATION_PAM_WAV_BYTES:
        raise ValueError("WAV payload exceeds 10 MB limit")
    if not (audio_bytes[:4] == b"RIFF" and audio_bytes[8:12] == b"WAVE"):
        raise ValueError("Audio must be an uncompressed RIFF/WAVE (.wav) file")

    try:
        with wave.open(io.BytesIO(audio_bytes), "rb") as wf:
            nchannels = wf.getnchannels()
            sampwidth = wf.getsampwidth()
            framerate = wf.getframerate()
            nframes = wf.getnframes()
            comptype = wf.getcomptype()
            if comptype != "NONE" or framerate < 4000 or nchannels <= 0 or sampwidth not in (1, 2, 3, 4):
                raise ValueError("Unsupported WAV format (requires PCM >= 4000 Hz, 8/16/24/32-bit)")
            if nframes <= 0:
                raise ValueError("WAV file contains zero audio frames")
            duration_sec = nframes / float(framerate)
            frames_to_read = min(nframes, int(framerate * 60))
            raw_frames = wf.readframes(frames_to_read)
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError("Could not parse WAV audio header") from exc

    n_fft = 1024
    hop_length = 256
    window_sec = 1.0
    min_buzz_prob = 0.72
    max_wind_flatness = 0.45
    max_cicada_ratio = 2.5
    min_harmonic_prom_db = 8.0
    min_rms = 1e-4
    max_rain_crest_db = 18.0
    win_samples = max(n_fft, int(round(window_sec * framerate)))
    hop_samples = win_samples

    # Truncate partial trailing PCM frame bytes so NumPy & stdlib decode identically
    frame_bytes = nchannels * sampwidth
    usable_bytes = (len(raw_frames) // frame_bytes) * frame_bytes
    raw_frames = raw_frames[:usable_bytes]

    # Decode PCM samples to mono [-1.0, 1.0]
    use_numpy = False
    try:
        import numpy as np  # type: ignore

        if sampwidth == 1:
            samples = (np.frombuffer(raw_frames, dtype=np.uint8).astype(np.float64) - 128.0) / 128.0
        elif sampwidth == 2:
            samples = np.frombuffer(raw_frames, dtype="<i2").astype(np.float64) / 32768.0
        elif sampwidth == 3:
            raw_u8 = np.frombuffer(raw_frames, dtype=np.uint8)
            n_vals = len(raw_u8) // 3
            raw_u8 = raw_u8[: n_vals * 3].reshape(n_vals, 3)
            vals = (
                raw_u8[:, 0].astype(np.int32)
                | (raw_u8[:, 1].astype(np.int32) << 8)
                | (raw_u8[:, 2].astype(np.int32) << 16)
            )
            vals = np.where(vals >= 0x800000, vals - 0x1000000, vals)
            samples = vals.astype(np.float64) / 8388608.0
        else:
            samples = np.frombuffer(raw_frames, dtype="<i4").astype(np.float64) / 2147483648.0

        if nchannels > 1:
            usable = (len(samples) // nchannels) * nchannels
            mono_np = samples[:usable].reshape(-1, nchannels).mean(axis=1)
        else:
            mono_np = samples
        total_samples = int(mono_np.size)
        use_numpy = True
    except ImportError:
        mono_list: List[float] = []
        frame_bytes = nchannels * sampwidth
        n_dec = len(raw_frames) // frame_bytes
        if sampwidth == 1:
            raw_vals = struct.unpack(f"<{n_dec * nchannels}B", raw_frames[: n_dec * frame_bytes])
            norm = 128.0
            offset = 128.0
        elif sampwidth == 2:
            raw_vals = struct.unpack(f"<{n_dec * nchannels}h", raw_frames[: n_dec * frame_bytes])
            norm = 32768.0
            offset = 0.0
        elif sampwidth == 4:
            raw_vals = struct.unpack(f"<{n_dec * nchannels}i", raw_frames[: n_dec * frame_bytes])
            norm = 2147483648.0
            offset = 0.0
        else:
            # 24-bit signed little-endian PCM
            tmp_vals: List[int] = []
            for idx in range(0, n_dec * frame_bytes, 3):
                b0, b1, b2 = raw_frames[idx], raw_frames[idx + 1], raw_frames[idx + 2]
                v = b0 | (b1 << 8) | (b2 << 16)
                if v >= 0x800000:
                    v -= 0x1000000
                tmp_vals.append(v)
            raw_vals = tuple(tmp_vals)
            norm = 8388608.0
            offset = 0.0

        if nchannels == 1:
            mono_list = [(v - offset) / norm for v in raw_vals]
        else:
            for i in range(0, len(raw_vals) - nchannels + 1, nchannels):
                mono_list.append(sum((raw_vals[i + c] - offset) / norm for c in range(nchannels)) / nchannels)
        total_samples = len(mono_list)

    if total_samples < 32:
        raise ValueError("WAV file contains insufficient audio samples")

    if total_samples <= win_samples:
        window_starts = [0]
    else:
        window_starts = list(range(0, total_samples - win_samples + 1, hop_samples))
        next_start = window_starts[-1] + hop_samples
        if (total_samples - next_start) >= max(n_fft, win_samples // 2):
            window_starts.append(next_start)

    total_windows = len(window_starts)
    rejected_noise_windows = 0
    verified_buzz_windows = 0
    sonication_windows = 0

    if use_numpy:
        import numpy as np  # type: ignore

        hann = np.hanning(n_fft)[None, :]
        freqs = np.fft.rfftfreq(n_fft, d=1.0 / float(framerate))
        flat_mask = (freqs >= 100.0) & (freqs <= 3500.0)
        flight_mask = (freqs >= 140.0) & (freqs <= 460.0)
        cicada_mask = (freqs >= 3500.0) & (freqs <= 7500.0)
        ref_mask = (freqs >= 100.0) & (freqs <= 2000.0)

        for start in window_starts:
            seg = mono_np[start : min(total_samples, start + win_samples)]
            rms = float(np.sqrt(np.mean(seg * seg))) if seg.size else 0.0
            if seg.size < n_fft or rms < min_rms:
                rejected_noise_windows += 1
                continue

            n_fr = 1 + (seg.size - n_fft) // hop_length
            idx = np.arange(n_fft)[None, :] + np.arange(n_fr)[:, None] * hop_length
            frames = seg[idx] * hann
            spec = np.fft.rfft(frames, n=n_fft, axis=1)
            power = (spec.real * spec.real + spec.imag * spec.imag).T
            mean_psd = np.mean(power, axis=1)

            flat_band = np.maximum(power[flat_mask, :], 0.0)
            arith = np.mean(flat_band, axis=0)
            rel_eps = np.maximum(arith * 1e-12, 1e-30)
            geom = np.exp(np.mean(np.log(flat_band + rel_eps[None, :]), axis=0))
            flatness = float(
                np.clip(
                    np.median(np.where(arith > 0.0, geom / np.maximum(arith, 1e-30), 1.0)),
                    0.0,
                    1.0,
                )
            )
            flight_mean = float(np.mean(mean_psd[flight_mask])) if np.any(flight_mask) else 1e-8
            cicada_mean = float(np.mean(mean_psd[cicada_mask])) if np.any(cicada_mask) else 0.0
            cicada_ratio = float(cicada_mean / max(flight_mean, 1e-12))

            frame_energy = np.mean(power, axis=0) + 1e-12
            rain_crest_db = float(
                10.0 * math.log10(float(np.max(frame_energy)) / max(float(np.median(frame_energy)), 1e-12))
            )

            if (
                flatness >= max_wind_flatness
                or cicada_ratio > max_cicada_ratio
                or rain_crest_db > max_rain_crest_db
            ):
                rejected_noise_windows += 1
                continue

            band_freqs = freqs[flight_mask]
            band_psd = mean_psd[flight_mask]
            peak_idx = int(np.argmax(band_psd))
            f0 = float(band_freqs[peak_idx])
            p_f0 = float(band_psd[peak_idx])

            h2_mask = (freqs >= 2.0 * f0 - 25.0) & (freqs <= 2.0 * f0 + 25.0)
            trough_mask = (freqs >= 1.4 * f0) & (freqs <= 1.6 * f0)
            p_h2 = float(np.max(mean_psd[h2_mask])) if np.any(h2_mask) else 0.0
            p_trough = float(np.median(mean_psd[trough_mask])) if np.any(trough_mask) else 1e-12

            ref_med = float(np.median(mean_psd[ref_mask])) if np.any(ref_mask) else 1e-12
            f0_prom_db = float(10.0 * math.log10(max(p_f0, 1e-12) / max(ref_med, 1e-12)))
            h2_support_db = float(10.0 * math.log10(max(p_h2, 1e-12) / max(p_trough, 1e-12)))

            buzz_logit = (
                0.24 * (f0_prom_db - min_harmonic_prom_db)
                + 0.18 * (h2_support_db - 4.0)
                - 5.5 * (flatness - 0.15)
                - 0.8 * cicada_ratio
                - 0.35
            )
            prob = _pam_sigmoid(buzz_logit)
            detected = (
                prob >= min_buzz_prob
                and f0_prom_db >= min_harmonic_prom_db
                and h2_support_db >= 3.0
            )
            if detected:
                verified_buzz_windows += 1
                if 275.0 <= f0 <= 460.0 and h2_support_db >= 5.0:
                    sonication_windows += 1
    else:
        hann_py = [0.5 * (1.0 - math.cos(2.0 * math.pi * k / (n_fft - 1))) for k in range(n_fft)]
        df = framerate / float(n_fft)
        n_bins = n_fft // 2 + 1
        freqs_py = [k * df for k in range(n_bins)]
        flat_idx = [i for i, f in enumerate(freqs_py) if 100.0 <= f <= 3500.0]
        flight_idx = [i for i, f in enumerate(freqs_py) if 140.0 <= f <= 460.0]
        cicada_idx = [i for i, f in enumerate(freqs_py) if 3500.0 <= f <= 7500.0]
        ref_idx = [i for i, f in enumerate(freqs_py) if 100.0 <= f <= 2000.0]

        for start in window_starts:
            seg_py = mono_list[start : min(total_samples, start + win_samples)]
            if len(seg_py) < n_fft:
                rejected_noise_windows += 1
                continue
            rms = math.sqrt(sum(v * v for v in seg_py) / len(seg_py))
            if rms < min_rms:
                rejected_noise_windows += 1
                continue

            n_fr = 1 + (len(seg_py) - n_fft) // hop_length
            mean_psd_py = [0.0] * n_bins
            frame_flat_vals: List[float] = []
            frame_energies: List[float] = []
            for fr_i in range(n_fr):
                off = fr_i * hop_length
                win_frame = [seg_py[off + k] * hann_py[k] for k in range(n_fft)]
                pwr = _stdlib_rfft_power(win_frame)
                for b_i in range(n_bins):
                    mean_psd_py[b_i] += pwr[b_i]
                frame_energies.append(sum(pwr) / n_bins + 1e-12)
                fb_vals = [max(pwr[i], 0.0) for i in flat_idx]
                arith = sum(fb_vals) / max(1, len(fb_vals))
                if arith > 0.0:
                    rel_eps = max(arith * 1e-12, 1e-30)
                    geom = math.exp(sum(math.log(v + rel_eps) for v in fb_vals) / len(fb_vals))
                    frame_flat_vals.append(max(0.0, min(1.0, geom / max(arith, 1e-30))))
                else:
                    frame_flat_vals.append(1.0)

            mean_psd_py = [v / max(1, n_fr) for v in mean_psd_py]
            sorted_fl = sorted(frame_flat_vals)
            flatness = sorted_fl[len(sorted_fl) // 2]
            flight_mean = sum(mean_psd_py[i] for i in flight_idx) / max(1, len(flight_idx)) if flight_idx else 1e-8
            cicada_mean = sum(mean_psd_py[i] for i in cicada_idx) / max(1, len(cicada_idx)) if cicada_idx else 0.0
            cicada_ratio = cicada_mean / max(flight_mean, 1e-12)

            sorted_en = sorted(frame_energies)
            med_en = sorted_en[len(sorted_en) // 2]
            rain_crest_db = 10.0 * math.log10(max(frame_energies) / max(med_en, 1e-12))

            if (
                flatness >= max_wind_flatness
                or cicada_ratio > max_cicada_ratio
                or rain_crest_db > max_rain_crest_db
            ):
                rejected_noise_windows += 1
                continue

            best_i = max(flight_idx, key=lambda i: mean_psd_py[i])
            f0 = freqs_py[best_i]
            p_f0 = mean_psd_py[best_i]
            h2_vals = [mean_psd_py[i] for i, f in enumerate(freqs_py) if 2.0 * f0 - 25.0 <= f <= 2.0 * f0 + 25.0]
            tr_vals = sorted(mean_psd_py[i] for i, f in enumerate(freqs_py) if 1.4 * f0 <= f <= 1.6 * f0)
            p_h2 = max(h2_vals) if h2_vals else 0.0
            p_trough = tr_vals[len(tr_vals) // 2] if tr_vals else 1e-12
            ref_sorted = sorted(mean_psd_py[i] for i in ref_idx)
            ref_med = ref_sorted[len(ref_sorted) // 2] if ref_sorted else 1e-12
            f0_prom_db = 10.0 * math.log10(max(p_f0, 1e-12) / max(ref_med, 1e-12))
            h2_support_db = 10.0 * math.log10(max(p_h2, 1e-12) / max(p_trough, 1e-12))

            buzz_logit = (
                0.24 * (f0_prom_db - min_harmonic_prom_db)
                + 0.18 * (h2_support_db - 4.0)
                - 5.5 * (flatness - 0.15)
                - 0.8 * cicada_ratio
                - 0.35
            )
            prob = _pam_sigmoid(buzz_logit)
            detected = (
                prob >= min_buzz_prob
                and f0_prom_db >= min_harmonic_prom_db
                and h2_support_db >= 3.0
            )
            if detected:
                verified_buzz_windows += 1
                if 275.0 <= f0 <= 460.0 and h2_support_db >= 5.0:
                    sonication_windows += 1

    valid_windows = total_windows - rejected_noise_windows
    valid_minutes = (valid_windows * window_sec) / 60.0
    pai = float(verified_buzz_windows / valid_minutes) if valid_minutes > 0.0 else 0.0
    sonication_ratio = float(sonication_windows / verified_buzz_windows) if verified_buzz_windows > 0 else 0.0

    if valid_windows == 0:
        tier = "insufficient_signal"
    elif pai >= 18.0:
        tier = "high"
    elif pai >= 6.0:
        tier = "moderate"
    else:
        tier = "low"

    pam_payload: Dict[str, Any] = {
        "duration_sec": round(duration_sec, 2),
        "sample_rate_hz": framerate,
        "total_windows": total_windows,
        "valid_windows": valid_windows,
        "rejected_noise_windows": rejected_noise_windows,
        "verified_buzz_windows": verified_buzz_windows,
        "sonication_windows": sonication_windows,
        "pollination_activity_index": round(pai, 2),
        "floral_sonication_ratio": round(sonication_ratio, 4),
        "activity_tier": tier,
        "evidence_tier": "pollination-telemetry",
        "pam_weights_loaded": False,
        "domain_validation_status": "dsp-screening-no-pam-weights",
        "sensors_connected": False,
    }
    pam_payload["action_playbook"] = build_pollination_pam_playbook(pam_payload)
    return pam_payload
