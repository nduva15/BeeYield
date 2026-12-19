"""
PRD-16 / BS-SWARM-v5.1 Multi-Horizon Acoustic Engine & 184-Byte Edge Wire Contract
=================================================================================

Provides:
  - `crc16_ccitt`: Pure-Python CRC-16/CCITT-FALSE checksum (poly 0x1021, init 0xFFFF).
  - `EdgeAcousticPacket`: Exact 184-byte little-endian binary telemetry packet matching
    PRD-16 Section 2.2 with magic/version verification, finite/range bounds checking,
    and CRC-16/CCITT integrity trailer.
  - `theil_sen_slope`: Exact non-parametric median pairwise slope estimator.
  - `MultiHorizonAcousticBaseline`: JSON/DB-serializable dual-timescale per-hive drift
    tracker keyed by `(circadian_bucket_2h, temp_bin_5c)` with 7-day fast EWMA
    (`alpha=0.05`), 28-day slow ring buffer, rolling Theil-Sen slope, one-sided
    Page-Hinkley / CUSUM change-point detectors, and outlier freeze (`|z| >= 3.5`).
"""

from __future__ import annotations

import hashlib
import math
import statistics
import struct
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Sequence, Tuple

EDGE_PACKET_MAGIC_VER: int = 0xB516
EDGE_PACKET_BODY_FMT: str = "<HQqIHhhHhHhHHHH8h6H4h40h16b4B2b"
EDGE_PACKET_FMT: str = EDGE_PACKET_BODY_FMT + "H"
EDGE_PACKET_BODY_SIZE: int = struct.calcsize(EDGE_PACKET_BODY_FMT)  # 182 bytes
EDGE_PACKET_SIZE: int = struct.calcsize(EDGE_PACKET_FMT)  # 184 bytes

assert EDGE_PACKET_BODY_SIZE == 182, f"Expected 182B body, got {EDGE_PACKET_BODY_SIZE}"
assert EDGE_PACKET_SIZE == 184, f"Expected 184B packet, got {EDGE_PACKET_SIZE}"

DEFAULT_ABSENT_BROOD_TEMP_X100: int = -32768
DUTY_CYCLE_NOMINAL_MIN: int = 15
DUTY_CYCLE_ESCALATED_MIN: int = 2

# Flag bit masks per PRD-16 Section 2.2
FLAG_ESCALATED: int = 1 << 0
FLAG_DAILY_8KHZ: int = 1 << 1
FLAG_PROPOLIS_WARN: int = 1 << 2
FLAG_OPUS_PENDING: int = 1 << 3
FLAG_SYNC_REQ: int = 1 << 4


def crc16_ccitt(data: bytes) -> int:
    """Compute CRC-16/CCITT-FALSE (polynomial 0x1021, initial value 0xFFFF)."""
    crc = 0xFFFF
    for byte in data:
        crc ^= byte << 8
        for _ in range(8):
            if crc & 0x8000:
                crc = ((crc << 1) ^ 0x1021) & 0xFFFF
            else:
                crc = (crc << 1) & 0xFFFF
    return crc


def hive_id_hash_from_str(hive_id: str) -> int:
    """Compute truncated unsigned 64-bit SHA-256 hash of a canonical hive ID string."""
    digest = hashlib.sha256(str(hive_id).encode("utf-8")).digest()
    return int.from_bytes(digest[:8], byteorder="little", signed=False)


def _check_finite_number(name: str, value: Any) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{name} must be a finite number, got {type(value).__name__}")
    fval = float(value)
    if not math.isfinite(fval):
        raise ValueError(f"{name} must be finite (got {value!r})")
    return fval


def _check_int_range(name: str, value: Any, low: int, high: int) -> int:
    fval = _check_finite_number(name, value)
    if isinstance(value, float) and not fval.is_integer():
        raise ValueError(f"{name} must be an integer value, got {value!r}")
    ival = int(fval)
    if ival < low or ival > high:
        raise ValueError(f"{name}={ival} out of range [{low}, {high}]")
    return ival


