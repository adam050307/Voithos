# Voithos

**A bedside voice assistant for people who can't reach the call button:** hospital patients,
people with ALS or spinal cord injuries, and older adults living alone.

The patient just talks, in their own words and their own language:
*"Voithos, my back's killing me again."* · *"Voithos, j'ai soif."* · *"Voithos, call my daughter."*

- **VoiceOS** hears it: hands-free, woken by the name "Voithos".
- **Claude** reads the loose request and sorts it:
  - **URGENT** (pain, falls, breathing trouble, "help") → red alert + alarm on the caregiver dashboard
  - **ROUTINE** (water, pillow, bathroom) → the care queue
  - **ACTION** (lights, TV, blinds, temperature, bed, texting family) → done immediately
- The patient hears a confirmation **in their own language**; caregivers read an English summary.
- Every request is logged, so the dashboard shows **patterns**: *"Pain reported 4× since noon (4 → 5 → 6 → 7), rising."*

```
 patient ──voice──▶ VoiceOS ──MCP──▶ voiceos-integration/server.py
                     (wake word,          │  POST /api/requests
                      speaks reply)       ▼
 console (fallback) ───────────────▶ backend (FastAPI)
                                      ├─ Claude triage (+ keyword safety net / fallback)
                                      ├─ SQLite log → patterns
                                      ├─ actions: smart room (simulated), SMS (mock/Twilio/iMessage)
                                      └─ WebSocket ──▶ caregiver dashboard(s), 2nd laptop
```

## Run it

```bash
cp .env.example .env        # then add your ANTHROPIC_API_KEY
./start.sh                  # builds the website on first run (Node 20+), then starts the backend on :8000
```

`./start.sh --rebuild` after changing frontend code. `backend/run.sh` alone starts just the API
and the reference pages (no Node needed).

- Website: `http://localhost:8000/`
- Bedside screen: `http://localhost:8000/bedside/` (the laptop by the bed)
- Caregiver dashboard: `http://localhost:8000/dashboard/`, or from the second laptop use the
  `http://<ip>:8000/dashboard/` address the server prints at startup
- Tutorial: `http://localhost:8000/tutorial/`
- Reference dashboard: `http://localhost:8000/classic`
- Frontend dev: `cd frontend && npm install && npm run dev` (port 3000, talks to the backend on :8000)
- Fallback input (test buttons, any language): `http://localhost:8000/console`
- Connect VoiceOS: [docs/VOICEOS_SETUP.md](docs/VOICEOS_SETUP.md)
- Demo runbook and recovery plan: [docs/DEMO.md](docs/DEMO.md)
- API + WebSocket contract for the frontend: [docs/API.md](docs/API.md)

## Repo layout

| path | what | owner |
|---|---|---|
| `backend/app/main.py` | API, WebSocket, request flow | backend |
| `backend/app/classifier.py` | Claude triage + handover summary | backend |
| `backend/app/rules.py` | keyword fallback + safety rules (EN/FR/ES) | backend |
| `backend/app/actions.py` | smart room (simulated), SMS to family | backend |
| `backend/app/patterns.py` | pattern detection for caregivers | backend |
| `backend/app/demo.py` | demo history seed | backend |
| `backend/static/` | fallback console + reference dashboard | backend |
| `voiceos-integration/` | VoiceOS manifest + MCP server (stdlib Python) | backend |
| `frontend/` | Next.js site: landing, bedside, dashboard, tutorial (`npm run build` → `frontend/dist`, served at `/`) | frontend |
| `frontend/app/lib/api.js` | the frontend's whole backend client: `useVoithos()` WebSocket hook + `api.*` | frontend |
| `start.sh` | build the site if needed, then start the backend | everyone |
| `docs/` | API contract, VoiceOS setup, demo runbook | everyone |
