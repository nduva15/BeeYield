"""HTTP client for the FrameSense v2 multimodal comb-analysis microservice.

Reads ``FRAMESENSE_SERVICE_URL`` lazily via ``os.getenv`` inside ``__init__`` /
request methods so importing this module never fails in CI or unit tests where
the environment variable is unset.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

import httpx


@dataclass(frozen=True)
class FrameSenseV2Result:
    """Typed response contract from the FrameSense v2 analysis endpoint."""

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


class FrameSenseClient:
    """Async HTTP client for FrameSense v2 comb photo analysis and overlays."""

    def __init__(
        self,
        base_url: Optional[str] = None,
        timeout_seconds: float = 30.0,
        client: Optional[httpx.AsyncClient] = None,
    ) -> None:
        raw_url = base_url if base_url is not None else os.getenv("FRAMESENSE_SERVICE_URL", "")
        self.base_url = raw_url.strip().rstrip("/")
        self.timeout_seconds = timeout_seconds
        self._client = client

    def _require_base_url(self) -> str:
        url = self.base_url or os.getenv("FRAMESENSE_SERVICE_URL", "").strip().rstrip("/")
        if not url:
            raise RuntimeError(
                "FRAMESENSE_SERVICE_URL is not configured; set the environment variable "
                "or pass base_url to FrameSenseClient()."
            )
        self.base_url = url
        return url

    async def analyze_comb_photo(
        self,
        image_bytes: bytes,
        *,
        filename: str = "comb.jpg",
        content_type: str = "image/jpeg",
        hive_id: Optional[str] = None,
        language: str = "en",
    ) -> FrameSenseV2Result:
        """Submit a comb photo to FrameSense v2 for optical gating and 3-layer detection."""
        base_url = self._require_base_url()
        endpoint = f"{base_url}/v2/framesense/analyze"
        data: Dict[str, str] = {"language": language}
        if hive_id:
            data["hive_id"] = hive_id
        files = {"image": (filename, image_bytes, content_type)}

        if self._client is not None:
            response = await self._client.post(endpoint, data=data, files=files, timeout=self.timeout_seconds)
        else:
            async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
                response = await client.post(endpoint, data=data, files=files)

        response.raise_for_status()
        body: Dict[str, Any] = response.json()

        gate_passed = bool(body.get("gate_passed", True))
        return FrameSenseV2Result(
            ok=bool(body.get("ok", gate_passed)),
            gate_passed=gate_passed,
            resolution_mode=str(body.get("resolution_mode", "hd")),
            readable_pct=body.get("readable_pct"),
            cells=list(body.get("cells") or []),
            bees=list(body.get("bees") or []),
            issues=list(body.get("issues") or []),
            overlay_endpoint=body.get("overlay_endpoint"),
            advisory=body.get("advisory"),
            raw=body,
        )

    async def fetch_overlay_jpeg(self, overlay_endpoint: str) -> bytes:
        """Fetch a pre-rendered FrameSense overlay JPEG from a relative or absolute URL."""
        endpoint = overlay_endpoint.strip()
        if not endpoint:
            raise ValueError("overlay_endpoint must be a non-empty URL or path")
        if not endpoint.startswith(("http://", "https://")):
            base_url = self._require_base_url()
            endpoint = f"{base_url}/{endpoint.lstrip('/')}"

        if self._client is not None:
            response = await self._client.get(endpoint, timeout=self.timeout_seconds)
        else:
            async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
                response = await client.get(endpoint)

        response.raise_for_status()
        return response.content
