"""Patterns a caregiver should notice, e.g. "Pain reported 4x since noon (4 → 5 → 6 → 7), rising"."""
from __future__ import annotations

import time
from collections import Counter
from datetime import datetime, timedelta

from . import rules, store

LANG_NAMES = {"en": "English", "fr": "French", "es": "Spanish", "ar": "Arabic", "zh": "Chinese", "hi": "Hindi",
              "pa": "Punjabi", "pt": "Portuguese", "it": "Italian", "de": "German", "tl": "Tagalog",
              "vi": "Vietnamese", "ko": "Korean", "ja": "Japanese", "fa": "Persian", "ur": "Urdu",
              "ru": "Russian", "uk": "Ukrainian", "pl": "Polish", "ta": "Tamil"}

REPEAT_LABELS = {
    "comfort": ("Asked to be repositioned / made comfortable", "check pressure areas"),
    "bathroom": ("Needed the bathroom", None),
    "food": ("Asked for food", None),
    "medication": ("Asked about medication", "review pain plan"),
    "company": ("Said they feel lonely", "consider a visit or a call with family"),
    "hygiene": ("Asked for help washing", None),
    "other": ("Other requests", None),
}


def _fmt_duration(seconds: float) -> str:
    seconds = int(seconds)
    if seconds < 60:
        return f"{seconds}s"
    if seconds < 3600:
        m, s = divmod(seconds, 60)
        return f"{m}m {s:02d}s" if s and m < 10 else f"{m}m"
    h, rem = divmod(seconds, 3600)
    return f"{h}h {rem // 60}m"


def window(now: float) -> tuple[float, str]:
    """'since noon' once it is mid-afternoon, otherwise the last 3 hours."""
    local = datetime.fromtimestamp(now).astimezone()
    noon = local.replace(hour=12, minute=0, second=0, microsecond=0)
    if local >= noon + timedelta(hours=3):
        return noon.timestamp(), "since noon"
    return now - 3 * 3600, "in the last 3 hours"


def start_of_day(now: float) -> float:
    return datetime.fromtimestamp(now).astimezone().replace(hour=0, minute=0, second=0, microsecond=0).timestamp()