def _check_int_tuple(name: str, values: Sequence[Any], length: int, low: int, high: int) -> Tuple[int, ...]:
    if not isinstance(values, (list, tuple)) or len(values) != length:
        actual = len(values) if isinstance(values, (list, tuple)) else type(values).__name__
        raise ValueError(f"{name} must be a sequence of length {length}, got {actual}")
    return tuple(_check_int_range(f"{name}[{i}]", v, low, high) for i, v in enumerate(values))


def _sigmoid(x: float) -> float:
    if x >= 0.0:
        z = math.exp(-min(x, 60.0))
        return 1.0 / (1.0 + z)
    z = math.exp(max(x, -60.0))
    return z / (1.0 + z)


@dataclass(frozen=True)
class EdgeAcousticPacket:
    """
    Exact 184-byte little-endian binary telemetry packet (PRD-16 Section 2.2).

    All scaled integer fields reject booleans, NaN/Inf floats, and out-of-range
    values on both `pack_bytes()` and `unpack_bytes()`.
    """

    hive_id_hash: int
    device_rtc_utc_ms: int
    seq_num: int
    flags: int = 0
    ambient_temp_c_x100: int = 2500
    brood_temp_c_x100: int = DEFAULT_ABSENT_BROOD_TEMP_X100
    battery_mv: int = 3300
    snr_db_x100: int = 1200
    flatness_x10000: int = 1500
    hnr_db_x100: int = 400
    clipping_bps: int = 0
    cicada_ratio_x100: int = 0
    aci_x100: int = 0
    adi_x100: int = 0
    band_db_x100: Tuple[int, ...] = (0,) * 8
    piping_summary: Tuple[int, ...] = (0,) * 6
    ferrari_desc: Tuple[int, ...] = (0,) * 4
    mel40_mean_q16: Tuple[int, ...] = (0,) * 40
    mfcc8_delta_q8: Tuple[int, ...] = (0,) * 16
    edge_probs_u8: Tuple[int, ...] = (0,) * 4
    rssi_snr_gw: Tuple[int, ...] = (0, 0)
    magic_ver: int = EDGE_PACKET_MAGIC_VER
    crc16: Optional[int] = None

    def validate(self) -> None:
        """Validate header magic, integer finiteness, tuple lengths, and field bounds."""
        magic = _check_int_range("magic_ver", self.magic_ver, 0, 0xFFFF)
        if magic != EDGE_PACKET_MAGIC_VER:
            raise ValueError(
                f"Invalid magic_ver 0x{magic:04X}; expected 0x{EDGE_PACKET_MAGIC_VER:04X}"
            )
        _check_int_range("hive_id_hash", self.hive_id_hash, 0, (1 << 64) - 1)
        _check_int_range("device_rtc_utc_ms", self.device_rtc_utc_ms, -(1 << 63), (1 << 63) - 1)
        _check_int_range("seq_num", self.seq_num, 0, (1 << 32) - 1)
        _check_int_range("flags", self.flags, 0, 0xFFFF)
        _check_int_range("ambient_temp_c_x100", self.ambient_temp_c_x100, -32768, 32767)
        _check_int_range("brood_temp_c_x100", self.brood_temp_c_x100, -32768, 32767)
        _check_int_range("battery_mv", self.battery_mv, 0, 65535)
        _check_int_range("snr_db_x100", self.snr_db_x100, -32768, 32767)
        _check_int_range("flatness_x10000", self.flatness_x10000, 0, 10000)
        _check_int_range("hnr_db_x100", self.hnr_db_x100, -32768, 32767)
        _check_int_range("clipping_bps", self.clipping_bps, 0, 10000)
        _check_int_range("cicada_ratio_x100", self.cicada_ratio_x100, 0, 65535)
        _check_int_range("aci_x100", self.aci_x100, 0, 65535)
        _check_int_range("adi_x100", self.adi_x100, 0, 65535)
        _check_int_tuple("band_db_x100", self.band_db_x100, 8, -32768, 32767)
        _check_int_tuple("piping_summary", self.piping_summary, 6, 0, 65535)
        _check_int_tuple("ferrari_desc", self.ferrari_desc, 4, -32768, 32767)
        _check_int_tuple("mel40_mean_q16", self.mel40_mean_q16, 40, -32768, 32767)
        _check_int_tuple("mfcc8_delta_q8", self.mfcc8_delta_q8, 16, -128, 127)
        _check_int_tuple("edge_probs_u8", self.edge_probs_u8, 4, 0, 255)
        _check_int_tuple("rssi_snr_gw", self.rssi_snr_gw, 2, -128, 127)
        if self.crc16 is not None:
            _check_int_range("crc16", self.crc16, 0, 0xFFFF)

    def pack_bytes(self) -> bytes:
        """Validate and serialize into the exact 184-byte little-endian wire format."""
        self.validate()
        body = struct.pack(
            EDGE_PACKET_BODY_FMT,
            int(self.magic_ver),
            int(self.hive_id_hash),
            int(self.device_rtc_utc_ms),
            int(self.seq_num),
            int(self.flags),
            int(self.ambient_temp_c_x100),
            int(self.brood_temp_c_x100),
            int(self.battery_mv),
            int(self.snr_db_x100),
            int(self.flatness_x10000),
            int(self.hnr_db_x100),
            int(self.clipping_bps),
            int(self.cicada_ratio_x100),
            int(self.aci_x100),
            int(self.adi_x100),
            *(int(v) for v in self.band_db_x100),
            *(int(v) for v in self.piping_summary),
            *(int(v) for v in self.ferrari_desc),
            *(int(v) for v in self.mel40_mean_q16),
            *(int(v) for v in self.mfcc8_delta_q8),
            *(int(v) for v in self.edge_probs_u8),
            *(int(v) for v in self.rssi_snr_gw),
        )
        trailer_crc = crc16_ccitt(body)
        packet = body + struct.pack("<H", trailer_crc)
        if len(packet) != EDGE_PACKET_SIZE:
            raise ValueError(f"Internal error: packed length {len(packet)} != {EDGE_PACKET_SIZE}")
        return packet

    @classmethod
    def unpack_bytes(cls, raw: bytes) -> "EdgeAcousticPacket":
        """
        Deserialize and strictly verify a 184-byte binary packet.

        Raises ValueError on wrong length, invalid magic/version, CRC mismatch,
        or out-of-range fields.
        """
        if not isinstance(raw, (bytes, bytearray, memoryview)):
            raise ValueError(f"Expected bytes-like payload, got {type(raw).__name__}")
        raw_bytes = bytes(raw)
        if len(raw_bytes) != EDGE_PACKET_SIZE:
            raise ValueError(
                f"Invalid EdgeAcousticPacket length {len(raw_bytes)}; expected {EDGE_PACKET_SIZE} bytes"
            )
        body = raw_bytes[:EDGE_PACKET_BODY_SIZE]
        expected_crc = crc16_ccitt(body)
        (received_crc,) = struct.unpack("<H", raw_bytes[EDGE_PACKET_BODY_SIZE:])
        if received_crc != expected_crc:
            raise ValueError(
                f"EdgeAcousticPacket CRC-16 mismatch: received 0x{received_crc:04X}, expected 0x{expected_crc:04X}"
            )
        fields = struct.unpack(EDGE_PACKET_FMT, raw_bytes)
        magic_ver = fields[0]
        if magic_ver != EDGE_PACKET_MAGIC_VER:
            raise ValueError(
                f"Invalid EdgeAcousticPacket magic_ver 0x{magic_ver:04X}; expected 0x{EDGE_PACKET_MAGIC_VER:04X}"
            )
        hive_id_hash = fields[1]
        device_rtc_utc_ms = fields[2]
        seq_num = fields[3]
        flags = fields[4]
        ambient_temp_c_x100 = fields[5]
        brood_temp_c_x100 = fields[6]
        battery_mv = fields[7]
        snr_db_x100 = fields[8]
        flatness_x10000 = fields[9]
        hnr_db_x100 = fields[10]
        clipping_bps = fields[11]
        cicada_ratio_x100 = fields[12]
        aci_x100 = fields[13]
        adi_x100 = fields[14]
        band_db_x100 = tuple(fields[15:23])
        piping_summary = tuple(fields[23:29])
        ferrari_desc = tuple(fields[29:33])
        mel40_mean_q16 = tuple(fields[33:73])
        mfcc8_delta_q8 = tuple(fields[73:89])
        edge_probs_u8 = tuple(fields[89:93])
        rssi_snr_gw = tuple(fields[93:95])
        crc16 = fields[95]

        pkt = cls(
            magic_ver=magic_ver,
            hive_id_hash=hive_id_hash,
            device_rtc_utc_ms=device_rtc_utc_ms,
            seq_num=seq_num,
            flags=flags,
            ambient_temp_c_x100=ambient_temp_c_x100,
            brood_temp_c_x100=brood_temp_c_x100,
            battery_mv=battery_mv,
            snr_db_x100=snr_db_x100,
            flatness_x10000=flatness_x10000,
            hnr_db_x100=hnr_db_x100,
            clipping_bps=clipping_bps,
            cicada_ratio_x100=cicada_ratio_x100,
            aci_x100=aci_x100,
            adi_x100=adi_x100,
            band_db_x100=band_db_x100,
            piping_summary=piping_summary,
            ferrari_desc=ferrari_desc,
            mel40_mean_q16=mel40_mean_q16,
            mfcc8_delta_q8=mfcc8_delta_q8,
            edge_probs_u8=edge_probs_u8,
            rssi_snr_gw=rssi_snr_gw,
            crc16=crc16,
        )
        pkt.validate()
        return pkt

    @property
    def edge_probs(self) -> Dict[str, float]:
        """Dequantized edge model probabilities in [0.0, 1.0]."""
        p_low200, p_swarm520, p_pipe, p_abscond = (v / 255.0 for v in self.edge_probs_u8)
        return {
            "p_low200": p_low200,
            "p_swarm520": p_swarm520,
            "p_pipe": p_pipe,
            "p_abscond": p_abscond,
        }


