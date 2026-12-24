"""
Streamable HTTP MCP v2 Client Registry (`app/agent/mcp_registry.py`).

Connects to modular remote MCP servers (`apiary`, `kitchen`, `farm_erp`,
`workforce`) via `mcp.Client`, caches discovered schemas and `ToolAnnotations`,
namespaces tools (`{server_alias}__{tool_name}`) to prevent name collisions,
passes per-farmer OAuth 2.1 Bearer credentials + `X-CEBA-Tenant-ID`, and
sanitizes external outputs against indirect prompt injection.

Optional SDK imports (`mcp`, `google.genai`, `httpx`) are loaded lazily so unit
tests and offline environments can import and test the registry cleanly.
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from typing import Any, Callable, Dict, List, Optional, Protocol

from app.services.mcp_client import sanitize_task_output

logger = logging.getLogger("ceba.mcp_registry")

_GEMINI_STRIPPED_SCHEMA_KEYS = frozenset({"$schema", "additionalProperties", "title", "$defs"})


class TokenProviderProtocol(Protocol):
    async def get_discovery_token(self) -> str: ...

    async def get_farmer_token(self, *, farmer_id: str, audience: str) -> str: ...


@dataclass(frozen=True)
class McpServerConfig:
    alias: str          # e.g. "apiary", "kitchen", "farm_erp", "workforce"
    url: str            # e.g. "http://mcp-field-workforce.ceba-ai.svc.cluster.local:8000/mcp"
    timeout_s: float = 25.0


@dataclass(frozen=True)
class DiscoveredTool:
    namespaced_name: str     # e.g. "workforce__dispatch_human_task"
    server_alias: str
    raw_name: str
    description: str
    input_schema: Dict[str, Any]
    destructive: bool
    read_only: bool


def _sanitize_schema_for_gemini(schema: Dict[str, Any]) -> Dict[str, Any]:
    """Strip JSON Schema meta keys Gemini FunctionDeclaration rejects."""
    cleaned: Dict[str, Any] = {}
    for k, v in schema.items():
        if k in _GEMINI_STRIPPED_SCHEMA_KEYS:
            continue
        if isinstance(v, dict):
            cleaned[k] = _sanitize_schema_for_gemini(v)
        elif isinstance(v, list):
            cleaned[k] = [
                _sanitize_schema_for_gemini(i) if isinstance(i, dict) else i
                for i in v
            ]
        else:
            cleaned[k] = v
    return cleaned


def _extract_text_blocks(content: Any) -> List[str]:
    """Extract text entries from MCP Content blocks without requiring mcp SDK at import time."""
    out: List[str] = []
    for block in content or ():
        text = getattr(block, "text", None)
        if text is None and isinstance(block, dict):
            text = block.get("text")
        if isinstance(text, str):
            out.append(text)
    return out


def _default_mcp_client_factory(
    url: str,
    *,
    http_client: Any,
    read_timeout_seconds: Optional[float] = None,
    keep_open_on_network_error: bool = True,
) -> Any:
    from mcp import Client  # type: ignore[import-not-found]

    kwargs: Dict[str, Any] = {
        "http_client": http_client,
        "keep_open_on_network_error": keep_open_on_network_error,
    }
    if read_timeout_seconds is not None:
        kwargs["read_timeout_seconds"] = read_timeout_seconds
    return Client(url, **kwargs)


class McpToolRegistry:
    """Discovers tools across CEBA's Streamable HTTP MCP servers and executes them per tenant."""

    def __init__(
        self,
        servers: List[McpServerConfig],
        token_provider: TokenProviderProtocol,
        *,
        mcp_client_factory: Optional[Callable[..., Any]] = None,
        http_client_factory: Optional[Callable[..., Any]] = None,
    ) -> None:
        self._servers = {s.alias: s for s in servers}
        self._token_provider = token_provider
        self._mcp_client_factory = mcp_client_factory or _default_mcp_client_factory
        self._http_client_factory = http_client_factory
        self._tools: Dict[str, DiscoveredTool] = {}

    def _make_http_client(self, *, headers: Dict[str, str], timeout: float) -> Any:
        if self._http_client_factory is not None:
            return self._http_client_factory(headers=headers, timeout=timeout)
        import httpx

        return httpx.AsyncClient(headers=headers, timeout=timeout)

    def register_discovered_tool(self, tool: DiscoveredTool) -> None:
        """Manually register a discovered tool (useful for hybrid local/test setups)."""
        self._tools[tool.namespaced_name] = tool

    def list_discovered_tools(self) -> List[DiscoveredTool]:
        return list(self._tools.values())

    async def refresh_discovery(self) -> Dict[str, DiscoveredTool]:
        """Query list_tools() across all configured MCP servers at startup or on reload."""
        discovered: Dict[str, DiscoveredTool] = {}
        service_token = await self._token_provider.get_discovery_token()

        for alias, cfg in self._servers.items():
            try:
                async with self._make_http_client(
                    headers={"Authorization": f"Bearer {service_token}"},
                    timeout=cfg.timeout_s,
                ) as http_client:
                    async with self._mcp_client_factory(
                        cfg.url,
                        http_client=http_client,
                        keep_open_on_network_error=True,
                    ) as client:
                        cursor = None
                        while True:
                            page = await client.list_tools(cursor=cursor)
                            for t in getattr(page, "tools", ()) or ():
                                ann = getattr(t, "annotations", None)
                                # MCP spec: gate whenever destructiveHint is explicitly True
                                is_destructive = bool(
                                    ann is not None and getattr(ann, "destructiveHint", None) is True
                                )
                                is_read_only = bool(
                                    ann is not None and getattr(ann, "readOnlyHint", None) is True
                                )
                                raw_name = str(getattr(t, "name"))
                                ns_name = f"{alias}__{raw_name}"
                                raw_schema = (
                                    getattr(t, "input_schema", None)
                                    or getattr(t, "inputSchema", None)
                                    or {"type": "object", "properties": {}}
                                )
                                desc = (
                                    getattr(t, "description", None)
                                    or getattr(t, "title", None)
                                    or raw_name
                                )
                                discovered[ns_name] = DiscoveredTool(
                                    namespaced_name=ns_name,
                                    server_alias=alias,
                                    raw_name=raw_name,
                                    description=f"[{alias}] {desc}",
                                    input_schema=dict(raw_schema),
                                    destructive=is_destructive,
                                    read_only=is_read_only,
                                )
                            cursor = getattr(page, "next_cursor", None) or getattr(
                                page, "nextCursor", None
                            )
                            if not cursor:
                                break
            except Exception:
                logger.exception("MCP discovery failed for server=%s url=%s", alias, cfg.url)

        self._tools = discovered
        logger.info("Discovered %d MCP tools across %d servers", len(self._tools), len(self._servers))
        return dict(self._tools)

    def get_tool(self, namespaced_name: str) -> Optional[DiscoveredTool]:
        return self._tools.get(namespaced_name)

    def gemini_declarations(self) -> List[Any]:
        """Return Gemini FunctionDeclaration objects (or plain dicts if google.genai is absent)."""
        try:
            from google.genai import types  # type: ignore[import-not-found]
        except ImportError:
            types = None

        decls: List[Any] = []
        for t in self._tools.values():
            clean_schema = _sanitize_schema_for_gemini(t.input_schema)
            if types is not None:
                decls.append(
                    types.FunctionDeclaration(
                        name=t.namespaced_name,
                        description=t.description,
                        parameters_json_schema=clean_schema,
                    )
                )
            else:
                decls.append(
                    {
                        "name": t.namespaced_name,
                        "description": t.description,
                        "parameters_json_schema": clean_schema,
                    }
                )
        return decls

    async def invoke(
        self,
        server_alias: str,
        raw_tool_name: str,
        arguments: Dict[str, Any],
        farmer_id: str,
    ) -> Dict[str, Any]:
        """Execute an MCP tool call with per-farmer OAuth 2.1 Bearer credentials."""
        clean_farmer_id = str(farmer_id or "").strip()
        if not clean_farmer_id:
            raise PermissionError("Missing authenticated OAuth 2.1 farmer_id context")
        if server_alias not in self._servers:
            raise KeyError(f"Unknown MCP server alias: {server_alias}")

        cfg = self._servers[server_alias]
        farmer_token = await self._token_provider.get_farmer_token(
            farmer_id=clean_farmer_id, audience=server_alias
        )

        async with self._make_http_client(
            headers={
                "Authorization": f"Bearer {farmer_token}",
                "X-CEBA-Tenant-ID": clean_farmer_id,
            },
            timeout=cfg.timeout_s,
        ) as http_client:
            async with self._mcp_client_factory(
                cfg.url,
                http_client=http_client,
                read_timeout_seconds=cfg.timeout_s,
                keep_open_on_network_error=True,
            ) as client:
                result = await client.call_tool(raw_tool_name, arguments)

        is_error = bool(getattr(result, "is_error", False) or getattr(result, "isError", False))
        if is_error:
            err_text = " ".join(_extract_text_blocks(getattr(result, "content", ())))
            return {
                "ok": False,
                "error": sanitize_task_output(err_text or "MCP tool returned an error"),
            }

        # Prefer typed structured_content when exposed by MCP v2 servers
        structured = getattr(result, "structured_content", None)
        if structured is None:
            structured = getattr(result, "structuredContent", None)
        if structured is not None:
            return {"ok": True, "data": sanitize_task_output(structured)}

        joined = "\n".join(_extract_text_blocks(getattr(result, "content", ()))).strip()
        try:
            parsed = json.loads(joined)
            return {"ok": True, "data": sanitize_task_output(parsed)}
        except json.JSONDecodeError:
            return {"ok": True, "data": {"text": sanitize_task_output(joined)}}
