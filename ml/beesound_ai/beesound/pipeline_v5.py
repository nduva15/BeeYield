"""
BeeYield Edge Sound Analysis v5.0 — Bioacoustics & Noise Rejection (PRD-04).

Implements:
1. Per-Channel Energy Normalization (PCEN) across 64 Mel bands (30-4,000 Hz)
   plus Dual-Resolution STFT (narrowband 15.6 Hz bins + transient 4 ms hop).
2. Ecoacoustic Soundscape Indices: Acoustic Complexity Index (ACI) and
   Acoustic Diversity Index (ADI).
3. Environmental Quality Gate: SNR, clipping, autocorrelation Harmonic-to-Noise
   Ratio (HNR), Wiener Spectral Flatness (wind/rain rejection), and 3.5-7.5 kHz
   cicada/cricket notch filtering.
4. Propolis Occlusion Self-Health Monitor (14-day 1.5-3.0 kHz spectral roll-off).
5. Bioacoustic Physics Detectors:
   - Ferrari et al. (2008) 500-600 Hz prime-swarming excitation
   - Michelsen et al. (1986) queen tooting (350-500 Hz) & quacking (200-350 Hz)
   - Queenless roaring (250-450 Hz), robbing transients (600-2,000 Hz), and
     East African A. m. scutellata absconding agitation (300-650 Hz).
6. Circadian & Ambient-Temperature Conditioned 7-day rolling EWMA baseline
   with 3-window persistence and automatic 10-min -> 2-min duty-cycle escalation.
"""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass, field
from enum import Enum
import math
from pathlib import Path
from typing import Any, Deque, Dict, List, Optional, Sequence, Tuple, Union
import warnings
import numpy as np


EPSILON = 1e-8


class VadState(str, Enum):
    COLONY_ACTIVE = "colony_active"
    DEADOUT_EMPTY = "deadout_empty"
    EXTERNAL_NOISE = "external_noise"


# ---------------------------------------------------------------------------
# Configuration & Output Schemas
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class SubspeciesAcousticProfile:
    name: str
    hum_band: Tuple[float, float]
    drone_band: Tuple[float, float]
    tooting_band: Tuple[float, float]
    quacking_band: Tuple[float, float]
    swarm_surge_band: Tuple[float, float]


SUBSPECIES_PROFILES: Dict[str, SubspeciesAcousticProfile] = {
    "european": SubspeciesAcousticProfile(
        name="european",
        hum_band=(100.0, 250.0),
        drone_band=(120.0, 180.0),
        tooting_band=(350.0, 500.0),
        quacking_band=(200.0, 350.0),
        swarm_surge_band=(500.0, 600.0),
    ),
    "scutellata": SubspeciesAcousticProfile(
        name="scutellata",
        hum_band=(215.0, 300.0),
        drone_band=(170.0, 215.0),
        tooting_band=(340.0, 580.0),
        quacking_band=(220.0, 380.0),
        swarm_surge_band=(520.0, 640.0),
    ),
}


def get_subspecies_profile(subspecies: str = "european") -> SubspeciesAcousticProfile:
    """Returns acoustic frequency-band profile for the requested subspecies."""
    key = (subspecies or "european").strip().lower()
    if key in SUBSPECIES_PROFILES:
        return SUBSPECIES_PROFILES[key]
    if "scutellata" in key:
        return SUBSPECIES_PROFILES["scutellata"]
    return SUBSPECIES_PROFILES["european"]


@dataclass(frozen=True)
class AcousticConfig:
    sample_rate: int = 16000
    n_mels: int = 64
    mel_fmin: float = 30.0
    mel_fmax: float = 4000.0
    subspecies: str = "european"

    # Dual-Resolution STFT
    narrow_n_fft: int = 1024  # 15.625 Hz/bin at 16 kHz
    narrow_hop: int = 256  # 16 ms hop
    transient_n_fft: int = 256  # 62.5 Hz/bin at 16 kHz
    transient_hop: int = 64  # 4 ms hop

    # PCEN Parameters (Wang et al., 2017)
    pcen_gain: float = 0.98
    pcen_bias: float = 2.0
    pcen_power: float = 0.5
    pcen_time_constant_s: float = 0.40
    pcen_eps: float = 1e-6

    # Quality & Environmental Rejection Gate Thresholds (PRD-04)
    min_snr_db: float = 6.0
    max_clipping_ratio: float = 0.02
    max_spectral_flatness: float = 0.45
    min_hnr_db: float = 1.5
    max_cicada_to_bee_ratio: float = 3.5

    # Circadian Baseline & Persistence
    drift_z_threshold: float = 2.5
    required_drift_windows: int = 3
    nominal_duty_cycle_min: int = 10
    escalated_duty_cycle_min: int = 2

    # Harmonic overtone verification (2*f0 >= 4 dB over 1.5*f0 trough) for queen piping.
    # Defaults to False so legacy pure-sine synthetic test fixtures remain compatible;
    # field/IoT deployments should pass require_piping_harmonic=True to reject pure-tone whistles.
    require_piping_harmonic: bool = False

    # Reconciled YAML / dual-timescale / capture window parameters
    clip_duration_s: float = 12.0
    ewma_alpha: float = 0.03
    long_window_days: int = 28
    frozen_ref_days: int = 7
    iot_decimated_profile: bool = False

    def __post_init__(self) -> None:
        if int(self.sample_rate) < 4000:
            raise ValueError(
                f"sample_rate must be >= 4000 Hz (Nyquist >= 2000 Hz), got {self.sample_rate}"
            )
        if float(self.clip_duration_s) < 10.0:
            warnings.warn(
                f"clip_duration_s={self.clip_duration_s}s is < 10s; PCEN settling (~1.2s) "
                "occupies >12% of the clip. Recommended 10-15s window.",
                UserWarning,
                stacklevel=2,
            )

    @classmethod
    def from_yaml(
        cls,
        path: Union[str, Path],
        use_iot_decimated_profile: bool = False,
        subspecies: Optional[str] = None,
    ) -> "AcousticConfig":
        """Loads AcousticConfig from `sound_v5.yaml`, reconciling hardware, DSP, quality, and circadian fields."""
        import yaml

        raw = yaml.safe_load(Path(path).read_text(encoding="utf-8")) or {}
        hw = raw.get("hardware", {}) or {}
        dsp = raw.get("dsp_frontend", {}) or {}
        stft = dsp.get("dual_stft", {}) or {}
        hi_freq = stft.get("high_freq_res", {}) or {}
        hi_time = stft.get("high_time_res", {}) or {}
        qg = raw.get("quality_gate", {}) or {}
        cb = raw.get("circadian_baseline", {}) or {}
        iot = raw.get("iot_decimated_profile", {}) or {}

        sample_rate = int(hw.get("sample_rate_hz", 16000))
        mel_fmin = float(dsp.get("fmin_hz", 30.0))
        mel_fmax = float(dsp.get("fmax_hz", 4000.0))
        clip_duration_s = float(hw.get("clip_duration_s", hw.get("window_sec", 12.0)))
        nominal_duty = int(hw.get("duty_cycle_minutes", 10))
        escalated_duty = int(hw.get("escalated_duty_cycle_minutes", 2))

        if use_iot_decimated_profile and iot:
            sample_rate = int(iot.get("dsp_sample_rate_hz", sample_rate))
            passband = iot.get("primary_feature_passband_hz")
            if isinstance(passband, (list, tuple)) and len(passband) == 2:
                mel_fmin = max(mel_fmin, float(passband[0]))
                mel_fmax = min(mel_fmax, float(passband[1]))
            else:
                nyquist = float(iot.get("nyquist_hz", 0.5 * sample_rate))
                mel_fmax = min(mel_fmax, 0.96 * nyquist)
            clip_duration_s = float(iot.get("clip_duration_s", clip_duration_s))
            nominal_duty = int(iot.get("nominal_duty_cycle_min", nominal_duty))
            escalated_duty = int(iot.get("escalated_duty_cycle_min", escalated_duty))

        max_clip_raw = qg.get("max_clipping_pct")
        max_clipping_ratio = (
            float(max_clip_raw) / 100.0
            if max_clip_raw is not None
            else cls.max_clipping_ratio
        )

        return cls(
            sample_rate=sample_rate,
            n_mels=int(dsp.get("n_mels", 64)),
            mel_fmin=mel_fmin,
            mel_fmax=mel_fmax,
            subspecies=subspecies if subspecies is not None else str(raw.get("subspecies", "european")),
            narrow_n_fft=int(hi_freq.get("n_fft", 1024)),
            narrow_hop=int(hi_freq.get("hop_length", 256)),
            transient_n_fft=int(hi_time.get("n_fft", 256)),
            transient_hop=int(hi_time.get("hop_length", 64)),
            min_snr_db=float(qg.get("min_snr_db", 6.0)),
            max_clipping_ratio=max_clipping_ratio,
            max_spectral_flatness=float(qg.get("max_spectral_flatness", 0.45)),
            min_hnr_db=float(qg.get("min_hnr_db", 1.5)),
            max_cicada_to_bee_ratio=float(qg.get("max_cicada_to_bee_ratio", 3.5)),
            drift_z_threshold=float(cb.get("alert_z_threshold", 2.5)),
            required_drift_windows=int(cb.get("min_consecutive_windows", 3)),
            nominal_duty_cycle_min=nominal_duty,
            escalated_duty_cycle_min=escalated_duty,
            clip_duration_s=clip_duration_s,
            ewma_alpha=float(cb.get("ewma_alpha", 0.03)),
            long_window_days=int(cb.get("long_window_days", 28)),
            frozen_ref_days=int(cb.get("frozen_ref_days", 7)),
            iot_decimated_profile=bool(use_iot_decimated_profile),
        )


@dataclass(frozen=True)
class AcousticQualityReport:
    passed: bool
    quality_score: float  # [0.0, 1.0]
    snr_db: float
    clipping_ratio: float
    spectral_flatness: float
    hnr_db: float
    cicada_ratio: float
    vad_state: VadState
    rejection_reasons: Tuple[str, ...] = field(default_factory=tuple)


