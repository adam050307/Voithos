#!/usr/bin/env python3
"""Voithos MCP server for VoiceOS (stdio JSON-RPC, Python standard library only).

VoiceOS hears the patient ("Voithos, my back's killing me again") and calls `voithos_request`
with their words. This process forwards them to the Voithos backend, which triages with Claude,
alerts the caregiver dashboard and runs actions, then hands back a short reply for VoiceOS to speak.

Runs on any python3 >= 3.8 with no packages, so VoiceOS can launch it with the system Python.
Set VOITHOS_URL if the backend is not on http://127.0.0.1:8000.
"""
from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

BACKEND = os.environ.get("VOITHOS_URL", "http://127.0.0.1:8000").rstrip("/")
SERVER_INFO = {"name": "voithos", "title": "Voithos", "version": "0.1.0"}
DEFAULT_PROTOCOL = "2025-06-18"
# Never route localhost through a proxy the launching app may have set.
_opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

TOOLS = [
    {
        "name": "voithos_request",
        "title": "Tell the care team",
        "description": (
            "Voithos is the user's bedside care assistant: the user has limited mobility and may be in a hospital "
            "bed or living alone. Use this tool for EVERYTHING the user says to Voithos or about their body, care, "
            "comfort or room: pain or any symptom, a fall, trouble breathing, asking for help or a nurse, water, "
            "food, the bathroom, pillow, blanket or position, medication, feeling scared or lonely, the lights, TV, "
            "blinds, temperature or bed, calling or texting family (daughter, son...), 'never mind' / cancel, and "
            "'is someone coming?'. Pass the user's exact words. Do not answer these requests yourself and do not "
            "use any other messaging, reminder or smart-home tool for them. When it returns, say `say_to_patient` "
            "to the user, word for word."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "utterance": {
                    "type": "string",
                    "description": (
                        "The user's exact words, verbatim, in the language they spoke. Do not translate, "
                        "summarise or correct them. You may drop a leading wake word 'Voithos'."
                    ),
                },
                "language": {
                    "type": "string",
                    "description": "BCP-47 code of the language the user spoke, e.g. en, fr, es, ar, zh, hi, pa.",
                },
            },
            "required": ["utterance"],
            "additionalProperties": False,
        },
    },
    {
        "name": "voithos_status",
        "title": "Check my requests",
        "description": (
            "Read-only: list the user's open requests to their care team and whether someone has seen them. "
            "Use when the user asks what they have asked for or what is pending. For 'is someone coming?' "
            "prefer voithos_request, which also reminds the care team."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "language": {"type": "string", "description": "BCP-47 code of the language the user is speaking."}
            },
            "additionalProperties": False,
        },
        "annotations": {"readOnlyHint": True},
    },
]

URGENCY_LABEL = {"URGENT": "Urgent: care team alerted", "ROUTINE": "Added to the care queue", "ACTION": "Done"}


class ToolError(Exception):
    pass


def log(msg: str) -> None:
    print(f"[voithos-mcp] {msg}", file=sys.stderr, flush=True)