def theil_sen_slope(xs: Sequence[float], ys: Sequence[float]) -> float:
    """
    Compute the exact non-parametric Theil-Sen median pairwise slope.

    - Returns 0.0 when fewer than 2 points exist or all pairs are vertical.
    - Raises ValueError on mismatched lengths or non-finite values.
    """
    if len(xs) != len(ys):
        raise ValueError(f"xs and ys must have identical length ({len(xs)} != {len(ys)})")
    x_vals = [_check_finite_number(f"xs[{i}]", v) for i, v in enumerate(xs)]
    y_vals = [_check_finite_number(f"ys[{i}]", v) for i, v in enumerate(ys)]

    n = len(x_vals)
    if n < 2:
        return 0.0

    slopes: List[float] = []
    for i in range(n - 1):
        xi, yi = x_vals[i], y_vals[i]
        for j in range(i + 1, n):
            dx = x_vals[j] - xi
            if dx == 0.0:
                continue
            slopes.append((y_vals[j] - yi) / dx)

    if not slopes:
        return 0.0
    return float(statistics.median(slopes))


def circadian_bucket_2h(hour_local: float) -> int:
    """Map local EAT hour [0, 24) to a 2-hour circadian bucket index [0..11]."""
    h = _check_finite_number("hour_local", hour_local)
    return int(math.floor(h) % 24) // 2


