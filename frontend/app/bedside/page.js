"use client";

/* ══════════════════════════════════════════════════════════════════
   /bedside — the laptop beside the bed.
   Read from a pillow: one control, very large type, everything also
   spoken aloud. Voice first; text buttons and typing as fallbacks.
   Words stream to the dashboard while they're being spoken.
   ══════════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import s from "./bedside.module.css";
import { Logo } from "../components/Logo";
import { Backdrop } from "../components/Backdrop";
import Guide from "./Guide";
import { useVoithos, api, sendLive, plain, headline, useRequireRole, setRole } from "../lib/api";

const QUICK = [
  ["Water", "I need water"],
  ["Bathroom", "I need the bathroom"],
  ["Turn me", "Can someone help me turn over"],
  ["Lights", null],                 // toggles based on room state
  ["Call family", "Call my daughter"],
];
const LANGS = [
  { code: "en", rec: "en-US", label: "English" },
  { code: "fr", rec: "fr-CA", label: "Français" },
  { code: "es", rec: "es-ES", label: "Español" },
];
const HOLD_MS = 3000;               // chance to cancel a misheard, non-urgent alert

function Recognition() {
  if (typeof window === "undefined") return null;
  const R = window.SpeechRecognition || window.webkitSpeechRecognition;
  return R ? new R() : null;
}
/* Spoken replies: pick the most natural-sounding voice the device has.
   macOS/iOS "Premium"/"Enhanced" and Edge/Chrome "Natural"/online voices sound human;
   the novelty voices (Bells, Zarvox...) and the old robotic ones are skipped. */
const NATURAL = /(premium|enhanced|natural|neural|siri)/i;
const PREFERRED = {
  en: ["Ava", "Zoe", "Samantha", "Allison", "Microsoft Aria", "Microsoft Jenny", "Google US English", "Karen", "Moira", "Serena", "Daniel"],
  fr: ["Amélie", "Audrey", "Aurélie", "Microsoft Denise", "Microsoft Sylvie", "Google français", "Thomas"],
  es: ["Mónica", "Paulina", "Marisol", "Microsoft Elvira", "Google español", "Jorge"],
};
const NOVELTY = /(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|jester|organ|superstar|trinoids|whisper|wobble|zarvox|junior|ralph|fred|kathy|grandma|grandpa|rocko|shelley|eddy|flo\b|reed|sandy)/i;
let voices = [];
if (typeof window !== "undefined" && window.speechSynthesis) {
  const load = () => { voices = window.speechSynthesis.getVoices(); };
  load(); window.speechSynthesis.addEventListener?.("voiceschanged", load);
}
function pickVoice(lang) {
  const code = (lang || "en").split("-")[0].toLowerCase();
  const prefs = PREFERRED[code] || [];
  let best = null, bestScore = -1;
  for (const v of voices) {
    if (!v.lang.toLowerCase().startsWith(code) || NOVELTY.test(v.name)) continue;
    const i = prefs.findIndex((p) => v.name.startsWith(p));
    const score = (NATURAL.test(v.name) ? 100 : 0) + (i >= 0 ? 50 - i : 0) + (v.localService ? 0 : 8)
      + (/en-US|fr-CA|es-MX/i.test(v.lang) ? 3 : 0);
    if (score > bestScore) { best = v; bestScore = score; }
  }
  return best;
}
function say(text, lang = "en") {
  if (!text) return;
  try {
    const u = new SpeechSynthesisUtterance(text);
    const v = pickVoice(lang);
    if (v) { u.voice = v; u.lang = v.lang; } else { u.lang = lang; }
    u.rate = 1; u.pitch = 1;
    window.speechSynthesis.cancel(); window.speechSynthesis.speak(u);
  } catch {}
}

