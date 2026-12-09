"""Canonical 6-class BeeImage taxonomy, label normalization, and scientific disclosures."""

from __future__ import annotations

from typing import Dict, List, Optional

MODEL_PACKAGE_VERSION = "2.0.0"

# Locked 6-class BeeImage (Jenny Yang, 2018) taxonomy
BEEIMAGE_CLASSES: List[str] = [
    "healthy",
    "varroa_small_hive_beetles",
    "ant_problems",
    "few_varroa_hive_beetles",
    "hive_being_robbed",
    "missing_queen",
]

CLASS_TO_IDX: Dict[str, int] = {name: i for i, name in enumerate(BEEIMAGE_CLASSES)}
IDX_TO_CLASS: Dict[int, str] = {i: name for i, name in enumerate(BEEIMAGE_CLASSES)}

CLASS_DISPLAY_NAMES: Dict[str, str] = {
    "healthy": "Healthy",
    "varroa_small_hive_beetles": "Varroa / Small Hive Beetles",
    "ant_problems": "Ant Problems",
    "few_varroa_hive_beetles": "Few Varroa / Hive Beetles",
    "hive_being_robbed": "Hive Being Robbed",
    "missing_queen": "Missing Queen",
}

# Raw BeeImage CSV string aliases -> canonical class key
LABEL_ALIASES: Dict[str, str] = {
    "healthy": "healthy",
    "varroa, small hive beetles": "varroa_small_hive_beetles",
    "varroa_small_hive_beetles": "varroa_small_hive_beetles",
    "varroa and small hive beetles": "varroa_small_hive_beetles",
    "ant problems": "ant_problems",
    "ant_problems": "ant_problems",
    "ants": "ant_problems",
    "few varroa, hive beetles": "few_varroa_hive_beetles",
    "few_varroa_hive_beetles": "few_varroa_hive_beetles",
    "few varroa and hive beetles": "few_varroa_hive_beetles",
    "hive being robbed": "hive_being_robbed",
    "hive_being_robbed": "hive_being_robbed",
    "robbed hive": "hive_being_robbed",
    "missing queen": "missing_queen",
    "missing_queen": "missing_queen",
    "queenless": "missing_queen",
}

CLASS_FIELD_ACTIONS: Dict[str, str] = {
    "healthy": "Colony sample appears morphologically healthy. Continue standard 7–14 day frame checks.",
    "varroa_small_hive_beetles": "Perform an immediate 300-bee alcohol/sugar wash to quantify Varroa load and inspect bottom board for small hive beetles.",
    "ant_problems": "Inspect hive stand legs, grease/oil barriers, and clear vegetation bridges allowing ant intrusion.",
    "few_varroa_hive_beetles": "Conduct a quantitative mite wash and inspect brood cappings early before mite populations expand.",
    "hive_being_robbed": "Reduce the hive entrance immediately, eliminate exposed syrup/comb, and check colony strength.",
    "missing_queen": "Inspect central brood frames for day-old upright eggs and emergency queen cells to confirm queen status.",
}

LIMITATIONS_DISCLOSURE = (
    "Scientific Limitations Disclosure: High stratified cross-validation accuracy on the public "
    "BeeImage dataset (controlled photography) does NOT guarantee equivalent field performance "
    "across East African Apis mellifera scutellata colonies, varied lighting, or mobile motion blur "
    "without local external validation and fine-tuning. Outputs are screening advisories and do not "
    "replace physical brood inspection, mite washes, or veterinary apicultural diagnosis."
)

IMAGENET_MEAN = (0.485, 0.456, 0.406)
IMAGENET_STD = (0.229, 0.224, 0.225)


def normalize_beeimage_label(raw_label: str) -> Optional[str]:
    """Map raw BeeImage CSV or ImageFolder folder names into the canonical 6-class taxonomy."""
    cleaned = " ".join(str(raw_label or "").strip().lower().replace("-", " ").split())
    if cleaned in LABEL_ALIASES:
        return LABEL_ALIASES[cleaned]
    underscored = cleaned.replace(" ", "_").replace(",", "")
    if underscored in LABEL_ALIASES:
        return LABEL_ALIASES[underscored]
    return None
