"""
Nightly "Dreaming" Memory Consolidator (02:00 AM EAT) & 06:30 AM Morning Brief.

Reads a farmer's last 24h of WhatsApp transcripts, FrameSense inspections, and
completed `workforce_tasks` outcomes, merges duplicates, resolves stale
contradictions (e.g., replacing "queenless" once a newer FrameSense photo
confirms eggs), and writes a **staged, versioned snapshot** (`ceba_memory_versions`)
instead of mutating live memory in place.
"""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional

_HIVE_ID_RE = re.compile(r"\b([A-Z]{2,5}[- ]?H?\d{1,3}|HIVE\s*\d{1,3})\b", re.IGNORECASE)

# Opposing hive status pairs where a newer authoritative signal supersedes an older fact
_CONTRADICTION_GROUPS = (
    ({"queenless", "no queen", "missing queen", "hakuna malkia"}, {"queenright", "eggs confirmed", "queen present", "mayai yapo", "eggs"}),
    ({"swarming", "swarm risk", "queen cells"}, {"post-swarm", "split completed", "resolved"}),
)


def _normalize_key(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9\s-]", "", text.lower())).strip()


def _extract_hive_id(text: str, fallback: Optional[str] = None) -> Optional[str]:
    if fallback:
        return str(fallback).strip().upper()
    m = _HIVE_ID_RE.search(text or "")
    return m.group(1).upper().replace(" ", "-") if m else None


def _polarity_group(text: str) -> Optional[tuple[int, int]]:
    low = (text or "").lower()
    for grp_idx, (neg_terms, pos_terms) in enumerate(_CONTRADICTION_GROUPS):
        if any(t in low for t in pos_terms):
            return (grp_idx, 1)
        if any(t in low for t in neg_terms):
            return (grp_idx, 0)
    return None


@dataclass(frozen=True)
class MemoryFact:
    fact_id: str
    text: str
    hive_id: Optional[str]
    source: str  # "existing" | "chat" | "framesense" | "workforce_task"
    observed_at_utc: str
    superseded_by: Optional[str] = None


@dataclass
class MemorySnapshot:
    version_id: str
    owner_farmer_id: str
    version_number: int
    consolidation_date: str
    facts: List[Dict[str, Any]]
    contradictions_resolved: List[Dict[str, Any]]
    morning_brief_en: str
    morning_brief_sw: str
    source_counts: Dict[str, int] = field(default_factory=dict)
    created_at_utc: str = field(
        default_factory=lambda: datetime.now(timezone.utc).isoformat()
    )

    def to_db_row(self) -> Dict[str, Any]:
        return {
            "version_id": self.version_id,
            "owner_farmer_id": self.owner_farmer_id,
            "version_number": self.version_number,
            "consolidation_date": self.consolidation_date,
            "facts_json": self.facts,
            "contradictions_json": self.contradictions_resolved,
            "morning_brief_en": self.morning_brief_en,
            "morning_brief_sw": self.morning_brief_sw,
            "source_counts_json": self.source_counts,
        }


