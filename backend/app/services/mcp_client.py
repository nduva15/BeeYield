"""
MCP Client Adapter for CEBA AI Orchestrator.

Discovers tools across internal/remote MCP servers (`mcp-apiary-core`,
`mcp-kitchen`, `mcp-farm-erp`, `mcp-field-workforce`), enforces WhatsApp
farmer approval gates on `destructiveHint=True` tools, binds verified
tenant `authenticated_farmer_id` per request, and sanitizes delayed
external task outputs against indirect prompt injection.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Dict, List, Optional

ToolHandler = Callable[..., Awaitable[Dict[str, Any]]]

_PROMPT_INJECTION_PATTERNS = (
    re.compile(r"ignore\s+(all\s+)?(previous|prior|above)\s+instructions", re.IGNORECASE),
    re.compile(r"system\s*prompt\s*[:=]", re.IGNORECASE),
    re.compile(r"<\s*/?\s*system\s*>", re.IGNORECASE),
    re.compile(r"you\s+are\s+now\s+", re.IGNORECASE),
    re.compile(r"reveal\s+(your|the)\s+(api[_\s-]?key|token|secret)", re.IGNORECASE),
)

_SECRET_REDACT_RE = re.compile(
    r"(?<![A-Za-z0-9_])(?:eyJ[A-Za-z0-9_\-]{10,}\.|sk_live_|sk_test_|sk-ant-|sk-proj-|AIzaSy|ghp_)[A-Za-z0-9_\-\.]*",
    re.IGNORECASE,
)


def sanitize_task_output(payload: Any, *, max_str_len: int = 800) -> Any:
    """
    Sanitize delayed human/external MCP task results before re-injecting them
    into CEBA's LLM prompt (indirect prompt-injection & secret-leak guard).
    """
    if isinstance(payload, str):
        cleaned = _SECRET_REDACT_RE.sub("[REDACTED_SECRET]", payload)
        for pat in _PROMPT_INJECTION_PATTERNS:
            cleaned = pat.sub("[FILTERED_INSTRUCTION]", cleaned)
        return cleaned.strip()[:max_str_len]
    if isinstance(payload, list):
        return [sanitize_task_output(item, max_str_len=max_str_len) for item in payload[:50]]
    if isinstance(payload, dict):
        return {
            str(k)[:64]: sanitize_task_output(v, max_str_len=max_str_len)
            for k, v in list(payload.items())[:50]
        }
    return payload


@dataclass(frozen=True)
class MCPToolSpec:
    name: str
    server_name: str
    description: str
    handler: ToolHandler
    read_only_hint: bool = True
    destructive_hint: bool = False
    open_world_hint: bool = False
    input_schema: Dict[str, Any] = field(default_factory=dict)

    def requires_farmer_approval(self) -> bool:
        return bool(self.destructive_hint)

    def to_manifest(self) -> Dict[str, Any]:
        return {
            "name": self.name,
            "server": self.server_name,
            "description": self.description,
            "annotations": {
                "readOnlyHint": self.read_only_hint,
                "destructiveHint": self.destructive_hint,
                "openWorldHint": self.open_world_hint,
            },
            "inputSchema": dict(self.input_schema),
        }


class MCPClientAdapter:
    """Dynamic MCP tool registry & safety-gated invoker for CEBA AI."""

    def __init__(self) -> None:
        self._tools: Dict[str, MCPToolSpec] = {}

    def register_tool(self, spec: MCPToolSpec) -> None:
        self._tools[spec.name] = spec

    def register_workforce_service(self, service: Any, *, server_name: str = "ceba-field-workforce") -> None:
        """Bind all 4 `WorkforceTaskService` operations with accurate MCP annotations."""
        self.register_tool(
            MCPToolSpec(
                name="dispatch_human_task",
                server_name=server_name,
                description="Dispatch a privacy-scoped brief to a vetted BeeYield caller or field technician.",
                handler=service.dispatch_human_task,
                read_only_hint=False,
                destructive_hint=True,
                open_world_hint=True,
            )
        )
        self.register_tool(
            MCPToolSpec(
                name="get_human_task_status",
                server_name=server_name,
                description="Poll a running human workforce task for status, questions, or structured outcome.",
                handler=service.get_human_task_status,
                read_only_hint=True,
                destructive_hint=False,
                open_world_hint=False,
            )
        )
        self.register_tool(
            MCPToolSpec(
                name="answer_human_task_question",
                server_name=server_name,
                description="Send the farmer's WhatsApp answer back to a waiting human operator.",
                handler=service.answer_human_task_question,
                read_only_hint=False,
                destructive_hint=False,
                open_world_hint=False,
            )
        )
        self.register_tool(
            MCPToolSpec(
                name="cancel_human_task",
                server_name=server_name,
                description="Cancel an in-flight call or dispatch before execution completes.",
                handler=service.cancel_human_task,
                read_only_hint=False,
                destructive_hint=True,
                open_world_hint=False,
            )
        )

    def list_tools(self) -> List[Dict[str, Any]]:
        return [spec.to_manifest() for spec in self._tools.values()]

    async def call_tool(
        self,
        *,
        name: str,
        farmer_id: str,
        arguments: Dict[str, Any],
        farmer_approved: bool = False,
        approval_prompt_en: Optional[str] = None,
        approval_prompt_sw: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Invoke a registered MCP tool with tenant binding and mandatory WhatsApp
        approval gating for destructive/financial actions.
        """
        if not farmer_id or not str(farmer_id).strip():
            raise PermissionError("Missing authenticated OAuth 2.1 farmer context")
        spec = self._tools.get(name)
        if spec is None:
            raise KeyError(f"Unknown MCP tool: {name}")

        if spec.requires_farmer_approval() and not farmer_approved:
            spend_kes = int(arguments.get("spend_limit_kes", 0) or 0)
            budget_en = f" (budget cap KES {spend_kes:,})" if spend_kes > 0 else ""
            budget_sw = f" (kiwango cha juu KES {spend_kes:,})" if spend_kes > 0 else ""
            return {
                "status": "approval_required",
                "tool": name,
                "server": spec.server_name,
                "prompt_en": approval_prompt_en
                or f"Confirm action '{name}'{budget_en}?",
                "prompt_sw": approval_prompt_sw
                or f"Thibitisha hatua '{name}'{budget_sw}?",
                "buttons": [
                    {"id": f"MCP_APPROVE:{name}", "title": "Confirm"},
                    {"id": f"MCP_CANCEL:{name}", "title": "Cancel"},
                ],
            }

        raw_result = await spec.handler(farmer_id=str(farmer_id), **arguments)
        return sanitize_task_output(raw_result)
