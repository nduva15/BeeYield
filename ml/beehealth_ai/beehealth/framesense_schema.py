"""
FrameSense 3-Pass Canonical Taxonomy & Schema (FS-3PASS-v4.0 / PRD-15)
======================================================================
Single source of truth for canonical Pass 1, Pass 2, and Pass 3 class lists,
legacy alias mappings, resolution/pipeline mode literals, and biological scale
constants for East African *Apis mellifera scutellata*.
"""

from __future__ import annotations

from typing import Dict, Literal, Tuple

SCHEMA_VERSION = "FS-3PASS-v4.0"

# Canonical Pass 1 — Comb & Brood Census (8 classes, Raw RGB ONLY)
PASS1_COMB_CLASSES: Tuple[str, ...] = (
    "capped_worker_brood",
    "capped_honey",
    "larvae",
    "nectar",
    "eggs",
    "bee_bread",
    "drone_brood",
    "empty_cell",
)

# Canonical Pass 2 — Adult Bee Census & Occlusion Mask (Raw RGB ONLY)
PASS2_BEE_CLASSES: Tuple[str, ...] = ("adult_bee",)
PASS2_CASTE_CLASSES: Tuple[str, ...] = ("worker_bee", "drone_bee", "queen_bee")

# Canonical Pass 3 — Pest, Disease & Queen Markers (Hybrid Raw + Tile CLAHE)
PASS3_ISSUE_CLASSES: Tuple[str, ...] = (
    "varroa_mite",
    "deformed_wing_bee",
    "abnormal_larva",
    "queen_cup",
    "capped_queen_cell",
    "queen_bee",
)

PASS1_BROOD_CLASSES: Tuple[str, ...] = (
    "capped_worker_brood",
    "larvae",
    "eggs",
    "drone_brood",
)

PASS1_RESERVE_CLASSES: Tuple[str, ...] = (
    "capped_honey",
    "nectar",
    "bee_bread",
)

ABNORMAL_LARVA_SUB_LABELS: Tuple[str, ...] = (
    "perforated_or_sunken_capping",
    "chalkbrood_mummy",
    "discolored_or_melted_larva",
    "sacbrood_pointed_head",
    "bald_brood_wax_moth_gallery",
)

PASS1_CLASS_TO_ID: Dict[str, int] = {
    name: idx for idx, name in enumerate(PASS1_COMB_CLASSES)
}
PASS2_CLASS_TO_ID: Dict[str, int] = {
    name: idx for idx, name in enumerate(PASS2_BEE_CLASSES)
}
PASS3_CLASS_TO_ID: Dict[str, int] = {
    name: idx for idx, name in enumerate(PASS3_ISSUE_CLASSES)
}

# Legacy comb class aliases mapped strictly to canonical Pass 1 names.
LEGACY_COMB_CLASS_ALIASES: Dict[str, str] = {
    # Identity mappings for canonical names
    **{cls_name: cls_name for cls_name in PASS1_COMB_CLASSES},
    # Legacy aliases from framesense.py, comb_cell_5cls YAML, cell_analyzer.py
    "open_larvae": "larvae",
    "bee_bread_pollen": "bee_bread",
    "worker_brood": "capped_worker_brood",
    "larva": "larvae",
    "empty": "empty_cell",
    "healthy_capped_brood": "capped_worker_brood",
    "healthy_larva": "larvae",
    "pollen_cell": "bee_bread",
    "nectar_honey_cell": "nectar",
    "egg": "eggs",
}

# Full cross-pass legacy alias table (PRD-15 Table 1.3A).
LEGACY_CLASS_ALIASES: Dict[str, str] = {
    **LEGACY_COMB_CLASS_ALIASES,
    "adult_bee": "adult_bee",
    "bee_body": "adult_bee",
    "drone_bee": "adult_bee",
    "worker": "adult_bee",
    "worker_bee": "adult_bee",
    "varroa": "varroa_mite",
    "varroa_mite": "varroa_mite",
    "deformed_wing_bee": "deformed_wing_bee",
    "abnormal_larva": "abnormal_larva",
    "suspected_disease_cell": "abnormal_larva",
    "queen_cup": "queen_cup",
    "capped_queen_cell": "capped_queen_cell",
    "queen_cell": "capped_queen_cell",
    "queen": "queen_bee",
    "queen_bee": "queen_bee",
}

# Canonical color palette (aligned with framesense_render.py / PRD-15 §4.1)
CANONICAL_CELL_COLORS: Dict[str, str] = {
    "capped_worker_brood": "#ec4899",
    "capped_honey": "#eab308",
    "larvae": "#a855f7",
    "nectar": "#fde047",
    "eggs": "#3b82f6",
    "bee_bread": "#22c55e",
    "drone_brood": "#f97316",
    "empty_cell": "#06b6d4",
    "unread": "#64748b",
}

# East African Apis mellifera scutellata biological & optical constants
SCUTELLATA_CELL_PITCH_MM: float = 4.9
SCUTELLATA_WORKER_LENGTH_MM: float = 11.5
EGG_PARALLAX_ZONE_RADIUS_NORM: float = 0.30
EGG_MIN_PX_PER_MM: float = 8.0
PEST_MIN_PX_PER_MM: float = 4.5
QUEEN_MIN_PX_PER_MM: float = 1.8

ResolutionMode = Literal["standard", "hd"]
PipelineMode = Literal["mode_a", "mode_b"]
TargetStatus = Literal[
    "evaluated",
    "INSUFFICIENT_RESOLUTION",
    "OUTSIDE_PARALLAX_CONE",
]

_UNSET = object()


def normalize_comb_class(name: str, default: object = _UNSET) -> str:
    """
    Normalize a Pass 1 comb class name or legacy alias into canonical snake_case.

    Strips surrounding whitespace and lowercases before lookup. Raises `ValueError`
    for unknown class names unless `default` is explicitly provided.
    """
    if not isinstance(name, str):
        if default is not _UNSET:
            return default  # type: ignore[return-value]
        raise ValueError(f"Expected string comb class name, got {type(name).__name__}")

    key = name.strip().lower()
    canonical = LEGACY_COMB_CLASS_ALIASES.get(key)
    if canonical is not None:
        return canonical

    if default is not _UNSET:
        return default  # type: ignore[return-value]
    raise ValueError(
        f"Unknown Pass 1 comb class {name!r}. "
        f"Expected one of {PASS1_COMB_CLASSES} or known aliases."
    )


def normalize_issue_class(name: str, default: object = _UNSET) -> str:
    """
    Normalize a Pass 3 issue/queen class name or legacy alias into canonical form.
    Raises `ValueError` for unknown names unless `default` is explicitly provided.
    """
    if not isinstance(name, str):
        if default is not _UNSET:
            return default  # type: ignore[return-value]
        raise ValueError(f"Expected string issue class name, got {type(name).__name__}")

    key = name.strip().lower()
    canonical = LEGACY_CLASS_ALIASES.get(key)
    if canonical in PASS3_ISSUE_CLASSES:
        return canonical

    if default is not _UNSET:
        return default  # type: ignore[return-value]
    raise ValueError(
        f"Unknown Pass 3 issue class {name!r}. "
        f"Expected one of {PASS3_ISSUE_CLASSES} or known aliases."
    )