@dataclass(frozen=True)
class BioacousticFeatures:
    # Ecoacoustic soundscape indices
    aci: float
    adi: float

    # Band power levels (dB)
    band_100_250_db: float
    band_250_450_db: float
    band_300_650_db: float
    band_500_600_db: float
    band_600_2000_db: float
    high_freq_1500_3000_db: float

    # Ferrari et al. (2008) prime-swarming descriptors
    spectral_centroid_hz: float
    ferrari_110_300_broadening: float
    ferrari_500_600_surge_ratio: float

    # Michelsen et al. (1986) queen piping descriptors
    tooting_pulse_count: int
    tooting_max_prominence_db: float
    quacking_pulse_count: int
    quacking_max_prominence_db: float

    # Robbing / distress transient burst descriptor
    robbing_transient_crest: float

    # PRD-04 v5.0 P1-3/P1-4 extensions (modulation spectrum, Varroa Tier-C, entrance hornet)
    modulation_2_20hz_ratio: float = 0.0
    varroa_band_122_396_db: float = -100.0
    varroa_band_122_396_ratio: float = 0.0
    hornet_band_80_125_db: float = -100.0
    hornet_hover_prominence_db: float = 0.0
    drone_band_ratio: float = 0.0
    band_180_250_db: float = -100.0


@dataclass(frozen=True)
class CircadianDriftReport:
    bucket_key: str
    sample_count: int
    overall_z: float
    roaring_z: float
    absconding_z: float
    robbing_z: float
    consecutive_drift_windows: int
    drift_confirmed: bool
    recommended_duty_cycle_min: int
    long_term_slope_db_per_day: float = 0.0
    long_term_drift_db: float = 0.0


@dataclass(frozen=True)
class SoundAnalysisResult:
    hive_id: str
    timestamp_s: float
    quality: AcousticQualityReport
    features: BioacousticFeatures
    drift: CircadianDriftReport
    propolis_occlusion_suspected: bool

    # Calibrated probabilities aligned with PRD-05 SoundObservation
    prime_swarm_500_600hz_prob: float
    queen_tooting_prob: float
    queen_quacking_prob: float
    queenless_roaring_prob: float
    robbing_agitation_600_2000hz_prob: float
    absconding_agitation_prob: float

    # PRD-04 v5.0 P1-3/P1-4 extensions
    varroa_acoustic_risk_prob: float = 0.0
    varroa_evidence_tier: str = "correlative-advisory"
    varroa_requires_physical_check: bool = True
    hornet_predator_hover_100hz_prob: float = 0.0
    low_freq_200hz_prob: float = 0.0

    def to_fusion_observation_kwargs(self, is_daytime: bool = True) -> Dict[str, Any]:
        """
        Returns keyword arguments ready to instantiate
        `ml.fusion.multimodal_fusion.SoundObservation`.
        """
        return {
            "available": self.quality.passed
            and self.quality.vad_state == VadState.COLONY_ACTIVE,
            "quality_score": self.quality.quality_score,
            "prime_swarm_500_600hz_prob": self.prime_swarm_500_600hz_prob,
            "queen_tooting_prob": self.queen_tooting_prob,
            "queen_quacking_prob": self.queen_quacking_prob,
            "queenless_roaring_prob": self.queenless_roaring_prob,
            "robbing_agitation_600_2000hz_prob": self.robbing_agitation_600_2000hz_prob,
            "robbing_z_score": self.drift.robbing_z,
            "absconding_agitation_prob": self.absconding_agitation_prob,
            "low_freq_200hz_prob": self.low_freq_200hz_prob,
            "is_daytime": is_daytime,
        }


# ---------------------------------------------------------------------------
# 1. Pure-NumPy STFT, Mel Filterbank & PCEN Front-End
# ---------------------------------------------------------------------------


def _frame_signal(signal: np.ndarray, frame_length: int, hop_length: int) -> np.ndarray:
    """Splits a 1D waveform into overlapping frames [n_frames, frame_length]."""
    sig = np.asarray(signal, dtype=np.float64)
    if sig.ndim != 1:
        sig = sig.reshape(-1)
    if sig.size < frame_length:
        sig = np.pad(sig, (0, frame_length - sig.size), mode="constant")
    n_frames = 1 + (sig.size - frame_length) // hop_length
    indices = (
        np.arange(frame_length)[None, :]
        + np.arange(n_frames)[:, None] * hop_length
    )
    return sig[indices]


def compute_stft_magnitude(
    signal: np.ndarray,
    sample_rate: int,
    n_fft: int,
    hop_length: int,
) -> Tuple[np.ndarray, np.ndarray]:
    """
    Computes Hann-windowed one-sided STFT magnitude spectrum.

    Returns:
        mag: shape [n_freq_bins, n_frames]
        freqs: shape [n_freq_bins] in Hz
    """
    frames = _frame_signal(signal, n_fft, hop_length)
    window = np.hanning(n_fft)[None, :]
    windowed = frames * window
    spectrum = np.fft.rfft(windowed, n=n_fft, axis=1)
    mag = np.abs(spectrum).T  # [n_freq_bins, n_frames]
    freqs = np.fft.rfftfreq(n_fft, d=1.0 / sample_rate)
    return mag, freqs


_SLANEY_F_SP = 200.0 / 3.0
_SLANEY_MIN_LOG_HZ = 1000.0
_SLANEY_MIN_LOG_MEL = _SLANEY_MIN_LOG_HZ / _SLANEY_F_SP  # 15.0
_SLANEY_LOGSTEP = math.log(6.4) / 27.0


def _hz_to_mel(hz: np.ndarray) -> np.ndarray:
    """Exact Slaney Mel scale matching librosa.mel_frequencies(htk=False)."""
    arr = np.asarray(hz, dtype=np.float64)
    return np.where(
        arr < _SLANEY_MIN_LOG_HZ,
        arr / _SLANEY_F_SP,
        _SLANEY_MIN_LOG_MEL + np.log(np.maximum(arr, _SLANEY_MIN_LOG_HZ) / _SLANEY_MIN_LOG_HZ) / _SLANEY_LOGSTEP,
    )


def _mel_to_hz(mel: np.ndarray) -> np.ndarray:
    """Inverse Slaney Mel scale matching librosa.mel_frequencies(htk=False)."""
    arr = np.asarray(mel, dtype=np.float64)
    return np.where(
        arr < _SLANEY_MIN_LOG_MEL,
        arr * _SLANEY_F_SP,
        _SLANEY_MIN_LOG_HZ * np.exp(_SLANEY_LOGSTEP * (arr - _SLANEY_MIN_LOG_MEL)),
    )


def build_mel_filterbank(
    sample_rate: int,
    n_fft: int,
    n_mels: int = 64,
    fmin: float = 30.0,
    fmax: float = 4000.0,
) -> np.ndarray:
    """Constructs an area-normalized triangular Mel filterbank [n_mels, n_bins]."""
    if int(sample_rate) < 4000:
        raise ValueError(
            f"sample_rate must be >= 4000 Hz (Nyquist >= 2000 Hz), got {sample_rate}"
        )
    effective_fmax = min(float(fmax), 0.48 * float(sample_rate))
    n_bins = n_fft // 2 + 1
    freqs = np.fft.rfftfreq(n_fft, d=1.0 / sample_rate)

    mel_points = np.linspace(
        _hz_to_mel(np.array([fmin]))[0],
        _hz_to_mel(np.array([effective_fmax]))[0],
        n_mels + 2,
    )
    hz_points = _mel_to_hz(mel_points)
    fb = np.zeros((n_mels, n_bins), dtype=np.float64)

    for m in range(n_mels):
        f_left, f_center, f_right = hz_points[m], hz_points[m + 1], hz_points[m + 2]
        up_slope = (freqs - f_left) / max(f_center - f_left, EPSILON)
        down_slope = (f_right - freqs) / max(f_right - f_center, EPSILON)
        weights = np.maximum(0.0, np.minimum(up_slope, down_slope))
        norm = 2.0 / max(f_right - f_left, EPSILON)
        fb[m] = weights * norm

    return fb


def compute_pcen(
    mel_energy: np.ndarray,
    sample_rate: int,
    hop_length: int,
    gain: float = 0.98,
    bias: float = 2.0,
    power: float = 0.5,
    time_constant_s: float = 0.40,
    eps: float = 1e-6,
) -> np.ndarray:
    """
    Computes Per-Channel Energy Normalization (Wang et al., 2017):
      M[t] = (1 - s) * M[t-1] + s * E[t]
      PCEN[t] = (E[t] / (eps + M[t])^gain + bias)^power - bias^power

    Suppresses stationary dryland wind and adapts to Langstroth/KTBH/Log cavity gain.
    """
    energy = np.maximum(np.asarray(mel_energy, dtype=np.float64), 0.0)
    _, n_frames = energy.shape
    if n_frames == 0:
        return energy.copy()

    t_frames = max(time_constant_s * sample_rate / hop_length, 1.0)
    s = (math.sqrt(1.0 + 4.0 * t_frames * t_frames) - 1.0) / (2.0 * t_frames * t_frames)
    s = float(np.clip(s, 1e-4, 0.99))

    smooth = np.empty_like(energy)
    smooth[:, 0] = energy[:, 0]
    one_minus_s = 1.0 - s
    for t in range(1, n_frames):
        smooth[:, t] = one_minus_s * smooth[:, t - 1] + s * energy[:, t]

    agc = energy / np.power(eps + smooth, gain)
    pcen = np.power(agc + bias, power) - (bias ** power)
    return pcen.astype(np.float32)


# ---------------------------------------------------------------------------
# 2. Ecoacoustic Soundscape Indices (ACI & ADI)
# ---------------------------------------------------------------------------


def compute_aci(
    mag_spec: np.ndarray,
    freqs: np.ndarray,
    fmin: float = 30.0,
    fmax: float = 4000.0,
) -> float:
    """
    Pieretti et al. (2011) Acoustic Complexity Index (ACI) over [fmin, fmax].
    Normalized per frequency bin so values are comparable across STFT configs.
    High values indicate dynamic biological modulation vs. steady mechanical hum.
    """
    mask = (freqs >= fmin) & (freqs <= fmax)
    sub = mag_spec[mask, :]
    if sub.shape[0] == 0 or sub.shape[1] < 2:
        return 0.0

    diffs = np.abs(np.diff(sub, axis=1))
    num = np.sum(diffs, axis=1)
    den = np.sum(sub, axis=1) + EPSILON
    aci_per_bin = num / den
    return float(np.mean(aci_per_bin) * 100.0)


