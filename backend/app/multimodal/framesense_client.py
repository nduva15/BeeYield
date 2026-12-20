"""HTTP client for the FrameSense v2 multimodal comb-analysis microservice.

Reads ``FRAMESENSE_SERVICE_URL`` lazily via ``os.getenv`` inside ``__init__`` /
request methods so importing this module never fails in CI or unit tests where
the environment variable is unset.
"""

from __future__ import annotations

import base64
import binascii
import os
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

import httpx


@dataclass(frozen=True)
class FrameSenseV2Result:
    """Typed response contract from FrameSense v1/v2 comb analysis endpoints."""

    ok: bool
    gate_passed: bool = True
    resolution_mode: str = "hd"
    readable_pct: Optional[float] = None
    cells: List[Dict[str, Any]] = field(default_factory=list)
    bees: List[Dict[str, Any]] = field(default_factory=list)
    issues: List[Dict[str, Any]] = field(default_factory=list)
    overlay_endpoint: Optional[str] = None
    advisory: Optional[str] = None
    raw: Dict[str, Any] = field(default_factory=dict)
    tier: Optional[str] = None
    pipeline_mode: Optional[str] = None
    overlay_image_b64: Optional[str] = None
    overlay_bytes: Optional[bytes] = None
    bee_count: Optional[int] = None
    diagnostics: Dict[str, Any] = field(default_factory=dict)
    rejection_reasons: List[str] = field(default_factory=list)


def _decode_b64_image(raw_b64: Optional[str]) -> Optional[bytes]:
    if not raw_b64 or not isinstance(raw_b64, str):
        return None
    text = raw_b64.strip()
    if not text:
        return None
    if "," in text and text.lower().startswith("data:"):
        text = text.split(",", 1)[1].strip()
    try:
        decoded = base64.b64decode(text, validate=False)
        return decoded if decoded else None
    except (binascii.Error, ValueError):
        return None


def _is_optical_rejection_body(body: Dict[str, Any]) -> bool:
    if not isinstance(body, dict):
        return False
    if body.get("gate_passed") is False:
        return True
    tier_val = str(body.get("tier") or (body.get("opticalGate") or {}).get("tier") or (body.get("gate") or {}).get("tier") or "").strip().lower()
    if tier_val == "rejected":
        return True
    if "rejection_reasons" in body or "gate" in body or "opticalGate" in body:
        return True
    return False


