# Voithos backend API (for the frontend team)

The backend runs on the bedside laptop: `backend/run.sh` → `http://<bedside-ip>:8000`.
Its startup log prints the exact LAN address. CORS is open (`*`), so a dev server on another
port or laptop can call it directly.

**Fastest way to build against it:** start the backend, open `http://<ip>:8000/console`,
click **Load demo history**, then tap the demo phrases. Every tap produces the same events
VoiceOS will produce.

### Pages

When `frontend/dist/` exists (`cd frontend && npm run build`, or just `./start.sh`), the backend
serves the website at `/`:

| path | what |
|---|---|
| `/` | landing page (its "Try it" box calls `POST /api/triage`) |
| `/bedside/` | the patient screen: tap/voice/type, pain scale, scan mode, EN/FR/ES |
| `/dashboard/` | the caregiver dashboard |
| `/tutorial/` | animated walkthrough (no backend needed) |
| `/classic` | the original single-file reference dashboard (`backend/static/dashboard.html`) |
| `/console` | fallback input console |

Without a build, `/dashboard` serves the reference dashboard and `/` redirects to it.

**Frontend dev server:** `cd frontend && npm run dev` (port 3000). Pages on port 3000 talk to
`http://<same host>:8000` automatically; set `NEXT_PUBLIC_VOITHOS_API=http://<ip>:8000` to point
them anywhere else. All the client code is in `frontend/app/lib/api.js` (`useVoithos()` hook +
`api.*` calls).

---

## 1. Live updates: one WebSocket

```js
const ws = new WebSocket(`ws://${HOST}:8000/ws`);
ws.onmessage = (e) => { const { type, data, ts } = JSON.parse(e.data); /* ... */ };
// optional keep-alive: ws.send("ping") -> {"type":"pong"}
```

Every message is `{ "type": string, "data": ..., "ts": epochSeconds }`.

| type | data | when |
|---|---|---|
| `snapshot` | full **State** (below) | right after connecting, and after demo seed/reset. Replace all local state. |
| `request.created` | **Request** | a new thing the patient said. If `urgency === "URGENT"`: alarm + red banner. |
| `request.updated` | **Request** | status change (acknowledged/resolved/cancelled) or an action finished (SMS sent). Upsert by `id`. |
| `request.reminder` | **Request** | the patient asked "is someone coming?" while this urgent/routine request is still open. Re-alert. |
| `room.updated` | **Room** | a smart-room control ran. |
| `insights.updated` | `{ insights: Insight[], stats: Stats }` | after any change. |
| `summary.updated` | `{ text, engine, generated_at }` | someone generated the AI handover summary. |
| `live.updated` | `{ text, room, at }` or `null` | the words the patient is saying right now (from `POST /api/live`); `null` once the request is logged or speech stops. |

Reconnect on close (the reference dashboard retries every 1.5 s); you get a fresh `snapshot` each time.

## 2. Objects

### Request
```jsonc
{
  "id": 11,
  "created_at": 1795886641.2,           // epoch seconds (server clock)
  "created_iso": "2026-11-28T12:24:01-05:00",
  "time": "12:24",                      // local HH:MM, ready to display
  "text": "I am in pain, about a 7",    // patient's words, original language, wake word stripped
  "language": "en",                     // BCP-47 of what they spoke: en, fr, es, zh, hi, ...
  "urgency": "URGENT",                  // URGENT | ROUTINE | ACTION
  "category": "pain",                   // see list below
  "pain_score": 7,                      // 0-10 or null
  "summary_en": "Patient reports pain, about 7/10",  // English line for caregivers (use this for non-English requests)
  "reply": "I'm sorry you're in pain. I've alerted the nurse...",  // what the patient heard, in their language
  "reason": "Pain 7/10 needs prompt attention",
  "status": "open",                     // see lifecycle below
  "source": "voiceos",                  // voiceos | console | api | seed
  "engine": "claude",                   // claude | keywords (fallback) | seed
  "latency_ms": 1449,
  "escalated": false,                   // true if a safety rule raised it to URGENT
  "action": null,                       // Action or null
  "acknowledged_at": null, "acknowledged_by": null,
  "resolved_at": null, "resolved_by": null
}
```

**Status lifecycle**
- URGENT / ROUTINE: `open` → `acknowledged` (someone is on the way) → `resolved`. Can also become `cancelled` (patient said "never mind").
- ACTION: `done`, or `failed` (e.g. SMS could not be sent).

**Categories**

| urgency (usual) | categories |
|---|---|
| URGENT | `pain` `fall` `breathing` `chest_pain` `emergency` `distress` |
| ROUTINE | `water` `food` `bathroom` `comfort` `medication` `hygiene` `company` `other` (also `pain` when 3/10 or lower) |
| ACTION | `lights` `tv` `blinds` `thermostat` `bed` `call_family` `message_family` `cancel` `status` |

Suggested icons (used by the reference dashboard): pain 🤕, fall 🆘, breathing 🫁, chest_pain ❤️‍🩹,
emergency 🚨, distress 😟, water 💧, food 🍽️, bathroom 🚻, comfort 🛏️, medication 💊, hygiene 🧼,
company 🤝, lights 💡, tv 📺, blinds 🪟, thermostat 🌡️, bed 🛏️, call_family 📞, message_family 📱,
cancel ↩️, status ❔.

Colours: URGENT red `#ef4444`, ROUTINE amber `#f59e0b`, ACTION blue `#3b82f6`, done green `#22c55e`.

