"""Canonical 6-class BeeImage taxonomy, label normalization, and scientific disclosures."""

from __future__ import annotations

from typing import Dict, List, Optional, Sequence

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
    "few varrao, hive beetles": "few_varroa_hive_beetles",
    "few_varroa_hive_beetles": "few_varroa_hive_beetles",
    "few_varrao_hive_beetles": "few_varroa_hive_beetles",
    "few varroa and hive beetles": "few_varroa_hive_beetles",
    "few varrao and hive beetles": "few_varroa_hive_beetles",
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

# PRD-06 (BV-VAL-AL-v3.0) Mandatory Clinical Governance Disclosure
CLINICAL_GOVERNANCE_DISCLOSURE = (
    "Clinical Governance Disclosure: BeeVision (BV-DET-v3.0) and Edge Sound (BS-ACOUSTIC-v5.0) are "
    "non-invasive early screening systems and do not replace confirmatory physical diagnostics: "
    "perform a 300-bee alcohol/soap wash for Varroa treatment thresholds (<2% acceptable, 2-3% caution, "
    ">3% colony loss risk), matchstick ropiness / microscopy for AFB/EFB, and refractometer (<18.5% "
    "moisture) testing prior to harvest."
)

# PRD-02 (BV-DET-v3.0) 8-Class Multi-Label Sigmoid Pathology Taxonomy
# Explicitly removes standalone `missing_queen` from single-photo vision output.
MULTILABEL_PATHOLOGY_CLASSES: List[str] = [
    "varroa_visible",
    "dwv_visible",
    "small_hive_beetle",
    "ant_intrusion",
    "wax_moth",
    "robbing_behavior",
    "brood_anomaly",
    "heat_bearding",
]

MULTILABEL_DISPLAY_NAMES: Dict[str, str] = {
    "varroa_visible": "Phoretic Varroa Visible",
    "dwv_visible": "Deformed Wing Virus (DWV)",
    "small_hive_beetle": "Small Hive Beetle (SHB)",
    "ant_intrusion": "Ant Intrusion",
    "wax_moth": "Wax Moth / Larvae",
    "robbing_behavior": "Robbing Behavior",
    "brood_anomaly": "Brood Pattern Anomaly",
    "heat_bearding": "Heat Bearding / Thermal Stress",
}

MULTILABEL_FIELD_ACTIONS: Dict[str, str] = {
    "varroa_visible": "Confirm Varroa load with a 300-bee alcohol/soap wash before applying organic IPM treatment.",
    "dwv_visible": "DWV strongly correlates with elevated Varroa; run a 300-bee alcohol/soap wash immediately.",
    "small_hive_beetle": "Inspect bottom board and corner frames for SHB adults/larvae; reduce excess comb space.",
    "ant_intrusion": "Refresh hive stand oil/grease barriers and clear grass or branch bridges immediately.",
    "wax_moth": "Remove heavily webbed/unoccupied combs and consolidate colony onto frames bees can defend.",
    "robbing_behavior": "Reduce hive entrance immediately and eliminate any exposed syrup or burr comb.",
    "brood_anomaly": "Review Colony & Comb Stress Advisory hypotheses (hygienic Varroa uncapping, chilled/starved brood, chalkbrood/EFB, comb wax age) before blaming the queen.",
    "heat_bearding": "Add overhead shade, verify nearby clean water floaters, and improve upper hive ventilation.",
}

# PRD-02 Mode A: Entrance Cascade + Micro-Classifier + Mode B Brood Segmentation classes
ENTRANCE_DETECTOR_CLASSES: List[str] = [
    "bee_body",
    "corbicular_pollen",
    "small_hive_beetle",
    "ant",
    "wasp_predator",
]

MICRO_CLASSIFIER_CLASSES: List[str] = [
    "phoretic_varroa",
    "deformed_wing",
    "chalkbrood_debris",
]

BROOD_SEGMENTATION_CLASSES: Dict[int, str] = {
    0: "background",
    1: "capped_worker_brood",
    2: "empty_cells_within_brood_arc",
    3: "capped_honey",
    4: "pollen_cells",
}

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


def normalize_class_names(raw_classes: Sequence[str]) -> List[str]:
    """Normalize a list of metadata class names while preserving exact logit index order."""
    return [normalize_beeimage_label(c) or str(c).strip() for c in raw_classes]
