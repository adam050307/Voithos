# voithos.

**Say it once. Help is on the way.**
A bedside voice assistant for people with limited mobility: hospital patients, people with ALS or spinal cord injuries, elderly people living alone.

They say *"I'm in pain, about a 7"*, *"I need water"*, *"call my daughter"*, *"turn off the lights"*. Claude reads the loose request, sorts it by urgency, and it becomes an action: an alert on the caregiver dashboard, a message to family, or a smart-home command. Every request is logged so nurses and family can spot patterns.

```
speech → Claude sorts → dashboard → action
```

## Run it

```bash
npm install
cp .env.example .env.local   # add your ANTHROPIC_API_KEY
npm run dev
```

| Route | What it is |
|---|---|
| `/` | Landing page |
| `/bedside?room=4B` | The laptop beside the bed. Voice (tap the circle or press space), quick buttons, a 1–10 pain scale, or typing. Talks back. |
| `/tutorial` | A 7-scene animated walkthrough: patient speaks → Claude sorts → caregiver taps → patient hears who's coming. Auto-plays; pause, back, next, arrow keys. |
| `/dashboard` | The caregiver screen: live words as they're spoken, then **Now / Queue / Done for them**, plus patterns, a pain chart and the full log. |

## Built for older users

The bedside follows accessibility guidance for older adults: body text 19px+, buttons at least 72px tall, a solid calm background (no video behind the words), one message at a time, plain words, unambiguous sans-serif numbers, and a large clock. A **first-time guide** spotlights the real controls in four steps (reopen it from Settings → "Show me how to use this"; add `?noguide=1` to skip it). **Settings** holds read-aloud, always-listening, scan mode and **larger text**, so the patient never trips over them.

## The demo

1. Run the app on **the laptop beside the bed** and open `http://localhost:3000/bedside` there. Voice needs `localhost` or HTTPS, so the bedside has to be the machine running the server.
2. Open the dashboard on the big screen: `http://<that-laptop's-LAN-IP>:3000/dashboard` (use `npm run dev -- -H 0.0.0.0` so other devices can reach it).
3. Press **Load sample night** so the patterns panel has a history (back pain climbing overnight).
4. Your teammate lies down and talks. Words appear on the dashboard as they're spoken; the request lands already sorted.
5. Press **On my way**. The bedside says who's coming.

Good lines: *"my back's killing me again, about a 7"* (Now), *"more water"* (Queue), *"turn off the lights"* (the bedside screen dims), *"call my daughter"* (message), *"I think I fell"* (Now).

## How the sorting works

`app/lib/claude.js` sends each transcript to Claude with a triage prompt and gets back JSON: category, label, pain score, urgency (`now` / `soon` / `queue`), action (`alert` / `message` / `home`) and a one-line reason for the nurse. The dashboard tags each card **Claude** or **rules** so you can see which one sorted it.

- No `ANTHROPIC_API_KEY`, a timeout (7s) or an error → it falls back to the keyword rules in `app/lib/triage.js`, so the demo never stalls.
- The rules also act as a safety net: they can raise Claude's urgency (for a possible fall, say) but never lower it.

## Actions

| Type | What happens | Make it real |
|---|---|---|
| `alert` | Card on the dashboard; urgent ones chime and pulse | `ACTION_WEBHOOK_URL` also gets a `page` event for urgent alerts |
| `message` | Logged under *Done for them* | `ACTION_WEBHOOK_URL` receives `{ kind: "message", item }` (Twilio, Slack, etc.) |
| `home` | Room state updates on the dashboard (lights, TV, blinds) | `HOME_ASSISTANT_URL` + `HOME_ASSISTANT_TOKEN` + `HA_LIGHT_ENTITY` etc. call Home Assistant |

Anything not configured is marked **simulated** on the dashboard, so nobody mistakes it for the real thing.

## VoiceOS / any voice platform

Point its webhook at `POST /api/voice`:

```json
{ "text": "my back's killing me again", "room": "4B" }
```

`transcript`, `utterance`, `query` or `message` also work as the field name. The response includes a short `reply` the platform can speak back. Optional: set `VOICE_WEBHOOK_SECRET` and send it as `x-voithos-secret`.

## API

| | |
|---|---|
| `POST /api/requests` | `{ text, room }` → triage, act, log, broadcast |
| `PATCH /api/requests/:id` | `{ status: "acknowledged" \| "resolved", by }` |
| `GET /api/stream` | Server-Sent Events: `reset`, `item`, `room`, `live` |
| `POST /api/live` | `{ room, text }` words-in-progress for the dashboard |
| `POST /api/voice` | external voice platform entry point |
| `POST /api/triage` | `{ text }` → how it would be sorted, without logging or acting (used by Try it) |
| `POST /api/demo` / `DELETE /api/demo` | load the sample night / clear everything |

State is kept in memory on the server and saved to `.data/log.json`. That's right for a demo on one machine. On a serverless host (Vercel), instances don't share memory, so swap `app/lib/store.js` for a database or Redis pub/sub before deploying.

## Design

Clean and close in spirit to Agora (same layout rhythm, type and snap scrolling), with its own palette and components.

- **Palette:** ivory `#f4f1ea` for primary actions (near-black text), sea-glass green `#7dd3c0` for accents, orange-coral `#ff8a5b` only for "now", amber `#e8c07a` for "soon". Teal-leaning green vs orange stays distinct under red-green colorblindness (checked by simulation), and urgency is never colour alone: Now = filled dot + bar + label, Soon = ring, Queue = dash, Done = diamond.
- **Scan mode (bedside):** for patients who can't speak (late-stage ALS). Options light up one at a time; any key, a tap anywhere, or a single accessibility switch picks the lit one. Esc stops.
- **Background:** `public/background.mp4`, the night-city loop at 1080p (about 5 MB), crossfaded so the loop has no visible jump. A shaped overlay darkens only behind text and at the edges, with a small saturation lift so the city keeps its colour.
- **Components:** a live hero card that cycles through real examples; a **Try it** section where anyone can type a request and see how it would be sorted (`POST /api/triage`, preview only: nothing is logged or actioned); the recorded bedside chat; a scripted dashboard; the numbers section.
- **Motion:** headline words blur in one by one, the nav highlight slides between links, sections ease in as you scroll, and a faint vitals line runs under the hero.
- **Logo:** vector outlines of Cormorant Garamond. `public/logo.svg` / `logo.png` (dark backgrounds), `logo-dark.*` (light backgrounds), `logo-mark.*` (the "v"). `app/icon.svg`, `favicon.ico`, `apple-icon.png`, `opengraph-image.png` are picked up automatically by Next.js on Vercel.
- **Team:** a "Built by" credit with LinkedIn links in the closing section (`TEAM` in `app/page.js`).
- `public/shot-bedside.jpg` and `public/shot-dashboard.jpg` are real screenshots of the app; retake them if the UI changes.

---

Prototype. Voithos works alongside the existing nurse call system, never instead of it.