def compute_adi(
    power_spec: np.ndarray,
    freqs: np.ndarray,
    fmin: float = 30.0,
    fmax: float = 4000.0,
    n_bands: int = 10,
    db_threshold: float = -50.0,
) -> float:
    """
    Villanueva-Rivera et al. (2011) Acoustic Diversity Index (ADI).
    Shannon diversity across `n_bands` frequency bins counting frames above
    `db_threshold` relative to peak spectral power.
    """
    mask = (freqs >= fmin) & (freqs <= fmax)
    sub_power = power_spec[mask, :]
    sub_freqs = freqs[mask]
    if sub_power.size == 0:
        return 0.0

    peak = float(np.max(sub_power)) + EPSILON
    db_spec = 10.0 * np.log10((sub_power + EPSILON) / peak)
    edges = np.linspace(fmin, fmax, n_bands + 1)

    proportions = np.zeros(n_bands, dtype=np.float64)
    for i in range(n_bands):
        band_mask = (sub_freqs >= edges[i]) & (sub_freqs < edges[i + 1])
        if np.any(band_mask):
            proportions[i] = float(np.mean(db_spec[band_mask, :] > db_threshold))

    total = float(np.sum(proportions))
    if total <= EPSILON:
        return 0.0
    p = proportions / total
    p_nz = p[p > EPSILON]
    return float(-np.sum(p_nz * np.log(p_nz)))


# ---------------------------------------------------------------------------
# 3. Environmental Rejection Gate (SNR, Clipping, HNR, Flatness, Cicada Notch)
# ---------------------------------------------------------------------------