### Action (`request.action`)
Always has `type`, `status`, `label` (a ready-to-show line with an emoji).

| type | extra fields | status values |
|---|---|---|
| `smart_home` | `device`, `command`, `simulated: true`, `room` | `done` |
| `message` / `call` | `to`, `relation`, `body`, `provider` (mock/twilio/imessage), `detail` | `sending` → `sent` / `simulated` / `failed` |
| `family_alert` | same as message (urgent falls/breathing/chest pain also text the family) | `sent` / `simulated` / `failed` |
| `cancel` | `target_id` (the request that was cancelled) | `done` |
| `status` | `target_id` (the request they asked about) | `done` |

`simulated` means SMS is in mock mode: show it, but badge it.

### Room
```json
{ "lights": "on", "lights_level": 100, "tv": "off", "blinds": "open", "thermostat_c": 21, "bed": "flat" }
```
`lights`: on/off, `tv`: on/off, `blinds`: open/closed, `bed`: flat/raised.

### Insight
```json
{ "id": "pain", "severity": "high", "category": "pain",
  "text": "Pain reported 4× in the last 3 hours (4 → 5 → 6 → 7), rising",
  "count": 4, "scores": [4, 5, 6, 7], "trend": "rising" }
```
`severity`: `high` (red) | `medium` (amber) | `info`. Just render `text`; the other fields are for charts.
Possible ids: `pain`, `urgent` (count + average response time), `water`, `comfort`, `bathroom`,
`medication`, `company`, `languages`, ...

### Stats
```jsonc
{
  "window_label": "since noon",          // or "in the last 3 hours" before 3 pm
  "open_urgent": 1, "open_routine": 2, "today_total": 12,
  "today_by_urgency": { "URGENT": 4, "ROUTINE": 5, "ACTION": 3 },
  "window_by_category": { "pain": 4, "water": 2 },
  "avg_response_s": 125.0,               // urgent: created -> acknowledged
  "pain_series": [ { "t": 1795877641, "time": "10:15", "score": 4 }, ... ]   // for a pain chart
}
```

### State (the `snapshot` payload, also `GET /api/state`)
```jsonc
{
  "patient": { "name": "Robert", "room": "Room 12" },
  "contacts": [ { "id": "daughter", "relation": "daughter", "name": "Sarah", "has_phone": false } ],
  "room": Room,
  "requests": Request[],      // today's, newest first
  "insights": Insight[],
  "stats": Stats,
  "config": { "engine": "claude", "model": "claude-haiku-5-5", "sms_provider": "mock" },
  "live": null,               // or { text, room, at } while the patient is mid-sentence
  "server_time": 1795886641.2  // use to correct "x min ago" if laptop clocks differ
}
```

## 3. REST endpoints

| method & path | body | returns |
|---|---|---|
| `POST /api/requests` | `{ "text": "...", "source": "console", "language": "fr" (optional) }` | Request (triaged; takes ~1.5 s) |
| `POST /api/requests/{id}/ack` | `{ "by": "Nurse Amira" }` (optional) | Request. Patient hears "Nurse Amira is on the way" if they ask. |
| `POST /api/requests/{id}/resolve` | `{ "by": "..." }` (optional) | Request |
| `GET /api/state` | | State |
| `GET /api/requests?limit=200&since=<epoch>` | | Request[] newest first (all days) |
| `GET /api/insights` | | `{ insights, stats }` |
| `GET /api/room` | | Room |
| `GET /api/status?lang=fr` | | what the patient hears for "is someone coming?" + open requests |
| `POST /api/summary` | | `{ text, engine }`: Claude-written handover note (~2 s) |
| `POST /api/triage` | `{ "text": "...", "language": "fr" (optional) }` | **preview only**, nothing logged or sent: `{ text, urgency, category, pain_score, language, summary_en, reply, reason, escalated, device, device_command, device_value, contact, message_text, engine, latency_ms }` |
| `POST /api/live` | `{ "text": "my back is", "room": "Room 12" (optional) }` | `{ ok }`; broadcasts `live.updated`. Send `""` to clear. The bedside sends this while it hears speech. |
| `POST /api/demo/seed` | | loads a realistic afternoon (10 requests), broadcasts `snapshot` |
| `POST /api/demo/reset` | | clears everything, broadcasts `snapshot` |
| `GET /api/health` | | `{ ok, engine, model, sms_provider, dashboards_connected, frontend }` (`frontend`: is a build being served) |

## 4. UX notes from the backend side
- Browsers block audio until the user clicks once: give the dashboard an "Enable alarm sound" button.
- Show `summary_en` as the headline and the patient's own words (`text`) underneath; add a language
  badge when `language` is not `en`. That is the multilingual story in one glance.
- Keep the urgent banner until it is `resolved`; after `acknowledged`, stop pulsing but keep it visible.
- `request.reminder` means the patient is still waiting: flash/beep again.
