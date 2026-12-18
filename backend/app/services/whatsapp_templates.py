"""
Meta WhatsApp Business Utility Templates (v27.0) for BeeYield CEBA.
===================================================================

Defines approval-safe `UTILITY` templates and deterministic Graph API component
builders for proactive apiary alerts, daily briefs, inspection reminders, and
harvest readiness notices:
  - `ceba_hive_critical_alert` (`en`, `sw`)
  - `ceba_daily_apiary_brief` (`en`)
  - `ceba_inspection_reminder` (`en`)
  - `ceba_harvest_ready` (`en`)

All templates strictly enforce:
  - `category == "UTILITY"`
  - Zero exclamation marks (`!`)
  - Zero promotional or marketing wording
  - 3 indexed quick-reply buttons (`index`: 0, 1, 2) with <= 20-char titles
    so tapping any button reopens the 24-hour customer service window.
"""

from __future__ import annotations

from dataclasses import dataclass
import re
from typing import Any, Dict, List, Optional, Sequence, Tuple

MAX_TEMPLATE_BUTTON_TITLE_CHARS = 20
REQUIRED_QUICK_REPLY_INDICES = (0, 1, 2)

_PROMOTIONAL_PATTERN = re.compile(
    r"\b("
    r"buy\s+now|order\s+now|limited\s+time|discount|promo|promotional|"
    r"special\s+offer|flash\s+sale|exclusive\s+deal|subscribe\s+now|"
    r"win\s+a|free\s+gift|hurry|act\s+fast|save\s+\d+%"
    r")\b",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class TemplateQuickReplyButton:
    """Indexed Meta Utility Template quick-reply button definition."""

    index: int
    id: str
    title: str
    payload: str
    sub_type: str = "quick_reply"

    def __post_init__(self) -> None:
        if self.index not in REQUIRED_QUICK_REPLY_INDICES:
            raise ValueError(f"Quick-reply button index must be in {REQUIRED_QUICK_REPLY_INDICES}, got {self.index!r}")
        if not self.id or not self.id.strip():
            raise ValueError("Quick-reply button id must be non-empty")
        if not self.title or not self.title.strip():
            raise ValueError("Quick-reply button title must be non-empty")
        if len(self.title) > MAX_TEMPLATE_BUTTON_TITLE_CHARS:
            raise ValueError(
                f"Quick-reply button title {self.title!r} exceeds {MAX_TEMPLATE_BUTTON_TITLE_CHARS} chars"
            )
        if "!" in self.title:
            raise ValueError(f"Quick-reply button title {self.title!r} must not contain exclamation marks")
        if _PROMOTIONAL_PATTERN.search(self.title):
            raise ValueError(f"Quick-reply button title {self.title!r} contains promotional wording")
        if not self.payload or not self.payload.strip():
            raise ValueError("Quick-reply button payload must be non-empty")
        if self.sub_type != "quick_reply":
            raise ValueError(f"Unsupported template button sub_type: {self.sub_type!r}")

    def to_dict(self) -> Dict[str, Any]:
        return {
            "index": self.index,
            "id": self.id,
            "title": self.title,
            "payload": self.payload,
            "sub_type": self.sub_type,
        }


@dataclass(frozen=True)
class MetaUtilityTemplate:
    """Immutable Meta-approved WhatsApp Utility Template specification."""

    name: str
    language: str
    body: str
    variables: Tuple[str, ...]
    buttons: Tuple[TemplateQuickReplyButton, ...]
    category: str = "UTILITY"
    kenya_rate_usd: float = 0.0040

    def __post_init__(self) -> None:
        if self.category != "UTILITY":
            raise ValueError(f"Template {self.name!r} must have category 'UTILITY', got {self.category!r}")
        if not self.name or not self.name.strip():
            raise ValueError("Template name must be non-empty")
        if not self.language or not self.language.strip():
            raise ValueError("Template language must be non-empty")
        if not self.body or not self.body.strip():
            raise ValueError(f"Template {self.name!r} body must be non-empty")
        if "!" in self.body:
            raise ValueError(f"Template {self.name!r} ({self.language}) body must not contain exclamation marks")
        if _PROMOTIONAL_PATTERN.search(self.body):
            raise ValueError(f"Template {self.name!r} ({self.language}) body contains promotional wording")

        indices = tuple(btn.index for btn in self.buttons)
        if indices != REQUIRED_QUICK_REPLY_INDICES:
            raise ValueError(
                f"Template {self.name!r} ({self.language}) must define buttons at indices "
                f"{REQUIRED_QUICK_REPLY_INDICES}, got {indices}"
            )

        expected_placeholders = [f"{{{{{i}}}}}" for i in range(1, len(self.variables) + 1)]
        for placeholder in expected_placeholders:
            if placeholder not in self.body:
                raise ValueError(
                    f"Template {self.name!r} ({self.language}) missing placeholder {placeholder}"
                )

    def render_body(self, body_params: Sequence[str]) -> str:
        """Render the factual template body with positional parameters for logs/previews."""
        if len(body_params) != len(self.variables):
            raise ValueError(
                f"Template {self.name!r} ({self.language}) expects {len(self.variables)} body_params, "
                f"got {len(body_params)}"
            )
        rendered = self.body
        for idx, value in enumerate(body_params, start=1):
            if value is None:
                raise ValueError(f"body_params[{idx - 1}] for {self.name!r} must not be None")
            rendered = rendered.replace(f"{{{{{idx}}}}}", str(value))
        return rendered


CEBA_UTILITY_TEMPLATES: Dict[str, Dict[str, MetaUtilityTemplate]] = {
    "ceba_hive_critical_alert": {
        "en": MetaUtilityTemplate(
            name="ceba_hive_critical_alert",
            language="en",
            category="UTILITY",
            body="BeeYield Alert for Hive {{1}}: {{2}} detected ({{3}}). Recommended action: {{4}}.",
            variables=("hive_name", "alert_type", "evidence_summary", "recommended_action"),
            buttons=(
                TemplateQuickReplyButton(
                    index=0,
                    id="ack_inspecting",
                    title="Inspecting Now",
                    payload="ALERT_ACK_INSPECT",
                ),
                TemplateQuickReplyButton(
                    index=1,
                    id="confirm_kweli",
                    title="Confirm Finding",
                    payload="ALERT_CONFIRM_1",
                ),
                TemplateQuickReplyButton(
                    index=2,
                    id="request_officer",
                    title="Field Officer",
                    payload="ALERT_ESCALATE",
                ),
            ),
        ),
        "sw": MetaUtilityTemplate(
            name="ceba_hive_critical_alert",
            language="sw",
            category="UTILITY",
            body="Taarifa ya BeeYield kwa Mzinga {{1}}: {{2}} imegunduliwa ({{3}}). Hatua inayopendekezwa: {{4}}.",
            variables=("hive_name", "alert_type", "evidence_summary", "recommended_action"),
            buttons=(
                TemplateQuickReplyButton(
                    index=0,
                    id="ack_inspecting",
                    title="Nakagua Sasa",
                    payload="ALERT_ACK_INSPECT",
                ),
                TemplateQuickReplyButton(
                    index=1,
                    id="confirm_kweli",
                    title="Thibitisha 1/Kweli",
                    payload="ALERT_CONFIRM_1",
                ),
                TemplateQuickReplyButton(
                    index=2,
                    id="request_officer",
                    title="Mtaalamu Wa Mzinga",
                    payload="ALERT_ESCALATE",
                ),
            ),
        ),
    },
    "ceba_daily_apiary_brief": {
        "en": MetaUtilityTemplate(
            name="ceba_daily_apiary_brief",
            language="en",
            category="UTILITY",
            body="Daily Apiary Brief ({{1}}): {{2}} hives monitored, {{3}} active alerts. Conditions: {{4}}.",
            variables=("date_label", "hive_count", "alert_count", "weather_summary"),
            buttons=(
                TemplateQuickReplyButton(
                    index=0,
                    id="view_telemetry",
                    title="Hive Telemetry",
                    payload="BRIEF_TELEMETRY",
                ),
                TemplateQuickReplyButton(
                    index=1,
                    id="view_alerts",
                    title="Active Alerts",
                    payload="BRIEF_ALERTS",
                ),
                TemplateQuickReplyButton(
                    index=2,
                    id="log_check",
                    title="Log Inspection",
                    payload="BRIEF_LOG_ACTION",
                ),
            ),
        ),
    },
    "ceba_inspection_reminder": {
        "en": MetaUtilityTemplate(
            name="ceba_inspection_reminder",
            language="en",
            category="UTILITY",
            body="Inspection Reminder for {{1}}: {{2}} scheduled for {{3}}. Recommended window is 06:30 to 09:00 EAT.",
            variables=("hive_name", "inspection_task", "due_date"),
            buttons=(
                TemplateQuickReplyButton(
                    index=0,
                    id="log_done",
                    title="Mark Completed",
                    payload="REMINDER_DONE",
                ),
                TemplateQuickReplyButton(
                    index=1,
                    id="send_photo",
                    title="Send Comb Photo",
                    payload="REMINDER_PHOTO",
                ),
                TemplateQuickReplyButton(
                    index=2,
                    id="snooze_48h",
                    title="Reschedule 48h",
                    payload="REMINDER_SNOOZE",
                ),
            ),
        ),
    },
    "ceba_harvest_ready": {
        "en": MetaUtilityTemplate(
            name="ceba_harvest_ready",
            language="en",
            category="UTILITY",
            body=(
                "Harvest Readiness for {{1}}: {{2}} kg net weight gain recorded. "
                "Verify at least 80 percent capped comb and moisture below 18.5 percent before extraction."
            ),
            variables=("hive_name", "net_gain_kg"),
            buttons=(
                TemplateQuickReplyButton(
                    index=0,
                    id="harvest_steps",
                    title="Harvest Checklist",
                    payload="HARVEST_CHECKLIST",
                ),
                TemplateQuickReplyButton(
                    index=1,
                    id="log_harvest",
                    title="Log Harvest",
                    payload="HARVEST_LOG",
                ),
                TemplateQuickReplyButton(
                    index=2,
                    id="check_hive",
                    title="Check Telemetry",
                    payload="HARVEST_TELEMETRY",
                ),
            ),
        ),
    },
}


def get_ceba_utility_template(name: str, language: str = "en") -> MetaUtilityTemplate:
    """Resolve an approved Meta Utility Template by `(name, language)` or raise `ValueError`."""
    norm_name = (name or "").strip().lower()
    norm_lang = (language or "en").strip().lower()

    variants = CEBA_UTILITY_TEMPLATES.get(norm_name)
    if variants is None:
        raise ValueError(f"Unknown Meta Utility template: {name!r}")

    template = variants.get(norm_lang)
    if template is None:
        supported = ", ".join(sorted(variants.keys()))
        raise ValueError(
            f"Unsupported language {language!r} for template {norm_name!r}; supported: {supported}"
        )
    return template


def build_template_components(
    template: MetaUtilityTemplate,
    body_params: Sequence[str] = (),
    quick_reply_payloads: Optional[Sequence[str]] = None,
) -> List[Dict[str, Any]]:
    """
    Build Meta Graph API `template.components` payload for `send_utility_template`.

    Validates positional `body_params` against `template.variables` and emits
    indexed `quick_reply` button components (`index`: "0", "1", "2").
    """
    if isinstance(body_params, (str, bytes)):
        raise ValueError("body_params must be a sequence of parameter strings, not a bare string")

    if len(body_params) != len(template.variables):
        raise ValueError(
            f"Template {template.name!r} ({template.language}) requires {len(template.variables)} "
            f"body_params ({', '.join(template.variables)}), got {len(body_params)}"
        )

    components: List[Dict[str, Any]] = []
    if template.variables:
        text_params: List[Dict[str, str]] = []
        for idx, raw_val in enumerate(body_params):
            if raw_val is None:
                raise ValueError(f"body_params[{idx}] for template {template.name!r} cannot be None")
            text_params.append({"type": "text", "text": str(raw_val)})
        components.append({"type": "body", "parameters": text_params})

    if quick_reply_payloads is None:
        resolved_payloads = [btn.payload for btn in template.buttons]
    else:
        if isinstance(quick_reply_payloads, (str, bytes)):
            raise ValueError("quick_reply_payloads must be a sequence of strings, not a bare string")
        if len(quick_reply_payloads) != len(template.buttons):
            raise ValueError(
                f"Template {template.name!r} ({template.language}) requires {len(template.buttons)} "
                f"quick_reply_payloads, got {len(quick_reply_payloads)}"
            )
        resolved_payloads = []
        for idx, raw_payload in enumerate(quick_reply_payloads):
            if raw_payload is None or not str(raw_payload).strip():
                raise ValueError(f"quick_reply_payloads[{idx}] must be non-empty")
            resolved_payloads.append(str(raw_payload).strip())

    for btn, payload in zip(template.buttons, resolved_payloads, strict=True):
        components.append(
            {
                "type": "button",
                "sub_type": btn.sub_type,
                "index": str(btn.index),
                "parameters": [{"type": "payload", "payload": payload}],
            }
        )

    return components


__all__ = [
    "CEBA_UTILITY_TEMPLATES",
    "MAX_TEMPLATE_BUTTON_TITLE_CHARS",
    "MetaUtilityTemplate",
    "REQUIRED_QUICK_REPLY_INDICES",
    "TemplateQuickReplyButton",
    "build_template_components",
    "get_ceba_utility_template",
]