def compute(requests: list[dict], now: float | None = None) -> dict:
    now = now or time.time()
    win_start, label = window(now)
    today = start_of_day(now)
    live = [r for r in requests if r["status"] != "cancelled"]
    todays = sorted((r for r in live if r["created_at"] >= today), key=lambda r: r["created_at"])
    win = [r for r in todays if r["created_at"] >= win_start]
    insights: list[dict] = []

    pain = [r for r in win if r["category"] == "pain"]
    if pain:
        scores = [r["pain_score"] for r in pain if r["pain_score"] is not None]
        text = f"Pain reported {len(pain)}× {label}"
        trend = None
        if len(scores) >= 2:
            text += " (" + " → ".join(str(s) for s in scores) + ")"
            if scores[-1] > scores[0]:
                trend, text = "rising", text + ", rising"
            elif scores[-1] < scores[0]:
                trend, text = "easing", text + ", easing"
        severity = "high" if len(pain) >= 3 or (scores and scores[-1] >= 7) else "medium"
        insights.append({"id": "pain", "severity": severity, "category": "pain", "text": text,
                         "count": len(pain), "scores": scores, "trend": trend})

    urgent = [r for r in todays if r["urgency"] == "URGENT"]
    response_times = [r["acknowledged_at"] - r["created_at"] for r in urgent if r.get("acknowledged_at")]
    avg_response = sum(response_times) / len(response_times) if response_times else None
    if urgent:
        text = f"{len(urgent)} urgent alert{'s' if len(urgent) != 1 else ''} today"
        if avg_response is not None:
            text += f" · average response {_fmt_duration(avg_response)}"
        insights.append({"id": "urgent", "severity": "info", "category": "urgent", "text": text,
                         "count": len(urgent), "avg_response_s": avg_response})

    water = [r for r in win if r["category"] == "water"]
    last_water = max((r["created_at"] for r in todays if r["category"] == "water"), default=None)
    hour = datetime.fromtimestamp(now).astimezone().hour
    if water:
        text = f"Asked for water {len(water)}× {label}"
        if last_water:
            text += f" · last {_fmt_duration(now - last_water)} ago"
        insights.append({"id": "water", "severity": "info", "category": "water", "text": text, "count": len(water)})
    elif 8 <= hour <= 21 and todays and (last_water is None or now - last_water > 3 * 3600):
        insights.append({"id": "water", "severity": "medium", "category": "water",
                         "text": "No water requested in 3+ hours: offer a drink", "count": 0})

    repeats = Counter(r["category"] for r in win if r["urgency"] == "ROUTINE" and r["category"] in REPEAT_LABELS)
    for category, n in repeats.most_common():
        if n >= 2:
            name, tip = REPEAT_LABELS[category]
            insights.append({"id": category, "severity": "medium" if tip else "info", "category": category,
                             "text": f"{name} {n}× {label}" + (f": {tip}" if tip else ""), "count": n})

    langs = sorted({rules.primary_language(r.get("language")) for r in todays if r.get("language")})
    if langs and langs != ["en"]:
        insights.append({"id": "languages", "severity": "info", "category": "language",
                         "text": "Spoke " + ", ".join(LANG_NAMES.get(l, l) for l in langs) + " today",
                         "languages": langs})

    open_reqs = [r for r in live if r["status"] in ("open", "acknowledged") and r["urgency"] in ("URGENT", "ROUTINE")]
    stats = {
        "window_label": label,
        "window_start": win_start,
        "open_urgent": sum(1 for r in open_reqs if r["urgency"] == "URGENT"),
        "open_routine": sum(1 for r in open_reqs if r["urgency"] == "ROUTINE"),
        "today_total": len(todays),
        "today_by_urgency": dict(Counter(r["urgency"] for r in todays)),
        "window_by_category": dict(Counter(r["category"] for r in win)),
        "avg_response_s": avg_response,
        "pain_series": [{"t": r["created_at"], "time": r["time"], "score": r["pain_score"]}
                        for r in todays if r["category"] == "pain" and r["pain_score"] is not None],
    }
    return {"insights": insights, "stats": stats}


STATUS_REPLIES = {
    "en": {"none": "You don't have any open requests right now.",
           "ack": "{who} saw your request {ago} and is on the way.",
           "open": "Your care team has your request. I've reminded them."},
    "fr": {"none": "Vous n'avez aucune demande en cours.",
           "ack": "{who} a vu votre demande {ago} et arrive.",
           "open": "Votre équipe soignante a votre demande. Je la leur ai rappelée."},
    "es": {"none": "No tiene ninguna solicitud pendiente ahora.",
           "ack": "{who} vio su solicitud {ago} y ya viene.",
           "open": "Su equipo de cuidado tiene su solicitud. Se la he recordado."},
}
AGO = {"en": ("just now", "{m} min ago"), "fr": ("à l'instant", "il y a {m} min"), "es": ("hace un momento", "hace {m} min")}


def status_reply(lang: str, now: float | None = None) -> tuple[str, dict | None]:
    """Answer to "is someone coming?" from the live log. Returns (reply, the open request or None)."""
    now = now or time.time()
    code = rules.primary_language(lang)
    table = STATUS_REPLIES.get(code, STATUS_REPLIES["en"])
    ago_now, ago_fmt = AGO.get(code, AGO["en"])
    req = store.latest_open()
    if req is None:
        return table["none"], None
    if req["status"] == "acknowledged" and req.get("acknowledged_at"):
        minutes = int((now - req["acknowledged_at"]) // 60)
        ago = ago_now if minutes < 1 else ago_fmt.format(m=minutes)
        return table["ack"].format(who=req.get("acknowledged_by") or "Your nurse", ago=ago), req
    return table["open"], req
