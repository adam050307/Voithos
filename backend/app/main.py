"""Voithos API: POST what the patient said; dashboards follow along over a WebSocket."""
from __future__ import annotations

import asyncio
import logging
import re
import socket
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import actions, classifier, config, demo, mcp_http, patterns, profile, rules, store
from .events import hub

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("voithos")

# Strip the wake word if the speech layer passed it through ("Voithos, I need water").
WAKE_WORD = re.compile(
    r"^\s*(?:hey|hi|ok|okay)?[\s,]*(?:voithos|voy\s?thos|voi\s?thos|voythos|voitos|boethos)\b[\s,.!:;-]*",
    re.IGNORECASE,
)

_background: set[asyncio.Task] = set()


def _spawn(coro) -> None:
    task = asyncio.create_task(coro)
    _background.add(task)
    task.add_done_callback(_background.discard)


def lan_ip() -> str | None:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("10.255.255.255", 1))
            return s.getsockname()[0]
    except OSError:
        return None


@asynccontextmanager
async def lifespan(_app: FastAPI):
    store.init()
    profile.load()
    ip = lan_ip()
    engine = f"Claude ({config.MODEL})" if config.HAS_API_KEY else "keyword rules only (no ANTHROPIC_API_KEY)"
    log.info("Voithos is up. Triage engine: %s. SMS provider: %s", engine, config.SMS_PROVIDER)
    log.info("  Dashboard, this laptop:   http://localhost:%s/dashboard", config.PORT)
    if ip:
        log.info("  Dashboard, other laptop:  http://%s:%s/dashboard", ip, config.PORT)
    log.info("  Fallback input console:   http://localhost:%s/console", config.PORT)
    yield