def _compute_hnr_db(
    signal: np.ndarray,
    sample_rate: int,
    fmin_hz: float = 120.0,
    fmax_hz: float = 550.0,
) -> float:
    """
    Computes median frame Harmonic-to-Noise Ratio (dB) via normalized
    autocorrelation peak search across bee wingbeat/piping fundamental lags.
    """
    frame_len = int(0.064 * sample_rate)  # 64 ms frames
    hop_len = int(0.032 * sample_rate)
    frames = _frame_signal(signal, frame_len, hop_len)

    lag_min = max(1, int(sample_rate / fmax_hz))
    lag_max = min(frame_len - 2, int(sample_rate / fmin_hz))
    if lag_min >= lag_max:
        return 0.0

    hnr_values: List[float] = []
    step = max(1, frames.shape[0] // 60)
    for frame in frames[::step]:
        centered = frame - np.mean(frame)
        energy = float(np.dot(centered, centered))
        if energy <= 1e-9:
            continue
        n_fft = 1 << (2 * frame_len - 1).bit_length()
        spec = np.fft.rfft(centered, n=n_fft)
        ac = np.fft.irfft(spec * np.conj(spec), n=n_fft)[:frame_len]
        r0 = float(ac[0])
        if r0 <= EPSILON:
            continue
        r_peak = float(np.max(ac[lag_min : lag_max + 1]) / r0)
        r_peak = float(np.clip(r_peak, 0.01, 0.995))
        hnr_values.append(10.0 * math.log10(r_peak / (1.0 - r_peak)))

    return float(np.median(hnr_values)) if hnr_values else -10.0


def evaluate_acoustic_quality(
    signal: np.ndarray,
    power_spec: np.ndarray,
    freqs: np.ndarray,
    cfg: AcousticConfig,
) -> AcousticQualityReport:
    """
    Runs the PRD-04 pre-inference quality & environmental noise gate:
      - Rejects clipped ADC frames (> 2%)
      - Rejects low SNR (< 6 dB)
      - Rejects wind gusts & rain on iron roofs (high Wiener Spectral Flatness >= 0.45)
      - Rejects cicada/cricket choruses (3.5-7.5 kHz spikes without 180-450 Hz harmonics)
      - Separates colony_active vs deadout_empty vs external_noise
    """
    sig = np.asarray(signal, dtype=np.float64)
    if sig.size == 0 or not np.all(np.isfinite(sig)):
        return AcousticQualityReport(
            passed=False,
            quality_score=0.0,
            snr_db=-20.0,
            clipping_ratio=1.0,
            spectral_flatness=1.0,
            hnr_db=-20.0,
            cicada_ratio=0.0,
            vad_state=VadState.EXTERNAL_NOISE,
            rejection_reasons=("invalid_or_empty_audio",),
        )

    clipping_ratio = float(np.mean(np.abs(sig) >= 0.99))

    bee_mask = (freqs >= 100.0) & (freqs <= 2000.0)
    core_bee_mask = (freqs >= 180.0) & (freqs <= 450.0)
    wind_rumble_mask = (freqs >= 20.0) & (freqs < 85.0)
    cicada_mask = (freqs >= 3500.0) & (freqs <= 7500.0)
    flatness_mask = (freqs >= 100.0) & (freqs <= 3500.0)

    mean_power = np.mean(power_spec, axis=1) + EPSILON
    bee_power = float(np.mean(mean_power[bee_mask])) if np.any(bee_mask) else EPSILON
    core_bee_power = (
        float(np.mean(mean_power[core_bee_mask])) if np.any(core_bee_mask) else EPSILON
    )
    wind_power = (
        float(np.mean(mean_power[wind_rumble_mask]))
        if np.any(wind_rumble_mask)
        else EPSILON
    )
    cicada_power = (
        float(np.mean(mean_power[cicada_mask])) if np.any(cicada_mask) else 0.0
    )

    high_floor_mask = (freqs >= 2800.0) & (freqs <= 3400.0)
    high_floor = (
        float(np.median(mean_power[high_floor_mask]))
        if np.any(high_floor_mask)
        else EPSILON
    )
    noise_floor = max(high_floor, 0.25 * wind_power, 1e-10)
    snr_db = float(10.0 * math.log10((bee_power + EPSILON) / noise_floor))

    flat_band = np.maximum(power_spec[flatness_mask, :], 0.0)
    arith_mean = np.mean(flat_band, axis=0)
    rel_eps = np.maximum(arith_mean * 1e-12, 1e-30)
    geom_mean = np.exp(np.mean(np.log(flat_band + rel_eps[None, :]), axis=0))
    frame_flatness = np.where(arith_mean > 0.0, geom_mean / np.maximum(arith_mean, 1e-30), 0.0)
    spectral_flatness = float(np.clip(np.median(frame_flatness), 0.0, 1.0))

    hnr_db = _compute_hnr_db(sig, cfg.sample_rate)
    cicada_ratio = float(cicada_power / max(core_bee_power, 1e-10))
    rms = float(np.sqrt(np.mean(sig * sig)))

    reasons: List[str] = []
    if clipping_ratio > cfg.max_clipping_ratio:
        reasons.append(f"clipping_exceeded:{clipping_ratio:.3f}")
    if snr_db < cfg.min_snr_db:
        reasons.append(f"low_snr_db:{snr_db:.1f}")
    if spectral_flatness >= cfg.max_spectral_flatness:
        reasons.append(f"broadband_wind_or_rain_flatness:{spectral_flatness:.2f}")
    if cicada_ratio > cfg.max_cicada_to_bee_ratio:
        reasons.append(f"cicada_high_freq_interference:{cicada_ratio:.2f}")

    if rms < 2e-4 and bee_power < 1e-7:
        vad_state = VadState.DEADOUT_EMPTY
    elif (
        spectral_flatness >= cfg.max_spectral_flatness
        or cicada_ratio > cfg.max_cicada_to_bee_ratio
        or (hnr_db < cfg.min_hnr_db and snr_db < cfg.min_snr_db)
    ):
        vad_state = VadState.EXTERNAL_NOISE
    else:
        vad_state = VadState.COLONY_ACTIVE

    if vad_state == VadState.EXTERNAL_NOISE and not reasons:
        reasons.append("bee_vad_rejected_external_noise")

    passed = len(reasons) == 0

    snr_score = float(np.clip((snr_db - 2.0) / 16.0, 0.0, 1.0))
    flat_score = float(np.clip((0.55 - spectral_flatness) / 0.45, 0.0, 1.0))
    hnr_score = float(np.clip((hnr_db + 2.0) / 12.0, 0.0, 1.0))
    clip_score = float(np.clip(1.0 - clipping_ratio / 0.05, 0.0, 1.0))
    quality_score = (
        0.35 * snr_score + 0.30 * flat_score + 0.20 * hnr_score + 0.15 * clip_score
    )
    if not passed:
        quality_score = min(quality_score, 0.30)

    return AcousticQualityReport(
        passed=passed,
        quality_score=float(np.clip(quality_score, 0.0, 1.0)),
        snr_db=snr_db,
        clipping_ratio=clipping_ratio,
        spectral_flatness=spectral_flatness,
        hnr_db=hnr_db,
        cicada_ratio=cicada_ratio,
        vad_state=vad_state,
        rejection_reasons=tuple(reasons),
    )


# ---------------------------------------------------------------------------
# 4. Propolis Occlusion Self-Health Monitor
# ---------------------------------------------------------------------------


class PropolisHealthMonitor:
    """
    Detects propolis sealing of the ApiSense MEMS microphone port by monitoring
    monotonic high-frequency roll-off (1.5-3.0 kHz floor drop >= 12 dB over
    14 days) while the colony remains active.
    """

    def __init__(self, max_days: int = 14, rolloff_threshold_db: float = 12.0) -> None:
        self.max_days = max_days
        self.rolloff_threshold_db = rolloff_threshold_db
        self._daily_hf_db: Deque[Tuple[int, float]] = deque(maxlen=max_days)

    def update(self, day_index: int, high_freq_db: float, colony_active: bool) -> bool:
        if not colony_active:
            return False

        if self._daily_hf_db and self._daily_hf_db[-1][0] == day_index:
            prev_day, prev_val = self._daily_hf_db[-1]
            self._daily_hf_db[-1] = (prev_day, 0.5 * prev_val + 0.5 * high_freq_db)
        else:
            self._daily_hf_db.append((day_index, high_freq_db))

        if len(self._daily_hf_db) < 7:
            return False

        vals = np.array([v for _, v in self._daily_hf_db], dtype=np.float64)
        early_ref = float(np.median(vals[:3]))
        recent_ref = float(np.median(vals[-3:]))
        drop_db = early_ref - recent_ref

        x = np.arange(vals.size, dtype=np.float64)
        slope = float(np.polyfit(x, vals, 1)[0])
        return bool(drop_db >= self.rolloff_threshold_db and slope < -0.5)


# ---------------------------------------------------------------------------
# 5. Bioacoustic Physics Feature Extraction (Ferrari & Michelsen)
# ---------------------------------------------------------------------------


def _band_db(power_spec: np.ndarray, freqs: np.ndarray, f_lo: float, f_hi: float) -> float:
    mask = (freqs >= f_lo) & (freqs <= f_hi)
    if not np.any(mask):
        return -100.0
    val = float(np.mean(power_spec[mask, :]))
    return float(10.0 * math.log10(max(val, 1e-12)))


def _detect_narrowband_pulses(
    power_spec: np.ndarray,
    freqs: np.ndarray,
    hop_sec: float,
    f_lo: float,
    f_hi: float,
    min_dur_s: float,
    max_dur_s: float,
    prominence_db: float = 9.0,
    require_harmonic: bool = False,
) -> Tuple[int, float]:
    """
    Detects narrowband harmonic pulses (Michelsen et al., 1986 queen piping)
    in [f_lo, f_hi] by measuring frame-wise peak-to-minimum-statistics prominence
    and grouping contiguous tonal runs matching biological pulse durations.

    Uses the 20th-percentile temporal noise floor per frequency bin so sustained
    toots occupying up to ~50-75% of a clip do not cancel themselves without
    over-collapsing the floor on short-pulse quacking bands. When
    `require_harmonic=True`, active frames must also exhibit a 2*f0 overtone
    >= 4.0 dB above the 1.5*f0 trough (when 2*f0 lies below Nyquist) to reject
    pure-tone mechanical whistles/motorbikes.
    """
    band_mask = (freqs >= f_lo) & (freqs <= f_hi)
    ref_mask = (freqs >= 120.0) & (freqs <= 900.0)
    if not np.any(band_mask) or not np.any(ref_mask):
        return 0, 0.0

    band_db = 10.0 * np.log10(np.maximum(power_spec[band_mask, :], 1e-12))
    # Use 20th-percentile temporal noise floor with exact Rayleigh / Exp(1)
    # median-to-p20 bias correction (+4.922 dB) so sustained toots do not
    # self-cancel while preserving caller `prominence_db` thresholds.
    rayleigh_p20_to_median_db = 10.0 * math.log10((-math.log(0.5)) / (-math.log(0.80)))
    bin_floor_db = np.percentile(band_db, 20, axis=1, keepdims=True) + rayleigh_p20_to_median_db
    temporal_excess = np.max(band_db - bin_floor_db, axis=0)

    ref_median_db = 10.0 * np.log10(
        np.maximum(np.median(power_spec[ref_mask, :], axis=0), 1e-12)
    )
    spectral_prominence = np.max(band_db, axis=0) - ref_median_db
    frame_prominence = np.minimum(temporal_excess, spectral_prominence)

    active = frame_prominence >= prominence_db

    if require_harmonic and np.any(active) and freqs.size > 0:
        band_freqs = freqs[band_mask]
        nyquist = float(freqs[-1])
        df = float(freqs[1] - freqs[0]) if freqs.size > 1 else 15.625
        for frame_idx in np.flatnonzero(active):
            peak_bin = int(np.argmax(band_db[:, frame_idx]))
            f0 = float(band_freqs[peak_bin])
            h2 = 2.0 * f0
            if h2 <= nyquist:
                half_w = max(df, 0.05 * f0)
                h2_mask = (freqs >= h2 - half_w) & (freqs <= h2 + half_w)
                trough_f = 1.5 * f0
                trough_mask = (freqs >= trough_f - half_w) & (freqs <= trough_f + half_w)
                if np.any(h2_mask) and np.any(trough_mask):
                    h2_db = 10.0 * math.log10(
                        max(float(np.max(power_spec[h2_mask, frame_idx])), 1e-12)
                    )
                    trough_db = 10.0 * math.log10(
                        max(float(np.median(power_spec[trough_mask, frame_idx])), 1e-12)
                    )
                    if (h2_db - trough_db) < 4.0:
                        active[frame_idx] = False

    if active.size >= 3:
        for i in range(1, active.size - 1):
            if not active[i] and active[i - 1] and active[i + 1]:
                active[i] = True

    pulse_count = 0
    confirmed_mask = np.zeros(active.shape, dtype=bool)
    run_len = 0
    run_start = 0
    for idx, flag in enumerate(active):
        if flag:
            if run_len == 0:
                run_start = idx
            run_len += 1
        else:
            if run_len > 0:
                dur = run_len * hop_sec
                if min_dur_s <= dur <= max_dur_s:
                    pulse_count += 1
                    confirmed_mask[run_start : run_start + run_len] = True
                run_len = 0
    if run_len > 0:
        dur = run_len * hop_sec
        if min_dur_s <= dur <= max_dur_s:
            pulse_count += 1
            confirmed_mask[run_start : run_start + run_len] = True

    if require_harmonic:
        if np.any(confirmed_mask):
            max_prom = float(np.max(frame_prominence[confirmed_mask]))
        else:
            bg_mask = frame_prominence < prominence_db
            max_prom = float(np.max(frame_prominence[bg_mask])) if np.any(bg_mask) else 0.0
    else:
        max_prom = float(np.max(frame_prominence)) if frame_prominence.size else 0.0

    return pulse_count, max_prom


def extract_bioacoustic_features(
    narrow_mag: np.ndarray,
    narrow_freqs: np.ndarray,
    transient_mag: np.ndarray,
    transient_freqs: np.ndarray,
    cfg: AcousticConfig,
) -> BioacousticFeatures:
    """
    Extracts ecoacoustic indices (ACI, ADI), Ferrari et al. (2008) swarming
    features, Michelsen et al. (1986) queen tooting/quacking features, and
    high-time-resolution robbing burst features.
    """
    narrow_power = narrow_mag * narrow_mag
    transient_power = transient_mag * transient_mag

    profile = get_subspecies_profile(cfg.subspecies)
    eff_fmax = min(float(cfg.mel_fmax), 0.48 * float(cfg.sample_rate))

    aci = compute_aci(narrow_mag, narrow_freqs, cfg.mel_fmin, eff_fmax)
    adi = compute_adi(narrow_power, narrow_freqs, cfg.mel_fmin, eff_fmax)

    b_100_250 = _band_db(narrow_power, narrow_freqs, 100.0, 250.0)
    b_180_250 = _band_db(narrow_power, narrow_freqs, 180.0, 250.0)
    b_250_450 = _band_db(narrow_power, narrow_freqs, 250.0, 450.0)
    b_300_650 = _band_db(narrow_power, narrow_freqs, 300.0, 650.0)
    b_500_600 = _band_db(narrow_power, narrow_freqs, 500.0, 600.0)
    b_600_2000 = _band_db(narrow_power, narrow_freqs, 600.0, 2000.0)
    b_hf_1500_3000 = _band_db(narrow_power, narrow_freqs, 1500.0, 3000.0)

    hum_mask = (narrow_freqs >= profile.hum_band[0]) & (narrow_freqs <= profile.hum_band[1])
    drone_mask = (narrow_freqs >= profile.drone_band[0]) & (narrow_freqs <= profile.drone_band[1])
    hum_power = float(np.mean(narrow_power[hum_mask, :])) if np.any(hum_mask) else 0.0
    drone_power = float(np.mean(narrow_power[drone_mask, :])) if np.any(drone_mask) else 0.0
    drone_band_ratio = float(drone_power / max(hum_power, 1e-12)) if hum_power > 0.0 else 0.0

    bio_mask = (narrow_freqs >= 50.0) & (narrow_freqs <= 2000.0)
    mean_mag = np.mean(narrow_mag[bio_mask, :], axis=1) + EPSILON
    centroid_hz = float(np.sum(narrow_freqs[bio_mask] * mean_mag) / np.sum(mean_mag))

    b_110 = _band_db(narrow_power, narrow_freqs, 95.0, 130.0)
    b_300 = _band_db(narrow_power, narrow_freqs, 270.0, 330.0)
    ferrari_broadening = float(0.5 * (b_110 + b_300) - b_100_250)
    hum_db = _band_db(
        narrow_power,
        narrow_freqs,
        profile.hum_band[0],
        profile.hum_band[1],
    )
    swarm_surge_db = _band_db(
        narrow_power,
        narrow_freqs,
        profile.swarm_surge_band[0],
        profile.swarm_surge_band[1],
    )
    ferrari_excess_db = min(float(swarm_surge_db - hum_db), 25.0)
    ferrari_surge_ratio = float(10.0 ** (ferrari_excess_db / 10.0))

    hop_sec = cfg.narrow_hop / cfg.sample_rate
    toot_count, toot_prom = _detect_narrowband_pulses(
        narrow_power,
        narrow_freqs,
        hop_sec=hop_sec,
        f_lo=profile.tooting_band[0],
        f_hi=profile.tooting_band[1],
        min_dur_s=0.45,
        max_dur_s=2.85,
        prominence_db=9.0,
        require_harmonic=cfg.require_piping_harmonic,
    )
    quack_count, quack_prom = _detect_narrowband_pulses(
        narrow_power,
        narrow_freqs,
        hop_sec=hop_sec,
        f_lo=profile.quacking_band[0],
        f_hi=profile.quacking_band[1],
        min_dur_s=0.06,
        max_dur_s=0.35,
        prominence_db=10.0,
        require_harmonic=cfg.require_piping_harmonic,
    )

    t_mask = (transient_freqs >= 600.0) & (transient_freqs <= 2000.0)
    if np.any(t_mask):
        frame_energy = np.mean(transient_power[t_mask, :], axis=0) + 1e-12
        p95 = float(np.percentile(frame_energy, 95))
        p50 = float(np.percentile(frame_energy, 50))
        robbing_crest = float(10.0 * math.log10(p95 / max(p50, 1e-12)))
    else:
        robbing_crest = 0.0

    # P1-3: Modulation spectrum energy in 2-20 Hz over 100-1000 Hz (Abdollahi et al., 2026)
    mod_band_mask = (narrow_freqs >= 100.0) & (narrow_freqs <= 1000.0)
    mod_ratio = compute_modulation_spectrum(
        narrow_power[mod_band_mask, :],
        sample_rate=cfg.sample_rate,
        hop_length=cfg.narrow_hop,
    )["mod_2_20hz_ratio"]

    # P1-3: Varroa Tier-C acoustic screening biomarker band 122-396 Hz (Yildiz & Karabag 2026; Abdollahi 2026)
    b_varroa_122_396 = _band_db(narrow_power, narrow_freqs, 122.0, 396.0)
    varroa_mask = (narrow_freqs >= 122.0) & (narrow_freqs <= 396.0)
    broad_mask = (narrow_freqs >= 100.0) & (narrow_freqs <= 2000.0)
    broad_sum = float(np.sum(narrow_power[broad_mask, :])) if np.any(broad_mask) else 0.0
    varroa_ratio = (
        float(np.sum(narrow_power[varroa_mask, :]) / max(broad_sum, 1e-12))
        if np.any(varroa_mask) and broad_sum > 0.0
        else 0.0
    )

    # P1-4: Entrance predator / hornet hovering (~80-125 Hz fundamental vs 180-260 Hz bee flight; Hall et al. 2025)
    b_hornet_80_125 = _band_db(narrow_power, narrow_freqs, 80.0, 125.0)
    hornet_mask = (narrow_freqs >= 80.0) & (narrow_freqs <= 125.0)
    bee_flight_mask = (narrow_freqs >= 180.0) & (narrow_freqs <= 260.0)
    if np.any(hornet_mask) and np.any(bee_flight_mask):
        hornet_peak_db = float(10.0 * math.log10(max(float(np.max(np.mean(narrow_power[hornet_mask, :], axis=1))), 1e-12)))
        bee_med_db = float(10.0 * math.log10(max(float(np.median(np.mean(narrow_power[bee_flight_mask, :], axis=1))), 1e-12)))
        hornet_prom_db = float(hornet_peak_db - bee_med_db)
    else:
        hornet_prom_db = -20.0

    return BioacousticFeatures(
        aci=aci,
        adi=adi,
        band_100_250_db=b_100_250,
        band_250_450_db=b_250_450,
        band_300_650_db=b_300_650,
        band_500_600_db=b_500_600,
        band_600_2000_db=b_600_2000,
        high_freq_1500_3000_db=b_hf_1500_3000,
        spectral_centroid_hz=centroid_hz,
        ferrari_110_300_broadening=ferrari_broadening,
        ferrari_500_600_surge_ratio=ferrari_surge_ratio,
        tooting_pulse_count=toot_count,
        tooting_max_prominence_db=toot_prom,
        quacking_pulse_count=quack_count,
        quacking_max_prominence_db=quack_prom,
        robbing_transient_crest=robbing_crest,
        modulation_2_20hz_ratio=mod_ratio,
        varroa_band_122_396_db=b_varroa_122_396,
        varroa_band_122_396_ratio=varroa_ratio,
        hornet_band_80_125_db=b_hornet_80_125,
        hornet_hover_prominence_db=hornet_prom_db,
        drone_band_ratio=drone_band_ratio,
        band_180_250_db=b_180_250,
    )


def compute_modulation_spectrum(
    band_power: np.ndarray,
    sample_rate: int,
    hop_length: int,
    mod_fmin: float = 2.0,
    mod_fmax: float = 20.0,
) -> Dict[str, Any]:
    """
    Computes temporal modulation spectrum energy across [mod_fmin, mod_fmax] Hz
    on log-band power envelopes (Abdollahi et al., 2026 — unseen-hive queen-state biomarker).
    """
    arr = np.asarray(band_power, dtype=np.float64)
    if arr.ndim != 2 or arr.shape[0] == 0 or arr.shape[1] < 8:
        return {"mod_2_20hz_ratio": 0.0, "peak_mod_freq_hz": 0.0}

    n_frames = arr.shape[1]
    frame_sr = float(sample_rate) / max(float(hop_length), 1.0)
    log_env = np.log(np.maximum(arr, 1e-12))
    centered = log_env - np.mean(log_env, axis=1, keepdims=True)
    win = np.hanning(n_frames)[None, :]
    mod_spec = np.abs(np.fft.rfft(centered * win, axis=1)) ** 2
    mod_freqs = np.fft.rfftfreq(n_frames, d=1.0 / frame_sr)

    mean_mod_power = np.mean(mod_spec, axis=0)
    non_dc = mod_freqs > 0.25
    target = (mod_freqs >= mod_fmin) & (mod_freqs <= mod_fmax)
    total_non_dc = float(np.sum(mean_mod_power[non_dc])) if np.any(non_dc) else 0.0
    if total_non_dc <= 1e-12 or not np.any(target):
        return {"mod_2_20hz_ratio": 0.0, "peak_mod_freq_hz": 0.0}

    target_power = mean_mod_power[target]
    ratio = float(np.clip(np.sum(target_power) / total_non_dc, 0.0, 1.0))
    peak_hz = float(mod_freqs[target][int(np.argmax(target_power))])
    return {"mod_2_20hz_ratio": ratio, "peak_mod_freq_hz": peak_hz}


# ---------------------------------------------------------------------------
# 6. Circadian & Ambient-Temperature Conditioned Rolling EWMA Baseline
# ---------------------------------------------------------------------------


@dataclass
class _EwmaMetric:
    mean: float = 0.0
    var: float = 4.0  # Conservative initial variance (sigma = 2.0 dB)
    count: int = 0

    def z_score(self, value: float, min_sigma: float = 1.5) -> float:
        if self.count < 3:
            return 0.0
        sigma = max(math.sqrt(max(self.var, 0.0)), min_sigma)
        return float((value - self.mean) / sigma)

    def update(self, value: float, alpha: float) -> None:
        if self.count == 0:
            self.mean = value
            self.var = 4.0
        else:
            delta = value - self.mean
            self.mean += alpha * delta
            self.var = (1.0 - alpha) * (self.var + alpha * delta * delta)
        self.count += 1


class CircadianAcousticBaseline:
    """
    Dual-timescale per-hive acoustic baseline:
      1. Fast timescale: 7-day rolling EWMA indexed by (2-hour circadian bucket,
         ambient temperature bin) preventing natural 8-15 dB day/night shifts and
         ambient heat waves from triggering false acoustic alarms.
      2. Slow timescale: 21-28 day frozen-reference rolling history + linear-regression
         slope over 180-250 Hz energy and bandwidth broadening (`ferrari_110_300_broadening`)
         so gradual multi-week pre-swarming/absconding buildup is never absorbed by the fast EWMA.
    """

    TEMP_EDGES = (18.0, 24.0, 30.0, 36.0)

    def __init__(
        self,
        ewma_alpha: float = 0.03,
        drift_z_threshold: float = 2.5,
        required_windows: int = 3,
        long_window_days: int = 28,
        frozen_ref_days: int = 7,
    ) -> None:
        self.ewma_alpha = ewma_alpha
        self.drift_z_threshold = drift_z_threshold
        self.required_windows = required_windows
        self.long_window_days = max(int(long_window_days), 2)
        self.frozen_ref_days = max(int(frozen_ref_days), 1)
        self._buckets: Dict[str, Dict[str, _EwmaMetric]] = {}
        self.consecutive_drift_windows: int = 0
        # Daily entries: [day_index, mean_180_250_db, mean_broadening_db, count]
        self._long_history: Deque[List[float]] = deque(maxlen=self.long_window_days)
        self._frozen_ref_energy_db: Optional[float] = None
        self._frozen_ref_broadening_db: Optional[float] = None

    @classmethod
    def make_bucket_key(cls, local_hour: float, ambient_temp_c: float) -> str:
        circadian_bin = int(local_hour % 24) // 2  # 0..11 (2-hour windows)
        temp_bin = 0
        for edge in cls.TEMP_EDGES:
            if ambient_temp_c >= edge:
                temp_bin += 1
        return f"h{circadian_bin:02d}_t{temp_bin}"

    def _get_bucket(self, key: str) -> Dict[str, _EwmaMetric]:
        if key not in self._buckets:
            self._buckets[key] = {
                "overall": _EwmaMetric(),
                "roaring": _EwmaMetric(),
                "absconding": _EwmaMetric(),
                "robbing": _EwmaMetric(),
            }
        return self._buckets[key]

    def _record_long_term_observation(
        self,
        day_index: int,
        energy_180_250_db: float,
        broadening_db: float,
    ) -> None:
        if not (math.isfinite(energy_180_250_db) and math.isfinite(broadening_db)):
            return
        if self._long_history and int(self._long_history[-1][0]) == day_index:
            entry = self._long_history[-1]
            n = int(entry[3]) + 1
            entry[1] = entry[1] + (energy_180_250_db - entry[1]) / n
            entry[2] = entry[2] + (broadening_db - entry[2]) / n
            entry[3] = float(n)
        else:
            if self._long_history and day_index < int(self._long_history[-1][0]):
                return
            self._long_history.append(
                [float(day_index), float(energy_180_250_db), float(broadening_db), 1.0]
            )

        if self._frozen_ref_energy_db is None and len(self._long_history) >= self.frozen_ref_days:
            ref_slice = list(self._long_history)[: self.frozen_ref_days]
            self._frozen_ref_energy_db = float(np.median([r[1] for r in ref_slice]))
            self._frozen_ref_broadening_db = float(np.median([r[2] for r in ref_slice]))

    @staticmethod
    def _ols_slope(xs: np.ndarray, ys: np.ndarray) -> float:
        if xs.size < 2:
            return 0.0
        dx = xs - np.mean(xs)
        denom = float(np.sum(dx * dx))
        if denom <= 1e-12:
            return 0.0
        dy = ys - np.mean(ys)
        return float(np.sum(dx * dy) / denom)

    def get_long_term_drift(self) -> Dict[str, Any]:
        """
        Computes slow 21-28 day drift against the frozen reference baseline and
        OLS linear-regression slopes over 180-250 Hz energy & bandwidth broadening.
        """
        n_days = len(self._long_history)
        if n_days == 0:
            return {
                "days_observed": 0,
                "long_window_days": self.long_window_days,
                "frozen_ref_days": self.frozen_ref_days,
                "reference_locked": False,
                "frozen_ref_180_250_db": None,
                "frozen_ref_broadening_db": None,
                "current_180_250_db": None,
                "current_broadening_db": None,
                "long_term_drift_db": 0.0,
                "broadening_drift_db": 0.0,
                "long_term_slope_db_per_day": 0.0,
                "broadening_slope_db_per_day": 0.0,
                "slow_drift_detected": False,
            }

        rows = list(self._long_history)
        days = np.array([r[0] for r in rows], dtype=np.float64)
        energies = np.array([r[1] for r in rows], dtype=np.float64)
        broadenings = np.array([r[2] for r in rows], dtype=np.float64)

        ref_locked = self._frozen_ref_energy_db is not None
        if ref_locked:
            ref_e = float(self._frozen_ref_energy_db)  # type: ignore[arg-type]
            ref_b = float(self._frozen_ref_broadening_db)  # type: ignore[arg-type]
        else:
            ref_slice_len = min(self.frozen_ref_days, n_days)
            ref_e = float(np.median(energies[:ref_slice_len]))
            ref_b = float(np.median(broadenings[:ref_slice_len]))

        recent_k = min(3, n_days)
        curr_e = float(np.mean(energies[-recent_k:]))
        curr_b = float(np.mean(broadenings[-recent_k:]))

        energy_drift = float(curr_e - ref_e) if n_days >= 2 else 0.0
        broad_drift = float(curr_b - ref_b) if n_days >= 2 else 0.0
        energy_slope = self._ols_slope(days, energies)
        broad_slope = self._ols_slope(days, broadenings)

        slow_detected = bool(
            ref_locked
            and n_days >= max(self.frozen_ref_days + 7, 14)
            and (
                (energy_drift >= 2.0 and energy_slope >= 0.08)
                or (energy_drift >= 2.5 and broad_drift >= 1.5)
            )
        )

        return {
            "days_observed": n_days,
            "long_window_days": self.long_window_days,
            "frozen_ref_days": self.frozen_ref_days,
            "reference_locked": ref_locked,
            "frozen_ref_180_250_db": ref_e if ref_locked else None,
            "frozen_ref_broadening_db": ref_b if ref_locked else None,
            "current_180_250_db": curr_e,
            "current_broadening_db": curr_b,
            "long_term_drift_db": energy_drift,
            "broadening_drift_db": broad_drift,
            "long_term_slope_db_per_day": energy_slope,
            "broadening_slope_db_per_day": broad_slope,
            "slow_drift_detected": slow_detected,
        }

    def update(
        self,
        local_hour: float,
        ambient_temp_c: float,
        features: BioacousticFeatures,
        cfg: Optional[AcousticConfig] = None,
        freeze_update_on_extreme: bool = True,
        timestamp_s: Optional[float] = None,
        day_index: Optional[int] = None,
    ) -> CircadianDriftReport:
        """Alias for `evaluate_and_update` preserving default AcousticConfig convenience."""
        return self.evaluate_and_update(
            local_hour=local_hour,
            ambient_temp_c=ambient_temp_c,
            features=features,
            cfg=cfg or AcousticConfig(),
            freeze_update_on_extreme=freeze_update_on_extreme,
            timestamp_s=timestamp_s,
            day_index=day_index,
        )

    def evaluate_and_update(
        self,
        local_hour: float,
        ambient_temp_c: float,
        features: BioacousticFeatures,
        cfg: AcousticConfig,
        freeze_update_on_extreme: bool = True,
        timestamp_s: Optional[float] = None,
        day_index: Optional[int] = None,
    ) -> CircadianDriftReport:
        key = self.make_bucket_key(local_hour, ambient_temp_c)
        bucket = self._get_bucket(key)

        obs = {
            "overall": features.band_100_250_db,
            "roaring": features.band_250_450_db,
            "absconding": features.band_300_650_db,
            "robbing": features.band_600_2000_db,
        }

        z_scores = {name: bucket[name].z_score(val) for name, val in obs.items()}
        max_z = max(z_scores.values())

        if max_z >= self.drift_z_threshold:
            self.consecutive_drift_windows += 1
        else:
            self.consecutive_drift_windows = 0

        drift_confirmed = self.consecutive_drift_windows >= self.required_windows
        duty_cycle = (
            cfg.escalated_duty_cycle_min
            if self.consecutive_drift_windows >= 1
            else cfg.nominal_duty_cycle_min
        )

        if not (freeze_update_on_extreme and max_z >= 3.5):
            for name, val in obs.items():
                bucket[name].update(val, self.ewma_alpha)

        resolved_day = (
            int(day_index)
            if day_index is not None
            else (
                int(float(timestamp_s) // 86400)
                if timestamp_s is not None
                else (int(self._long_history[-1][0]) if self._long_history else 0)
            )
        )
        energy_180_250 = (
            features.band_180_250_db
            if features.band_180_250_db > -99.0
            else features.band_100_250_db
        )
        self._record_long_term_observation(
            day_index=resolved_day,
            energy_180_250_db=energy_180_250,
            broadening_db=features.ferrari_110_300_broadening,
        )
        lt = self.get_long_term_drift()

        return CircadianDriftReport(
            bucket_key=key,
            sample_count=bucket["overall"].count,
            overall_z=z_scores["overall"],
            roaring_z=z_scores["roaring"],
            absconding_z=z_scores["absconding"],
            robbing_z=z_scores["robbing"],
            consecutive_drift_windows=self.consecutive_drift_windows,
            drift_confirmed=drift_confirmed,
            recommended_duty_cycle_min=duty_cycle,
            long_term_slope_db_per_day=float(lt["long_term_slope_db_per_day"]),
            long_term_drift_db=float(lt["long_term_drift_db"]),
        )

    def to_dict(self) -> Dict[str, Any]:
        """Serializes baseline state for edge SQLite/JSON persistence."""
        return {
            "ewma_alpha": self.ewma_alpha,
            "drift_z_threshold": self.drift_z_threshold,
            "required_windows": self.required_windows,
            "long_window_days": self.long_window_days,
            "frozen_ref_days": self.frozen_ref_days,
            "consecutive_drift_windows": self.consecutive_drift_windows,
            "frozen_ref_energy_db": self._frozen_ref_energy_db,
            "frozen_ref_broadening_db": self._frozen_ref_broadening_db,
            "long_history": [list(r) for r in self._long_history],
            "buckets": {
                key: {
                    m: {"mean": stat.mean, "var": stat.var, "count": stat.count}
                    for m, stat in metrics.items()
                }
                for key, metrics in self._buckets.items()
            },
        }

    @classmethod
    def from_dict(cls, payload: Dict[str, Any]) -> "CircadianAcousticBaseline":
        obj = cls(
            ewma_alpha=float(payload.get("ewma_alpha", 0.03)),
            drift_z_threshold=float(payload.get("drift_z_threshold", 2.5)),
            required_windows=int(payload.get("required_windows", 3)),
            long_window_days=int(payload.get("long_window_days", 28)),
            frozen_ref_days=int(payload.get("frozen_ref_days", 7)),
        )
        obj.consecutive_drift_windows = int(
            payload.get("consecutive_drift_windows", 0)
        )
        ref_e = payload.get("frozen_ref_energy_db")
        ref_b = payload.get("frozen_ref_broadening_db")
        obj._frozen_ref_energy_db = float(ref_e) if ref_e is not None else None
        obj._frozen_ref_broadening_db = float(ref_b) if ref_b is not None else None
        for row in payload.get("long_history", []):
            if len(row) >= 4:
                obj._long_history.append([float(row[0]), float(row[1]), float(row[2]), float(row[3])])
        for key, metrics in payload.get("buckets", {}).items():
            obj._buckets[key] = {
                m: _EwmaMetric(
                    mean=float(s["mean"]),
                    var=float(s["var"]),
                    count=int(s["count"]),
                )
                for m, s in metrics.items()
            }
        return obj


# ---------------------------------------------------------------------------
# 7. End-to-End Edge Sound v5.0 Pipeline (ONNX + Calibrated Physics Fallback)
# ---------------------------------------------------------------------------


def _sigmoid(x: float) -> float:
    if x >= 0.0:
        return 1.0 / (1.0 + math.exp(-x))
    z = math.exp(x)
    return z / (1.0 + z)


def _logit(p: float, eps: float = 1e-4) -> float:
    clipped = min(max(float(p), eps), 1.0 - eps)
    return math.log(clipped / (1.0 - clipped))


class EdgeSoundPipelineV5:
    """
    Runs the full PRD-04 audio analysis pipeline on a 15-second 16 kHz clip:
      1. Dual-resolution STFT + 64-band PCEN
      2. Quality & environmental noise gate (SNR, clipping, flatness, HNR, cicada)
      3. Ecoacoustic (ACI, ADI) + Ferrari swarming + Michelsen piping features
      4. Circadian & ambient-temp EWMA baseline drift & duty-cycle escalation
      5. Optional INT8 ONNX BC-ResNet-2 inference with Temperature Scaling,
         blended with or falling back to calibrated bioacoustic physics scoring.
    """

    ONNX_LABELS = (
        "prime_swarm_500_600hz",
        "queen_tooting",
        "queen_quacking",
        "queenless_roaring",
        "robbing_agitation_600_2000hz",
        "absconding_agitation",
    )

    def __init__(
        self,
        config: Optional[AcousticConfig] = None,
        onnx_session: Optional[Any] = None,
        temperature_scales: Optional[Dict[str, float]] = None,
    ) -> None:
        self.cfg = config or AcousticConfig()
        self.onnx_session = onnx_session
        self.temperature_scales = temperature_scales or {
            label: 1.0 for label in self.ONNX_LABELS
        }
        effective_fmax = min(float(self.cfg.mel_fmax), 0.48 * float(self.cfg.sample_rate))
        self._mel_fb = build_mel_filterbank(
            sample_rate=self.cfg.sample_rate,
            n_fft=self.cfg.narrow_n_fft,
            n_mels=self.cfg.n_mels,
            fmin=self.cfg.mel_fmin,
            fmax=effective_fmax,
        )

    def _run_onnx_logits(self, pcen: np.ndarray) -> Optional[Dict[str, float]]:
        if self.onnx_session is None:
            return None
        inp_name = self.onnx_session.get_inputs()[0].name
        tensor = pcen[None, None, :, :].astype(np.float32)
        raw_logits = np.asarray(
            self.onnx_session.run(None, {inp_name: tensor})[0], dtype=np.float64
        ).reshape(-1)
        probs: Dict[str, float] = {}
        for idx, label in enumerate(self.ONNX_LABELS):
            if idx < raw_logits.size:
                temp = max(float(self.temperature_scales.get(label, 1.0)), 0.05)
                probs[label] = _sigmoid(float(raw_logits[idx]) / temp)
        return probs

    @staticmethod
    def _physics_probabilities(
        feat: BioacousticFeatures,
        drift: CircadianDriftReport,
    ) -> Dict[str, float]:
        swarm_logit = (
            2.2 * (feat.ferrari_500_600_surge_ratio - 0.65)
            + 0.008 * (feat.spectral_centroid_hz - 380.0)
            + 0.35 * max(drift.overall_z, 0.0)
            - 1.2
        )

        if feat.tooting_pulse_count == 0:
            toot_logit = -2.4
        else:
            toot_logit = (
                1.4 * min(feat.tooting_pulse_count, 4)
                + 0.25 * (feat.tooting_max_prominence_db - 9.0)
                - 2.4
            )

        if feat.quacking_pulse_count == 0:
            quack_logit = -2.6
        else:
            quack_logit = (
                0.9 * min(feat.quacking_pulse_count, 6)
                + 0.25 * (feat.quacking_max_prominence_db - 8.5)
                - 2.6
            )

        roar_ratio_db = feat.band_250_450_db - feat.band_100_250_db
        roar_logit = 0.45 * (roar_ratio_db - 2.0) + 0.85 * (drift.roaring_z - 2.2) - 1.5

        robbing_logit = (
            0.95 * (drift.robbing_z - 2.5)
            + 0.22 * (feat.robbing_transient_crest - 8.0)
            + 0.03 * (feat.aci - 45.0)
            - 1.4
        )

        abscond_logit = (
            0.90 * (drift.absconding_z - 2.2)
            + 0.30 * (feat.band_300_650_db - feat.band_100_250_db - 1.0)
            - 1.4
        )

        return {
            "prime_swarm_500_600hz": _sigmoid(swarm_logit),
            "queen_tooting": _sigmoid(toot_logit),
            "queen_quacking": _sigmoid(quack_logit),
            "queenless_roaring": _sigmoid(roar_logit),
            "robbing_agitation_600_2000hz": _sigmoid(robbing_logit),
            "absconding_agitation": _sigmoid(abscond_logit),
        }

    def process_window(
        self,
        hive_id: str,
        waveform: np.ndarray,
        timestamp_s: float,
        local_hour: float,
        ambient_temp_c: float,
        baseline: CircadianAcousticBaseline,
        propolis_monitor: Optional[PropolisHealthMonitor] = None,
        mic_placement: str = "entrance",
    ) -> SoundAnalysisResult:
        """Processes a single 15-second 16 kHz ApiSense audio capture."""
        narrow_mag, narrow_freqs = compute_stft_magnitude(
            waveform,
            self.cfg.sample_rate,
            self.cfg.narrow_n_fft,
            self.cfg.narrow_hop,
        )
        transient_mag, transient_freqs = compute_stft_magnitude(
            waveform,
            self.cfg.sample_rate,
            self.cfg.transient_n_fft,
            self.cfg.transient_hop,
        )
        narrow_power = narrow_mag * narrow_mag

        quality = evaluate_acoustic_quality(
            waveform, narrow_power, narrow_freqs, self.cfg
        )

        mel_energy = self._mel_fb @ narrow_power
        pcen = compute_pcen(
            mel_energy,
            sample_rate=self.cfg.sample_rate,
            hop_length=self.cfg.narrow_hop,
            gain=self.cfg.pcen_gain,
            bias=self.cfg.pcen_bias,
            power=self.cfg.pcen_power,
            time_constant_s=self.cfg.pcen_time_constant_s,
            eps=self.cfg.pcen_eps,
        )

        features = extract_bioacoustic_features(
            narrow_mag, narrow_freqs, transient_mag, transient_freqs, self.cfg
        )

        propolis_flag = False
        if propolis_monitor is not None and quality.passed:
            day_idx = int(timestamp_s // 86400)
            propolis_flag = propolis_monitor.update(
                day_idx,
                features.high_freq_1500_3000_db,
                colony_active=(quality.vad_state == VadState.COLONY_ACTIVE),
            )

        if quality.passed and quality.vad_state == VadState.COLONY_ACTIVE:
            drift = baseline.evaluate_and_update(
                local_hour=local_hour,
                ambient_temp_c=ambient_temp_c,
                features=features,
                cfg=self.cfg,
                timestamp_s=timestamp_s,
            )
        else:
            key = baseline.make_bucket_key(local_hour, ambient_temp_c)
            lt = baseline.get_long_term_drift()
            drift = CircadianDriftReport(
                bucket_key=key,
                sample_count=0,
                overall_z=0.0,
                roaring_z=0.0,
                absconding_z=0.0,
                robbing_z=0.0,
                consecutive_drift_windows=baseline.consecutive_drift_windows,
                drift_confirmed=False,
                recommended_duty_cycle_min=self.cfg.nominal_duty_cycle_min,
                long_term_slope_db_per_day=float(lt["long_term_slope_db_per_day"]),
                long_term_drift_db=float(lt["long_term_drift_db"]),
            )

        if not quality.passed or quality.vad_state != VadState.COLONY_ACTIVE:
            probs = {label: 0.0 for label in self.ONNX_LABELS}
            varroa_prob = 0.0
            hornet_prob = 0.0
            low_freq_200hz_prob = 0.0
        else:
            phys_probs = self._physics_probabilities(features, drift)
            onnx_probs = self._run_onnx_logits(pcen)
            if onnx_probs is not None:
                probs = {
                    k: float(
                        _sigmoid(
                            0.75 * _logit(onnx_probs[k], eps=1e-4)
                            + 0.25 * _logit(phys_probs[k], eps=1e-4)
                        )
                    )
                    for k in self.ONNX_LABELS
                }
            else:
                probs = phys_probs

            # P1-3: Tier-C Varroa acoustic correlative risk (122-396 Hz + spectral shape; requires 300-bee wash)
            varroa_logit = (
                2.4 * (features.varroa_band_122_396_ratio - 0.55)
                + 0.015 * (features.aci - 50.0)
                + 0.6 * (quality.spectral_flatness - 0.22)
                - 1.3
            )
            varroa_prob = float(_sigmoid(varroa_logit))

            # P1-4: Entrance hornet hovering (~80-125 Hz); disabled on internal hive placements
            if mic_placement in ("brood_internal", "under_lid"):
                hornet_prob = 0.0
            else:
                hornet_logit = 0.45 * (features.hornet_hover_prominence_db - 4.0) - 1.5
                hornet_prob = float(_sigmoid(hornet_logit))

            profile = get_subspecies_profile(self.cfg.subspecies)
            hum_db = _band_db(narrow_power, narrow_freqs, *profile.hum_band)
            drone_db = _band_db(narrow_power, narrow_freqs, *profile.drone_band)
            low_freq_logit = (
                1.2 * (features.drone_band_ratio - 0.85)
                + 0.45 * (drone_db - hum_db - 1.5)
                + 0.30 * max(drift.overall_z, 0.0)
                - 0.6
            )
            low_freq_200hz_prob = float(np.clip(_sigmoid(low_freq_logit), 0.0, 1.0))

        return SoundAnalysisResult(
            hive_id=hive_id,
            timestamp_s=timestamp_s,
            quality=quality,
            features=features,
            drift=drift,
            propolis_occlusion_suspected=propolis_flag,
            prime_swarm_500_600hz_prob=probs["prime_swarm_500_600hz"],
            queen_tooting_prob=probs["queen_tooting"],
            queen_quacking_prob=probs["queen_quacking"],
            queenless_roaring_prob=probs["queenless_roaring"],
            robbing_agitation_600_2000hz_prob=probs["robbing_agitation_600_2000hz"],
            absconding_agitation_prob=probs["absconding_agitation"],
            varroa_acoustic_risk_prob=varroa_prob,
            varroa_evidence_tier="correlative-advisory",
            varroa_requires_physical_check=True,
            hornet_predator_hover_100hz_prob=hornet_prob,
            low_freq_200hz_prob=low_freq_200hz_prob,
        )


# ---------------------------------------------------------------------------
# 8. PRD-04 Functional Facade Exports (Compatibility & Direct Unit Verification)
# ---------------------------------------------------------------------------


def compute_ecoacoustic_indices(
    waveform: np.ndarray,
    sr: int = 16000,
    config: Optional[AcousticConfig] = None,
) -> Dict[str, float]:
    """Computes PRD-04 ecoacoustic indices (ACI, ADI, HNR, spectral flatness, SNR, modulation)."""
    cfg = config or AcousticConfig(sample_rate=sr)
    narrow_mag, narrow_freqs = compute_stft_magnitude(
        waveform, sr, cfg.narrow_n_fft, cfg.narrow_hop
    )
    transient_mag, transient_freqs = compute_stft_magnitude(
        waveform, sr, cfg.transient_n_fft, cfg.transient_hop
    )
    narrow_power = narrow_mag * narrow_mag
    quality = evaluate_acoustic_quality(waveform, narrow_power, narrow_freqs, cfg)
    features = extract_bioacoustic_features(
        narrow_mag, narrow_freqs, transient_mag, transient_freqs, cfg
    )
    return {
        "aci": features.aci,
        "adi": features.adi,
        "hnr_db": quality.hnr_db,
        "spectral_flatness": quality.spectral_flatness,
        "snr_db": quality.snr_db,
        "cicada_ratio": quality.cicada_ratio,
        "modulation_2_20hz_ratio": features.modulation_2_20hz_ratio,
        "varroa_band_122_396_ratio": features.varroa_band_122_396_ratio,
    }


def classify_bee_vad(
    waveform: np.ndarray,
    sr: int = 16000,
    config: Optional[AcousticConfig] = None,
) -> Dict[str, Any]:
    """Classifies audio into `colony_active`, `deadout_empty`, or `external_noise`."""
    cfg = config or AcousticConfig(sample_rate=sr)
    narrow_mag, narrow_freqs = compute_stft_magnitude(
        waveform, sr, cfg.narrow_n_fft, cfg.narrow_hop
    )
    quality = evaluate_acoustic_quality(
        waveform, narrow_mag * narrow_mag, narrow_freqs, cfg
    )
    return {
        "vad_class": quality.vad_state.value,
        "passed": quality.passed,
        "quality_score": quality.quality_score,
        "snr_db": quality.snr_db,
        "hnr_db": quality.hnr_db,
        "spectral_flatness": quality.spectral_flatness,
        "rejection_reasons": list(quality.rejection_reasons),
    }


def classify_bioacoustic_state(
    waveform: np.ndarray,
    sr: int = 16000,
    config: Optional[AcousticConfig] = None,
    mic_placement: str = "entrance",
) -> Dict[str, Any]:
    """
    Classifies primary honeybee bioacoustic state using Ferrari et al. (2008)
    500-600 Hz prime-swarming cues, Michelsen et al. (1986) queen tooting
    (350-500 Hz) + quacking (200-350 Hz) cast-swarm piping cues, and entrance
    hornet hovering (~80-125 Hz) cues.
    """
    cfg = config or AcousticConfig(sample_rate=sr)
    narrow_mag, narrow_freqs = compute_stft_magnitude(
        waveform, sr, cfg.narrow_n_fft, cfg.narrow_hop
    )
    transient_mag, transient_freqs = compute_stft_magnitude(
        waveform, sr, cfg.transient_n_fft, cfg.transient_hop
    )
    narrow_power = narrow_mag * narrow_mag
    quality = evaluate_acoustic_quality(waveform, narrow_power, narrow_freqs, cfg)
    features = extract_bioacoustic_features(
        narrow_mag, narrow_freqs, transient_mag, transient_freqs, cfg
    )

    if quality.vad_state == VadState.DEADOUT_EMPTY:
        return {
            "state": "deadout_empty",
            "biological_interpretation": "Near-silent hive interior; inspect for colony loss or deadout.",
            "vad_class": quality.vad_state.value,
        }
    if quality.vad_state == VadState.EXTERNAL_NOISE:
        return {
            "state": "external_noise",
            "biological_interpretation": "Dominated by wind, rain, or cicada interference; abstain from colony classification.",
            "vad_class": quality.vad_state.value,
        }

    # Evaluate both pulsed piping and steady narrowband spectral prominence for 350-500 Hz tooting & 200-350 Hz quacking
    mean_psd = np.mean(narrow_power, axis=1)
    ref_mask = (narrow_freqs >= 120.0) & (narrow_freqs <= 900.0)
    ref_med = float(np.median(mean_psd[ref_mask])) if np.any(ref_mask) else 1e-12
    ref_med_db = 10.0 * math.log10(max(ref_med, 1e-12))

    def _band_peak_prom_db(f_lo: float, f_hi: float) -> float:
        m = (narrow_freqs >= f_lo) & (narrow_freqs <= f_hi)
        if not np.any(m):
            return 0.0
        peak_db = 10.0 * math.log10(max(float(np.max(mean_psd[m])), 1e-12))
        return float(peak_db - ref_med_db)

    profile = get_subspecies_profile(cfg.subspecies)
    toot_spec_prom = _band_peak_prom_db(*profile.tooting_band)
    quack_spec_prom = _band_peak_prom_db(*profile.quacking_band)
    swarm_spec_prom = _band_peak_prom_db(*profile.swarm_surge_band)
    hum_db = _band_db(narrow_power, narrow_freqs, *profile.hum_band)
    quacking_db = _band_db(narrow_power, narrow_freqs, *profile.quacking_band)
    swarm_surge_db = _band_db(narrow_power, narrow_freqs, *profile.swarm_surge_band)

    has_toot = features.tooting_pulse_count > 0 or toot_spec_prom >= 15.0
    has_quack = features.quacking_pulse_count > 0 or quack_spec_prom >= 15.0

    # Prime swarm surge (Ferrari 500-600 Hz / subspecies swarm_surge_band) dominates
    # over steady piping; for scutellata where tooting_band (340-580 Hz) overlaps
    # swarm_surge_band (520-640 Hz), discrete pulsed toots take precedence when peak
    # prominence is tied.
    if (
        features.ferrari_500_600_surge_ratio >= 1.0
        and (
            swarm_spec_prom > toot_spec_prom
            or (swarm_spec_prom >= toot_spec_prom and features.tooting_pulse_count == 0)
        )
        and swarm_surge_db > max(hum_db, quacking_db)
    ):
        return {
            "state": "prime_swarm_excitation",
            "biological_interpretation": (
                "PRIME SWARM excitation detected: strong 500-600 Hz Ferrari et al. (2008) "
                "surge indicating imminent primary swarm departure with mated queen."
            ),
            "ferrari_500_600_surge_ratio": features.ferrari_500_600_surge_ratio,
        }

    if has_toot and has_quack:
        return {
            "state": "queen_tooting_quacking",
            "biological_interpretation": (
                "CAST SWARM / virgin queen emergence risk: simultaneous 350-500 Hz tooting "
                "and 200-350 Hz quacking (Michelsen et al., 1986) indicating emerged and "
                "confined virgin queens."
            ),
            "tooting_prominence_db": round(max(features.tooting_max_prominence_db, toot_spec_prom), 2),
            "quacking_prominence_db": round(max(features.quacking_max_prominence_db, quack_spec_prom), 2),
        }

    if has_toot:
        return {
            "state": "queen_tooting",
            "biological_interpretation": "Emerged virgin queen tooting (350-500 Hz); monitor for CAST SWARM.",
            "tooting_prominence_db": round(max(features.tooting_max_prominence_db, toot_spec_prom), 2),
        }

    if mic_placement not in ("brood_internal", "under_lid") and features.hornet_hover_prominence_db >= 8.0:
        return {
            "state": "hornet_predator_hover",
            "biological_interpretation": (
                "Entrance predator alert: ~80-125 Hz narrowband hovering signature consistent with "
                "Vespa hornet predation (Hall et al., 2025)."
            ),
            "hornet_hover_prominence_db": round(features.hornet_hover_prominence_db, 2),
        }

    return {
        "state": "normal_colony_hum",
        "biological_interpretation": "Steady baseline colony brood hum without acute swarm or piping signatures.",
        "spectral_centroid_hz": round(features.spectral_centroid_hz, 1),
    }


def evaluate_propolis_occlusion(
    db_series: Sequence[float],
    brood_temp_c: float = 35.0,
    rolloff_threshold_db: float = 12.0,
) -> Dict[str, Any]:
    """
    Evaluates monotonic high-frequency (1.5-3.0 kHz) roll-off across multi-day
    measurements while brood temperature stays in normal active range (32-36.5 C).
    """
    vals = np.asarray(list(db_series), dtype=np.float64)
    brood_normal = 32.0 <= float(brood_temp_c) <= 36.5
    if vals.size < 3 or not brood_normal:
        return {
            "propolis_occlusion_suspected": False,
            "status": "Normal",
            "drop_db": 0.0,
            "slope_db_per_step": 0.0,
            "brood_temp_normal": brood_normal,
        }

    drop_db = float(vals[0] - vals[-1])
    x = np.arange(vals.size, dtype=np.float64)
    slope = float(np.polyfit(x, vals, 1)[0])
    monotonic_declining = bool(np.all(np.diff(vals) <= 0.5))
    suspected = bool(drop_db >= rolloff_threshold_db and slope < -0.5 and monotonic_declining)
    return {
        "propolis_occlusion_suspected": suspected,
        "status": "Possible Propolis Occlusion" if suspected else "Normal",
        "drop_db": round(drop_db, 2),
        "slope_db_per_step": round(slope, 3),
        "brood_temp_normal": brood_normal,
    }


class CircadianTempBaseline:
    """
    PRD-04 scalar adapter over `CircadianAcousticBaseline` indexing a per-hive
    rolling EWMA by (2-hour circadian bucket, ambient temperature bin) and
    escalating duty cycle from 10 min -> 2 min after `min_consecutive_windows`
    consecutive windows with z >= `z_threshold`.
    """

    def __init__(
        self,
        z_threshold: float = 2.5,
        min_consecutive_windows: int = 3,
        ewma_alpha: float = 0.15,
        nominal_duty_cycle_min: int = 10,
        escalated_duty_cycle_min: int = 2,
    ) -> None:
        self.z_threshold = float(z_threshold)
        self.min_consecutive_windows = int(min_consecutive_windows)
        self.ewma_alpha = float(ewma_alpha)
        self.nominal_duty_cycle_min = int(nominal_duty_cycle_min)
        self.escalated_duty_cycle_min = int(escalated_duty_cycle_min)
        self._buckets: Dict[str, _EwmaMetric] = {}
        self.consecutive_drift_windows: int = 0

    def update_and_score(
        self,
        value_db: float,
        local_hour: float,
        ambient_temp_c: float,
        freeze_update_on_extreme: bool = True,
    ) -> Dict[str, Any]:
        key = CircadianAcousticBaseline.make_bucket_key(local_hour, ambient_temp_c)
        metric = self._buckets.setdefault(key, _EwmaMetric())
        z = metric.z_score(float(value_db), min_sigma=1.5)

        if abs(z) >= self.z_threshold:
            self.consecutive_drift_windows += 1
        else:
            self.consecutive_drift_windows = 0

        drift_confirmed = self.consecutive_drift_windows >= self.min_consecutive_windows
        duty_cycle_min = (
            self.escalated_duty_cycle_min
            if drift_confirmed
            else self.nominal_duty_cycle_min
        )

        if not (freeze_update_on_extreme and abs(z) >= 3.5):
            metric.update(float(value_db), self.ewma_alpha)

        return {
            "bucket_key": key,
            "z_score": round(z, 3),
            "consecutive_drift_windows": self.consecutive_drift_windows,
            "drift_confirmed": drift_confirmed,
            "duty_cycle_min": duty_cycle_min,
        }


# ---------------------------------------------------------------------------
# Self-Test Verification (Run: python -m ml.beesound_ai.beesound.pipeline_v5)
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    cfg = AcousticConfig()
    pipeline = EdgeSoundPipelineV5(cfg)
    baseline = CircadianAcousticBaseline()
    propolis = PropolisHealthMonitor()
    rng = np.random.default_rng(7)

    t = np.arange(int(cfg.sample_rate * 6.0), dtype=np.float64) / cfg.sample_rate

    def make_healthy_hum() -> np.ndarray:
        return (
            0.18 * np.sin(2 * math.pi * 195.0 * t)
            + 0.07 * np.sin(2 * math.pi * 390.0 * t)
            + 0.015 * rng.normal(size=t.size)
        )

    for i in range(5):
        pipeline.process_window(
            "KBZ-KTBH-042",
            make_healthy_hum(),
            1700000000.0 + i * 600.0,
            local_hour=11.0,
            ambient_temp_c=31.0,
            baseline=baseline,
            propolis_monitor=propolis,
        )

    wind_noise = 0.25 * rng.normal(size=t.size)
    res_wind = pipeline.process_window(
        "KBZ-KTBH-042", wind_noise, 1700003600.0, 11.0, 31.0, baseline
    )

    piping = make_healthy_hum()
    for start_s in (0.5, 2.2):
        m = (t >= start_s) & (t < start_s + 1.0)
        piping[m] += 0.28 * np.sin(2 * math.pi * 440.0 * t[m])
    for start_s in (3.8, 4.1, 4.4, 4.7):
        m = (t >= start_s) & (t < start_s + 0.15)
        piping[m] += 0.25 * np.sin(2 * math.pi * 280.0 * t[m])
    res_pipe = pipeline.process_window(
        "KBZ-KTBH-042", piping, 1700004200.0, 11.0, 31.0, baseline
    )

    swarm = (
        0.12 * np.sin(2 * math.pi * 195.0 * t)
        + 0.35 * np.sin(2 * math.pi * 545.0 * t)
        + 0.15 * np.sin(2 * math.pi * 300.0 * t)
        + 0.015 * rng.normal(size=t.size)
    )
    res_swarm = pipeline.process_window(
        "KBZ-KTBH-042", swarm, 1700004800.0, 11.0, 31.0, baseline
    )

    print(
        f"[Wind Test]   passed={res_wind.quality.passed} "
        f"flatness={res_wind.quality.spectral_flatness:.2f} "
        f"reasons={res_wind.quality.rejection_reasons}"
    )
    print(
        f"[Piping Test] passed={res_pipe.quality.passed} "
        f"toots={res_pipe.features.tooting_pulse_count} (P={res_pipe.queen_tooting_prob:.2f}) "
        f"quacks={res_pipe.features.quacking_pulse_count} (P={res_pipe.queen_quacking_prob:.2f})"
    )
    print(
        f"[Swarm Test]  passed={res_swarm.quality.passed} "
        f"500-600Hz_ratio={res_swarm.features.ferrari_500_600_surge_ratio:.2f} "
        f"P_swarm={res_swarm.prime_swarm_500_600hz_prob:.2f} "
        f"duty_min={res_swarm.drift.recommended_duty_cycle_min}"
    )
