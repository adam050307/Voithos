"""Runtime configuration, read from the repo-level .env file."""
from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")


def _env(name: str, default: str = "") -> str:
    value = os.getenv(name)
    return default if value is None or value.strip() == "" else value.strip()


MODEL = _env("VOITHOS_MODEL", "claude-haiku-5-5")
CLAUDE_TIMEOUT_S = float(_env("VOITHOS_CLAUDE_TIMEOUT", "8"))
HAS_API_KEY = bool(_env("ANTHROPIC_API_KEY"))

DB_PATH = Path(_env("VOITHOS_DB", str(ROOT / "backend" / "voithos.db")))
PORT = int(_env("PORT", "8000"))
STATIC_DIR = ROOT / "backend" / "static"
FRONTEND_DIST = ROOT / "frontend" / "dist"

PATIENT = {
    "name": _env("PATIENT_NAME"),  # asked for on first use
    "room": _env("PATIENT_ROOM", "Room 12"),
}

CONTACTS = [
    {
        "id": "daughter",
        "relation": "daughter",
        "name": _env("CONTACT_DAUGHTER_NAME", "Sarah"),
        "phone": _env("CONTACT_DAUGHTER_PHONE"),
    },
    {
        "id": "son",
        "relation": "son",
        "name": _env("CONTACT_SON_NAME", "Daniel"),
        "phone": _env("CONTACT_SON_PHONE"),
    },
]
PRIMARY_CONTACT = _env("PRIMARY_CONTACT", "daughter")

# mock | twilio | imessage
SMS_PROVIDER = _env("SMS_PROVIDER", "mock").lower()
TWILIO_ACCOUNT_SID = _env("TWILIO_ACCOUNT_SID")
TWILIO_AUTH_TOKEN = _env("TWILIO_AUTH_TOKEN")
TWILIO_FROM = _env("TWILIO_FROM")

# Urgent categories that also text the primary family contact.
FAMILY_ALERT_CATEGORIES = {
    c.strip() for c in _env("FAMILY_ALERT_CATEGORIES", "fall,breathing,chest_pain,emergency").split(",") if c.strip()
}
