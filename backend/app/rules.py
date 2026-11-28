"""Deterministic keyword triage (English, French, Spanish).

Two jobs:
1. Fallback when Claude is unreachable, so the demo never stops working.
2. Safety net on top of Claude: an unambiguous emergency phrase ("I fell", "I can't breathe")
   always ends up URGENT, whatever the model said. The AI can raise urgency, never lower it.
"""
from __future__ import annotations

import re
import unicodedata

from . import config


def norm(text: str) -> str:
    """Lowercase, straighten apostrophes and strip accents so patterns stay simple."""
    text = text.replace("’", "'").replace("‘", "'").lower()
    text = unicodedata.normalize("NFKD", text)
    return "".join(ch for ch in text if not unicodedata.combining(ch))


def _rx(pattern: str) -> re.Pattern:
    return re.compile(pattern)


# --- Unambiguous emergencies: always URGENT -------------------------------------------------
HARD_EMERGENCIES = [
    ("fall", _rx(r"\b(i fell|i've fallen|i have fallen|i just fell|fell (down|over|out of)|je suis tombee?|je viens de tomber|me cai|me he caido)")),
    ("breathing", _rx(r"(can'?t breathe|cannot breathe|can not breathe|choking|struggling to breathe|hard to breathe|short of breath|n'arrive pas a respirer|arrive pas a respirer|ne peux pas respirer|j'etouffe|du mal a respirer|no puedo respirar|me ahogo|me falta el aire)")),
    ("chest_pain", _rx(r"(chest pain|pain in my chest|my chest (hurts|is tight|feels tight)|heart attack|douleur (a|dans) la poitrine|mal a la poitrine|dolor (en el|de) pecho|me duele el pecho)")),
    ("emergency", _rx(r"\b(emergency|call 911|ambulance|bleeding|urgence|appelez le 911|je saigne|saigne|emergencia|urgencia|sangrando)\b")),
]

CANCEL = _rx(r"(never ?mind|false alarm|i'?m (ok|okay|fine|alright) now|cancel (that|it|my request)|^cancel\b|forget it|no longer need|laisse tomber|oublie ca|annule|fausse alerte|ca va maintenant|c'est bon maintenant|olvidalo|cancela|falsa alarma|ya estoy bien)")
STATUS = _rx(r"(is (someone|anyone|somebody|the nurse) coming|did (they|the nurse|anyone|someone) (get|see|hear)|anyone on the way|where is (the|my) nurse|quelqu'un (vient|arrive)|l'infirmiere (vient|arrive)|alguien viene|viene alguien|ya viene)")
PAIN = _rx(r"(pain|hurts?|hurting|aching|\bache\b|\bsore\b|killing me|agony|douleur|j'ai mal|\bmal (a|au|aux)\b|fait mal|dolor|me duele|\bduele)")
DISTRESS = _rx(r"(i'?m scared|i'?m afraid|panic|anxious|want to die|kill myself|end my life|j'ai peur|angoiss|panique|je veux mourir|tengo miedo|panico|quiero morir)")
HELP = _rx(r"\b(help|nurse|doctor|someone come|come quick|on the floor|a l'aide|au secours|aidez[- ]moi|aide[- ]moi|infirmiere|infirmier|medecin|par terre|ayuda|socorro|enfermera|enfermero|medico|en el suelo)\b")

FAMILY_WORDS = {
    "daughter": "daughter", "fille": "daughter", "hija": "daughter",
    "son": "son", "fils": "son", "hijo": "son",
}
for _c in config.CONTACTS:
    FAMILY_WORDS[norm(_c["name"])] = _c["relation"]
FAMILY = _rx(r"\b(" + "|".join(re.escape(w) for w in FAMILY_WORDS) + r")\b")
CALL = _rx(r"\b(call|phone|ring|facetime|appelle|appeler|telephone a|llama|llamar)\b")
MESSAGE = _rx(r"\b(text|message|send|tell|let .{1,20} know|write|envoie|envoyer|ecris|dis a|dites a|texto|mensaje|manda|dile|escribe)\b")

DEVICES = [
    ("lights", _rx(r"\b(lights?|lamp|lumieres?|lampe|luz|luces|lampara)\b")),
    ("tv", _rx(r"\b(tv|television|tele|televisor)\b")),
    ("blinds", _rx(r"\b(blinds?|curtains?|shades?|rideaux?|stores|persianas?|cortinas?)\b")),
    ("thermostat", _rx(r"(thermostat|temperature|heating|\bheat\b|air condition|warmer|cooler|i'?m (so )?(cold|hot|freezing)|chauffage|j'ai (trop )?(froid|chaud)|calefaccion|temperatura|tengo (frio|calor))")),
    ("bed", _rx(r"(\bbed\b|\blit\b|\bcama\b|sit me up)")),
]

