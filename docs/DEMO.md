# Demo runbook

## Setup (10 minutes before)
- [ ] **Bedside laptop:** `backend/run.sh`. Note the "Dashboard, other laptop" URL it prints.
- [ ] **Dashboard laptop:** open that URL (e.g. `http://10.x.x.x:8000/dashboard`), click **Enable alarm sound**,
      and type the nurse's name in the box at the top. If it doesn't load, see "Network" below.
- [ ] **Fallback:** open `http://<bedside-ip>:8000/console` on a third device (phone works).
- [ ] VoiceOS: Voithos integration installed, wake word `Voithos`, French enabled ([setup](VOICEOS_SETUP.md)).
- [ ] Right before going on: console → **Load demo history** (a realistic afternoon: 3 pain reports
      rising 4 → 5 → 6, water, repositioning, one open blanket request).
- [ ] Double-tap fn to start hands-free.

## Script (about 2 minutes)
1. *"Voithos, could I get some water?"* → amber card in the **routine queue**; VoiceOS confirms out loud.
2. *"Voithos, my back's killing me again… like a seven."* → **red banner + alarm**, and the pattern panel
   now says **"Pain reported 4× … (4 → 5 → 6 → 7), rising"**. Point at it: this is what a nurse misses
   at 3 a.m.
3. Nurse clicks **I'm on my way**. Patient: *"Voithos, is someone coming?"* → *"Nurse Amira saw your
   request and is on the way."*
4. *"Voithos, éteins la lumière."* → lights chip turns off; the reply comes back in French.
   (Canada: English and French, and Claude handles many more. Try Hindi or Mandarin from the console.)
5. *"Voithos, text my daughter that I'm okay."* → the SMS lands on a teammate's phone (if Twilio or
   iMessage is configured; otherwise it shows as "simulated").
6. Click **AI handover summary**: Claude writes the shift-change note from the log.

## If something breaks
| Problem | Do this |
|---|---|
| VoiceOS / mic / wake word fails | Use the **console** buttons. Same pipeline, same dashboard updates. |
| Claude / Wi-Fi is slow or down | Nothing to do: after 8 s the keyword rules take over (English, French, Spanish). The log shows `engine: keywords`. |
| Dashboard laptop can't reach the bedside laptop | Venue Wi-Fi may isolate devices. Put both laptops on a phone hotspot, or show the dashboard on the bedside laptop at `http://localhost:8000/dashboard`. |
| macOS asks "accept incoming network connections?" for Python | Click **Allow** (needed for the second laptop). |
| Messy demo state | Console → **Reset everything** → **Load demo history**. |

## Talking points
- **Real need:** call buttons need hands. For ALS and spinal-cord-injury patients, voice is often the only channel.
- **AI where it matters:** loose speech ("my back's killing me again") → urgency, category, pain score,
  a nurse-friendly English summary, and a reply in the patient's own language.
- **Safety by design:** deterministic rules sit on top of the AI. "I fell" or "I can't breathe" is
  *always* urgent, and if Claude is unreachable the keyword engine keeps working.
- **No confirmation taps** for alerts: the integration is built so an emergency never waits on a button.
- **Patterns, not just pings:** every request is logged with time, category and urgency, so the dashboard
  surfaces trends (rising pain, frequent repositioning → pressure-sore risk, no water for 3 h).
