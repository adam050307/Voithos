"""Demo history: a believable afternoon, so the patterns panel has something to say on stage.

Times are relative to "now", so seeding right before the pitch always works. The live demo line
"I'm in pain, about a 7" then turns the pain insight into "4× ... (4 → 5 → 6 → 7), rising".
"""
from __future__ import annotations

import time

from . import actions, config, store

NURSE = "Nurse Amira"
AIDE = "Aide Marc"

# minutes ago, text, language, urgency, category, pain, summary, status, ack after (s), resolve after (s), by
SEED = [
    (165, "Could I get some water please?", "en", "ROUTINE", "water", None,
     "Asked for water", "resolved", 180, 420, AIDE),
    (150, "My lower back hurts, maybe a four", "en", "URGENT", "pain", 4,
     "Lower back pain 4/10", "resolved", 95, 900, NURSE),
    (128, "Turn off the TV please", "en", "ACTION", "tv", None,
     "TV off", "done", None, None, None),
    (112, "J'ai encore mal au dos, environ cinq sur dix", "fr", "URGENT", "pain", 5,
     "Back pain again, 5/10", "resolved", 130, 1300, NURSE),
    (96, "Can you fix my pillow, my neck is stiff", "en", "ROUTINE", "comfort", None,
     "Wants pillow adjusted, stiff neck", "resolved", 240, 480, AIDE),
    (80, "Text my daughter that I'm feeling a bit better", "en", "ACTION", "message_family", None,
     "Texted daughter: feeling a bit better", "done", None, None, None),
    (64, "my back's killing me again, like a six", "en", "URGENT", "pain", 6,
     "Back pain 6/10, keeps coming back", "resolved", 150, 1500, NURSE),
    (47, "Pourriez-vous me remonter un peu, je glisse dans le lit", "fr", "ROUTINE", "comfort", None,
     "Sliding down the bed, wants to be repositioned", "resolved", 200, 420, AIDE),
    (30, "Some water please", "en", "ROUTINE", "water", None,
     "Asked for water", "resolved", 120, 300, AIDE),
    (6, "Could I have another blanket? It's a bit chilly", "en", "ROUTINE", "comfort", None,
     "Feels chilly, wants another blanket", "open", None, None, None),
]


def seed(now: float | None = None) -> int:
    now = now or time.time()
    store.clear()
    actions.reset_room()
    daughter = actions.find_contact("daughter") or {"name": "Sarah", "relation": "daughter"}
    for minutes, text, lang, urgency, category, pain, summary, status, ack, resolve, by in SEED:
        created = now - minutes * 60
        action = None
        if category == "tv":
            action = actions.apply_device("tv", "off")
        elif category == "message_family":
            action = {"type": "message", "to": daughter["name"], "relation": "daughter", "provider": "mock",
                      "status": "simulated", "label": f"📱 Texted {daughter['name']}: “I'm feeling a bit better”",
                      "body": f"Message from {config.PATIENT.get('name') or 'your family member'}: \"I'm feeling a bit better\""}
        store.insert_request({
            "created_at": created, "text": text, "language": lang, "urgency": urgency, "category": category,
            "pain_score": pain, "summary_en": summary, "reply": "", "reason": "Demo history",
            "status": status, "source": "seed", "engine": "seed", "latency_ms": None, "escalated": False,
            "action": action,
            "acknowledged_at": created + ack if ack else None, "acknowledged_by": by if ack else None,
            "resolved_at": created + resolve if resolve else None, "resolved_by": by if resolve else None,
        })
    return len(SEED)