def temp_bin_5c(ambient_temp_c: Optional[float]) -> int:
    """Map ambient temperature (°C) to uniform 5°C bins: <15, 15-20, 20-25, 25-30, 30-35, >=35."""
    if ambient_temp_c is None:
        return -1
    t = _check_finite_number("ambient_temp_c", ambient_temp_c)
    if t < 15.0:
        return 0
    if t < 20.0:
        return 1
    if t < 25.0:
        return 2
    if t < 30.0:
        return 3
    if t < 35.0:
        return 4
    return 5


@dataclass
class _DualTimescaleSeries:
    """Internal fast EWMA + slow 28-day ring buffer for one conditioned acoustic metric."""

    fast_mean: float = 0.0
    fast_var: float = 4.0
    fast_count: int = 0
    slow_ring: List[List[float]] = field(default_factory=list)  # [[day_idx, value], ...]
    next_day_seq: int = 0

    def fast_z(self, value: float, min_sigma: float = 1.5, min_count: int = 3) -> float:
        if self.fast_count < min_count:
            return 0.0
        sigma = max(math.sqrt(max(self.fast_var, 0.0)), min_sigma)
        return (value - self.fast_mean) / sigma

    def slow_median_and_sigma(self, min_sigma: float = 1.5) -> Tuple[float, float]:
        if not self.slow_ring:
            return self.fast_mean, max(math.sqrt(max(self.fast_var, 0.0)), min_sigma)
        vals = [p[1] for p in self.slow_ring]
        med = float(statistics.median(vals))
        if len(vals) < 3:
            return med, max(math.sqrt(max(self.fast_var, 0.0)), min_sigma)
        abs_devs = [abs(v - med) for v in vals]
        mad = float(statistics.median(abs_devs))
        sigma = max(1.4826 * mad, min_sigma)
        return med, sigma

    def slow_slope(self, min_points: int = 4) -> float:
        if len(self.slow_ring) < min_points:
            return 0.0
        xs = [p[0] for p in self.slow_ring]
        ys = [p[1] for p in self.slow_ring]
        return theil_sen_slope(xs, ys)

    def update_fast_and_slow(
        self,
        value: float,
        *,
        alpha: float,
        max_days: int,
        day_index: Optional[float],
    ) -> None:
        if self.fast_count == 0:
            self.fast_mean = value
            self.fast_var = 4.0
        else:
            delta = value - self.fast_mean
            self.fast_mean += alpha * delta
            self.fast_var = (1.0 - alpha) * (self.fast_var + alpha * delta * delta)
        self.fast_count += 1

        if day_index is None:
            t_day = float(self.next_day_seq)
            self.next_day_seq += 1
        else:
            t_day = float(day_index)
            self.next_day_seq = max(self.next_day_seq, int(math.floor(t_day)) + 1)

        # Deduplicate matching day_index (preserving newer entry), sort chronologically
        # by day_index, and trim oldest entries so out-of-order packets never evict newer days.
        matched = False
        for entry in self.slow_ring:
            if abs(entry[0] - t_day) < 1e-9:
                entry[1] = value
                matched = True
                break
        if not matched:
            self.slow_ring.append([t_day, value])
        self.slow_ring.sort(key=lambda pair: pair[0])
        if len(self.slow_ring) > max_days:
            del self.slow_ring[:-max_days]

    def to_dict(self) -> Dict[str, Any]:
        return {
            "fast_mean": self.fast_mean,
            "fast_var": self.fast_var,
            "fast_count": self.fast_count,
            "slow_ring": [[float(x), float(y)] for x, y in self.slow_ring],
            "next_day_seq": self.next_day_seq,
        }

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "_DualTimescaleSeries":
        ring = [
            [_check_finite_number("slow_x", p[0]), _check_finite_number("slow_y", p[1])]
            for p in data.get("slow_ring", [])
        ]
        return cls(
            fast_mean=_check_finite_number("fast_mean", data.get("fast_mean", 0.0)),
            fast_var=max(0.0, _check_finite_number("fast_var", data.get("fast_var", 4.0))),
            fast_count=int(data.get("fast_count", 0)),
            slow_ring=ring,
            next_day_seq=int(data.get("next_day_seq", len(ring))),
        )


