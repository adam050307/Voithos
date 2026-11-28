"""The patient's name and room: asked for on first use, saved in the database, editable any time.

config.PATIENT is updated in place, so every module that reads it sees the current values.
"""
from __future__ import annotations

import re

from . import config, rules, store

# "my name is Adam", "je m'appelle Marie", "me llamo Ana". (Not "call me ...": "call me a nurse" is a request.)
NAME_INTRO = re.compile(
    r"^\s*(?:(?:hi|hello|hey|bonjour|hola)[\s,!.]+)?"
    r"(?:my name is|my name's|i am called|i'm called|je m'appelle|je m appelle|mon nom est|me llamo|mi nombre es)\s+"
    r"([^\W\d_][^\W\d_'\- ]*(?:[\s'\-][^\W\d_][^\W\d_'\-]*){0,1})\s*[.!]?\s*$",
    re.IGNORECASE,
)

NOT_NAMES = {"a", "an", "the", "not", "nurse", "doctor", "help", "in", "so", "very", "killing", "hurting", "sick",
             "une", "un", "pas", "una", "no"}

GREETING = {
    "en": "Nice to meet you, {name}. I'm here whenever you need anything.",
    "fr": "Enchanté, {name}. Je suis là dès que vous avez besoin de quelque chose.",
    "es": "Mucho gusto, {name}. Estoy aquí para lo que necesite.",
}
ASK_NAME = {
    "en": " By the way, what's your name?",
    "fr": " Au fait, comment vous appelez-vous ?",
    "es": " Por cierto, ¿cómo se llama?",
}


def load() -> dict:
    saved = store.kv_get("profile") or {}
    config.PATIENT.update({k: v for k, v in saved.items() if k in ("name", "room") and isinstance(v, str)})
    return dict(config.PATIENT)


def get() -> dict:
    return dict(config.PATIENT)


def update(name: str | None = None, room: str | None = None) -> dict:
    if name is not None:
        config.PATIENT["name"] = " ".join(name.split())[:40]
    if room is not None:
        config.PATIENT["room"] = " ".join(room.split())[:40]
    store.kv_set("profile", dict(config.PATIENT))
    return get()


def display_name() -> str:
    return config.PATIENT.get("name") or "the patient"


def name_from_intro(text: str) -> str | None:
    m = NAME_INTRO.match(text)
    if not m:
        return None
    words = m.group(1).lower().split()
    if any(w in NOT_NAMES for w in words):
        return None
    return " ".join(w[:1].upper() + w[1:] for w in m.group(1).split())


def greeting(name: str, text: str) -> str:
    lang = rules.detect_language(rules.norm(text))
    return GREETING.get(lang, GREETING["en"]).format(name=name)


def ask_name_suffix(lang: str | None) -> str:
    """Appended once to a calm reply while we still don't know who we're talking to."""
    if config.PATIENT.get("name") or store.kv_get("asked_name"):
        return ""
    store.kv_set("asked_name", True)
    return ASK_NAME.get(rules.primary_language(lang), ASK_NAME["en"])
