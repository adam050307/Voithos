"""Claude triage: what did the patient ask for, and how urgent is it?

Falls back to the keyword rules if Claude is slow or unreachable, and always applies the
keyword safety net afterwards (see rules.py).
"""
from __future__ import annotations

import asyncio
import logging
import time
from typing import Literal, Optional

import anthropic
from pydantic import BaseModel, Field

from . import config, rules

log = logging.getLogger("voithos.classifier")

Urgency = Literal["URGENT", "ROUTINE", "ACTION"]
Category = Literal[
    "pain", "fall", "breathing", "chest_pain", "emergency", "distress",
    "water", "food", "bathroom", "comfort", "medication", "hygiene", "company",
    "lights", "tv", "blinds", "thermostat", "bed",
    "call_family", "message_family", "cancel", "status", "other",
]
Device = Literal["lights", "tv", "blinds", "thermostat", "bed"]
DeviceCommand = Literal["on", "off", "dim", "open", "close", "up", "down", "set"]


class Triage(BaseModel):
    urgency: Urgency
    category: Category
    pain_score: Optional[int] = Field(description="0-10 if the patient gave or clearly implied a number, else null")
    language: str = Field(description="BCP-47 code of the language the patient spoke, e.g. en, fr, es, ar")
    summary_en: str = Field(description="For the nurse's dashboard, English, max 12 words")
    reply: str = Field(description="Spoken back to the patient, in the patient's language, max 20 words")
    device: Optional[Device]
    device_command: Optional[DeviceCommand]
    device_value: Optional[float]
    contact: Optional[str]
    message_text: Optional[str]
    reason: str = Field(description="Why this urgency, English, max 10 words")


TRIAGE_FIELDS = list(Triage.model_fields)


def _system_prompt() -> str:
    contacts = ", ".join(f"{c['relation']} {c['name']}" for c in config.CONTACTS)
    name = config.PATIENT.get("name")
    patient_line = f"The patient's name is {name}." if name else "The patient's name is not known yet; don't guess one."
    return f"""You are the triage engine inside Voithos, a voice assistant at the bedside of a person with limited mobility (a hospital patient, someone with ALS or a spinal cord injury, or an elderly person living alone). Each message is one thing the patient just said aloud, transcribed by speech recognition, so expect missing punctuation and misheard words. It can be in any language.

Choose exactly one urgency:
- URGENT: may need a caregiver now. Pain (unless the patient says it is mild or 3/10 or lower), chest pain, a fall or being on the floor, trouble breathing, choking, bleeding, feeling faint, confused or very unwell, asking for help, a nurse or an emergency, panic, or any wish to harm themselves. If you are unsure whether something is a health or safety problem, choose URGENT.
- ROUTINE: a caregiver should handle it soon, not immediately. Water, food, bathroom, pillow, blanket or repositioning, mild pain, asking about medication, washing, wanting company.
- ACTION: Voithos does it itself, right away. Lights, TV, blinds, room temperature (including "I'm cold"), bed position, calling or texting a family member, cancelling an earlier request ("never mind", "false alarm", "I'm OK now"), or asking about an earlier request ("is someone coming?", category status).

Fields:
- category: the single best category.
- pain_score: 0-10 only if the patient gave or clearly implied a number ("about a seven", "sept sur dix"). Never invent one.
- language: BCP-47 code of the language the patient spoke.
- summary_en: what a nurse reads on the dashboard, in English, max 12 words, factual, gender-neutral (say "patient" or use no pronoun, never he/she). Example: "Lower back pain 7/10, says it keeps coming back".
- reply: what Voithos says back, in the patient's language, max 20 words, calm and warm, saying what happens next. Never promise a specific person or time. Never use the word "Voithos". For call_family, Voithos texts the family member asking them to call the patient back, so say that (e.g. "I've asked Sarah to call you."); for message_family, say the message is on its way.
- device, device_command, device_value: only for room controls, otherwise null. device_value is a number only for "set" (thermostat degrees C) or "dim" (percent).
- contact: for call_family or message_family, the relation or name the patient used, in English lowercase ("daughter", "son", "sarah"); otherwise null.
- message_text: for message_family, the message to send, in the patient's language, first person, as the patient would write it; otherwise null.
- reason: why this urgency, English, max 10 words.

{patient_line} Known family contacts: {contacts}."""



_client = (
    anthropic.AsyncAnthropic(max_retries=1, timeout=config.CLAUDE_TIMEOUT_S) if config.HAS_API_KEY else None
)