app = FastAPI(title="Voithos", version="0.1.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


class NewRequest(BaseModel):
    text: str = Field(..., description="What the patient said, verbatim")
    source: str = Field("api", description="voiceos | console | api")
    language: str | None = Field(None, description="Optional BCP-47 hint from the speech recognizer")


class PreviewRequest(BaseModel):
    text: str = Field(..., description="What a patient might say")
    language: str | None = Field(None, description="Optional BCP-47 hint")


class LiveWords(BaseModel):
    text: str = Field("", description="Words recognised so far; empty clears the live line")
    room: str | None = Field(None, description="Which bedside is speaking")


# What the bedside microphone is hearing right now (interim speech), shown live on dashboards.
_live: dict | None = None


class ProfileUpdate(BaseModel):
    name: str | None = Field(None, description="Patient's name")
    room: str | None = Field(None, description="Room or location, e.g. 'Room 12' or 'Home'")


class StaffAction(BaseModel):
    by: str | None = Field(None, description="Who is handling it, e.g. 'Nurse Amira'")


def _today() -> list[dict]:
    return store.list_requests(since=patterns.start_of_day(time.time()))


def snapshot() -> dict:
    reqs = _today()
    return {
        "patient": config.PATIENT,
        "contacts": [
            {"id": c["id"], "relation": c["relation"], "name": c["name"], "has_phone": bool(c["phone"])}
            for c in config.CONTACTS
        ],
        "room": actions.room(),
        "requests": reqs,
        **patterns.compute(reqs),
        "config": {
            "engine": "claude" if config.HAS_API_KEY else "keywords",
            "model": config.MODEL,
            "sms_provider": config.SMS_PROVIDER,
        },
        "live": _live,
        "server_time": time.time(),
    }


async def _push_insights() -> None:
    await hub.broadcast("insights.updated", patterns.compute(_today()))


async def _deliver_family(rid: int, kind: str, contact: str | None, message_text: str | None) -> None:
    action = await actions.message_family(kind, contact, message_text)
    ok = action["status"] in ("sent", "simulated")
    rec = store.update_request(rid, action=action, status="done" if ok else "failed")
    await hub.broadcast("request.updated", rec)


async def _alert_family(rid: int) -> None:
    rec = store.get_request(rid)
    if rec is None:
        return
    action = await actions.alert_family(rec)
    rec = store.update_request(rid, action=action)
    await hub.broadcast("request.updated", rec)


@app.post("/api/requests")
async def create_request(body: NewRequest) -> dict:
    """The one entry point: VoiceOS (via the MCP integration), the fallback console, or curl."""
    text = WAKE_WORD.sub("", body.text).strip()
    if not text:
        raise HTTPException(status_code=400, detail="text is empty")
    intro = profile.name_from_intro(text)
    if intro:
        return await _introduce(intro, text, body.source)
    tri = await classifier.classify(text, body.language)
    if tri["urgency"] != "URGENT":
        tri["reply"] = (tri["reply"] or "") + profile.ask_name_suffix(tri["language"])
    urgency, category = tri["urgency"], tri["category"]
    rec = store.insert_request({
        "created_at": time.time(), "text": text, "language": tri["language"], "urgency": urgency,
        "category": category, "pain_score": tri["pain_score"], "summary_en": tri["summary_en"],
        "reply": tri["reply"], "reason": tri["reason"],
        "status": "open" if urgency in ("URGENT", "ROUTINE") else "done",
        "source": body.source, "engine": tri["engine"], "latency_ms": tri["latency_ms"],
        "escalated": tri["escalated"],
    })
    rid = rec["id"]
    followups: list[tuple[str, object]] = []
    later = []

    if urgency == "ACTION":
        if category in actions.DEVICE_CATEGORIES:
            action = actions.apply_device(category, tri.get("device_command"), tri.get("device_value"))
            rec = store.update_request(rid, action=action, status="done" if action["status"] == "done" else "failed")
            followups.append(("room.updated", actions.room()))
        elif category == "cancel":
            target = store.latest_open()
            if target:
                cancelled = store.update_request(target["id"], status="cancelled", resolved_at=time.time(),
                                                 resolved_by="patient")
                followups.append(("request.updated", cancelled))
                action = {"type": "cancel", "status": "done", "target_id": target["id"],
                          "label": f"↩️ Cancelled: {target.get('summary_en') or target['text']}"}
            else:
                action = {"type": "cancel", "status": "done", "target_id": None, "label": "↩️ Nothing to cancel"}
            rec = store.update_request(rid, action=action)
        elif category == "status":
            reply, target = patterns.status_reply(tri["language"])
            label = "❔ Patient asked for an update"
            if target:
                label += f" on: {target.get('summary_en') or target['text']}"
                if target["status"] == "open":
                    followups.append(("request.reminder", target))
            rec = store.update_request(rid, reply=reply, action={
                "type": "status", "status": "done", "target_id": target["id"] if target else None, "label": label})
        elif category in ("call_family", "message_family"):
            kind = "call" if category == "call_family" else "message"
            rec = store.update_request(rid, action={"type": kind, "status": "sending", "label": "📱 Sending…"})
            later.append(_deliver_family(rid, kind, tri.get("contact"), tri.get("message_text")))
    elif urgency == "URGENT" and category in config.FAMILY_ALERT_CATEGORIES:
        later.append(_alert_family(rid))

    await hub.broadcast("request.created", rec)
    await _set_live(None)
    for type_, data in followups:
        await hub.broadcast(type_, data)
    for coro in later:  # started after request.created, so dashboards never see an update first
        _spawn(coro)
    await _push_insights()
    log.info("#%s %s/%s via %s (%s, %sms): %r -> %r", rid, urgency, category, body.source, tri["engine"],
             tri["latency_ms"], text, rec["reply"])
    return {**rec, "engine_error": tri.get("engine_error")}


@app.post("/api/requests/{rid}/ack")
async def acknowledge(rid: int, body: StaffAction | None = None) -> dict:
    rec = store.get_request(rid)
    if rec is None:
        raise HTTPException(status_code=404, detail="no such request")
    if rec["status"] == "open":
        rec = store.update_request(rid, status="acknowledged", acknowledged_at=time.time(),
                                   acknowledged_by=(body.by if body and body.by else "Nurse"))
        await hub.broadcast("request.updated", rec)
        await _push_insights()
    return rec


@app.post("/api/requests/{rid}/resolve")
async def resolve(rid: int, body: StaffAction | None = None) -> dict:
    rec = store.get_request(rid)
    if rec is None:
        raise HTTPException(status_code=404, detail="no such request")
    if rec["status"] in ("open", "acknowledged"):
        now, by = time.time(), (body.by if body and body.by else "Nurse")
        fields = {"status": "resolved", "resolved_at": now, "resolved_by": by}
        if not rec.get("acknowledged_at"):
            fields.update(acknowledged_at=now, acknowledged_by=by)
        rec = store.update_request(rid, **fields)
        await hub.broadcast("request.updated", rec)
        await _push_insights()
    return rec


async def _set_live(value: dict | None) -> None:
    global _live
    if value is None and _live is None:
        return
    _live = value
    await hub.broadcast("live.updated", _live)


@app.post("/api/triage")
async def preview_triage(body: PreviewRequest) -> dict:
    """Preview only: how Voithos would sort this, with nothing logged, sent or switched.
    Used by the website's "Try it" box so visitors can't fill the real caregiver dashboard."""
    text = WAKE_WORD.sub("", body.text).strip()[:300]
    if not text:
        raise HTTPException(status_code=400, detail="text is empty")
    tri = await classifier.classify(text, body.language)
    return {"text": text, **{k: tri.get(k) for k in (
        "urgency", "category", "pain_score", "language", "summary_en", "reply", "reason", "escalated",
        "device", "device_command", "device_value", "contact", "message_text", "engine", "latency_ms")}}


@app.post("/api/live")
async def live_words(body: LiveWords) -> dict:
    """Interim speech from the bedside microphone, so the dashboard shows words as they are spoken."""
    text = body.text.strip()[:300]
    await _set_live({"text": text, "room": body.room or config.PATIENT["room"], "at": time.time()} if text else None)
    return {"ok": True}


@app.get("/api/state")
async def state() -> dict:
    return snapshot()


@app.get("/api/requests")
async def list_requests(limit: int = 200, since: float | None = None) -> list[dict]:
    return store.list_requests(since=since, limit=limit)


@app.get("/api/insights")
async def insights() -> dict:
    return patterns.compute(_today())


@app.get("/api/room")
async def room() -> dict:
    return actions.room()


@app.get("/api/status")
async def patient_status(lang: str = "en") -> dict:
    """What the patient hears when asking "is someone coming?" (used by the voithos_status MCP tool)."""
    reply, _ = patterns.status_reply(lang)
    now = time.time()
    return {
        "reply": reply,
        "open_requests": [
            {"id": r["id"], "urgency": r["urgency"], "category": r["category"], "summary_en": r["summary_en"],
             "status": r["status"], "time": r["time"], "minutes_ago": int((now - r["created_at"]) // 60),
             "acknowledged_by": r.get("acknowledged_by")}
            for r in store.open_requests()
        ],
        "room": actions.room(),
    }


@app.post("/api/summary")
async def summary() -> dict:
    reqs = _today()
    result = await classifier.summarize(reqs, patterns.compute(reqs)["insights"])
    result["generated_at"] = time.time()
    await hub.broadcast("summary.updated", result)
    return result


@app.post("/api/demo/seed")
async def demo_seed() -> dict:
    n = demo.seed()
    await hub.broadcast("snapshot", snapshot())
    return {"seeded": n}


async def _introduce(name: str, text: str, source: str) -> dict:
    """ "My name is Adam": remember it, greet them, and refresh every screen."""
    profile.update(name=name)
    rec = store.insert_request({
        "created_at": time.time(), "text": text, "language": rules.detect_language(rules.norm(text)),
        "urgency": "ACTION", "category": "other", "pain_score": None, "summary_en": f"Patient introduced themselves: {name}",
        "reply": profile.greeting(name, text), "reason": "Name", "status": "done", "source": source,
        "engine": "rules", "latency_ms": 0, "escalated": False,
        "action": {"type": "profile", "status": "done", "label": f"👋 Patient's name set to {name}"},
    })
    await hub.broadcast("snapshot", snapshot())
    return {**rec, "engine_error": None}


@app.get("/api/profile")
async def get_profile() -> dict:
    return profile.get()


@app.put("/api/profile")
async def put_profile(body: ProfileUpdate) -> dict:
    """Set the patient's name/room from the bedside screen or dashboard; every screen refreshes."""
    result = profile.update(name=body.name, room=body.room)
    await hub.broadcast("snapshot", snapshot())
    return result


@app.post("/api/demo/reset")
async def demo_reset() -> dict:
    store.clear()
    actions.reset_room()
    await hub.broadcast("snapshot", snapshot())
    return {"reset": True}


@app.get("/api/health")
async def health() -> dict:
    return {"ok": True, "engine": "claude" if config.HAS_API_KEY else "keywords", "model": config.MODEL,
            "sms_provider": config.SMS_PROVIDER, "dashboards_connected": len(hub.clients),
            "frontend": config.FRONTEND_DIST.is_dir()}


@app.websocket("/ws")
async def websocket(ws: WebSocket) -> None:
    await hub.add(ws)
    try:
        await hub.send(ws, "snapshot", snapshot())
        while True:
            if await ws.receive_text() == "ping":
                await hub.send(ws, "pong", {})
    except WebSocketDisconnect:
        pass
    finally:
        hub.remove(ws)


async def _mcp_create(text: str, language: str | None) -> dict:
    return await create_request(NewRequest(text=text, source="voiceos", language=language))


mcp_http.create_request = _mcp_create
mcp_http.get_status = patient_status
app.include_router(mcp_http.router)

app.mount("/static", StaticFiles(directory=config.STATIC_DIR), name="static")


@app.get("/console", include_in_schema=False)
async def console_page() -> FileResponse:
    return FileResponse(config.STATIC_DIR / "console.html")


@app.get("/classic", include_in_schema=False)
async def classic_dashboard() -> FileResponse:
    """The original single-file reference dashboard, kept as a fallback."""
    return FileResponse(config.STATIC_DIR / "dashboard.html")


if config.FRONTEND_DIST.is_dir():
    # The website build (frontend/: npm run build). It owns /, /dashboard/, /bedside/ and /tutorial/.
    app.mount("/", StaticFiles(directory=config.FRONTEND_DIST, html=True), name="frontend")
else:
    @app.get("/dashboard", include_in_schema=False)
    async def dashboard_page() -> FileResponse:
        return FileResponse(config.STATIC_DIR / "dashboard.html")

    @app.get("/", include_in_schema=False)
    async def root() -> RedirectResponse:
        return RedirectResponse("/dashboard")