ROUTINE = [
    ("water", _rx(r"(water|thirsty|a drink|something to drink|\beau\b|soif|a boire|agua|tengo sed|beber)")),
    ("bathroom", _rx(r"(bathroom|toilet|restroom|\bpee\b|bedpan|commode|toilettes|\bwc\b|pipi|bassin|bano|orinar)")),
    ("food", _rx(r"(hungry|food|\beat\b|snack|meal|faim|manger|repas|hambre|comer|comida)")),
    ("comfort", _rx(r"(pillow|blanket|reposition|turn me|move me|uncomfortable|adjust|oreiller|couverture|coussin|bouger|almohada|manta|cobija|incomodo|acomodar)")),
    ("medication", _rx(r"(medication|medicine|\bpills?\b|painkiller|tylenol|\bdose\b|medicament|cachet|medicina|pastilla)")),
    ("hygiene", _rx(r"(\bwash|shower|\bbath\b|teeth|laver|douche|dents|lavar|ducha|dientes)")),
    ("company", _rx(r"(lonely|\balone\b|talk to someone|company|\bseule?\b|parler a quelqu'un|\bsola?\b|hablar con alguien)")),
]

NUMBER_WORDS = {
    "zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7,
    "eight": 8, "nine": 9, "ten": 10,
    "deux": 2, "trois": 3, "quatre": 4, "cinq": 5, "sept": 7, "huit": 8, "neuf": 9, "dix": 10,
    "dos": 2, "tres": 3, "cuatro": 4, "cinco": 5, "seis": 6, "siete": 7, "ocho": 8, "nueve": 9, "diez": 10,
}
_NUM = r"(10|[0-9]|" + "|".join(NUMBER_WORDS) + r")"
SCORE_OUT_OF = _rx(r"\b" + _NUM + r"\s*(/|out of|sur|de)\s*(10|ten|dix|diez)\b")
# "dos" (French: back) and "tres" (French: very, once accents are stripped) are not numbers here.
_LOOSE_WORDS = [w for w in NUMBER_WORDS if w not in {"dos", "tres"}]
SCORE_LOOSE = _rx(r"\b(10|[0-9]|" + "|".join(_LOOSE_WORDS) + r")\b")

LANG_HINTS = {
    "fr": _rx(r"\b(je|j'|moi|mon|ma|mes|les|du|des|est|suis|pas|s'il|vous|plait|eau|mal|douleur|lumiere|fille|fils|appelle|eteins|allume|merci|oui|tombe|aidez|avec|pour|tres|encore)\b"),
    "es": _rx(r"\b(yo|mi|mis|los|las|del|estoy|tengo|por favor|agua|dolor|luz|hija|hijo|llama|apaga|enciende|gracias|si|ayuda|muy|duele)\b"),
    "en": _rx(r"\b(i|i'm|my|the|is|am|please|water|pain|light|lights|daughter|son|call|turn|off|need|help|it|can|you|me)\b"),
}

REPLIES = {
    "en": {
        "URGENT": "I've alerted your care team right away. Help is on the way.",
        "ROUTINE": "Got it. I've let your care team know.",
        "done": "Done.",
        "cancel": "Okay, I've cancelled your last request.",
        "message_family": "I'm sending your message to {name}.",
        "call_family": "I've asked {name} to call you.",
        "status": "Your care team has your request.",
    },
    "fr": {
        "URGENT": "J'ai alerté votre équipe soignante tout de suite. Quelqu'un arrive.",
        "ROUTINE": "C'est noté. J'ai prévenu votre équipe soignante.",
        "done": "C'est fait.",
        "cancel": "D'accord, j'ai annulé votre dernière demande.",
        "message_family": "J'envoie votre message à {name}.",
        "call_family": "J'ai demandé à {name} de vous appeler.",
        "status": "Votre équipe soignante a bien reçu votre demande.",
    },
    "es": {
        "URGENT": "He avisado a su equipo de cuidado de inmediato. Ya viene ayuda.",
        "ROUTINE": "Entendido. Le he avisado a su equipo de cuidado.",
        "done": "Listo.",
        "cancel": "De acuerdo, he cancelado su última solicitud.",
        "message_family": "Estoy enviando su mensaje a {name}.",
        "call_family": "Le he pedido a {name} que le llame.",
        "status": "Su equipo de cuidado tiene su solicitud.",
    },
}

SUMMARY_EN = {
    "pain": "Pain", "fall": "Reports a fall", "breathing": "Breathing difficulty", "chest_pain": "Chest pain",
    "emergency": "Asking for help", "distress": "Distressed / anxious", "water": "Asked for water",
    "food": "Hungry, asked for food", "bathroom": "Needs the bathroom",
    "comfort": "Wants pillow / blanket / repositioning", "medication": "Asking about medication",
    "hygiene": "Asking for help washing", "company": "Feels lonely, wants company",
    "lights": "Lights", "tv": "TV", "blinds": "Blinds", "thermostat": "Room temperature", "bed": "Bed",
    "call_family": "Asked to call", "message_family": "Message to", "cancel": "Cancelled last request",
    "status": "Asked for an update", "other": "Request",
}


def primary_language(code: str | None) -> str:
    return (code or "en").split("-")[0].split("_")[0].lower() or "en"


def reply_for(lang: str, key: str, **kw) -> str:
    table = REPLIES.get(primary_language(lang), REPLIES["en"])
    return table.get(key, table["done"]).format(**kw)


