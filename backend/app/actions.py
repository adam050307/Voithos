"""Things Voithos does: room controls (simulated), texts to family (mock, Twilio or iMessage)."""
from __future__ import annotations

import asyncio
import logging
import subprocess

import httpx

from . import config, store

log = logging.getLogger("voithos.actions")

DEFAULT_ROOM = {"lights": "on", "lights_level": 100, "tv": "off", "blinds": "open", "thermostat_c": 21, "bed": "flat"}
DEVICE_CATEGORIES = {"lights", "tv", "blinds", "thermostat", "bed"}


def room() -> dict:
    return {**DEFAULT_ROOM, **(store.kv_get("room") or {})}


def reset_room() -> dict:
    store.kv_set("room", DEFAULT_ROOM)
    return dict(DEFAULT_ROOM)


def apply_device(device: str, command: str | None, value: float | None = None) -> dict:
    """Simulated smart-room control. Returns an action record for the request log."""
    r = room()
    cmd = (command or "").lower()
    if device == "lights":
        if cmd == "dim":
            r.update(lights="on", lights_level=max(5, min(100, int(value or 30))))
            label = f"💡 Lights dimmed to {r['lights_level']}%"
        else:
            turn_on = cmd in ("on", "open", "up") or (cmd not in ("off", "close", "down") and r["lights"] == "off")
            r.update(lights="on" if turn_on else "off", lights_level=100 if turn_on else r["lights_level"])
            label = "💡 Lights turned on" if turn_on else "💡 Lights turned off"
    elif device == "tv":
        turn_on = cmd in ("on", "open", "up") or (cmd not in ("off", "close", "down") and r["tv"] == "off")
        r["tv"] = "on" if turn_on else "off"
        label = "📺 TV turned on" if turn_on else "📺 TV turned off"
    elif device == "blinds":
        opening = cmd in ("open", "on", "up") or (cmd not in ("close", "off", "down") and r["blinds"] == "closed")
        r["blinds"] = "open" if opening else "closed"
        label = "🪟 Blinds opened" if opening else "🪟 Blinds closed"
    elif device == "thermostat":
        target = float(r["thermostat_c"])
        if cmd == "set" and value:
            target = float(value)
        elif cmd == "down":
            target -= 1
        else:
            target += 1
        r["thermostat_c"] = max(16, min(28, round(target)))
        label = f"🌡️ Thermostat set to {r['thermostat_c']}°C"
    elif device == "bed":
        raising = cmd in ("up", "on", "open") or (cmd not in ("down", "off", "close") and r["bed"] == "flat")
        r["bed"] = "raised" if raising else "flat"
        label = "🛏️ Bed raised" if raising else "🛏️ Bed lowered"
    else:
        return {"type": "smart_home", "device": device, "status": "failed", "label": f"Unknown device {device}"}
    store.kv_set("room", r)
    return {"type": "smart_home", "device": device, "command": cmd or "toggle", "label": label,
            "status": "done", "simulated": True, "room": r}


def find_contact(key: str | None) -> dict | None:
    if not key:
        key = config.PRIMARY_CONTACT
    k = key.strip().lower()
    for c in config.CONTACTS:
        if k in (c["id"], c["relation"], c["name"].lower()):
            return c
    for c in config.CONTACTS:
        if c["relation"] in k or c["name"].lower() in k:
            return c
    return None


def _send_sms_sync(phone: str, body: str) -> dict:
    provider = config.SMS_PROVIDER
    if provider == "twilio":
        if not (config.TWILIO_ACCOUNT_SID and config.TWILIO_AUTH_TOKEN and config.TWILIO_FROM and phone):
            return {"provider": "twilio", "status": "failed",
                    "detail": "Twilio not configured: set TWILIO_* and the contact's phone in .env"}
        try:
            r = httpx.post(
                f"https://api.twilio.com/2010-04-01/Accounts/{config.TWILIO_ACCOUNT_SID}/Messages.json",
                auth=(config.TWILIO_ACCOUNT_SID, config.TWILIO_AUTH_TOKEN),
                data={"From": config.TWILIO_FROM, "To": phone, "Body": body},
                timeout=10,
            )
        except httpx.HTTPError as exc:
            return {"provider": "twilio", "status": "failed", "detail": f"{type(exc).__name__}: {exc}"}
        if r.status_code < 300:
            return {"provider": "twilio", "status": "sent", "detail": r.json().get("sid")}
        try:
            detail = r.json().get("message", r.text[:160])
        except ValueError:
            detail = r.text[:160]
        return {"provider": "twilio", "status": "failed", "detail": f"HTTP {r.status_code}: {detail}"}
    if provider == "imessage":
        if not phone:
            return {"provider": "imessage", "status": "failed", "detail": "No phone number for this contact in .env"}
        script = [
            "on run argv",
            'tell application "Messages"',
            "set svc to 1st account whose service type = iMessage",
            "send (item 2 of argv) to participant (item 1 of argv) of svc",
            "end tell",
            "end run",
        ]
        cmd = ["osascript"]
        for line in script:
            cmd += ["-e", line]
        try:
            p = subprocess.run(cmd + [phone, body], capture_output=True, text=True, timeout=20)
        except (OSError, subprocess.TimeoutExpired) as exc:
            return {"provider": "imessage", "status": "failed", "detail": str(exc)}
        if p.returncode == 0:
            return {"provider": "imessage", "status": "sent", "detail": "Sent via Messages"}
        return {"provider": "imessage", "status": "failed", "detail": (p.stderr or p.stdout).strip()[:200]}
    return {"provider": "mock", "status": "simulated", "detail": "SMS_PROVIDER=mock (nothing was sent)"}


async def message_family(kind: str, contact_key: str | None, message_text: str | None) -> dict:
    """kind: 'message' or 'call'. A call request is delivered as a text asking them to call."""
    contact = find_contact(contact_key)
    if contact is None:
        return {"type": kind, "status": "failed", "label": f"📱 No contact called '{contact_key}'",
                "detail": "Add the contact to .env"}
    patient = config.PATIENT.get("name") or "Your family member"
    if kind == "call":
        body = f"{patient} would like you to call. (Sent by Voithos from {config.PATIENT['room']})"
        label = f"📞 Asked {contact['name']} to call"
    else:
        text = (message_text or "").strip() or "Thinking of you."
        body = f"Message from {patient}: \"{text}\" (sent by Voithos)"
        label = f"📱 Texted {contact['name']}: “{text}”"
    result = await asyncio.to_thread(_send_sms_sync, contact.get("phone", ""), body)
    return {"type": kind, "to": contact["name"], "relation": contact["relation"], "body": body, "label": label, **result}


async def alert_family(req: dict) -> dict:
    contact = find_contact(config.PRIMARY_CONTACT)
    if contact is None:
        return {"type": "family_alert", "status": "failed", "label": "No primary family contact"}
    body = (f"Voithos alert: {config.PATIENT.get('name') or 'your family member'} ({config.PATIENT.get('room') or 'bedside'}) reported "
            f"\"{req.get('summary_en') or req['text']}\" at {req['time']}. The care team has been alerted.")
    result = await asyncio.to_thread(_send_sms_sync, contact.get("phone", ""), body)
    return {"type": "family_alert", "to": contact["name"], "relation": contact["relation"], "body": body,
            "label": f"📣 {contact['name']} notified", **result}