class FrameSenseClient:
    """Async HTTP client for FrameSense comb photo analysis and overlays."""

    def __init__(
        self,
        base_url: Optional[str] = None,
        timeout_seconds: float = 30.0,
        client: Optional[httpx.AsyncClient] = None,
        internal_token: Optional[str] = None,
    ) -> None:
        raw_url = base_url if base_url is not None else os.getenv("FRAMESENSE_SERVICE_URL", "")
        self.base_url = raw_url.strip().rstrip("/")
        self.timeout_seconds = timeout_seconds
        self._client = client
        self.internal_token = internal_token

    def _resolve_headers(self) -> Dict[str, str]:
        token = (
            self.internal_token
            if self.internal_token is not None
            else os.getenv("FRAMESENSE_INTERNAL_TOKEN", "")
        )
        clean_token = str(token or "").strip()
        if clean_token:
            return {"X-Internal-Token": clean_token}
        return {}

    def _require_base_url(self) -> str:
        url = self.base_url or os.getenv("FRAMESENSE_SERVICE_URL", "").strip().rstrip("/")
        if not url:
            raise RuntimeError(
                "FRAMESENSE_SERVICE_URL is not configured; set the environment variable "
                "or pass base_url to FrameSenseClient()."
            )
        self.base_url = url
        return url

    @staticmethod
    def _parse_response_body(body: Dict[str, Any], *, language: str = "en", status_code: int = 200) -> FrameSenseV2Result:
        lang = "sw" if str(language or "").strip().lower().startswith("sw") else "en"

        # 1) CombTriageApiResponse (services/ml-api /v1/analyze/comb)
        if "opticalGate" in body or "overlayImageB64" in body or "beeCount" in body:
            optical_gate = body.get("opticalGate") if isinstance(body.get("opticalGate"), dict) else {}
            tier_raw = optical_gate.get("tier") or body.get("tier")
            tier_str = str(tier_raw) if tier_raw is not None else None
            gate_passed = (
                status_code != 422
                and str(tier_str or "").strip().lower() != "rejected"
                and body.get("gate_passed", True) is not False
            )
            degraded = optical_gate.get("degraded_resolution")
            res_mode = str(
                optical_gate.get("resolution_mode")
                or ("rejected" if not gate_passed else ("standard" if degraded else "hd"))
            )
            pipeline_mode = str(
                optical_gate.get("pipeline_mode")
                or ("rejected" if not gate_passed else ("mode_a" if res_mode == "standard" else "mode_b"))
            )
            coaching = optical_gate.get("coaching") if isinstance(optical_gate.get("coaching"), dict) else {}
            advisory = (
                coaching.get(lang)
                or coaching.get("en")
                or body.get("advisory")
                or body.get("detail")
            )
            overlay_b64 = body.get("overlayImageB64") or body.get("overlay_image_b64")
            overlay_bytes = _decode_b64_image(overlay_b64)
            bee_info = body.get("beeCount") if isinstance(body.get("beeCount"), dict) else {}
            bee_count_raw = bee_info.get("totalVisibleBees")
            bee_count = int(bee_count_raw) if isinstance(bee_count_raw, (int, float)) else None
            comb_cov = bee_info.get("combCoveragePct")
            readable_pct = (
                round(max(0.0, min(100.0, 100.0 - float(comb_cov))), 1)
                if isinstance(comb_cov, (int, float))
                else body.get("readable_pct")
            )

            dots_payload = body.get("framesenseDots") if isinstance(body.get("framesenseDots"), dict) else {}
            dots = dots_payload.get("dots") if isinstance(dots_payload.get("dots"), list) else []
            cells: List[Dict[str, Any]] = []
            bees: List[Dict[str, Any]] = []
            issues: List[Dict[str, Any]] = []
            for dot in dots:
                if not isinstance(dot, dict):
                    continue
                layer = str(dot.get("layer") or "")
                cat = str(dot.get("category") or "")
                if layer == "organisms" or cat == "adult_bee":
                    bees.append(dot)
                elif layer == "threats":
                    issues.append(dot)
                else:
                    cells.append(dot)
            if not issues and isinstance(body.get("detections"), list):
                issues = [
                    d for d in body["detections"]
                    if isinstance(d, dict) and str(d.get("className") or d.get("label") or "").lower() not in ("adult_bee", "worker", "drone")
                ]

            rej_reasons = list(optical_gate.get("rejection_reasons") or body.get("rejection_reasons") or [])
            if not rej_reasons and optical_gate.get("causeCode") and not gate_passed:
                rej_reasons = [str(optical_gate["causeCode"])]

            return FrameSenseV2Result(
                ok=bool(body.get("ok", gate_passed)) and status_code != 422,
                gate_passed=gate_passed,
                resolution_mode=res_mode,
                readable_pct=readable_pct,
                cells=cells,
                bees=bees,
                issues=issues,
                overlay_endpoint=body.get("overlay_url") or body.get("overlay_endpoint"),
                advisory=str(advisory) if advisory else None,
                raw=body,
                tier=tier_str,
                pipeline_mode=pipeline_mode,
                overlay_image_b64=overlay_b64,
                overlay_bytes=overlay_bytes,
                bee_count=bee_count,
                diagnostics=body,
                rejection_reasons=rej_reasons,
            )

        # 2) backend/app/vision/service.py (/v1/analyze/comb: {tier, gate, diagnostics, overlay_url})
        if "diagnostics" in body or "overlay_url" in body or "gate" in body:
            diag = body.get("diagnostics") if isinstance(body.get("diagnostics"), dict) else {}
            gate_dict = body.get("gate") if isinstance(body.get("gate"), dict) else {}
            tier_raw = body.get("tier") or diag.get("tier") or gate_dict.get("tier")
            tier_str = str(tier_raw) if tier_raw is not None else None
            gate_passed = (
                status_code != 422
                and bool(body.get("gate_passed", diag.get("gate_passed", str(tier_str or "").upper() != "REJECTED")))
            )
            res_mode = str(
                body.get("resolution_mode")
                or diag.get("resolution_mode")
                or gate_dict.get("resolution_mode")
                or ("rejected" if not gate_passed else "hd")
            )
            pipeline_mode = str(
                gate_dict.get("pipeline_mode")
                or ("rejected" if not gate_passed else ("mode_a" if res_mode == "standard" else "mode_b"))
            )
            adult_bees = diag.get("adult_bees") if isinstance(diag.get("adult_bees"), dict) else {}
            bee_count_raw = adult_bees.get("count")
            bee_count = int(bee_count_raw) if isinstance(bee_count_raw, (int, float)) else None
            bee_cov = adult_bees.get("bee_coverage_pct")
            readable_pct = body.get("readable_pct")
            if readable_pct is None and isinstance(bee_cov, (int, float)):
                readable_pct = round(max(0.0, min(100.0, 100.0 - float(bee_cov))), 1)

            diag_issues = diag.get("issues") if isinstance(diag.get("issues"), dict) else {}
            issues = list(diag_issues.get("detections") or body.get("issues") or [])
            advisory = (
                body.get("advisory")
                or gate_dict.get(f"coaching_{lang}")
                or gate_dict.get("coaching_en")
            )
            rej_reasons = list(body.get("rejection_reasons") or gate_dict.get("rejection_reasons") or diag.get("rejection_reasons") or [])
            overlay_b64 = body.get("overlay_image_b64") or body.get("overlayImageB64")

            return FrameSenseV2Result(
                ok=bool(body.get("ok", gate_passed)) and status_code != 422,
                gate_passed=gate_passed,
                resolution_mode=res_mode,
                readable_pct=readable_pct,
                cells=list(body.get("cells") or []),
                bees=list(body.get("bees") or []),
                issues=issues,
                overlay_endpoint=body.get("overlay_url") or body.get("overlay_endpoint"),
                advisory=str(advisory) if advisory else None,
                raw=body,
                tier=tier_str,
                pipeline_mode=pipeline_mode,
                overlay_image_b64=overlay_b64,
                overlay_bytes=_decode_b64_image(overlay_b64),
                bee_count=bee_count,
                diagnostics=diag,
                rejection_reasons=rej_reasons,
            )

        # 3) Legacy /v2/framesense/analyze schema
        gate_passed = bool(body.get("gate_passed", True)) and status_code != 422
        res_mode = str(body.get("resolution_mode", "hd" if gate_passed else "rejected"))
        overlay_b64 = body.get("overlay_image_b64") or body.get("overlayImageB64")
        bees_list = list(body.get("bees") or [])
        return FrameSenseV2Result(
            ok=bool(body.get("ok", gate_passed)) and status_code != 422,
            gate_passed=gate_passed,
            resolution_mode=res_mode,
            readable_pct=body.get("readable_pct"),
            cells=list(body.get("cells") or []),
            bees=bees_list,
            issues=list(body.get("issues") or []),
            overlay_endpoint=body.get("overlay_endpoint") or body.get("overlay_url"),
            advisory=body.get("advisory"),
            raw=body,
            tier=body.get("tier"),
            pipeline_mode="rejected" if not gate_passed else ("mode_a" if res_mode == "standard" else "mode_b"),
            overlay_image_b64=overlay_b64,
            overlay_bytes=_decode_b64_image(overlay_b64),
            bee_count=body.get("bee_count") if isinstance(body.get("bee_count"), int) else len(bees_list),
            diagnostics=body,
            rejection_reasons=list(body.get("rejection_reasons") or []),
        )

    async def analyze_comb_photo(
        self,
        image_bytes: bytes,
        *,
        filename: str = "comb.jpg",
        content_type: str = "image/jpeg",
        hive_id: Optional[str] = None,
        language: str = "en",
        channel: str = "whatsapp",
        include_overlay: bool = True,
        endpoint: Optional[str] = None,
    ) -> FrameSenseV2Result:
        """Submit a comb photo to FrameSense (/v1/analyze/comb or /v2/framesense/analyze)."""
        base_url = self._require_base_url()
        headers = self._resolve_headers()
        data: Dict[str, str] = {
            "language": language,
            "channel": channel,
            "include_overlay": "true" if include_overlay else "false",
            "return_overlay": "true" if include_overlay else "false",
        }
        if hive_id:
            data["hive_id"] = hive_id

        env_ep = os.getenv("FRAMESENSE_ANALYZE_ENDPOINT", "").strip()
        if endpoint is not None:
            ep = "/" + endpoint.lstrip("/")
            candidates = [ep, "/v2/framesense/analyze" if ep != "/v2/framesense/analyze" else "/v1/analyze/comb"]
        elif env_ep:
            ep = "/" + env_ep.lstrip("/")
            candidates = [ep, "/v2/framesense/analyze" if ep != "/v2/framesense/analyze" else "/v1/analyze/comb"]
        else:
            candidates = ["/v2/framesense/analyze", "/v1/analyze/comb"]

        response: Optional[httpx.Response] = None
        for idx, ep_path in enumerate(candidates):
            url = f"{base_url}{ep_path}"
            files = {"image": (filename, image_bytes, content_type)}
            if self._client is not None:
                response = await self._client.post(
                    url,
                    data=data,
                    files=files,
                    headers=headers,
                    timeout=self.timeout_seconds,
                )
            else:
                async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
                    response = await client.post(
                        url,
                        data=data,
                        files=files,
                        headers=headers,
                    )
            if response.status_code in (404, 405) and idx < len(candidates) - 1:
                continue
            break

        assert response is not None
        if response.status_code == 422:
            try:
                rej_body = response.json()
            except ValueError:
                rej_body = None
            if isinstance(rej_body, dict) and _is_optical_rejection_body(rej_body):
                return self._parse_response_body(rej_body, language=language, status_code=422)

        response.raise_for_status()
        body: Dict[str, Any] = response.json()
        return self._parse_response_body(body, language=language, status_code=response.status_code)

    async def fetch_overlay_jpeg(self, overlay_endpoint: str) -> bytes:
        """Fetch a pre-rendered FrameSense overlay JPEG from a relative or absolute URL."""
        endpoint = overlay_endpoint.strip()
        if not endpoint:
            raise ValueError("overlay_endpoint must be a non-empty URL or path")
        if not endpoint.startswith(("http://", "https://")):
            base_url = self._require_base_url()
            endpoint = f"{base_url}/{endpoint.lstrip('/')}"

        headers = self._resolve_headers()
        if self._client is not None:
            response = await self._client.get(endpoint, headers=headers, timeout=self.timeout_seconds)
        else:
            async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
                response = await client.get(endpoint, headers=headers)

        response.raise_for_status()
        return response.content