def detect_language(t: str, hint: str | None = None) -> str:
    scores = {lang: len(rx.findall(t)) for lang, rx in LANG_HINTS.items()}
    best = max(scores, key=lambda k: scores[k])
    if scores[best] == 0:
        return primary_language(hint) if hint else "en"
    if hint and scores.get(primary_language(hint), -1) == scores[best]:
        return primary_language(hint)
    return best


def extract_pain_score(t: str) -> int | None:
    m = SCORE_OUT_OF.search(t)
    if not m:
        anchor = PAIN.search(t)
        if not anchor:
            return None
        m = SCORE_LOOSE.search(t)
    if not m:
        return None
    raw = m.group(1)
    value = int(raw) if raw.isdigit() else NUMBER_WORDS.get(raw)
    return value if value is not None and 0 <= value <= 10 else None


def _device_command(device: str, t: str) -> tuple[str | None, float | None]:
    if device in ("lights", "tv"):
        if device == "lights" and re.search(r"\b(dim|tamise|baisse|bajar?|tenue)\b", t):
            return "dim", 30
        if re.search(r"\b(off|eteins|eteindre|eteint|ferme|apaga|apagar)\b", t):
            return "off", None
        if re.search(r"\b(on|allume|allumer|ouvre|enciende|encender|prende)\b", t):
            return "on", None
        return None, None
    if device == "blinds":
        if re.search(r"\b(close|shut|ferme|fermer|cierra|cerrar|lower)\b", t):
            return "close", None
        if re.search(r"\b(open|ouvre|ouvrir|abre|abrir|raise)\b", t):
            return "open", None
        return None, None
    if device == "thermostat":
        m = re.search(r"\b([12][0-9])\s*(degrees|degres|grados|°|c\b)?", t)
        if m:
            return "set", float(m.group(1))
        if re.search(r"(warmer|heat up|turn (it )?up|cold|freezing|froid|plus chaud|frio|sube)", t):
            return "up", None
        if re.search(r"(cooler|cool down|turn (it )?down|\bhot\b|chaud|calor|baja)", t):
            return "down", None
        return None, None
    if device == "bed":
        if re.search(r"\b(down|lower|flat|lie down|baisse|descend|abaisse|baja|acuesta)", t):
            return "down", None
        if re.search(r"\b(up|raise|sit me up|leve|monte|remonte|sube|levanta)", t):
            return "up", None
    return None, None


def _message_text(original: str) -> str:
    m = re.search(r"\b(that|saying|to say|que|qu'|diciendo)\s+(.+)$", original, re.IGNORECASE)
    return (m.group(2) if m else original).strip().rstrip(".")


def classify(text: str, language_hint: str | None = None) -> dict:
    """Keyword triage. Returns the same fields as the Claude classifier plus `hard_emergency`."""
    t = norm(text)
    lang = detect_language(t, language_hint)
    score = extract_pain_score(t)

    def make(urgency: str, category: str, *, hard: bool = False, reply_key: str | None = None,
             device: str | None = None, command: str | None = None, value: float | None = None,
             contact: str | None = None, message: str | None = None) -> dict:
        summary = SUMMARY_EN[category]
        if category == "pain" and score is not None:
            summary = f"Pain {score}/10"
        if device:
            summary = f"{summary} {command or 'toggle'}"
        if contact:
            summary = f"{summary} {contact}"
        name = next((c["name"] for c in config.CONTACTS if c["relation"] == contact), contact or "your family")
        return {
            "urgency": urgency,
            "category": category,
            "pain_score": score if category == "pain" else None,
            "language": lang,
            "summary_en": summary,
            "reply": reply_for(lang, reply_key or (urgency if urgency != "ACTION" else "done"), name=name),
            "device": device,
            "device_command": command,
            "device_value": value,
            "contact": contact,
            "message_text": message,
            "reason": "Keyword rule" + (" (emergency phrase)" if hard else ""),
            "hard_emergency": hard,
        }

    for category, rx in HARD_EMERGENCIES:
        if rx.search(t):
            return make("URGENT", category, hard=True)
    if CANCEL.search(t):
        return make("ACTION", "cancel", reply_key="cancel")
    if STATUS.search(t):
        return make("ACTION", "status", reply_key="status")
    if PAIN.search(t):
        return make("ROUTINE" if score is not None and score <= 3 else "URGENT", "pain")
    if DISTRESS.search(t):
        return make("URGENT", "distress")
    fam = FAMILY.search(t)
    if fam:
        relation = FAMILY_WORDS.get(fam.group(1), fam.group(1))
        if CALL.search(t):
            return make("ACTION", "call_family", reply_key="call_family", contact=relation)
        if MESSAGE.search(t):
            return make("ACTION", "message_family", reply_key="message_family", contact=relation,
                        message=_message_text(text))
    for device, rx in DEVICES:
        if rx.search(t):
            command, value = _device_command(device, t)
            return make("ACTION", device, device=device, command=command, value=value)
    if HELP.search(t):
        return make("URGENT", "emergency")
    for category, rx in ROUTINE:
        if rx.search(t):
            return make("ROUTINE", category)
    return make("ROUTINE", "other")
