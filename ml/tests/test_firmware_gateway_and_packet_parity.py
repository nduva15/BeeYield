"""
Parity & integration tests for Squad P1.5-E:
  - `firmware/apisense_esp32s3/include/apisense_packet.h` (exact 184-byte binary parity)
  - `firmware/pi_gateway/apisense_gateway.py` (CRC gate, HMAC signing, 6h sync beacons,
    30-day SQLite WAL ring buffer, retry retention on non-2xx)
  - Live integration against REAL `POST /api/v1/acoustic/iot-telemetry` in `api/_acoustic_edge.py`
"""

from __future__ import annotations

import re
import sqlite3
import struct
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, List, Tuple

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import api._acoustic_edge as acoustic_edge
from api._security_guards import _RATE_LIMIT_BUCKETS
from beesound.multi_horizon import (
    EDGE_PACKET_FMT,
    EDGE_PACKET_MAGIC_VER,
    EDGE_PACKET_SIZE,
    EdgeAcousticPacket,
    FLAG_ESCALATED,
    crc16_ccitt,
    hive_id_hash_from_str,
)
from firmware.pi_gateway.apisense_gateway import (
    ApiSenseGatewayUploader,
    GatewayRingBuffer,
    SyncBeaconResponder,
    sign_apisense_payload,
    validate_packet_crc,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
HEADER_PATH = REPO_ROOT / "firmware" / "apisense_esp32s3" / "include" / "apisense_packet.h"

_C_TYPE_SPEC: Dict[str, Tuple[int, bool]] = {
    "uint8_t": (1, False),
    "int8_t": (1, True),
    "uint16_t": (2, False),
    "int16_t": (2, True),
    "uint32_t": (4, False),
    "int32_t": (4, True),
    "uint64_t": (8, False),
    "int64_t": (8, True),
}

_STRUCT_FMT_SPEC: Dict[str, Tuple[int, bool]] = {
    "B": (1, False),
    "b": (1, True),
    "H": (2, False),
    "h": (2, True),
    "I": (4, False),
    "i": (4, True),
    "Q": (8, False),
    "q": (8, True),
}


def _expand_struct_fmt(fmt: str) -> List[Tuple[int, bool]]:
    assert fmt.startswith("<"), f"Expected little-endian struct format, got {fmt!r}"
    expanded: List[Tuple[int, bool]] = []
    for count_str, code in re.findall(r"(\d*)([A-Za-z])", fmt[1:]):
        count = int(count_str) if count_str else 1
        assert code in _STRUCT_FMT_SPEC, f"Unsupported struct code {code!r}"
        expanded.extend([_STRUCT_FMT_SPEC[code]] * count)
    return expanded


def _parse_c_packet_struct(header_text: str) -> Tuple[List[Tuple[str, str, int]], List[Tuple[int, bool]]]:
    match = re.search(
        r"typedef\s+struct\s+__attribute__\(\(packed\)\)\s*\{(.*?)\}\s*apisense_packet_t\s*;",
        header_text,
        flags=re.DOTALL,
    )
    assert match is not None, "Could not find packed apisense_packet_t definition in header"
    body = re.sub(r"/\*.*?\*/", "", match.group(1), flags=re.DOTALL)
    body = re.sub(r"//.*", "", body)

    fields: List[Tuple[str, str, int]] = []
    expanded: List[Tuple[int, bool]] = []
    for raw_line in body.split(";"):
        line = raw_line.strip()
        if not line:
            continue
        fmatch = re.fullmatch(r"((?:u)?int(?:8|16|32|64)_t)\s+([A-Za-z_]\w*)(?:\[(\d+)\])?", line)
        assert fmatch is not None, f"Could not parse C struct field declaration: {line!r}"
        c_type, field_name, count_str = fmatch.groups()
        count = int(count_str) if count_str else 1
        fields.append((c_type, field_name, count))
        expanded.extend([_C_TYPE_SPEC[c_type]] * count)
    return fields, expanded


def _make_packet(device_rtc_dt: datetime, *, piping_prob: float = 0.75, swarm_prob: float = 0.30, seq_num: int = 1) -> EdgeAcousticPacket:
    return EdgeAcousticPacket(
        hive_id_hash=hive_id_hash_from_str("660e8400-e29b-41d4-a716-446655440099"),
        device_rtc_utc_ms=int(device_rtc_dt.timestamp() * 1000.0),
        seq_num=seq_num,
        flags=FLAG_ESCALATED if piping_prob >= 0.60 else 0,
        ambient_temp_c_x100=2400,
        brood_temp_c_x100=3480,
        battery_mv=3295,
        snr_db_x100=1400,
        flatness_x10000=1200,
        hnr_db_x100=510,
        clipping_bps=20,
        cicada_ratio_x100=8,
        aci_x100=1450,
        adi_x100=195,
        band_db_x100=(-3100, -2400, -1850, -2550, -2800, -3050, -3500, -4000),
        piping_summary=(3, 1180, 690, 1, 860, 480),
        ferrari_desc=(2900, 290, 1380, 420),
        mel40_mean_q16=tuple(i * 5 - 100 for i in range(40)),
        mfcc8_delta_q8=tuple((i - 8) * 2 for i in range(16)),
        edge_probs_u8=(64, int(round(swarm_prob * 255)), int(round(piping_prob * 255)), 20),
        rssi_snr_gw=(-85, 8),
    )


def _make_iot_client() -> TestClient:
    app = FastAPI()
    acoustic_edge.register_acoustic_edge_routes(app)
    return TestClient(app)


# ---------------------------------------------------------------------------
# 1. Exact C Header <-> Python Struct Binary Layout Parity
# ---------------------------------------------------------------------------


def test_c_header_exact_184_byte_field_by_field_parity() -> None:
    header_text = HEADER_PATH.read_text(encoding="utf-8")

    assert re.search(r"#define\s+APISENSE_PACKET_MAGIC\s+0xB516U\b", header_text)
    assert re.search(r"#define\s+APISENSE_PACKET_SIZE\s+184U\b", header_text)
    assert "_Static_assert(sizeof(apisense_packet_t) == 184" in header_text
    assert "apisense_crc16_ccitt(" in header_text
    assert "apisense_packet_finalize_crc(" in header_text
    assert "apisense_packet_verify_crc(" in header_text
    assert "0x1021U" in header_text and "0xFFFFU" in header_text

    fields, c_expanded = _parse_c_packet_struct(header_text)
    py_expanded = _expand_struct_fmt(EDGE_PACKET_FMT)

    c_total_bytes = sum(sz for sz, _ in c_expanded)
    assert c_total_bytes == 184
    assert c_total_bytes == EDGE_PACKET_SIZE == struct.calcsize(EDGE_PACKET_FMT)
    assert len(c_expanded) == len(py_expanded)
    assert c_expanded == py_expanded, f"C struct layout diverges from {EDGE_PACKET_FMT}"

    # Sanity-check leading magic and trailing CRC field names
    assert fields[0] == ("uint16_t", "magic_ver", 1)
    assert fields[-1] == ("uint16_t", "crc16_ccitt", 1)


# ---------------------------------------------------------------------------
# 2. Crypto, CRC Gate, Sync Beacons & Ring Buffer Hygiene
# ---------------------------------------------------------------------------


def test_sign_apisense_payload_matches_cloud_verifier_and_rejects_empty_secret(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    secret = "p15e-test-secret-key"
    raw_body = b'{"hive_id":"hive-1","ok":true}'
    monkeypatch.setenv("APISENSE_HMAC_SECRET", secret)

    sig = sign_apisense_payload(raw_body, secret)
    assert sig == sig.lower()
    assert len(sig) == 64
    assert acoustic_edge._verify_apisense_hmac(raw_body, sig) is True
    assert acoustic_edge._verify_apisense_hmac(raw_body, f"sha256={sig}") is True
    assert acoustic_edge._verify_apisense_hmac(raw_body + b" ", sig) is False

    with pytest.raises(ValueError, match="non-empty"):
        sign_apisense_payload(raw_body, "")
    with pytest.raises(ValueError, match="non-empty"):
        sign_apisense_payload(raw_body, "   ")


def test_validate_packet_crc_and_ring_buffer_rejection(tmp_path: Path) -> None:
    valid_raw = _make_packet(datetime.now(timezone.utc)).pack_bytes()
    assert validate_packet_crc(valid_raw) is True
    assert validate_packet_crc(valid_raw[:-1]) is False

    # Flip payload bit -> CRC mismatch
    bad_crc = bytearray(valid_raw)
    bad_crc[30] ^= 0x01
    assert validate_packet_crc(bytes(bad_crc)) is False

    # Bad magic WITH recomputed valid CRC must still fail
    bad_magic = bytearray(valid_raw)
    struct.pack_into("<H", bad_magic, 0, 0xDEAD)
    struct.pack_into("<H", bad_magic, 182, crc16_ccitt(bytes(bad_magic[:182])))
    assert validate_packet_crc(bytes(bad_magic)) is False
    assert EDGE_PACKET_MAGIC_VER == 0xB516

    db_path = tmp_path / "gw_crc.sqlite3"
    with GatewayRingBuffer(db_path) as buf:
        with pytest.raises(ValueError, match="CRC-16"):
            buf.enqueue(bytes(bad_crc), hive_id="hive-1")
        assert buf.count_pending() == 0

        # Idempotent enqueue on identical (hive_id, device_rtc_utc_ms, seq_num)
        id1 = buf.enqueue(valid_raw, hive_id="hive-1")
        id2 = buf.enqueue(valid_raw, hive_id="hive-1")
        assert id1 == id2
        assert buf.count_pending() == 1

        # Confirm SQLite WAL journal mode is active
        conn = sqlite3.connect(str(db_path))
        try:
            mode = conn.execute("PRAGMA journal_mode;").fetchone()[0]
            assert str(mode).lower() == "wal"
        finally:
            conn.close()


def test_ring_buffer_30_day_expiry_pruning_and_sync_beacon_cadence(tmp_path: Path) -> None:
    base_time = datetime(2026, 11, 1, 12, 0, 0, tzinfo=timezone.utc)
    responder = SyncBeaconResponder()
    assert responder.is_due("node-1", now=base_time) is True
    beacon = responder.issue_beacon("node-1", offset_ms=100.0, now=base_time)
    assert beacon.clock_offset_ms == 100
    assert responder.is_due("node-1", now=base_time + timedelta(hours=5, minutes=59)) is False
    assert responder.is_due("node-1", now=base_time + timedelta(hours=6)) is True

    pkt_old = _make_packet(base_time, seq_num=10).pack_bytes()
    pkt_fresh = _make_packet(base_time + timedelta(days=2), seq_num=11).pack_bytes()

    with GatewayRingBuffer(tmp_path / "gw_prune.sqlite3", max_age_days=30) as buf:
        buf.enqueue(pkt_old, hive_id="hive-1", enqueued_at=base_time)
        buf.enqueue(pkt_fresh, hive_id="hive-1", enqueued_at=base_time + timedelta(days=2))
        assert buf.count_pending() == 2

        # At day 31, only the first packet is >30 days old
        deleted = buf.prune_expired(now=base_time + timedelta(days=31))
        assert deleted == 1
        assert buf.count_pending() == 1
        assert buf.fetch_pending()[0].seq_num == 11


# ---------------------------------------------------------------------------
# 3. Live Gateway <-> Cloud Endpoint Integration Test
# ---------------------------------------------------------------------------


def test_live_gateway_upload_30d_offline_packet_and_503_retry(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _RATE_LIMIT_BUCKETS.clear()
    secret = "live-integration-hmac-secret"
    monkeypatch.setenv("APISENSE_HMAC_SECRET", secret)

    now_utc = datetime.now(timezone.utc)
    thirty_days_ago = now_utc - timedelta(days=30)

    beacon_mgr = SyncBeaconResponder()
    fresh_beacon = beacon_mgr.issue_beacon("node-a", offset_ms=100.0, now=now_utc)
    assert fresh_beacon.clock_offset_ms == 100

    pkt_escalated = _make_packet(thirty_days_ago, piping_prob=0.75, swarm_prob=0.25, seq_num=77).pack_bytes()
    client = _make_iot_client()

    with GatewayRingBuffer(tmp_path / "gw_live.sqlite3", max_age_days=30) as buf:
        uploader = ApiSenseGatewayUploader(
            buf,
            endpoint_url="/api/v1/acoustic/iot-telemetry",
            hmac_secret=secret,
            http_client=client,
        )

        # Bad CRC packet must be rejected before buffering
        corrupted = bytearray(pkt_escalated)
        corrupted[12] ^= 0xFF
        with pytest.raises(ValueError, match="CRC-16"):
            uploader.ingest_packet(bytes(corrupted), hive_id="hive-99", device_id="node-a")
        assert buf.count_pending() == 0

        uploader.ingest_packet(
            pkt_escalated,
            hive_id="hive-99",
            device_id="node-a",
            sync_beacon=fresh_beacon,
            piping_prob=0.75,
            swarm_prob=0.25,
        )
        assert buf.count_pending() == 1

        results = uploader.upload_pending()
        assert len(results) == 1
        res = results[0]
        assert res.ok is True
        assert res.status_code == 200
        assert res.clock_drift_flag is False
        assert res.clock_offset_ms == 100
        assert res.upload_latency_ms is not None
        assert res.upload_latency_ms >= 29 * 86_400_000
        assert res.next_duty_cycle_min == 2
        assert res.request_audio_clip is True
        assert res.server_utc_epoch_s is not None and res.server_utc_epoch_s > 0
        assert res.response_body is not None and res.response_body["auth_mode"] == "hmac"
        assert buf.count_pending() == 0

        # HTTP 503 must retain packet in SQLite for retry
        pkt_nominal = _make_packet(now_utc, piping_prob=0.10, swarm_prob=0.10, seq_num=78).pack_bytes()
        uploader.ingest_packet(
            pkt_nominal,
            hive_id="hive-99",
            device_id="node-a",
            sync_beacon=fresh_beacon,
            piping_prob=0.10,
            swarm_prob=0.10,
        )
        assert buf.count_pending() == 1

        failing_uploader = ApiSenseGatewayUploader(
            buf,
            endpoint_url="/api/v1/acoustic/iot-telemetry",
            hmac_secret=secret,
            transport=lambda _url, _body, _hdrs: (503, '{"detail":"temporarily unavailable"}'),
        )
        fail_results = failing_uploader.upload_pending()
        assert len(fail_results) == 1
        assert fail_results[0].ok is False
        assert fail_results[0].status_code == 503
        assert buf.count_pending() == 1

        # Subsequent retry against live endpoint succeeds and clears pending queue
        retry_results = uploader.upload_pending()
        assert len(retry_results) == 1
        assert retry_results[0].ok is True
        assert retry_results[0].status_code == 200
        assert retry_results[0].next_duty_cycle_min == 15
        assert retry_results[0].request_audio_clip is False
        assert buf.count_pending() == 0