class DreamingMemoryConsolidator:
    """Staged, append-only nightly memory consolidation worker."""

    def __init__(self) -> None:
        self._versions_by_farmer: Dict[str, List[MemorySnapshot]] = {}

    def get_versions(self, farmer_id: str) -> List[MemorySnapshot]:
        return list(self._versions_by_farmer.get(str(farmer_id), ()))

    def consolidate(
        self,
        *,
        owner_farmer_id: str,
        existing_facts: Optional[List[Dict[str, Any]]] = None,
        recent_chats: Optional[List[Dict[str, Any]]] = None,
        framesense_events: Optional[List[Dict[str, Any]]] = None,
        completed_tasks: Optional[List[Dict[str, Any]]] = None,
        consolidation_date: Optional[date] = None,
    ) -> MemorySnapshot:
        """
        Consolidate daily signals into a new versioned `MemorySnapshot`.
        Never mutates `existing_facts` or previously stored snapshots.
        """
        farmer_key = str(owner_farmer_id)
        existing_list = list(existing_facts or ())
        chat_list = list(recent_chats or ())
        fs_list = list(framesense_events or ())
        task_list = list(completed_tasks or ())

        # Priority order: existing < chat < workforce_task < framesense (visual evidence)
        source_rank = {"existing": 1, "chat": 2, "workforce_task": 3, "framesense": 4}
        candidates: List[Dict[str, Any]] = []

        for item in existing_list:
            text = str(item.get("text") or "").strip()
            if text:
                candidates.append(
                    {
                        "fact_id": str(item.get("fact_id") or f"mem_{uuid.uuid4().hex[:8]}"),
                        "text": text,
                        "hive_id": _extract_hive_id(text, item.get("hive_id")),
                        "source": "existing",
                        "observed_at_utc": str(
                            item.get("observed_at_utc") or datetime.now(timezone.utc).isoformat()
                        ),
                    }
                )

        for chat in chat_list:
            text = str(chat.get("text") or chat.get("content") or "").strip()
            if text:
                candidates.append(
                    {
                        "fact_id": f"mem_{uuid.uuid4().hex[:8]}",
                        "text": text[:280],
                        "hive_id": _extract_hive_id(text, chat.get("hive_id")),
                        "source": "chat",
                        "observed_at_utc": str(
                            chat.get("timestamp_utc") or datetime.now(timezone.utc).isoformat()
                        ),
                    }
                )

        for task in task_list:
            result = task.get("result") or task.get("result_json") or {}
            summary = str(result.get("summary") or task.get("summary") or "").strip()
            if not summary and isinstance(result, dict) and result:
                items = result.get("items") or ""
                supplier = result.get("supplier") or ""
                total = result.get("kes_total")
                parts = [p for p in (supplier, str(items) if items else "") if p]
                if total is not None:
                    parts.append(f"KES {total}")
                summary = " | ".join(parts)
            if summary:
                hive_id = _extract_hive_id(
                    summary,
                    task.get("hive_id") or (task.get("brief_json") or {}).get("hive_id"),
                )
                candidates.append(
                    {
                        "fact_id": f"mem_{uuid.uuid4().hex[:8]}",
                        "text": summary[:280],
                        "hive_id": hive_id,
                        "source": "workforce_task",
                        "observed_at_utc": str(
                            task.get("updated_at") or datetime.now(timezone.utc).isoformat()
                        ),
                    }
                )

        for fs in fs_list:
            summary = str(fs.get("summary") or "").strip()
            if not summary:
                hive_label = fs.get("hive_id") or "Hive"
                bits = [f"{hive_label} FrameSense"]
                if fs.get("eggs_confirmed"):
                    bits.append("eggs confirmed (queenright)")
                if fs.get("capped_queen_cells"):
                    bits.append(f"{fs['capped_queen_cells']} capped queen cells")
                if fs.get("adult_bee_count") is not None:
                    bits.append(f"{fs['adult_bee_count']} adult bees")
                summary = ": ".join([bits[0], ", ".join(bits[1:])]) if len(bits) > 1 else bits[0]
            candidates.append(
                {
                    "fact_id": f"mem_{uuid.uuid4().hex[:8]}",
                    "text": summary[:280],
                    "hive_id": _extract_hive_id(summary, fs.get("hive_id")),
                    "source": "framesense",
                    "observed_at_utc": str(
                        fs.get("inspected_at_utc") or datetime.now(timezone.utc).isoformat()
                    ),
                }
            )

        # 1. Deduplicate identical normalized facts (keep highest-authority source / latest)
        deduped: Dict[tuple[Optional[str], str], Dict[str, Any]] = {}
        for cand in candidates:
            key = (cand["hive_id"], _normalize_key(cand["text"]))
            prev = deduped.get(key)
            if prev is None:
                deduped[key] = dict(cand)
            else:
                prev_rank = source_rank.get(prev["source"], 0)
                cand_rank = source_rank.get(cand["source"], 0)
                if cand_rank > prev_rank or (
                    cand_rank == prev_rank and cand["observed_at_utc"] >= prev["observed_at_utc"]
                ):
                    deduped[key] = dict(cand)

        facts_list = list(deduped.values())

        # 2. Resolve per-hive contradictions (e.g., older "queenless" vs newer "eggs confirmed")
        contradictions: List[Dict[str, Any]] = []
        superseded_ids: set[str] = set()

        by_hive: Dict[Optional[str], List[Dict[str, Any]]] = {}
        for fact in facts_list:
            by_hive.setdefault(fact["hive_id"], []).append(fact)

        for hive_id, hive_facts in by_hive.items():
            if hive_id is None:
                continue
            for i in range(len(hive_facts)):
                for j in range(i + 1, len(hive_facts)):
                    a, b = hive_facts[i], hive_facts[j]
                    if a["fact_id"] in superseded_ids or b["fact_id"] in superseded_ids:
                        continue
                    pa, pb = _polarity_group(a["text"]), _polarity_group(b["text"])
                    if pa is None or pb is None or pa[0] != pb[0] or pa[1] == pb[1]:
                        continue
                    rank_a = (source_rank.get(a["source"], 0), a["observed_at_utc"])
                    rank_b = (source_rank.get(b["source"], 0), b["observed_at_utc"])
                    winner, loser = (a, b) if rank_a >= rank_b else (b, a)
                    superseded_ids.add(loser["fact_id"])
                    contradictions.append(
                        {
                            "hive_id": hive_id,
                            "superseded_text": loser["text"],
                            "superseded_source": loser["source"],
                            "kept_text": winner["text"],
                            "kept_source": winner["source"],
                        }
                    )

        active_facts = [f for f in facts_list if f["fact_id"] not in superseded_ids]

        # 3. Compose concise 06:30 AM Morning Apiary Brief (EN & SW)
        highlights_en = [f["text"] for f in active_facts if f["source"] != "existing"][:3]
        if not highlights_en:
            highlights_en = [f["text"] for f in active_facts[:3]]

        brief_en = (
            "Morning Apiary Brief: " + "; ".join(highlights_en) + "."
            if highlights_en
            else "Morning Apiary Brief: No new alerts overnight. Continue routine checks."
        )
        brief_sw = (
            "Muhtasari wa Asubuhi: " + "; ".join(highlights_en) + "."
            if highlights_en
            else "Muhtasari wa Asubuhi: Hakuna tahadhari mpya usiku. Endelea na ukaguzi wa kawaida."
        )

        prev_versions = self._versions_by_farmer.get(farmer_key, [])
        next_version = (prev_versions[-1].version_number + 1) if prev_versions else 1
        snap_date = (consolidation_date or datetime.now(timezone.utc).date()).isoformat()

        snapshot = MemorySnapshot(
            version_id=f"mver_{uuid.uuid4().hex[:12]}",
            owner_farmer_id=farmer_key,
            version_number=next_version,
            consolidation_date=snap_date,
            facts=active_facts,
            contradictions_resolved=contradictions,
            morning_brief_en=brief_en[:900],
            morning_brief_sw=brief_sw[:900],
            source_counts={
                "existing": len(existing_list),
                "chat": len(chat_list),
                "framesense": len(fs_list),
                "workforce_task": len(task_list),
            },
        )
        self._versions_by_farmer.setdefault(farmer_key, []).append(snapshot)
        return snapshot
