"""
Automated Proof Suite for Ceba AI — Africa/East Africa Bloom Phenology,
Pollination Science, Tropical Honey Harvesting, and Full IoT Telemetry Sync.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from api._beegpt import (
    build_beegpt_system_prompt as vercel_build_prompt,
    compact_telemetry_context as vercel_compact_ctx,
)
from api._ceba_knowledge import build_rag_context_block as vercel_rag
from backend.app.services.beegpt_public_service import (
    build_beegpt_system_prompt as backend_build_prompt,
    compact_telemetry_context as backend_compact_ctx,
)
from backend.app.services.ceba_knowledge import build_rag_context_block as backend_rag


REPO_ROOT = Path(__file__).resolve().parents[2]


class TestCebaAfricaKnowledgeBaseSync:
    def test_backend_and_vercel_knowledge_bases_match_with_210_plus_entries(self) -> None:
        backend_kb = json.loads(
            (REPO_ROOT / "backend/app/data/ceba_unified_knowledge.json").read_text(encoding="utf-8")
        )
        vercel_kb = json.loads(
            (REPO_ROOT / "api/_ceba_knowledge.json").read_text(encoding="utf-8")
        )
        assert backend_kb["entry_count"] >= 210
        assert vercel_kb["entry_count"] == backend_kb["entry_count"]
        assert len(backend_kb["entries"]) == backend_kb["entry_count"]
        assert len(vercel_kb["entries"]) == vercel_kb["entry_count"]

    @pytest.mark.parametrize(
        ("query", "expected_proof"),
        [
            ("Kenya bimodal bloom calendar Acacia Croton Grevillea Coffee", "Croton megalocarpus"),
            ("Baringo Prosopis juliflora Mathenge Langstroth honey yield kg per hive", "15 – 30 kg"),
            ("Uganda Rwanda Burundi Calliandra Eucalyptus bloom calendar", "Calliandra calothyrsus"),
            ("Tanzania Miombo woodland Brachystegia Julbernardia honey flow", "Brachystegia"),
            ("Ethiopia Tigray Guizotia Kaffa Schefflera abyssinica bloom", "Schefflera abyssinica"),
            ("West Africa Vitellaria paradoxa shea Parkia biglobosa cashew bloom", "Vitellaria paradoxa"),
            ("Southern Africa Cape Fynbos Erica Protea Citrus bloom calendar", "Cape Fynbos"),
            ("Africa nectar Brix honey potential kg per hectare Acacia Eucalyptus", "100 – 200+ kg/ha"),
            ("ICIPE Kenya avocado pollination economic value Kasina benefit cost ratio", "66 million"),
            ("East Africa stingless bees Meliponula Hypotrigona greenhouse pollination", "Meliponula"),
            ("IPPM pesticide spray safety evening dusk pollinator protection", "after 18:00"),
            ("KEBS KS EAS 36 honey moisture HMF diastase electrical conductivity export", "KS EAS 36:2020"),
            ("honeybee barometric pressure drop storm rush Brix brood temperature WCRAW", "Storm Rush"),
        ],
    )
    def test_rag_retrieves_peer_reviewed_africa_proof(
        self, query: str, expected_proof: str
    ) -> None:
        b_rag = backend_rag(query)
        v_rag = vercel_rag(query)
        assert expected_proof.lower() in b_rag.lower(), f"Backend RAG missed '{expected_proof}' for '{query}'"
        assert expected_proof.lower() in v_rag.lower(), f"Vercel RAG missed '{expected_proof}' for '{query}'"


class TestCebaFullIoTAndPhenologyPromptSync:
    def _sample_rich_context(self) -> dict:
        return {
            "user": {
                "id": "usr-customer-101",
                "name": "Amina Mwangi",
                "email": "amina@farm.ke",
                "isTimothy": False,
                "isGuest": False,
                "totalHives": 12,
                "activeHives": 12,
                "totalYieldKg": 185.5,
                "totalBatches": 6,
            },
            "apiaries": [
                {
                    "id": "ap-101",
                    "name": "Murang'a Avocado Ridge",
                    "location_name": "Murang'a County, Kenya",
                    "hive_count": 12,
                    "forage_type": "Avocado, Macadamia, Grevillea",
                }
            ],
            "hives": [
                {
                    "hive_code": "MRG-001",
                    "apiary_name": "Murang'a Avocado Ridge",
                    "hive_type": "Langstroth",
                    "status": "active",
                    "frame_count": 10,
                    "brood_frames": 7,
                    "has_sensors": True,
                    "latest_temp": 37.4,
                    "latest_humidity": 78.0,
                    "latest_weight": 26.2,
                }
            ],
            "harvests": [],
            "weatherByApiary": {
                "ap-101": {
                    "apiaryName": "Murang'a Avocado Ridge",
                    "outsideTemp": 26,
                    "outsideHumidity": 64,
                    "outsideWind": 11,
                    "pressureHpa": 1007.2,
                    "pressureDelta3hHpa": -3.6,
                    "pressureTrend": "rapid_drop",
                    "next24hRainMm": 14.2,
                    "nectarBrixOutlook": "Optimal 30–50% Brix nectar window",
                }
            },
            "syncedDevices": [
                {
                    "serial": "APS-MRG-001",
                    "name": "Apisense Sentinel #1",
                    "hiveCode": "MRG-001",
                    "syncStatus": "online",
                    "batteryPct": 16,
                    "rssiDbm": -88,
                    "broodTempC": 37.4,
                    "internalHumidityPct": 78.0,
                    "pressureHpa": 1007.2,
                    "hiveWeightKg": 26.2,
                    "acousticHz": 512,
                    "acousticVerdict": "prime_swarm_500_600hz",
                    "lastReport": "2026-12-13T15:00:00Z",
                }
            ],
            "forageZones": [
                {
                    "zone_name": "Murang'a Avocado Ridge — Apiary Forage",
                    "flora_type": "Avocado, Macadamia, Grevillea",
                    "apiary_id": "ap-101",
                    "radius_km": 2.0,
                    "density_score": 0.85,
                    "season": "Current Bloom Peak",
                }
            ],
            "sensorDeltas": [
                {
                    "hiveId": "hv-1",
                    "hiveCode": "MRG-001",
                    "tempDeltaC": -1.8,
                    "humidityDeltaPct": 9.5,
                    "pressureDeltaHpa": -3.6,
                    "weightDeltaKg": -1.35,
                    "wcrawGPerDay": -680,
                    "windowHours": 24.0,
                    "sampleCount": 12,
                }
            ],
            "anomalies": [
                {
                    "severity": "critical",
                    "category": "acoustic",
                    "target": "MRG-001",
                    "metric": "512 Hz",
                    "summary": "Ferrari prime swarm acoustic band (512 Hz).",
                    "recommendedAction": "Inspect immediately for charged swarm cells.",
                }
            ],
            "bloomPhenology": {
                "cropId": "avocado",
                "cropName": "Avocado (Hass)",
                "stageLabel": "Peak Bloom (78% intensity)",
                "intensity": 78,
                "region": "Murang'a County",
            },
            "pollinationScenario": {
                "sourceTool": "pollination-engine",
                "cropId": "avocado",
                "acres": 10.0,
                "hives": 12,
                "optimalHives": 20,
                "gapHives": 8,
                "yieldLiftPct": 19.4,
            },
            "timestamp": "2026-12-13T15:10:00Z",
        }

    @pytest.mark.parametrize(
        ("compact_fn", "prompt_fn"),
        [
            (backend_compact_ctx, backend_build_prompt),
            (vercel_compact_ctx, vercel_build_prompt),
        ],
    )
    def test_compact_and_prompt_preserve_every_iot_anomaly_pressure_bloom_and_pollination_field(
        self, compact_fn, prompt_fn
    ) -> None:
        raw_ctx = self._sample_rich_context()
        compacted = compact_fn(raw_ctx)

        # Verify zero stripping of critical fields
        assert compacted["hives_sample"][0]["latest_humidity"] == 78.0
        assert compacted["syncedDevices"][0]["pressureHpa"] == 1007.2
        assert compacted["syncedDevices"][0]["rssiDbm"] == -88
        assert compacted["forageZones"][0]["flora_type"] == "Avocado, Macadamia, Grevillea"
        assert compacted["sensorDeltas"][0]["wcrawGPerDay"] == -680
        assert compacted["anomalies"][0]["metric"] == "512 Hz"
        assert compacted["bloomPhenology"]["stageLabel"] == "Peak Bloom (78% intensity)"
        assert compacted["pollinationScenario"]["optimalHives"] == 20

        # Even without "my", a bloom/pollination/anomaly query injects the authenticated user's live context
        prompt = prompt_fn(
            compacted,
            user_query="Check anomalies, barometric pressure drop, bloom phenology, and pollination readiness",
        )
        for token in (
            "1007.2",
            "rapid_drop",
            "512 Hz",
            "-680",
            "Avocado, Macadamia, Grevillea",
            "Peak Bloom (78% intensity)",
            "optimalHives",
        ):
            assert token in prompt, f"Expected live telemetry token '{token}' in Ceba system prompt"
