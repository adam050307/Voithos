"""The Voithos MCP server over HTTP (Streamable HTTP, JSON responses) at /mcp.

Same tools as voiceos-integration/server.py (the stdio version), so VoiceOS can connect either by
launch command or by pasting the URL http://127.0.0.1:8000/mcp. Tool definitions and result
formatting are loaded from that file, so the two never drift apart.
"""
from __future__ import annotations

import importlib.util
import logging
from typing import Awaitable, Callable

from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse

from . import config

log = logging.getLogger("voithos.mcp")

_spec = importlib.util.spec_from_file_location(
    "voithos_mcp_stdio", config.ROOT / "voiceos-integration" / "server.py"
)
stdio = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(stdio)  # type: ignore[union-attr]

router = APIRouter()

# Set by main.py: async (text, language) -> request dict, and async (lang) -> status dict.
create_request: Callable[[str, str | None], Awaitable[dict]]
get_status: Callable[[str], Awaitable[dict]]


def _result(mid, result: dict) -> dict:
    return {"jsonrpc": "2.0", "id": mid, "result": result}


def _error(mid, code: int, message: str) -> dict:
    return {"jsonrpc": "2.0", "id": mid, "error": {"code": code, "message": message}}


async def _call_tool(name: str, args: dict) -> dict:
    if name == "voithos_request":
        text = str(args.get("utterance") or args.get("text") or "").strip()
        if not text:
            raise stdio.ToolError("utterance is empty: pass the user's exact words.")
        rec = await create_request(text, args.get("language"))
        return stdio.format_request_result(rec, text)
    if name == "voithos_status":
        return stdio.format_status_result(await get_status(str(args.get("language") or "en")))
    raise KeyError(name)


async def _handle(msg: dict) -> dict | None:
    method, mid, params = msg.get("method"), msg.get("id"), msg.get("params") or {}
    if mid is None:
        return None  # notification
    if method == "initialize":
        return _result(mid, {
            "protocolVersion": params.get("protocolVersion") or stdio.DEFAULT_PROTOCOL,
            "capabilities": {"tools": {"listChanged": False}},
            "serverInfo": stdio.SERVER_INFO,
            "instructions": "Voithos relays what a bedside patient says to their care team. "
                            "Route every care, comfort, room or family request to voithos_request.",
        })
    if method == "ping":
        return _result(mid, {})
    if method == "tools/list":
        return _result(mid, {"tools": stdio.TOOLS})
    if method in ("resources/list", "prompts/list", "resources/templates/list"):
        key = {"resources/list": "resources", "prompts/list": "prompts",
               "resources/templates/list": "resourceTemplates"}[method]
        return _result(mid, {key: []})
    if method == "tools/call":
        name, args = params.get("name"), params.get("arguments") or {}
        try:
            out = await _call_tool(name, args)
        except KeyError:
            return _error(mid, -32602, f"Unknown tool {name}")
        except stdio.ToolError as exc:
            return _result(mid, {"content": [{"type": "text", "text": str(exc)}], "isError": True})
        log.info("MCP %s ok", name)
        return _result(mid, {"content": [{"type": "text", "text": stdio.json.dumps(out, ensure_ascii=False)}],
                             "isError": False})
    return _error(mid, -32601, f"Method not found: {method}")


@router.post("/mcp")
async def mcp_post(request: Request) -> Response:
    try:
        body = await request.json()
    except ValueError:
        return JSONResponse(_error(None, -32700, "Parse error"), status_code=400)
    if isinstance(body, list):
        replies = [r for r in [await _handle(m) for m in body if isinstance(m, dict)] if r is not None]
        return JSONResponse(replies) if replies else Response(status_code=202)
    reply = await _handle(body) if isinstance(body, dict) else _error(None, -32600, "Invalid request")
    return JSONResponse(reply) if reply is not None else Response(status_code=202)


@router.get("/mcp")
async def mcp_get() -> Response:
    # No server-initiated stream; tells Streamable HTTP clients to just POST.
    return Response(status_code=405, headers={"Allow": "POST"})


@router.delete("/mcp")
async def mcp_delete() -> Response:
    return Response(status_code=204)