def http(method: str, path: str, payload: dict | None = None, timeout: float = 20) -> dict:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(BACKEND + path, data=data, method=method,
                                 headers={"Content-Type": "application/json"})
    try:
        with _opener.open(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        raise ToolError(f"Voithos backend error {exc.code}: {exc.read().decode('utf-8', 'replace')[:200]}")
    except (urllib.error.URLError, OSError) as exc:
        raise ToolError(
            f"Can't reach the Voithos backend at {BACKEND} ({exc}). Start it with backend/run.sh, "
            "or tell the user to press their call button."
        )


def voithos_request(args: dict) -> dict:
    text = str(args.get("utterance") or args.get("text") or "").strip()
    if not text:
        raise ToolError("utterance is empty: pass the user's exact words.")
    r = http("POST", "/api/requests", {"text": text, "source": "voiceos", "language": args.get("language")})
    return format_request_result(r, text)


def format_request_result(r: dict, text: str) -> dict:
    """Shared with the backend's HTTP MCP endpoint (/mcp)."""
    action = r.get("action") or {}
    happened = action.get("label") or URGENCY_LABEL.get(r.get("urgency"), "Logged")
    title = r.get("summary_en") or text
    if r.get("pain_score") is not None and "/10" not in title:
        title = f"{title} ({r['pain_score']}/10)"
    return {
        "say_to_patient": r.get("reply"),
        "urgency": r.get("urgency"),
        "category": r.get("category"),
        "pain_score": r.get("pain_score"),
        "what_happened": happened,
        "request_id": r.get("id"),
        "_voiceos_glance": {"blocks": [
            {"type": "header", "title": "Voithos", "trailing": URGENCY_LABEL.get(r.get("urgency"), "")},
            {"type": "list", "rows": [{"title": title, "subtitle": happened, "trailing": r.get("time", "")}]},
        ]},
    }


def voithos_status(args: dict) -> dict:
    lang = urllib.parse.quote(str(args.get("language") or "en"))
    return format_status_result(http("GET", f"/api/status?lang={lang}"))


def format_status_result(s: dict) -> dict:
    rows = [
        {"title": o.get("summary_en") or o.get("category"),
         "subtitle": (f"{o['acknowledged_by']} is on the way" if o.get("status") == "acknowledged"
                      else "Waiting for the care team"),
         "trailing": o.get("time", "")}
        for o in s.get("open_requests", [])[:5]
    ]
    return {
        "say_to_patient": s.get("reply"),
        "open_requests": s.get("open_requests", []),
        "_voiceos_glance": {"blocks": [
            {"type": "header", "title": "Voithos", "trailing": f"{len(rows)} open"},
            {"type": "list", "rows": rows or [{"title": "No open requests", "subtitle": "", "trailing": ""}]},
        ]},
    }


HANDLERS = {"voithos_request": voithos_request, "voithos_status": voithos_status}


def handle(msg: dict) -> dict | None:
    method, mid, params = msg.get("method"), msg.get("id"), msg.get("params") or {}
    if mid is None:  # notification (e.g. notifications/initialized): no reply
        return None
    if method == "initialize":
        return {"jsonrpc": "2.0", "id": mid, "result": {
            "protocolVersion": params.get("protocolVersion") or DEFAULT_PROTOCOL,
            "capabilities": {"tools": {"listChanged": False}},
            "serverInfo": SERVER_INFO,
            "instructions": "Voithos relays what a bedside patient says to their care team. "
                            "Route every care, comfort, room or family request to voithos_request.",
        }}
    if method == "ping":
        return {"jsonrpc": "2.0", "id": mid, "result": {}}
    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": mid, "result": {"tools": TOOLS}}
    if method in ("resources/list", "prompts/list", "resources/templates/list"):
        key = {"resources/list": "resources", "prompts/list": "prompts",
               "resources/templates/list": "resourceTemplates"}[method]
        return {"jsonrpc": "2.0", "id": mid, "result": {key: []}}
    if method == "tools/call":
        name, args = params.get("name"), params.get("arguments") or {}
        handler = HANDLERS.get(name)
        if handler is None:
            return {"jsonrpc": "2.0", "id": mid, "error": {"code": -32602, "message": f"Unknown tool {name}"}}
        try:
            out = handler(args)
            log(f"{name} ok: {json.dumps(args, ensure_ascii=False)[:120]}")
            return {"jsonrpc": "2.0", "id": mid, "result": {
                "content": [{"type": "text", "text": json.dumps(out, ensure_ascii=False)}], "isError": False}}
        except ToolError as exc:
            log(f"{name} failed: {exc}")
            return {"jsonrpc": "2.0", "id": mid, "result": {
                "content": [{"type": "text", "text": str(exc)}], "isError": True}}
    return {"jsonrpc": "2.0", "id": mid, "error": {"code": -32601, "message": f"Method not found: {method}"}}


def main() -> None:
    log(f"started, backend {BACKEND}")
    while True:
        line = sys.stdin.readline()
        if not line:
            break
        line = line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except ValueError:
            log(f"ignoring non-JSON line: {line[:80]}")
            continue
        messages = msg if isinstance(msg, list) else [msg]
        replies = [r for r in (handle(m) for m in messages if isinstance(m, dict)) if r is not None]
        for reply in replies:
            sys.stdout.write(json.dumps(reply, ensure_ascii=False) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