export default function Bedside() {
  useRequireRole();
  const { requests, room: roomState, patient, contacts, connected, everConnected, on, server_time: loadedAt } = useVoithos();
  const [lang, setLang] = useState("en");
  const langRef = useRef("en");
  useEffect(() => { langRef.current = lang; try { localStorage.setItem("voithos_lang", lang); } catch {} }, [lang]);
  useEffect(() => { try { const l = localStorage.getItem("voithos_lang"); if (l) setLang(l); } catch {} }, []);
  const room = patient?.room || "";
  const [supported, setSupported] = useState(true);
  const [listening, setListening] = useState(false);
  const [always, setAlways] = useState(false);
  const [interim, setInterim] = useState("");
  const [pending, setPending] = useState(null);   // { text, until }
  const [sending, setSending] = useState(false);
  const [current, setCurrent] = useState(null);   // id of last item we sent
  const [asked, setAsked] = useState(null);       // answer to "is someone coming?" {id, reply}
  const [painOpen, setPainOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");
  const [voice, setVoice] = useState(true);
  const [err, setErr] = useState("");
  const [scan, setScan] = useState(false);       // switch-access scanning for people who can't speak
  const [settings, setSettings] = useState(false);
  const [askName, setAskName] = useState(false);   // first-run "What's your name?"
  const [nameDraft, setNameDraft] = useState("");
  const [roomDraft, setRoomDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [big, setBig] = useState(false);          // larger text
  const [guide, setGuide] = useState(false);
  const [now, setNow] = useState(null);
  const scanIdx = useRef(-1);

  const rec = useRef(null), alwaysRef = useRef(false), pendingRef = useRef(null), hold = useRef(null), voiceRef = useRef(true), mine = useRef(new Set());

  /* Who are we talking to? Ask once, on first run, instead of assuming a name. */
  const HELLO = { en: "Hello, I'm Voithos. What's your name?", fr: "Bonjour, je suis Voithos. Comment vous appelez-vous ?", es: "Hola, soy Voithos. ¿Cómo se llama?" };
  const NICE = { en: "Nice to meet you, {n}.", fr: "Enchanté, {n}.", es: "Mucho gusto, {n}." };
  const askedAloud = useRef(false);
  useEffect(() => {
    // Only once we have the real profile (the snapshot), only if no name is saved,
    // and only once per device: answered or "Not now", we don't ask again.
    if (!connected || !loadedAt || patient?.name) { setAskName(false); return; }
    let done = false; try { done = localStorage.getItem("voithos_name_asked") === "1"; } catch {}
    if (!done) setAskName(true);
  }, [connected, loadedAt, patient?.name]);
  useEffect(() => {
    if (askName && !guide && !askedAloud.current) {
      askedAloud.current = true;
      if (voiceRef.current) setTimeout(() => say(HELLO[langRef.current] || HELLO.en, langRef.current), 400);
    }
  }, [askName, guide]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (settings || askName) { setNameDraft(patient?.name || ""); setRoomDraft(patient?.room || ""); }
  }, [settings, askName]); // eslint-disable-line react-hooks/exhaustive-deps
  const saveProfile = async (fromWelcome) => {
    const name = nameDraft.trim();
    if (fromWelcome && !name) return;
    setSaving(true);
    try {
      await api.setProfile({ name, room: roomDraft.trim() });
      if (fromWelcome) {
        try { localStorage.setItem("voithos_name_asked", "1"); } catch {}
        setAskName(false);
        if (voiceRef.current) say((NICE[langRef.current] || NICE.en).replace("{n}", name), langRef.current);
      }
    } catch {} finally { setSaving(false); }
  };
  const skipName = () => { try { localStorage.setItem("voithos_name_asked", "1"); } catch {} setAskName(false); };
  useEffect(() => { alwaysRef.current = always; }, [always]);
  useEffect(() => { pendingRef.current = pending; }, [pending]);
  useEffect(() => { voiceRef.current = voice; }, [voice]);

  useEffect(() => { if (!Recognition()) setSupported(false); }, []);

  /* Follow the newest request from this bed, whatever it came through:
     this screen, VoiceOS, or the console. Only speak replies for our own
     requests (VoiceOS already speaks its own), but always announce who's coming. */
  useEffect(() => on((type, r) => {
    if (type === "snapshot") { setCurrent(null); return; }
    if (type === "request.created" && r.source !== "seed") {
      if (r.category === "status" || r.category === "cancel") {
        const t = r.action?.target_id; if (t) setCurrent(t);
        if (r.category === "status" && t) setAsked({ id: t, reply: r.reply });
        if (r.category === "cancel") setCurrent(r.id);
      } else setCurrent(r.id);
    }
    if (type === "request.updated" && r.status === "acknowledged" && (mine.current.has(r.id) || r.source === "voiceos")) {
      setCurrent(r.id);
      if (voiceRef.current) say(`${r.acknowledged_by || "Someone"} is on the way.`, "en");
    }
  }), [on]);

  const send = useCallback(async (text) => {
    setPending(null); setSending(true); setErr("");
    try {
      const it = await api.request(text, "bedside", langRef.current);
      mine.current.add(it.id);
      setCurrent(it.category === "status" ? (it.action?.target_id || it.id) : it.id);
      if (it.category === "status" && it.action?.target_id) setAsked({ id: it.action.target_id, reply: it.reply });
      if (voiceRef.current) say(it.reply, it.language);
    } catch {
      setErr("Couldn't reach the care team's system. Please press your call button.");
      if (voiceRef.current) say("Sorry, I couldn't send that. Please press your call button.");
    } finally { setSending(false); sendLive("", room); }
  }, [room]);

  const cancel = useCallback(() => {
    clearTimeout(hold.current); setPending(null); sendLive("", room);
    if (voiceRef.current) say("Okay, cancelled.");
  }, [room]);

  const handle = useCallback((raw) => {
    const text = (raw || "").trim(); if (!text) return;
    if (pendingRef.current && /\b(cancel|no|stop|never ?mind|wrong)\b/i.test(text)) { cancel(); return; }
    if (/never ?mind|false alarm|is (someone|anyone) coming|laisse tomber|quelqu'un vient|alguien viene/i.test(text)) { send(text); return; }
    /* anything that sounds urgent goes immediately; the rest waits 3s for a "cancel" */
    const urgent = /\b(help|pain|hurt|fell|fall|breath|chest|bleed|emergency|killing|dizzy|can'?t)\b/i.test(text);
    if (urgent) { send(text); return; }
    setPending({ text, until: Date.now() + HOLD_MS });
    clearTimeout(hold.current);
    hold.current = setTimeout(() => send(text), HOLD_MS);
  }, [send, cancel]);

  /* ── speech ── */
  const start = useCallback(() => {
    const r = Recognition();
    if (!r) { setSupported(false); setTyping(true); return; }
    rec.current?.abort?.();
    r.lang = (LANGS.find((l) => l.code === langRef.current) || LANGS[0]).rec; r.interimResults = true; r.continuous = alwaysRef.current;
    r.onresult = (e) => {
      let fin = "", mid = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const x = e.results[i]; if (x.isFinal) fin += x[0].transcript; else mid += x[0].transcript;
      }
      setInterim(mid); sendLive(mid, room);
      if (fin) { setInterim(""); handle(fin); }
    };
    r.onerror = (e) => { if (/not-allowed|service-not-allowed/.test(e.error)) { setSupported(false); setTyping(true); setAlways(false); } };
    r.onend = () => { setListening(false); if (alwaysRef.current) setTimeout(() => alwaysRef.current && start(), 250); };
    rec.current = r;
    try { r.start(); setListening(true); } catch {}
  }, [handle, room]);
  const stop = useCallback(() => { alwaysRef.current = false; setAlways(false); rec.current?.stop?.(); setListening(false); setInterim(""); sendLive("", room); }, [room]);

  useEffect(() => {
    const k = (e) => { if (!scan && e.code === "Space" && e.target.tagName !== "INPUT") { e.preventDefault(); listening ? stop() : start(); } };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [listening, start, stop, scan]);
  useEffect(() => () => { rec.current?.abort?.(); clearTimeout(hold.current); }, []);

  /* ── scan mode ──
     Buttons light up one at a time. One press of any key, or a tap
     anywhere, picks the lit one. Works with a single accessibility
     switch, so it still works when speech doesn't. */
  useEffect(() => {
    if (!scan) { document.querySelectorAll("[data-scan-on]").forEach((e) => e.removeAttribute("data-scan-on")); return; }
    const step = () => {
      const els = [...document.querySelectorAll("[data-scan]")];
      if (!els.length) return;
      els.forEach((e) => e.removeAttribute("data-scan-on"));
      scanIdx.current = (scanIdx.current + 1) % els.length;
      els[scanIdx.current].setAttribute("data-scan-on", "");
    };
    step();
    const t = setInterval(step, 1500);
    const pick = (e) => {
      if (e.type === "keydown" && (e.target.tagName === "INPUT" || e.key === "Escape")) { if (e.key === "Escape") setScan(false); return; }
      if (e.type === "pointerdown" && e.target.closest("[data-scan-exempt]")) return;
      e.preventDefault();
      const on = document.querySelector("[data-scan-on]");
      if (on) { on.click(); scanIdx.current = -1; setTimeout(step, 50); }
    };
    window.addEventListener("keydown", pick, true);
    window.addEventListener("pointerdown", pick, true);
    return () => { clearInterval(t); window.removeEventListener("keydown", pick, true); window.removeEventListener("pointerdown", pick, true); };
  }, [scan]);

  useEffect(() => { const tick = () => setNow(new Date()); tick(); const t = setInterval(tick, 15000); return () => clearInterval(t); }, []);
  useEffect(() => { try { setBig(localStorage.getItem("voithos_big") === "1"); } catch {} }, []);
  useEffect(() => { try { if (localStorage.getItem("voithos_guided") !== "1" && !new URLSearchParams(location.search).has("noguide")) setTimeout(() => setGuide(true), 700); } catch {} }, []);
  const closeGuide = () => { setGuide(false); try { localStorage.setItem("voithos_guided", "1"); } catch {} };
  useEffect(() => { try { localStorage.setItem("voithos_big", big ? "1" : "0"); } catch {} }, [big]);
  useEffect(() => {
    if (!settings) return;
    const k = (e) => { if (e.key === "Escape") setSettings(false); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [settings]);

  const toggleAlways = () => { const n = !always; setAlways(n); alwaysRef.current = n; n ? start() : stop(); };

  /* ── what the screen says ── */
  const item = requests.find((x) => x.id === current);
  const daughter = (contacts || []).find((c) => c.relation === "daughter") || (contacts || [])[0];
  let head, sub;
  if (pending) { head = `\u201C${pending.text}\u201D`; sub = "Sending now. Tap Cancel if that's wrong."; }
  else if (sending) { head = "One moment."; sub = "Sending your request."; }
  else if (item?.status === "acknowledged") { head = `${item.acknowledged_by || "Someone"} is on the way.`; sub = `You asked: \u201C${item.text}\u201D`; }
  else if (item?.status === "resolved") { head = "All taken care of."; sub = "Say something any time you need help."; }
  else if (item?.status === "cancelled") { head = "Okay, cancelled."; sub = "Say something any time you need help."; }
  else if (item?.status === "failed") { head = "That didn't go through."; sub = plain(item.action?.label) || "Please press your call button."; }
  else if (item && item.status === "open" && asked?.id === item.id && asked.reply) {
    head = asked.reply; sub = `I reminded your care team about: \u201C${item.text}\u201D`;
  }
  else if (item) {
    head = item.reply || (item.urgency === "URGENT" ? "Help is on the way." : "Got it.");
    sub = item.urgency === "ACTION" ? (plain(item.action?.label) || `You said: \u201C${item.text}\u201D`) : "Your care team has the message.";
  }
  else if (interim) { head = `\u201C${interim}\u201D`; sub = "Listening."; }
  else if (listening) { head = "I'm listening."; sub = "Tell me what you need."; }
  else { head = "How can I help?"; sub = supported ? "Tap the button and say what you need." : "Choose a button below."; }
  const open = item && (item.status === "open" || item.status === "acknowledged");
  const u = item && !pending ? { id: item.urgency === "URGENT" ? "now" : item.urgency === "ROUTINE" ? "queue" : "done" } : null;
  const dark = roomState?.lights === "off";

  const time = now ? now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
  const part = now ? (() => { const h = now.getHours(); return h < 5 ? "Night" : h < 12 ? "Morning" : h < 17 ? "Afternoon" : h < 21 ? "Evening" : "Night"; })() : "";
  const day = now ? now.toLocaleDateString([], { weekday: "long" }) : "";
  const tone = pending ? "pending" : item?.status === "acknowledged" ? "coming" : u?.id === "now" ? "urgent" : item ? "sent" : listening ? "listening" : "idle";

  const TILES = [
    { label: "Pain", hint: "Tell us how bad", act: () => setPainOpen(true) },
    { label: "Water", hint: "A drink", act: () => handle("I need water") },
    { label: "Bathroom", hint: "Help getting there", act: () => handle("I need the bathroom") },
    { label: "Turn me", hint: "Change position", act: () => handle("Can someone help me turn over") },
    { label: dark ? "Lights on" : "Lights off", hint: "Done right away", act: () => handle(dark ? "Turn on the lights" : "Turn off the lights") },
    { label: "Call family", hint: daughter ? `Asks ${daughter.name} to call` : "Sends a message", act: () => handle(`Call my ${daughter?.relation || "daughter"}`) },
  ];
  const PAIN_WORDS = { 1: "Mild", 4: "Moderate", 7: "Severe", 10: "Worst" };

  return (
    <div className={`${s.root} ${big ? s.big : ""}`}>
      <Backdrop calm />
      <div className={`${s.dim} ${dark ? s.dimOn : ""}`} aria-hidden />

      <header className={s.top}>
        <div className={s.topLeft}>
          <Logo height={20} />
          <span className={s.room}><span className={`${s.conn} ${connected ? s.connOn : ""}`} aria-hidden />{patient?.name ? `${patient.name} · ${room}` : room || "Connecting…"}</span>
        </div>
        <div className={s.clock} aria-label={`${part}, ${time}`}>
          <span className={s.clockTime}>{time}</span>
          <span className={s.clockDay}>{day} {part.toLowerCase()}</span>
        </div>
        <div className={s.topRight} data-scan-exempt>
          <button className={s.settingsBtn} onClick={() => setSettings(true)}>Settings</button>
        </div>
      </header>

      {everConnected && !connected && (
        <div className={s.offline} role="alert">Reconnecting to the care team&apos;s system. If you need help now, press your call button.</div>
      )}
      {!everConnected && !connected && (
        <div className={s.offline} role="alert">Connecting… Start the Voithos backend (<code>backend/run.sh</code>) if this doesn&apos;t clear.</div>
      )}

      <main className={s.main}>
        {/* status */}
        <section data-guide="status" className={`${s.status} ${s["tone_" + tone]}`} aria-live="polite">
          <AnimatePresence mode="wait">
            <motion.div key={head} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}>
              <h1 className={s.head}>{head}</h1>
              <p className={s.sub}>{sub}</p>
              {err && <p className={s.err}>{err}</p>}
            </motion.div>
          </AnimatePresence>
          {open && !pending && (
            <div className={s.follow}>
              {item.status === "open" && <button className={s.followBtn} onClick={() => send("Is someone coming?")}>Is someone coming?</button>}
              <button className={s.followBtn} onClick={() => send("Never mind, I'm okay now")}>Never mind</button>
            </div>
          )}
          {pending && (
            <div className={s.hold}>
              <div className={s.track}><div className={s.fill} key={pending.until} style={{ animationDuration: `${HOLD_MS}ms` }} /></div>
              <button className={s.cancel} onClick={cancel}>Cancel</button>
            </div>
          )}
        </section>

        {/* talk */}
        {supported && !painOpen && (
          <button data-guide="talk" className={`${s.talk} ${listening ? s.talkOn : ""}`} onClick={() => (listening ? stop() : start())}>
            {listening ? (
              <span className={s.bars} aria-hidden><i /><i /><i /><i /><i /></span>
            ) : (
              <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0" /><path d="M12 18v3" />
              </svg>
            )}
            <span>{listening ? "Listening… tap to stop" : "Tap to talk"}</span>
          </button>
        )}

        {/* choices */}
        <AnimatePresence mode="wait">
          {painOpen ? (
            <motion.section key="pain" className={s.pain} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
              <h2 className={s.painQ}>How bad is the pain?</h2>
              <div className={s.scale}>
                {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                  <button data-scan key={n} aria-label={`${n} out of 10${PAIN_WORDS[n] ? `, ${PAIN_WORDS[n]}` : ""}`} className={`${s.num} ${n >= 7 ? s.numHi : ""}`} onClick={() => { setPainOpen(false); send(`I'm in pain, about a ${n}`); }}>
                    <span className={s.numN}>{n}</span>
                    <span className={s.numW}>{PAIN_WORDS[n] || " "}</span>
                  </button>
                ))}
              </div>
              <button data-scan className={s.back} onClick={() => setPainOpen(false)}>Back</button>
            </motion.section>
          ) : (
            <motion.section data-guide="grid" key="grid" className={s.grid} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
              {TILES.map((t) => (
                <button data-scan key={t.label} className={s.tile} onClick={t.act}>
                  <span className={s.tileL}>{t.label}</span>
                  <span className={s.tileH}>{t.hint}</span>
                </button>
              ))}
            </motion.section>
          )}
        </AnimatePresence>

        {!painOpen && <button data-guide="help" data-scan className={s.help} onClick={() => send("Help, I need someone now")}>I need help now</button>}

        {scan && <p className={s.scanHint}>Scan mode is on. Press any key, or tap anywhere, when your choice lights up.</p>}

        {typing || !supported ? (
          <form className={s.typeRow} onSubmit={(e) => { e.preventDefault(); handle(typed); setTyped(""); }}>
            <input className={s.input} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Type what you need" maxLength={240} aria-label="Type what you need" />
            <button className={s.go} type="submit" disabled={!typed.trim()}>Send</button>
          </form>
        ) : (
          <button className={s.typeLink} onClick={() => setTyping(true)}>Type instead</button>
        )}
      </main>

      <footer className={s.foot}>If you can, also press your call button. Voithos works alongside it.</footer>

      <Guide open={guide} onClose={closeGuide} />

      {/* first run: ask the patient's name (they can also just say "My name is ...") */}
      <AnimatePresence>
        {askName && !settings && !guide && (
          <motion.div className={s.sheetWrap} data-scan-exempt initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.form className={s.sheet} role="dialog" aria-modal="true" aria-label="What's your name?"
              onSubmit={(e) => { e.preventDefault(); saveProfile(true); }}
              initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 16, opacity: 0 }} transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}>
              <div className={s.sheetHead}><h2>What&apos;s your name?</h2></div>
              <p className={s.optD}>So Voithos and your care team know who they&apos;re helping. You can also just say <em>&ldquo;My name is …&rdquo;</em>.</p>
              <div className={s.nameForm}>
                <input className={s.input} value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} placeholder="Your name" autoFocus maxLength={40} aria-label="Your name" />
                <input className={s.input} value={roomDraft} onChange={(e) => setRoomDraft(e.target.value)} placeholder="Room (optional), e.g. Room 12 or Home" maxLength={40} aria-label="Room" />
                <button className={s.go} type="submit" disabled={!nameDraft.trim() || saving}>{saving ? "Saving…" : "Continue"}</button>
                <button className={s.typeLink} type="button" onClick={skipName}>Not now</button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* settings sheet: set up once by a caregiver */}
      <AnimatePresence>
        {settings && (
          <motion.div className={s.sheetWrap} data-scan-exempt initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onMouseDown={(e) => { if (e.target === e.currentTarget) setSettings(false); }}>
            <motion.div className={s.sheet} role="dialog" aria-modal="true" aria-label="Settings"
              initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 16, opacity: 0 }} transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}>
              <div className={s.sheetHead}>
                <h2>Settings</h2>
                <button className={s.done} onClick={() => setSettings(false)}>Done</button>
              </div>
              <form className={s.nameForm} onSubmit={(e) => { e.preventDefault(); saveProfile(false); }}>
                <span className={s.optL}>Who&apos;s here</span>
                <input className={s.input} value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} placeholder="Patient's name" maxLength={40} aria-label="Patient's name" />
                <input className={s.input} value={roomDraft} onChange={(e) => setRoomDraft(e.target.value)} placeholder="Room, e.g. Room 12 or Home" maxLength={40} aria-label="Room" />
                <button className={s.go} type="submit" disabled={saving || (nameDraft.trim() === (patient?.name || "") && roomDraft.trim() === (patient?.room || ""))}>{saving ? "Saving…" : "Save"}</button>
              </form>
              {[
                ["Read replies out loud", "Voithos speaks back after each request.", voice, () => setVoice((v) => !v)],
                ["Always listening", "No need to tap before speaking.", always, toggleAlways, !supported],
                ["Scan mode", "For people who can't speak. Options light up one at a time; one press picks.", scan, () => { setScan((v) => !v); scanIdx.current = -1; }],
                ["Larger text", "Makes everything on this screen bigger.", big, () => setBig((v) => !v)],
              ].map(([label, desc, on, fn, disabled]) => (
                <button key={label} className={s.opt} onClick={fn} disabled={disabled} role="switch" aria-checked={!!on}>
                  <span className={s.optText}><span className={s.optL}>{label}</span><span className={s.optD}>{disabled ? "Not available in this browser." : desc}</span></span>
                  <span className={`${s.switch} ${on ? s.switchOn : ""}`} aria-hidden><i /></span>
                </button>
              ))}
              <div className={s.langRow}>
                <span className={s.optL}>Language I speak</span>
                <div className={s.langBtns}>
                  {LANGS.map((l) => (
                    <button key={l.code} className={`${s.langBtn} ${lang === l.code ? s.langOn : ""}`} onClick={() => setLang(l.code)} aria-pressed={lang === l.code}>{l.label}</button>
                  ))}
                </div>
                <span className={s.optD}>Voithos answers in the language you speak. With VoiceOS, any language works.</span>
              </div>
              <button className={s.showMe} onClick={() => { setSettings(false); setTimeout(() => setGuide(true), 250); }}>Show me how to use this</button>
              <button className={s.typeLink} type="button" onClick={() => { setRole(""); window.location.href = "/login/"; }}>Sign out</button>
              <p className={s.sheetFoot}>Voithos uses this name in replies, on the caregiver dashboard and in messages to family.</p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