@dataclass(frozen=True)
class MultiHorizonDriftOutput:
    """Output emitted by `MultiHorizonAcousticBaseline.update()`."""

    stft_14_28d_prob: float
    mel_mfcc_3_7d_prob: float
    low_freq_200hz_prob: float
    theil_sen_slope_28d: float
    cusum_low_freq: float
    cusum_abscond: float
    drift_z: float
    outlier_frozen: bool
    drift_confirmed: bool
    recommended_duty_cycle_min: int


class MultiHorizonAcousticBaseline:
    """
    Dual-timescale per-hive acoustic drift tracker (PRD-16 Section 3.2).

    Conditioned on `(circadian_bucket_2h, temp_bin_5c)`:
      - Fast 7-day EWMA (`alpha=0.05`) with outlier freeze (`|z| >= 3.5`)
      - Slow 28-day ring buffer (`max_days=28`) with robust median/MAD anchor
      - Rolling Theil-Sen non-parametric slope over 14-28d low-freq/drone series
      - One-sided Page-Hinkley / CUSUM (`cusum_low_freq`, `cusum_abscond`)
    """

    def __init__(
        self,
        *,
        fast_alpha: float = 0.05,
        max_days: int = 28,
        min_sigma_db: float = 1.5,
        outlier_freeze_z: float = 3.5,
        cusum_slack_sigma: float = 0.5,
        cusum_threshold_sigma: float = 4.0,
        min_slow_samples: int = 7,
        min_consecutive_drift_windows: int = 3,
    ) -> None:
        if not (0.0 < fast_alpha <= 1.0):
            raise ValueError("fast_alpha must be in (0, 1]")
        if max_days < 7:
            raise ValueError("max_days must be >= 7")
        self.fast_alpha = float(fast_alpha)
        self.max_days = int(max_days)
        self.min_sigma_db = float(min_sigma_db)
        self.outlier_freeze_z = float(outlier_freeze_z)
        self.cusum_slack_sigma = float(cusum_slack_sigma)
        self.cusum_threshold_sigma = float(cusum_threshold_sigma)
        self.min_slow_samples = int(min_slow_samples)
        self.min_consecutive_drift_windows = int(min_consecutive_drift_windows)

        # Keyed by "circadian:temp_bin" -> metric_name -> _DualTimescaleSeries
        self._buckets: Dict[str, Dict[str, _DualTimescaleSeries]] = {}
        self.cusum_low_freq: float = 0.0
        self.cusum_abscond: float = 0.0
        self.consecutive_drift_windows: int = 0
        self.last_observed_day: Optional[float] = None

    @staticmethod
    def _bucket_key(hour_local: float, ambient_temp_c: Optional[float]) -> str:
        return f"{circadian_bucket_2h(hour_local)}:{temp_bin_5c(ambient_temp_c)}"

    def _get_series(self, bucket_key: str, metric: str) -> _DualTimescaleSeries:
        bdict = self._buckets.setdefault(bucket_key, {})
        if metric not in bdict:
            bdict[metric] = _DualTimescaleSeries()
        return bdict[metric]

    def update(
        self,
        *,
        drone_170_215_db: float,
        brood_215_300_db: Optional[float] = None,
        swarm_520_640_db: Optional[float] = None,
        abscond_300_650_db: Optional[float] = None,
        hour_local: float = 12.0,
        ambient_temp_c: Optional[float] = 25.0,
        day_index: Optional[float] = None,
        piping_prob: float = 0.0,
        swarm_prob: float = 0.0,
    ) -> MultiHorizonDriftOutput:
        """Score an observation and conditionally update dual-timescale baselines."""
        drone_val = _check_finite_number("drone_170_215_db", drone_170_215_db)
        brood_val = _check_finite_number("brood_215_300_db", brood_215_300_db) if brood_215_300_db is not None else drone_val
        swarm_val = _check_finite_number("swarm_520_640_db", swarm_520_640_db) if swarm_520_640_db is not None else drone_val
        abscond_val = _check_finite_number("abscond_300_650_db", abscond_300_650_db) if abscond_300_650_db is not None else None
        p_pipe = max(0.0, min(1.0, _check_finite_number("piping_prob", piping_prob)))
        p_swarm = max(0.0, min(1.0, _check_finite_number("swarm_prob", swarm_prob)))
        d_idx = _check_finite_number("day_index", day_index) if day_index is not None else None

        bkey = self._bucket_key(hour_local, ambient_temp_c)
        s_drone = self._get_series(bkey, "drone_170_215_db")
        s_brood = self._get_series(bkey, "brood_215_300_db")
        s_swarm = self._get_series(bkey, "swarm_520_640_db")
        s_abscond = self._get_series(bkey, "abscond_300_650_db")

        # Score against pre-update baseline
        z_drone_fast = s_drone.fast_z(drone_val, min_sigma=self.min_sigma_db, min_count=5)
        z_brood_fast = s_brood.fast_z(brood_val, min_sigma=self.min_sigma_db, min_count=5)
        z_swarm_fast = s_swarm.fast_z(swarm_val, min_sigma=self.min_sigma_db, min_count=5)
        z_abscond_fast = (
            s_abscond.fast_z(abscond_val, min_sigma=self.min_sigma_db, min_count=5)
            if abscond_val is not None
            else 0.0
        )

        # Outlier freeze protects EWMA & slow buffer from single transient spikes
        outlier_frozen = (
            s_drone.fast_count >= 5
            and (abs(z_drone_fast) >= self.outlier_freeze_z or abs(z_brood_fast) >= self.outlier_freeze_z)
        )

        mu_slow_drone, sigma_slow_drone = s_drone.slow_median_and_sigma(min_sigma=self.min_sigma_db)
        z_drone_slow = (
            (drone_val - mu_slow_drone) / sigma_slow_drone
            if len(s_drone.slow_ring) >= self.min_slow_samples
            else 0.0
        )

        # Update one-sided Page-Hinkley / CUSUM accumulators when slow anchor is populated
        if len(s_drone.slow_ring) >= self.min_slow_samples:
            slack = self.cusum_slack_sigma * sigma_slow_drone
            self.cusum_low_freq = max(0.0, self.cusum_low_freq + (drone_val - mu_slow_drone - slack))

        if abscond_val is not None and len(s_abscond.slow_ring) >= self.min_slow_samples:
            mu_slow_abs, sigma_slow_abs = s_abscond.slow_median_and_sigma(min_sigma=self.min_sigma_db)
            slack_abs = self.cusum_slack_sigma * sigma_slow_abs
            self.cusum_abscond = max(0.0, self.cusum_abscond + (abscond_val - mu_slow_abs - slack_abs))

        # Conditionally update dual-timescale baselines (skip on outlier freeze)
        if not outlier_frozen:
            s_drone.update_fast_and_slow(drone_val, alpha=self.fast_alpha, max_days=self.max_days, day_index=d_idx)
            s_brood.update_fast_and_slow(brood_val, alpha=self.fast_alpha, max_days=self.max_days, day_index=d_idx)
            s_swarm.update_fast_and_slow(swarm_val, alpha=self.fast_alpha, max_days=self.max_days, day_index=d_idx)
            if abscond_val is not None:
                s_abscond.update_fast_and_slow(abscond_val, alpha=self.fast_alpha, max_days=self.max_days, day_index=d_idx)

        if d_idx is not None:
            self.last_observed_day = d_idx

        slope_28d = s_drone.slow_slope(min_points=4)
        cusum_norm = self.cusum_low_freq / max(sigma_slow_drone, self.min_sigma_db)

        drift_z = max(z_drone_fast, z_drone_slow, z_brood_fast, z_swarm_fast, 0.0)
        is_drift_step = (
            len(s_drone.slow_ring) >= self.min_slow_samples
            and (cusum_norm >= self.cusum_threshold_sigma or (slope_28d >= 0.15 and z_drone_slow >= 1.0))
        )
        if is_drift_step:
            self.consecutive_drift_windows += 1
        elif self.cusum_low_freq < self.cusum_threshold_sigma * sigma_slow_drone * 0.5:
            self.consecutive_drift_windows = 0

        drift_confirmed = self.consecutive_drift_windows >= self.min_consecutive_drift_windows

        # Calibrated multi-horizon probabilities in [0, 1]
        stft_logit = -2.2 + 4.5 * max(0.0, slope_28d) + 0.65 * max(0.0, z_drone_slow) + 0.35 * cusum_norm
        stft_14_28d_prob = round(_sigmoid(stft_logit), 6)

        fast_combo = 0.45 * max(0.0, z_drone_fast) + 0.30 * max(0.0, z_brood_fast) + 0.25 * max(0.0, z_swarm_fast)
        mel_logit = -2.0 + 1.25 * fast_combo + (0.6 if z_abscond_fast > 1.5 else 0.0)
        mel_mfcc_3_7d_prob = round(_sigmoid(mel_logit), 6)

        low_logit = -2.1 + 0.85 * max(0.0, z_drone_slow, z_drone_fast) + 3.0 * max(0.0, slope_28d)
        low_freq_200hz_prob = round(_sigmoid(low_logit), 6)

        escalate = p_pipe >= 0.60 or p_swarm >= 0.65 or drift_z >= 2.5
        duty_cycle_min = DUTY_CYCLE_ESCALATED_MIN if escalate else DUTY_CYCLE_NOMINAL_MIN

        return MultiHorizonDriftOutput(
            stft_14_28d_prob=stft_14_28d_prob,
            mel_mfcc_3_7d_prob=mel_mfcc_3_7d_prob,
            low_freq_200hz_prob=low_freq_200hz_prob,
            theil_sen_slope_28d=round(slope_28d, 6),
            cusum_low_freq=round(self.cusum_low_freq, 6),
            cusum_abscond=round(self.cusum_abscond, 6),
            drift_z=round(drift_z, 6),
            outlier_frozen=outlier_frozen,
            drift_confirmed=drift_confirmed,
            recommended_duty_cycle_min=duty_cycle_min,
        )

    def get_bucket_fast_mean(
        self,
        *,
        hour_local: float = 12.0,
        ambient_temp_c: Optional[float] = 25.0,
        metric: str = "drone_170_215_db",
    ) -> Optional[float]:
        """Inspect fast EWMA mean for a specific bucket/metric without mutating state."""
        bkey = self._bucket_key(hour_local, ambient_temp_c)
        series = self._buckets.get(bkey, {}).get(metric)
        if series is None or series.fast_count == 0:
            return None
        return series.fast_mean

    def to_dict(self) -> Dict[str, Any]:
        """Serialize full baseline state for JSON / Supabase Postgres persistence."""
        return {
            "fast_alpha": self.fast_alpha,
            "max_days": self.max_days,
            "min_sigma_db": self.min_sigma_db,
            "outlier_freeze_z": self.outlier_freeze_z,
            "cusum_slack_sigma": self.cusum_slack_sigma,
            "cusum_threshold_sigma": self.cusum_threshold_sigma,
            "min_slow_samples": self.min_slow_samples,
            "min_consecutive_drift_windows": self.min_consecutive_drift_windows,
            "cusum_low_freq": self.cusum_low_freq,
            "cusum_abscond": self.cusum_abscond,
            "consecutive_drift_windows": self.consecutive_drift_windows,
            "last_observed_day": self.last_observed_day,
            "buckets": {
                bkey: {mname: series.to_dict() for mname, series in mdict.items()}
                for bkey, mdict in self._buckets.items()
            },
        }

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "MultiHorizonAcousticBaseline":
        """Restore baseline state losslessly from a serialized dictionary."""
        obj = cls(
            fast_alpha=float(data.get("fast_alpha", 0.05)),
            max_days=int(data.get("max_days", 28)),
            min_sigma_db=float(data.get("min_sigma_db", 1.5)),
            outlier_freeze_z=float(data.get("outlier_freeze_z", 3.5)),
            cusum_slack_sigma=float(data.get("cusum_slack_sigma", 0.5)),
            cusum_threshold_sigma=float(data.get("cusum_threshold_sigma", 4.0)),
            min_slow_samples=int(data.get("min_slow_samples", 7)),
            min_consecutive_drift_windows=int(data.get("min_consecutive_drift_windows", 3)),
        )
        obj.cusum_low_freq = _check_finite_number("cusum_low_freq", data.get("cusum_low_freq", 0.0))
        obj.cusum_abscond = _check_finite_number("cusum_abscond", data.get("cusum_abscond", 0.0))
        obj.consecutive_drift_windows = int(data.get("consecutive_drift_windows", 0))
        raw_day = data.get("last_observed_day")
        obj.last_observed_day = _check_finite_number("last_observed_day", raw_day) if raw_day is not None else None
        raw_buckets = data.get("buckets") or {}
        for bkey, mdict in raw_buckets.items():
            obj._buckets[str(bkey)] = {
                str(mname): _DualTimescaleSeries.from_dict(sdata)
                for mname, sdata in mdict.items()
            }
        return obj


__all__ = [
    "DEFAULT_ABSENT_BROOD_TEMP_X100",
    "DUTY_CYCLE_ESCALATED_MIN",
    "DUTY_CYCLE_NOMINAL_MIN",
    "EDGE_PACKET_BODY_FMT",
    "EDGE_PACKET_BODY_SIZE",
    "EDGE_PACKET_FMT",
    "EDGE_PACKET_MAGIC_VER",
    "EDGE_PACKET_SIZE",
    "EdgeAcousticPacket",
    "FLAG_DAILY_8KHZ",
    "FLAG_ESCALATED",
    "FLAG_OPUS_PENDING",
    "FLAG_PROPOLIS_WARN",
    "FLAG_SYNC_REQ",
    "MultiHorizonAcousticBaseline",
    "MultiHorizonDriftOutput",
    "circadian_bucket_2h",
    "crc16_ccitt",
    "hive_id_hash_from_str",
    "temp_bin_5c",
    "theil_sen_slope",
]
