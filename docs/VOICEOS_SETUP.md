# Connecting VoiceOS to Voithos

What we found in the VoiceOS docs and the installed app (v0.1.43):

- **Integrations are MCP servers.** A folder holding `voiceos.integration.json` (the manifest)
  plus the server it launches over stdio. Ours is `voiceos-integration/`: Python, no
  dependencies, two tools (`voithos_request`, `voithos_status`).
- **Hands-Free Agent + wake words.** Double-tap the Agent key (fn) to talk without holding a key.
  While hands-free is active, a **wake word** starts each new command. The default wake word is
  "VoiceOS"; we add **"Voithos"**.
- **VoiceOS speaks the agent's replies** (Settings → agent voice). Our tool returns `say_to_patient`
  in the patient's language, so the patient hears the confirmation without any extra TTS.
- **Confirmations.** VoiceOS shows a confirmation card before "acting" tools unless the manifest
  says otherwise. `voithos_request` deliberately declares no confirmation: an "I fell" alert must
  never wait for a tap. If a card still appears, turn **Asks first** off for Voithos on its
  integration page, or just say "yes".

## Setup (bedside laptop, about 5 minutes)

1. **Start the backend first:** `backend/run.sh` (it prints the dashboard URLs).
2. **Install the integration:** VoiceOS → Settings → Agent Mode → Integrations →
   **Install from folder** → pick `voiceos-integration/` in this repo.
   - Fallback if that menu differs: Settings → Integrations → Custom Integrations → **Add**,
     name `Voithos`, command `python3 /Users/adam/Voithos/voiceos-integration/server.py`.
   - After editing `server.py` or the manifest, press **Reload** on the integration.
3. **Wake word:** Settings → Hands-Free Agent → **Wake words** → add `Voithos`
   (comma-separated; you can keep `VoiceOS` too). If speech recognition keeps hearing it wrong,
   add the variants it produces, e.g. `Voithos, Voytos, Boethos`.
4. **Languages:** Settings → Language → enable **English** and **Français** (plus any others for
   the demo). Agent Mode only follows enabled languages.
5. Optional: disconnect the Gmail integration for the demo so "send my daughter a message"
   can't be routed to email instead of Voithos.
6. **Go hands-free:** double-tap the Agent key (fn), then say
   *"Voithos, I need some water."* The dashboard should update within about 2 seconds.

## Checking it works without speaking

```bash
printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"voithos_request","arguments":{"utterance":"I need water"}}}' | python3 voiceos-integration/server.py
```

## Troubleshooting

| Symptom | Fix |
|---|---|
| The agent answers by itself instead of using Voithos | Start the sentence with "Voithos, …" or "Tell Voithos …"; check that the integration is enabled. |
| Tool error "Can't reach the Voithos backend" | Run `backend/run.sh`. If the backend is on another machine, set `VOITHOS_URL` in the integration's settings. |
| Nothing happens in hands-free mode | The wake word wasn't recognised; add spelling variants (step 3), or speak "VoiceOS, tell Voithos …". |
| Confirmation card blocks urgent alerts | Integration page → turn **Asks first** off for "Tell the care team". |
| VoiceOS's own logs | `~/Library/Logs/VoiceOS/main.log` |
