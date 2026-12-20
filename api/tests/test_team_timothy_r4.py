"""
R4 Team & Leadership Verification Tests:
Verify Timothy Nduva is listed as both Chief AI Officer and CEO at BeeYield
and includes the exact required Chief AI Officer mandate verbatim across
frontend, structured JSON-LD, GEO/SEO docs, blog author metadata, and backend API.
"""

from __future__ import annotations

import json
from pathlib import Path
import re
import sys

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))
BACKEND_ROOT = REPO_ROOT / "backend"
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

CHIEF_AI_OFFICER_TEXT = (
    "lead the company's AI work, building Biological Intelligence: "
    "models that turn sensor, acoustic and satellite data into actionable "
    "insights for beekeepers, growers, and researchers worldwide."
)

CORE_R4_FILES = [
    "src/pages/Team.tsx",
    "src/components/beeyield/LeadershipSection.tsx",
    "index.html",
    "public/llms.txt",
    "public/index.md",
    "public/llms-full.txt",
    "src/data/blogPosts.ts",
    "backend/app/api/api_v1/endpoints/company.py",
]

ATTRIBUTION_R4_FILES = [
    "src/pages/PollinationServices.tsx",
    "src/pages/PrecisionPollination.tsx",
    "src/pages/CropsWePollinate.tsx",
    "src/pages/Diseases.tsx",
    "src/pages/InLandPollinationPlatform.tsx",
    "src/pages/OurStory.tsx",
    "src/components/beeyield/lovable_ai/BeeDiseasesPage.tsx",
    "src/lib/swahili/kamusiDiagnosticsAI.ts",
    "src/lib/esg-report.ts",
    "src/lib/impact-report.ts",
]


@pytest.mark.parametrize("rel_path", CORE_R4_FILES)
def test_core_files_list_timothy_chief_ai_officer_and_ceo_verbatim(rel_path: str) -> None:
    content = (REPO_ROOT / rel_path).read_text(encoding="utf-8")
    assert "Timothy Nduva" in content
    assert "Chief AI Officer" in content
    assert "CEO" in content
    assert CHIEF_AI_OFFICER_TEXT in content


@pytest.mark.parametrize("rel_path", ATTRIBUTION_R4_FILES)
def test_attribution_files_include_chief_ai_officer_and_ceo(rel_path: str) -> None:
    content = (REPO_ROOT / rel_path).read_text(encoding="utf-8")
    assert "Timothy Nduva" in content
    assert "Chief AI Officer" in content
    assert "CEO" in content


def test_index_html_organization_jsonld_founder_timothy() -> None:
    html = (REPO_ROOT / "index.html").read_text(encoding="utf-8")
    scripts = re.findall(
        r'<script\s+type="application/ld\+json">\s*(\{.*?\})\s*</script>',
        html,
        flags=re.DOTALL,
    )
    assert scripts, "Expected JSON-LD scripts in index.html"

    org_block = None
    for raw_json in scripts:
        parsed = json.loads(raw_json)
        if parsed.get("@type") == "Organization":
            org_block = parsed
            break

    assert org_block is not None, "Expected Organization JSON-LD block in index.html"
    founders = org_block.get("founders") or []
    assert founders, "Expected founders list in Organization JSON-LD"

    timothy = founders[0]
    assert timothy.get("name") == "Timothy Nduva"
    assert "Chief AI Officer" in timothy.get("jobTitle", "")
    assert "CEO" in timothy.get("jobTitle", "")
    assert CHIEF_AI_OFFICER_TEXT in timothy.get("description", "")


def test_kamusi_preserves_legacy_and_adds_updated_timothy_key() -> None:
    kamusi = (REPO_ROOT / "src/lib/swahili/kamusiDiagnosticsAI.ts").read_text(encoding="utf-8")
    assert '"— Timothy Nduva, Founder & CEO":' in kamusi
    assert '"— Timothy Nduva, Founder, Chief AI Officer & CEO":' in kamusi


@pytest.mark.asyncio
async def test_backend_company_team_endpoint_returns_timothy_r4(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.api.api_v1.endpoints import company as company_ep

    async def _empty_db_select(*args: object, **kwargs: object) -> list[dict[str, object]]:
        return []

    monkeypatch.setattr(company_ep, "db_select", _empty_db_select)
    members = await company_ep.team_members(token=None)
    assert len(members) >= 1

    timothy = next((m for m in members if m.get("name") == "Timothy Nduva"), None)
    assert timothy is not None
    assert "Chief AI Officer" in str(timothy.get("role", ""))
    assert "CEO" in str(timothy.get("role", ""))
    assert CHIEF_AI_OFFICER_TEXT in str(timothy.get("bio", ""))
