"""
BeeSound v5.0 Verified Open-Source Bioacoustic Dataset & Backbone Registry
==========================================================================
Single source of truth for commercial license governance, verified archival DOIs,
excluded/non-existent corpora guards, and honest two-tier LOHO/LOAO release gates
(aligned with `docs/PRD_BEESOUND_V5_POLLINATION_ACOUSTICS.md` Sections 2 & 4.6).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, Iterable, List, Tuple


@dataclass(frozen=True)
class BioacousticDatasetSpec:
    dataset_id: str
    name: str
    url: str
    license_spdx: str
    commercial_allowed: bool
    track: str  # "track_a_inhive" | "track_b_pollination_pam" | "hard_negative"
    primary_labels: Tuple[str, ...]
    notes: str


COMMERCIAL_APPROVED_DATASETS: Tuple[BioacousticDatasetSpec, ...] = (
    BioacousticDatasetSpec(
        dataset_id="tbon",
        name="To bee or not to bee (TBON)",
        url="https://doi.org/10.5281/zenodo.1321278",
        license_spdx="CC-BY-4.0",
        commercial_allowed=True,
        track="track_a_inhive",
        primary_labels=("bee", "no_bee"),
        notes="Foundational Bee-VAD benchmark (~12 h, 78 recordings); retrain gate with bit-exact DSP.",
    ),
    BioacousticDatasetSpec(
        dataset_id="nu_hive",
        name="NU-Hive",
        url="https://doi.org/10.5281/zenodo.2667806",
        license_spdx="CC-BY-4.0",
        commercial_allowed=True,
        track="track_a_inhive",
        primary_labels=("queen_present", "queenless", "bee", "no_bee"),
        notes="32 kHz stereo WAVs across Hive 1 & Hive 2; resample mono 16 kHz with strict hive_id.",
    ),
    BioacousticDatasetSpec(
        dataset_id="osbh",
        name="Open Source Beehives (OSBH) Audio Database",
        url="https://doi.org/10.5281/zenodo.321345",
        license_spdx="CC-BY-4.0",
        commercial_allowed=True,
        track="track_a_inhive",
        primary_labels=("active", "dormant", "swarming", "queenless"),
        notes="Swarming & queenless diversity across multiple apiary locations (LOAO folds).",
    ),
    BioacousticDatasetSpec(
        dataset_id="sbcm",
        name="Smart Bee Colony Monitor (SBCM / annajyang/beehive-sounds)",
        url="https://www.kaggle.com/datasets/annajyang/beehive-sounds",
        license_spdx="CC0-1.0",
        commercial_allowed=True,
        track="track_a_inhive",
        primary_labels=("queen_presence", "queen_status_4state"),
        notes="7,100 x 60-s ESP32+INMP441 WAVs; use verified 4-state queen status mapping (0=original, 3=absent).",
    ),
    BioacousticDatasetSpec(
        dataset_id="beepi_buzz",
        name="Kulyukin BeePi (BUZZ1, BUZZ2, BUZZ3)",
        url="https://usu.app.box.com/v/BeePiAudioData",
        license_spdx="CC-BY-4.0",
        commercial_allowed=True,
        track="hard_negative",
        primary_labels=("bee", "cricket", "noise"),
        notes="38,428 x 2-s WAVs for Bee-VAD and wind/rain/cricket false-alarm rejection.",
    ),
    BioacousticDatasetSpec(
        dataset_id="mspb_v2",
        name="MSPB & MSPB 2.0 (MuSAE Lab Longitudinal Honeybee Dataset)",
        url="https://doi.org/10.5281/zenodo.21499431",
        license_spdx="CC-BY-4.0",
        commercial_allowed=True,
        track="track_a_inhive",
        primary_labels=("varroa_infestation", "brood", "survivability", "temp_rh"),
        notes="100 colonies, 2 yrs raw WAV + phenotypes; core corpus for Tier-C Varroa screening head.",
    ),
    BioacousticDatasetSpec(
        dataset_id="biernacki_caste",
        name="Honey Bee Audio Detection (Biernacki)",
        url="https://doi.org/10.5281/zenodo.10359685",
        license_spdx="CC-BY-4.0",
        commercial_allowed=True,
        track="track_a_inhive",
        primary_labels=("worker", "drone"),
        notes="10,000 worker + 1,700 drone 1-s clips @ 44.1 kHz for seasonal drone/pre-swarm calibration.",
    ),
    BioacousticDatasetSpec(
        dataset_id="buzzdetect_osu",
        name="OSU-Bee-Lab buzzdetect Pollinator Dataset",
        url="https://doi.org/10.5281/zenodo.15644083",
        license_spdx="MIT",
        commercial_allowed=True,
        track="track_b_pollination_pam",
        primary_labels=("flight_buzz_1s", "background"),
        notes="Flower-height agricultural field recordings; Track B pollination PAM seed corpus.",
    ),
    BioacousticDatasetSpec(
        dataset_id="dryad_agri_pam",
        name="Passive Acoustic Monitoring of Bees in Agricultural Sites",
        url="https://doi.org/10.5061/dryad.sbcc2frnh",
        license_spdx="CC0-1.0",
        commercial_allowed=True,
        track="track_b_pollination_pam",
        primary_labels=("field_bee_presence", "agricultural_soundscape"),
        notes="Track B orchard/agricultural soundscape validation & negative background corpus.",
    ),
    BioacousticDatasetSpec(
        dataset_id="stingless_fiebrigi",
        name="Stingless Bee Hives (Tetragonisca fiebrigi)",
        url="https://doi.org/10.5281/zenodo.15397732",
        license_spdx="CC0-1.0",
        commercial_allowed=True,
        track="hard_negative",
        primary_labels=("stingless_bee", "pesticide_exposure"),
        notes="~9,300 x 30-s AudioMoth WAVs; out-of-distribution tropical meliponiculture reference.",
    ),
)

# Explicitly excluded datasets (license incompatibility or verified non-existent / non-beehive corpora)
EXCLUDED_DATASETS: Dict[str, str] = {
    "zenodo_14611302": "CC BY-NC-ND 4.0 license incompatible with commercial BeeYield training without permission",
    "chile_blueberry_bees": "CC BY-NC-ND 4.0 (Zenodo 14611302) incompatible with commercial training",
    "buzzbase": "Historical / no longer publicly available",
    "smartbeeco": "Commercial brand website, not a public bioacoustic dataset",
    "appbee": "Unrelated mobile/token app",
    "msp_hive": "Misidentified name — use verified MSPB / MSPB 2.0 (Zenodo 8371699 / 21499431)",
    "alayalab/audiosep-hive": "General AudioSet/Foley sound-separation corpus, NOT beehive audio",
    "jusperlee/hive-all": "General sound-separation corpus, NOT beehive audio",
}

DATASET_BY_ID: Dict[str, BioacousticDatasetSpec] = {
    ds.dataset_id: ds for ds in COMMERCIAL_APPROVED_DATASETS
}

# Honest two-tier LOHO / LOAO release gates (PRD Section 4.6)
TIER1_SINGLE_CLIP_LOHO_GATES: Dict[str, float] = {
    "min_bee_vad_pr_auc": 0.92,
    "min_bee_vad_roc_auc": 0.90,
    "max_noise_far": 0.03,
    "min_queenless_auroc": 0.78,
    "min_tooting_f1": 0.85,
    "min_quacking_f1": 0.60,
    "min_multiclass_loho_macro_f1": 0.72,
    "min_varroa_tier_c_roc_auc": 0.80,
    "min_pam_precision_1s": 0.90,
    "min_pam_recall_1s": 0.25,
    "max_ece_10bin": 0.04,
    "max_int8_macro_f1_drop": 0.01,
    "max_int8_ece_shift": 0.01,
    "max_edge_p95_latency_ms": 30.0,
}

TIER2_LONGITUDINAL_MULTIMODAL_TARGETS: Dict[str, float] = {
    "min_bee_vad_pr_auc": 0.96,
    "max_noise_far": 0.02,
    "min_queenless_auroc": 0.88,
    "min_piping_overall_f1": 0.90,
    "min_multiclass_macro_f1": 0.85,
    "min_varroa_fused_roc_auc": 0.86,
    "min_pam_precision_1s": 0.95,
    "min_pam_recall_1s": 0.30,
    "max_ece_10bin": 0.03,
    "max_edge_p95_latency_ms": 20.0,
}


def validate_manifest_corpora(corpus_ids: Iterable[str]) -> Dict[str, Any]:
    """
    Validates that every `corpus_id` in a commercial BeeSound training manifest
    is commercially licensed and not on the excluded/misidentified list.
    """
    approved: List[str] = []
    blocked: Dict[str, str] = {}
    unknown: List[str] = []

    for raw in corpus_ids:
        cid = str(raw).strip().lower()
        if not cid:
            continue
        if cid in EXCLUDED_DATASETS:
            blocked[cid] = EXCLUDED_DATASETS[cid]
        elif cid in DATASET_BY_ID and DATASET_BY_ID[cid].commercial_allowed:
            approved.append(cid)
        else:
            unknown.append(cid)

    return {
        "valid": len(blocked) == 0 and len(unknown) == 0,
        "approved": sorted(set(approved)),
        "blocked": blocked,
        "unknown": sorted(set(unknown)),
    }
