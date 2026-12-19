"""
Vercel-native BeeYield Edge Acoustic API Endpoints.

Provides:
  - GET  /api/v1/acoustic/model-status   : Returns active edge model status & verified LOHO benchmark (if checkpoint present)
  - POST /api/v1/acoustic/ground-truth   : Persists physical-inspection verified ground-truth labels for LOHO retraining
  - POST /api/v1/acoustic/ceba-triage    : Multi-modal Ceba AI scientific acoustic triage (Gemini when configured + deterministic scientific fallback)
"""

from __future__ import annotations

import base64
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

logger = logging.getLogger("beeyield.acoustic_edge")

ACOUSTIC_CORS_HEADERS: Dict[str, str] = strict_cors_headers(None)

VALID_VERIFIED_LABELS = {"Healthy", "Queenless", "Swarming", "Stressed", "Noise_NonBee"}
MIN_PROMOTION_LOHO_MACRO_F1 = 0.65
MIN_PROMOTION_BEE_GATE_ROC_AUC = 0.70
MIN_MAGNITUDE_FLATNESS_MEAN = 0.005
MAX_TRIAGE_PROMPT_CHARS = 12000
_UUID_RE = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$",
    re.IGNORECASE,
)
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
    }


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