def _model_kwargs(effort: str = "low") -> dict:
    kwargs: dict = {"output_config": {"effort": effort}}
    # Haiku 5.5 accepts thinking disabled at effort <= high, which is the fastest path for triage.
    # Opus/Sonnet 5.5 reject it, so they keep adaptive thinking.
    if config.MODEL.startswith("claude-haiku"):
        kwargs["thinking"] = {"type": "disabled"}
    return kwargs


async def _ask_claude(text: str, language_hint: str | None) -> dict:
    content = f'Patient said: "{text}"'
    if language_hint:
        content += f"\n(Speech recognizer language hint: {language_hint})"
    resp = await _client.messages.parse(  # type: ignore[union-attr]
        model=config.MODEL,
        max_tokens=1024,
        system=_system_prompt(),
        messages=[{"role": "user", "content": content}],
        output_format=Triage,
        **_model_kwargs(),
    )
    if resp.stop_reason == "refusal" or resp.parsed_output is None:
        raise RuntimeError(f"no triage returned (stop_reason={resp.stop_reason})")
    return resp.parsed_output.model_dump()


def _apply_safety_net(result: dict, rule: dict) -> dict:
    result = dict(result)
    result["escalated"] = False
    score = result.get("pain_score")
    if score is not None:
        result["pain_score"] = score = max(0, min(10, int(score)))
    lang = result.get("language") or rule["language"]
    if rule["hard_emergency"] and result["urgency"] != "URGENT":
        result.update(
            urgency="URGENT",
            category=rule["category"],
            escalated=True,
            reason=f"Safety rule: '{rule['category']}' phrase always alerts",
            reply=rules.reply_for(lang, "URGENT"),
        )
    elif result["category"] == "pain" and score is not None and score >= 4 and result["urgency"] != "URGENT":
        result.update(urgency="URGENT", escalated=True, reason=f"Safety rule: pain {score}/10 alerts",
                      reply=rules.reply_for(lang, "URGENT"))
    return result


async def classify(text: str, language_hint: str | None = None) -> dict:
    started = time.perf_counter()
    rule = rules.classify(text, language_hint)
    result: dict | None = None
    engine, error = "keywords", None
    if _client is not None:
        try:
            result = await asyncio.wait_for(_ask_claude(text, language_hint), timeout=config.CLAUDE_TIMEOUT_S)
            engine = "claude"
        except Exception as exc:  # any failure: keyword rules take over, the demo keeps going
            error = f"{type(exc).__name__}: {exc}"[:300]
            log.warning("Claude triage failed, using keyword rules: %s", error)
    if result is None:
        result = {k: rule[k] for k in TRIAGE_FIELDS}
    result = _apply_safety_net(result, rule)
    # A room control the model filed under another category ("I'm cold" -> comfort + thermostat):
    # the device decides what we actually do.
    if result["urgency"] == "ACTION" and result.get("device") and result["category"] not in (
        "lights", "tv", "blinds", "thermostat", "bed"
    ):
        result["category"] = result["device"]
    result["engine"] = engine
    result["latency_ms"] = int((time.perf_counter() - started) * 1000)
    if error:
        result["engine_error"] = error
    return result


async def summarize(requests: list[dict], insights: list[dict]) -> dict:
    """Short handover note for the next caregiver, written by Claude from today's log."""
    fallback = " ".join(i["text"].rstrip(".") + "." for i in insights[:4]) or "No requests logged yet today."
    if _client is None or not requests:
        return {"text": fallback, "engine": "rules"}
    lines = []
    for r in sorted(requests, key=lambda r: r["created_at"]):
        score = f" {r['pain_score']}/10" if r.get("pain_score") is not None else ""
        lines.append(f"{r['time']} {r['urgency']} {r['category']}{score}: {r.get('summary_en') or r['text']} "
                     f"[status {r['status']}, language {r.get('language') or '?'}]")
    prompt = (
        f"Today's Voithos request log for {config.PATIENT.get('name') or 'the patient'} ({config.PATIENT.get('room') or 'no room set'}):\n"
        + "\n".join(lines)
        + "\n\nWrite a handover note for the next caregiver in at most 3 short sentences of plain English: "
        "the main patterns (how often, and pain-score trends), anything still open, and one suggested follow-up. "
        "No markdown, no preamble, no diagnosis."
    )
    try:
        resp = await asyncio.wait_for(
            _client.messages.create(
                model=config.MODEL, max_tokens=600, messages=[{"role": "user", "content": prompt}],
                **_model_kwargs(),
            ),
            timeout=config.CLAUDE_TIMEOUT_S + 4,
        )
        text = "".join(b.text for b in resp.content if b.type == "text").strip()
        return {"text": text or fallback, "engine": "claude" if text else "rules"}
    except Exception as exc:
        log.warning("Claude summary failed: %s", exc)
        return {"text": fallback, "engine": "rules"}
