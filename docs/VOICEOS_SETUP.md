# Connect VoiceOS to Voithos: 4 steps, about 5 minutes

Do this on the laptop the "patient" talks to. Menu names below are exactly what VoiceOS shows.

## Step 1: Start the Voithos server
Open Terminal and paste:
```bash
cd ~/Voithos && bash backend/run.sh
```
Leave that window open. It's working when you see **"Voithos is up"**.

## Step 2: Add Voithos to VoiceOS
1. Open the **VoiceOS** window.
2. In the left sidebar, click **Apps**.
3. At the top, click the **Custom** tab.
4. Next to **Build anything**, click **Create**.
5. In the box that opens, paste this URL and send it:
   ```
   http://127.0.0.1:8000/mcp
   ```
   VoiceOS recognises it as an MCP server and connects it directly (the server from Step 1 must be running).
6. Voithos now shows under **My Apps** with 2 actions ("Tell the care team", "Check my requests").
   If VoiceOS asks for a name, use `Voithos`.

If your VoiceOS instead shows a form with a **Launch command** field, paste
`/usr/bin/python3 /Users/adam/Voithos/voiceos-integration/server.py` there.

## Step 3: Make "Voithos" the wake word
1. In the left sidebar, click **Settings**, then **Shortcuts**.
2. Find **Hands-Free Agent** and make sure **Double tap** is on.
3. Find **Wake words**. Type `Voithos` (you can keep `VoiceOS` too, separated by a comma).

## Step 4: Try it
1. Double-tap the **fn** key. VoiceOS is now listening hands-free.
2. Say: **"Voithos, I need some water."**
3. You should hear a spoken confirmation, and the dashboard (`http://localhost:8000/dashboard`) shows a new card within about 2 seconds.

## About languages
VoiceOS's Agent Mode listens and speaks in **one language at a time**: Settings → **Agent Mode** →
**Language**. To demo French, switch that setting to French, then say *"Voithos, éteins la lumière."*
Voithos itself understands any language, so for a quick multilingual moment you can also use the
console buttons at `http://localhost:8000/console`.

## If something goes wrong
| What you see | What to do |
|---|---|
| Voithos shows "No actions loaded yet" | Check the launch command was pasted exactly, then remove and re-add it. |
| VoiceOS answers by itself and the dashboard doesn't change | Start the sentence with "Voithos, …". Check that Voithos is listed under **Apps**. |
| VoiceOS says it can't reach the Voithos backend | Step 1's Terminal window was closed. Run it again. |
| Saying "Voithos" does nothing | Hands-free isn't on: double-tap **fn** again. If it still misses the name, add spellings it might hear to Wake words, e.g. `Voithos, Voytos, Boethos`. |
| A confirmation card appears before acting | Say **"yes"**, or open Voithos under **Apps** and turn off **Asks first**. |
