"use client";

/* ══════════════════════════════════════════════════════════════════
   VOITHOS — landing. Built on Agora's homepage, section for section:
   hero + glass card · split "real" section · scripted chat · framed
   live panel · numbers · closing CTA. Black and red...
   ══════════════════════════════════════════════════════════════════ */

import { useEffect, useRef, useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import Link from "next/link";
import styles from "./page.module.css";
import { triageRules } from "./lib/triage";
import { api, langName, isEnglish } from "./lib/api";
import { Logo, LogoMark } from "./components/Logo";
import Vitals from "./components/Vitals";

const PHRASES = [
  "I need water", "My back's killing me again", "Turn off the lights", "I'm in pain, about a 7",
  "Call my daughter", "I need the bathroom", "Can someone turn me over", "I'm cold",
];

/* ── motion (Agora) ── */
function BlurUp({ children, className, delay = 0 }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.7, ease: [0.16, 1, 0.3, 1] }}>{children}</motion.div>
  );
}
function InView({ children, className, delay = 0 }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.1 }} transition={{ delay, duration: 0.65, ease: [0.16, 1, 0.3, 1] }}>{children}</motion.div>
  );
}
function SlideUp({ children, className, delay = 0 }) {
  return (
    <div style={{ overflow: "hidden" }}>
      <motion.div className={className} initial={{ y: "108%", opacity: 0 }} whileInView={{ y: "0%", opacity: 1 }}
        animate={{ y: "0%", opacity: 1 }} viewport={{ once: true, amount: 0 }}
        transition={{ delay, duration: 0.78, ease: [0.16, 1, 0.3, 1] }}>{children}</motion.div>
    </div>
  );
}
function Btn({ href, className, children, onClick }) {
  if (href) return <Link href={href} className={className}>{children}</Link>;
  return <button type="button" className={className} onClick={onClick}>{children}</button>;
}

function useStartOnView(threshold = 0.35) {
  const ref = useRef(null); const [on, setOn] = useState(false);
  useEffect(() => {
    if (!ref.current || on) return;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) { setOn(true); io.disconnect(); } }, { threshold });
    io.observe(ref.current);
    const t = setTimeout(() => setOn(true), 5000);
    return () => { io.disconnect(); clearTimeout(t); };
  }, [on, threshold]);
  return [ref, on];
}

/* ── phrase strip (Agora's sponsor strip) ── */
function PhraseStrip() {
  const items = [...PHRASES, ...PHRASES];
  return (
    <div className={styles.sponsorWrap}>
      <div className={styles.sponsorFadeL} />
      <div className={styles.sponsorFadeR} />
      <div className={styles.sponsorLabel}>Just say it</div>
      <div className={styles.sponsorTrackWrap}>
        <motion.div className={styles.sponsorTrack} animate={{ x: ["0%", "-50%"] }} transition={{ duration: 44, ease: "linear", repeat: Infinity }}>
          {items.map((p, i) => <div key={i} className={styles.sponsorItem}><span className={styles.phrase}>&ldquo;{p}&rdquo;</span></div>)}
        </motion.div>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════
   SCRIPTED CHAT — Agora's Telegram demo, as the bedside conversation.
   user = what the patient says · bot = what Voithos says back ·
   data = what Claude sorted it into and what happened
   ══════════════════════════════════════════════════════════════════ */
const SCENARIOS = [
  [
    { role: "user", text: "my back's killing me again", delay: 1400 },
    { role: "bot", text: "I'm sorry. How bad, out of 10?", delay: 1300 },
    { role: "user", text: "about a 7", delay: 1200 },
    { role: "bot", kind: "data", delay: 2000, text: "NOW\nback pain · 7/10\ncaregiver alerted · 4 West" },
    { role: "bot", text: "I've told your nurse. Someone is coming now.", delay: 1700 },
    { role: "bot", kind: "data", delay: 2600, text: "ACKNOWLEDGED\nAmara R. · on the way" },
  ],
  [
    { role: "user", text: "can I get some water", delay: 1400 },
    { role: "bot", kind: "data", delay: 1900, text: "QUEUE\nwater · next round" },
    { role: "bot", text: "Got it. Water is on your nurse's list.", delay: 1500 },
    { role: "user", text: "and turn off the lights", delay: 1300 },
    { role: "bot", kind: "data", delay: 1900, text: "DONE\nlights · off" },
    { role: "bot", text: "Lights off. Goodnight.", delay: 2400 },
  ],
  [
    { role: "user", text: "call my daughter", delay: 1400 },
    { role: "bot", kind: "data", delay: 1900, text: "MESSAGE SENT\nto: daughter\n“please call me when you can”" },
    { role: "bot", text: "I've messaged your daughter.", delay: 1500 },
    { role: "user", text: "I think I fell", delay: 1300 },
    { role: "bot", kind: "data", delay: 2000, text: "NOW\npossible fall · room 4B\nnearest caregiver paged" },
    { role: "bot", text: "Stay where you are. Help is coming right now.", delay: 2600 },
  ],
];

function BedsideChat() {
  const [rootRef, started] = useStartOnView(0.35);
  const chatRef = useRef(null);
  const [msgs, setMsgs] = useState([]);
  const [typing, setTyping] = useState(false);

  useEffect(() => { const el = chatRef.current; if (el) el.scrollTop = el.scrollHeight; }, [msgs, typing]);

  useEffect(() => {
    if (!started) return;
    let dead = false; const timers = [];
    const wait = (ms) => new Promise((r) => timers.push(setTimeout(r, ms)));
    (async function play(si) {
      if (dead) return;
      const script = SCENARIOS[si];
      setMsgs([]); setTyping(false);
      await wait(400);
      let all = [];
      for (let i = 0; i < script.length; i++) {
        if (dead) return;
        const m = script[i];
        if (m.role === "bot") { setTyping(true); await wait(600 + Math.random() * 350); if (dead) return; setTyping(false); }
        all = [...all, { ...m, id: `${si}-${i}` }];
        setMsgs(all);
        await wait(m.delay || 1200);
      }
      await wait(3200);
      play((si + 1) % SCENARIOS.length);
    })(0);
    return () => { dead = true; timers.forEach(clearTimeout); };
  }, [started]);

  return (
    <div className={styles.tg} ref={rootRef}>
      <div className={styles.tgBody}>
        <div className={styles.tgHeader}>
          <div className={styles.tgHeaderAv} style={{ background: "none", border: "none" }}><LogoMark size={26} /></div>
          <div className={styles.tgHeaderText}>
            <div className={styles.tgHeaderName}>voithos · room 4B</div>
            <div className={styles.tgHeaderSub}>{typing ? "replying…" : "listening"}</div>
          </div>
        </div>
        <div className={styles.tgChat} ref={chatRef}>
          {msgs.map((m) => (
            <div key={m.id} className={`${styles.tgMsg} ${m.role === "user" ? styles.tgMsgUser : styles.tgMsgBot} ${m.kind === "data" ? styles.tgMsgData : ""}`}>
              {m.text.split("\n").map((line, k) => <span key={k} className={styles.tgLine}>{line}</span>)}
              {m.role === "user" && <span className={styles.tgTime}>spoken</span>}
            </div>
          ))}
          {typing && (
            <div className={`${styles.tgMsg} ${styles.tgMsgBot} ${styles.tgTyping}`}>
              <span className={styles.tgDot} /><span className={styles.tgDot} /><span className={styles.tgDot} />
            </div>
          )}
        </div>
        <div className={styles.tgInputBar}>
          <span className={styles.tgListenDot} />
          <span className={styles.tgInputPlaceholder}>Listening</span>
        </div>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════
   MINI DASHBOARD — scripted, in a frame (Agora's Square slot)
   ══════════════════════════════════════════════════════════════════ */
const STREAM = ["my back's killing me again", "I need water", "turn off the lights", "I'm in pain, about a 7", "call my daughter", "more water please"];

function MiniDashboard() {
  const [ref, on] = useStartOnView(0.3);
  const [typed, setTyped] = useState("");
  const [items, setItems] = useState([]);
  useEffect(() => {
    if (!on) return;
    let dead = false; const timers = [];
    const wait = (ms) => new Promise((r) => timers.push(setTimeout(r, ms)));
    (async () => {
      let n = 0;
      while (!dead) {
        const line = STREAM[n % STREAM.length];
        for (let k = 1; k <= line.length && !dead; k++) { setTyped(line.slice(0, k)); await wait(42); }
        await wait(500); if (dead) return;
        setItems((p) => [{ id: n, text: line, ...triageRules(line) }, ...p].slice(0, 7));
        setTyped("");
        await wait(n % STREAM.length === STREAM.length - 1 ? 3600 : 1400);
        n++;
      }
    })();
    return () => { dead = true; timers.forEach(clearTimeout); };
  }, [on]);

  const lane = (fn) => items.filter(fn);
  const cols = [
    { head: "Now", hot: true, list: lane((i) => i.action.type === "alert" && i.urgency !== "queue") },
    { head: "Queue", list: lane((i) => i.action.type === "alert" && i.urgency === "queue") },
    { head: "Done for them", list: lane((i) => i.action.type !== "alert") },
  ];
  return (
    <div className={styles.md} ref={ref}>
      <div className={styles.mdLive}>
        <span className={`${styles.mdDot} ${typed ? styles.mdDotOn : ""}`} />
        <span className={styles.mdRoom}>Room 4B</span>
        <span className={styles.mdTyped}>{typed ? <>&ldquo;{typed}&rdquo;</> : <em>listening…</em>}</span>
      </div>
      <div className={styles.mdCols}>
        {cols.map((c) => (
          <div key={c.head} className={styles.mdCol}>
            <p className={`${styles.mdHead} ${c.hot ? styles.mdHeadNow : ""}`}>{c.head}</p>
            <AnimatePresence initial={false}>
              {c.list.map((i) => (
                <motion.div key={i.id} layout className={`${styles.mdCard} ${i.urgency === "now" ? styles.mdCardNow : ""}`}
                  initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}>
                  <span className={styles.mdLabel}>{i.label}</span>
                  <span className={styles.mdQuote}>&ldquo;{i.text}&rdquo;</span>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════
   NUMBERS (Agora's Pulse section)
   ══════════════════════════════════════════════════════════════════ */
function PulseCounter({ label, value, suffix = "" }) {
  const [n, setN] = useState(0);
  const ref = useRef(null);
  useEffect(() => {
    let raf = null, dead = false, fired = false;
    const run = () => {
      const t0 = performance.now();
      const tick = () => {
        if (dead) return;
        const p = Math.min(1, (performance.now() - t0) / 1300);
        setN(value * (1 - Math.pow(1 - p, 3)));
        if (p < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting && !fired) { fired = true; run(); } }, { threshold: 0 });
    if (ref.current) io.observe(ref.current);
    const safety = setTimeout(() => { if (!fired) { fired = true; run(); } }, 1200);
    return () => { dead = true; io.disconnect(); clearTimeout(safety); if (raf) cancelAnimationFrame(raf); };
  }, [value]);
  return (
    <div className={styles.pulseCounter} ref={ref}>
      <div className={styles.pulseCounterLabel}>{label}</div>
      <div className={styles.pulseCounterValue}>
        <span className={styles.pulseCounterN}>{Math.round(n)}</span>
        {suffix && <span className={styles.pulseCounterAffix}>{suffix}</span>}
      </div>
    </div>
  );
}

/* A sample night of back pain, the kind of pattern the log surfaces. */
const NIGHT = [
  { t: "9:15 PM", score: 4, said: "my back hurts, maybe a 4", by: "Amara R." },
  { t: "11:40 PM", score: 6, said: "back's killing me, about a 6", by: "Daniel K." },
  { t: "1:05 AM", score: 7, said: "back pain again, it's a 7", by: "Amara R." },
  { t: "2:50 AM", score: 8, said: "it's really bad, an 8", by: "Priya S." },
];

function PainCurve() {
  const W = 520, H = 168, padL = 30, padR = 20, padT = 16, padB = 26;
  const cw = W - padL - padR, ch = H - padT - padB;
  const pts = NIGHT.map((d, i) => [padL + (i / (NIGHT.length - 1)) * cw, padT + ch - (d.score / 10) * ch]);
  let path = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    path += ` C${p1[0] + (p2[0] - p0[0]) / 6},${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6},${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]},${p2[1]}`;
  }
  const last = pts[pts.length - 1];
  const area = `${path} L${last[0]},${padT + ch} L${pts[0][0]},${padT + ch} Z`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={styles.cvSvg} role="img" aria-label="Back pain scores across one night">
      <defs>
        <linearGradient id="pcFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#7dd3c0" stopOpacity="0.24" />
          <stop offset="100%" stopColor="#7dd3c0" stopOpacity="0" />
        </linearGradient>
        <filter id="pcGlow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="3.2" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      {[0, 5, 10].map((v) => {
        const y = padT + ch - (v / 10) * ch;
        return (
          <g key={v}>
            <line x1={padL} y1={y} x2={padL + cw} y2={y} stroke="rgba(239,234,226,.06)" strokeWidth="0.5" />
            <text x={padL - 8} y={y + 3} textAnchor="end" fontSize="8.5" fill="rgba(239,234,226,.3)" fontFamily="var(--font-mono)">{v}</text>
          </g>
        );
      })}
      <line x1={padL} x2={padL + cw} y1={padT + ch - 0.7 * ch} y2={padT + ch - 0.7 * ch} stroke="rgba(125,211,192,.35)" strokeDasharray="3 4" strokeWidth="0.8" />
      <text x={padL + 6} y={padT + ch - 0.7 * ch - 5} fontSize="8" fill="rgba(255,138,130,.7)" fontFamily="var(--font-mono)">7 · alert now</text>
      <path d={area} fill="url(#pcFill)" />
      <path d={path} fill="none" stroke="#7dd3c0" strokeWidth="2" strokeLinecap="round" filter="url(#pcGlow)" />
      {pts.map(([x, y], i) => (
        <g key={i}><circle cx={x} cy={y} r="8" fill="#7dd3c0" opacity="0.14" /><circle cx={x} cy={y} r="3.4" fill="#7dd3c0" /></g>
      ))}
    </svg>
  );
}

function NightTimeline() {
  return (
    <div className={styles.tlWrap}>
      <PainCurve />
      {NIGHT.map((d, i) => (
        <div key={d.t} className={styles.tlRow}>
          <span className={styles.tlRail}>
            <span className={styles.tlDot} />
            {i < NIGHT.length - 1 && <span className={styles.tlLine} />}
          </span>
          <span className={styles.tlBody}>
            <span className={styles.tlTop}>
              <span className={styles.tlAmt}>{d.score}<em>/10</em></span>
              <span className={styles.tlWho}>&ldquo;{d.said}&rdquo;</span>
            </span>
            <span className={styles.tlBlock}>{d.t} · {d.by}</span>
          </span>
          <span className={styles.tlCheck}>logged</span>
        </div>
      ))}
      <p className={styles.tlFoot}>sample night · the dashboard flags the climb before it becomes a crisis</p>
    </div>
  );
}

const FLOW = [
  { n: "01", label: "Speak", desc: "the patient says what they need" },
  { n: "02", label: "Sort", desc: "Claude reads it, assigns urgency" },
  { n: "03", label: "Show", desc: "lands live on the caregiver dashboard" },
  { n: "04", label: "Act", desc: "alert, message, or smart-home command" },
];

function PulseFlow() {
  const [visible, setVisible] = useState(false);
  const [t, setT] = useState(0);
  const ref = useRef(null);
  useEffect(() => {
    if (!ref.current) return;
    const io = new IntersectionObserver((e) => setVisible(e[0].isIntersecting), { threshold: 0.2 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!visible) return;
    let raf; const start = performance.now();
    const tick = (now) => { setT((now - start) / 1000); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [visible]);
  const cycle = 10, p = (t % cycle) / cycle, stepDur = 1 / (FLOW.length + 1);
  const active = Math.min(FLOW.length - 1, Math.floor(p / stepDur));
  const stepProg = (p % stepDur) / stepDur;
  const resetting = p > FLOW.length * stepDur;
  return (
    <div className={styles.pulseFlow} ref={ref}>
      {FLOW.map((s, i) => {
        const done = !resetting && i < active, current = !resetting && i === active;
        return (
          <div key={s.n} className={`${styles.pulseFlowStep} ${done ? styles.pulseFlowStepDone : ""} ${current ? styles.pulseFlowStepCurrent : ""}`}>
            <div className={styles.pulseFlowDot}>
              {done
                ? <svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12l6 6L20 6" /></svg>
                : <span className={styles.pulseFlowNum}>{s.n}</span>}
            </div>
            <div className={styles.pulseFlowBody}>
              <div className={styles.pulseFlowLabel}>{s.label}</div>
              <div className={styles.pulseFlowDesc}>{s.desc}</div>
            </div>
            {current && <div className={styles.pulseFlowBar}><div className={styles.pulseFlowBarFill} style={{ transform: `scaleX(${stepProg})` }} /></div>}
          </div>
        );
      })}
    </div>
  );
}

function NavDots({ active, onJump, count }) {
  return (
    <div className={styles.dots}>
      {Array.from({ length: count }).map((_, i) => (
        <button key={i} className={`${styles.dot} ${active === i ? styles.dotActive : ""}`} onClick={() => onJump(i)} aria-label={`Section ${i + 1}`} />
      ))}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════
   HEADLINE — words blur in one after another
   ══════════════════════════════════════════════════════════════════ */
function Words({ text, className, delay = 0 }) {
  return (
    <h1 className={className}>
      {text.split(" ").map((w, i) => (
        <motion.span key={i} style={{ display: "inline-block", whiteSpace: "pre" }}
          initial={{ opacity: 0, y: 14, filter: "blur(8px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          transition={{ delay: delay + i * 0.08, duration: 0.8, ease: [0.16, 1, 0.3, 1] }}>
          {w}{" "}
        </motion.span>
      ))}
    </h1>
  );
}

/* ══════════════════════════════════════════════════════════════════
   LIVE CARD — the hero card cycles through real examples
   ══════════════════════════════════════════════════════════════════ */
const LIVE = [
  { said: "my back's killing me again, about a 7", act: "Caregiver alerted" },
  { said: "can I get some water", act: "Added to the next round" },
  { said: "turn off the lights", act: "Lights turned off" },
  { said: "call my daughter", act: "Message sent to daughter" },
];
function UrgencyChip({ u }) {
  const m = { now: ["Urgent", styles.chipNow], soon: ["Soon", styles.chipSoon], queue: ["Routine", styles.chipQueue], done: ["Done for them", styles.chipDone] }[u] || ["Routine", styles.chipQueue];
  return <span className={`${styles.chip} ${m[1]}`}>{m[0]}</span>;
}
function LiveCard() {
  const [i, setI] = useState(0);
  useEffect(() => { const t = setInterval(() => setI((n) => (n + 1) % LIVE.length), 3600); return () => clearInterval(t); }, []);
  const ex = LIVE[i], t = triageRules(ex.said);
  return (
    <div className={styles.heroCard}>
      <div className={styles.heroCardEdge} />
      <p className={styles.heroCardLabel}>Room 4B · live</p>
      <AnimatePresence mode="wait">
        <motion.div key={i} className={styles.liveBody}
          initial={{ opacity: 0, y: 8, filter: "blur(4px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0, y: -6, filter: "blur(4px)" }} transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}>
          <p className={styles.liveSaid}>&ldquo;{ex.said}&rdquo;</p>
          <div className={styles.liveRow}><UrgencyChip u={t.urgency} /><span className={styles.liveLabel}>{t.label}</span></div>
          <p className={styles.liveAct}>{ex.act}</p>
        </motion.div>
      </AnimatePresence>
      <div className={styles.liveTrack}><motion.div key={i} className={styles.liveFill} initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 3.6, ease: "linear" }} /></div>
      <div className={styles.liveDots}>{LIVE.map((_, k) => <span key={k} className={k === i ? styles.liveDotOn : ""} />)}</div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════
   TRY IT — type anything, see where it goes (preview only)
   ══════════════════════════════════════════════════════════════════ */
const TRY_EXAMPLES = ["my back's killing me again", "I think I fell", "more water please", "turn the TV off", "call my son", "j'ai soif"];
/* Backend preview (POST /api/triage) and the in-browser keyword preview, in one shape. */
const DEVICE_WORDS = { lights: "Lights", tv: "TV", blinds: "Blinds", thermostat: "Room temperature", bed: "Bed" };
function fromBackend(t) {
  const u = { URGENT: "now", ROUTINE: "queue", ACTION: "done" }[t.urgency] || "queue";
  let label = t.summary_en || t.category;
  if (t.pain_score != null && !/\/10/.test(label)) label += ` · ${t.pain_score}/10`;
  let happens;
  if (t.urgency === "URGENT") happens = "Caregiver alerted right away, with a sound";
  else if (t.urgency === "ROUTINE") happens = "Added to the care queue";
  else if (t.category === "call_family") happens = `Asks ${t.contact || "family"} to call back`;
  else if (t.category === "message_family") happens = `Texts ${t.contact || "family"}`;
  else if (t.category === "cancel") happens = "Cancels the last open request";
  else if (t.category === "status") happens = "Tells them who's coming, and reminds the team";
  else if (t.device) happens = `${DEVICE_WORDS[t.device] || t.device} ${t.device_command || "switched"}, right away`;
  else happens = "Done right away";
  return { said: t.text, urgency: u, label, happens, reason: t.reason, reply: t.reply, language: t.language, engine: t.engine, escalated: t.escalated };
}
function fromRules(text) {
  const t = triageRules(text);
  const happens = t.action.type === "message" ? `Message to ${t.action.target}` : t.action.type === "home" ? `${t.label}, right away`
    : t.urgency === "now" ? "Caregiver alerted right away" : "Added to the care queue";
  return { said: text, urgency: t.action.type !== "alert" ? "done" : t.urgency === "now" ? "now" : "queue", label: t.label, happens, reason: t.reason, engine: "preview" };
}

function TrySort() {
  const [text, setText] = useState("");
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const run = async (q) => {
    const v = (q ?? text).trim(); if (!v) return;
    setText(v); setBusy(true);
    let r;
    try { r = fromBackend(await api.triage(v)); } catch { r = fromRules(v); }
    setRes(r); setBusy(false);
  };
  return (
    <div className={styles.tryBox}>
      <form className={styles.tryForm} onSubmit={(e) => { e.preventDefault(); run(); }}>
        <input className={styles.tryInput} value={text} onChange={(e) => setText(e.target.value)} placeholder="Type what a patient might say…" maxLength={200} />
        <button className={styles.tryGo} type="submit" disabled={busy || !text.trim()}>{busy ? "Sorting…" : "Sort it"}</button>
      </form>
      <div className={styles.tryChips}>
        {TRY_EXAMPLES.map((e) => <button key={e} type="button" className={styles.tryChip} onClick={() => run(e)}>{e}</button>)}
      </div>
      <AnimatePresence mode="wait">
        {res ? (
          <motion.div key={res.said} className={styles.tryResult}
            initial={{ opacity: 0, y: 10, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}>
            <p className={styles.trySaid}>&ldquo;{res.said}&rdquo;</p>
            <div className={styles.tryGrid}>
              <div><span className={styles.tryK}>Urgency</span><UrgencyChip u={res.urgency} /></div>
              <div><span className={styles.tryK}>Understood as</span><span className={styles.tryV}>{res.label}</span></div>
              <div><span className={styles.tryK}>What happens</span><span className={styles.tryV}>{res.happens}</span></div>
            </div>
            {res.reply && <p className={styles.tryReply}><span className={styles.tryK}>They hear{!isEnglish(res.language) ? ` · ${langName(res.language)}` : ""}</span>&ldquo;{res.reply}&rdquo;</p>}
            {res.reason && <p className={styles.tryWhy}>{/^keyword rule( \(emergency phrase\))?$/i.test(res.reason) ? (res.escalated ? "Emergency phrase" : "") : res.reason}{res.escalated ? " (raised by a safety rule)" : ""} <span className={styles.tryEngine}>{res.engine === "claude" ? "sorted by Claude" : res.engine === "keywords" ? "keyword rules" : "offline preview"}</span></p>}
          </motion.div>
        ) : (
          <motion.p key="empty" className={styles.tryEmpty} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            Nothing is sent anywhere. This only shows how a request would be sorted.
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ── background: the night-city loop (public/background.mp4) under Agora's veil ── */
function GlobalVideo() {
  const vRef = useRef(null);
  useEffect(() => { const v = vRef.current; if (v) v.play().catch(() => {}); }, []);
  return (
    <div className={styles.globalVideo} aria-hidden>
      <video ref={vRef} className={styles.videoBg} muted playsInline loop autoPlay preload="auto">
        <source src="/background.mp4" type="video/mp4" />
      </video>
      <div className={styles.globalVeil} />
    </div>
  );
}

function Shot({ src, alt }) {
  return <img className={styles.mediaImage} src={src} alt={alt} style={{ objectPosition: "top center" }} />;
}

/* ════════ MAIN ════════ */
const NAV = ["Home", "Bedside", "Dashboard", "Voice", "Try it", "Pulse", "Team", "Sponsors"];

/* Terminal X26 sponsors. A logo shows if frontend/public/sponsors/<slug>.(svg|png) exists,
   otherwise a clean wordmark. Logos are drawn in white so they sit evenly on the dark glass. */
const YC_SPONSORS = [
  { slug: "units", name: "Units", desc: "Ontario online high school with accredited credits and AI coaching." },
  { slug: "plyxl", name: "Plyxl", desc: "The workspace that does the work, across 200+ tools." },
  { slug: "posthog", name: "PostHog", desc: "Product analytics, session replay and feature flags." },
  { slug: "voiceos", name: "VoiceOS", mode: "color", desc: "A voice layer for any app. Voithos listens through it.", star: true },
];
const SPONSORS = [
  { slug: "advance-labs", name: "Advance Labs", withName: true }, { slug: "front-row-ventures", name: "Front Row Ventures" },
  { slug: "nimble", name: "Nimble" }, { slug: "sip-and-scale", name: "Sip & Scale" },
  { slug: "lightwork-energy", name: "LightWork Energy" }, { slug: "chipfoundry", name: "ChipFoundry" },
  { slug: "fly-io", name: "Fly.io" }, { slug: "whimsical", name: "Whimsical" }, { slug: "pcbway", name: "PCBWay" },
  { slug: "hetzner", name: "Hetzner" }, { slug: "buildbane", name: "BuildBane", withName: true }, { slug: "novu", name: "Novu Systems", mode: "invert" },
  { slug: "unbound", name: "Unbound" },
];

function SponsorLogo({ slug, name, big, mode = "white", withName = false }) {
  // Wordmark first; swap in a logo only once one has actually loaded (svg, then png).
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let alive = true;
    const tryLoad = (exts) => {
      if (!exts.length) return;
      const url = `/sponsors/${slug}.${exts[0]}`, img = new Image();
      img.onload = () => { if (alive) setSrc(url); };
      img.onerror = () => tryLoad(exts.slice(1));
      img.src = url;
    };
    tryLoad(["svg", "png"]);
    return () => { alive = false; };
  }, [slug]);
  if (!src) return <span className={`${styles.spWord} ${big ? styles.spWordBig : ""}`}>{name}</span>;
  // eslint-disable-next-line @next/next/no-img-element
  const look = mode === "color" ? styles.spImgColor : mode === "invert" ? styles.spImgInvert : "";
  const img = <img src={src} alt={withName ? "" : name} className={`${styles.spImg} ${big ? styles.spImgBig : ""} ${look}`} />;
  return withName ? <span className={styles.spWithName}>{img}<span className={styles.spWord}>{name}</span></span> : img;
}

const TEAM = [
  { name: "Zakariyah Akbar", url: "https://www.linkedin.com/in/zakariyah-akbar-b04a1324a/" },
  { name: "Adam Saad", url: "https://www.linkedin.com/in/adam-saad-970b40386/" },
  { name: "Hadeed Ali", url: "https://www.linkedin.com/in/hadeed-ali/" },
  { name: "Nicol Bachour", url: "https://www.linkedin.com/in/nicolbachour/" },
];

export default function VoithosPage() {
  const viewportRef = useRef(null);
  const sectionRefs = useRef([]);
  const [active, setActive] = useState(0);
  const [navScrolled, setNavScrolled] = useState(false);

  useEffect(() => {
    const node = viewportRef.current; if (!node) return;
    if ("scrollRestoration" in window.history) window.history.scrollRestoration = "manual";
    node.scrollTop = 0;
    const fn = () => setNavScrolled(node.scrollTop > 60);
    node.addEventListener("scroll", fn, { passive: true });
    return () => node.removeEventListener("scroll", fn);
  }, []);

  useEffect(() => {
    const node = viewportRef.current; if (!node) return;
    const obs = new IntersectionObserver(
      (es) => es.forEach((e) => { if (e.isIntersecting) { const i = sectionRefs.current.indexOf(e.target); if (i !== -1) setActive(i); } }),
      { threshold: 0.55, root: node }
    );
    sectionRefs.current.filter(Boolean).forEach((s) => obs.observe(s));
    return () => obs.disconnect();
  }, []);

  const jumpTo = useCallback((i) => {
    const el = sectionRefs.current[i], c = viewportRef.current;
    if (el && c) c.scrollTo({ top: el.offsetTop, behavior: "smooth" });
  }, []);
  const sec = (i) => (el) => { sectionRefs.current[i] = el; };

  return (
    <div className={styles.root}>
      <GlobalVideo />

      <nav className={`${styles.nav} ${navScrolled ? styles.navScrolled : ""}`}>
        <div className={styles.navCluster}>
          <div className={styles.navBar}>
            <button className={styles.navLogo} onClick={() => jumpTo(0)} style={{ border: "none", background: "none" }}>
              <Logo />
            </button>
            <div className={styles.navLinks}>
              {NAV.map((l, i) => (
                <button key={l} className={`${styles.navLink} ${active === i ? styles.navLinkActive : ""}`} onClick={() => jumpTo(i)}>
                  {active === i && <motion.span layoutId="navPill" className={styles.navPill} transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                  <span className={styles.navLinkText}>{l}</span>
                </button>
              ))}
            </div>
            <div className={styles.navActions}>
              <Link href="/tutorial" className={styles.navLogin}>Tutorial</Link>
              <Link href="/dashboard" className={styles.navSignup}>Dashboard</Link>
            </div>
          </div>
        </div>
      </nav>

      <NavDots active={active} onJump={jumpTo} count={NAV.length} />

      <div className={styles.viewport} ref={viewportRef}>

        {/* S1 — HERO */}
        <section className={`${styles.section} ${styles.s1}`} ref={sec(0)}>
          <Vitals className={styles.heroVitals} height={90} />
          <div className={styles.s1Grid}>
            <div className={styles.s1Left}>
              <BlurUp delay={0.1}>
                <p className={styles.eyebrow}>Bedside voice assistant<span className={styles.eyebrowDot}>·</span>Claude</p>
              </BlurUp>
              <div>
                <Words className={styles.hl1} text="Say it once." delay={0.2} />
                <Words className={styles.hl2} text="Help is" delay={0.45} />
                <Words className={styles.hl1} text="on the way." delay={0.62} />
              </div>
              <BlurUp delay={0.5}>
                <p className={styles.s1Sub}>For people who can&apos;t reach the call button. They speak, and the right person hears it.</p>
              </BlurUp>
              <BlurUp delay={0.68} className={styles.s1Btns}>
                <Btn href="/bedside" className={styles.btnRed}><span className={styles.btnRedGlow} /><span>Try the bedside</span></Btn>
                <Btn href="/tutorial" className={styles.btnLive}>Watch how it works</Btn>
              </BlurUp>
            </div>

            <BlurUp delay={0.6} className={styles.s1Right}>
              <LiveCard />
            </BlurUp>
          </div>
        </section>

        {/* S2 — BEDSIDE (real screenshot, like Agora's 8004scan frame) */}
        <section className={`${styles.section} ${styles.py}`} ref={sec(1)}>
          <div className={styles.pyBg} />
          <div className={styles.pyWrap}>
            <div className={`${styles.pySplit} ${styles.pySplitTextLeft}`}>
              <div className={styles.pyText}>
                <InView><p className={styles.pyEyebrow}>The bedside · Voice first</p></InView>
                <SlideUp className={styles.pyTitle} delay={0.05}>Built for the bed,</SlideUp>
                <SlideUp className={`${styles.pyTitle} ${styles.pyTitleItalic}`} delay={0.13}>not the button.</SlideUp>
                <InView delay={0.22}><p className={styles.pySub}>A call button needs a hand that can reach it. Voithos needs a voice, and when speech fails too, scan mode lights each option in turn so a single press is enough.</p></InView>
                <InView delay={0.34} className={styles.pyLinkRow}>
                  <Link href="/bedside" className={`${styles.pyLink} ${styles.pyLinkPrimary}`}>Open the bedside →</Link>
                  <Link href="/tutorial" className={styles.pyLink}>Watch the tutorial →</Link>
                </InView>
              </div>
              <InView delay={0.2} className={styles.pyVisual}>
                <div className={styles.pyFrame}>
                  <div className={styles.pyFrameLabel}>voithos / bedside · room 4B</div>
                  <div className={styles.pyFrameBody}><Shot src="/shot-bedside.jpg" alt="The Voithos bedside screen telling the patient a nurse is on the way" /></div>
                </div>
              </InView>
            </div>
          </div>
        </section>

        {/* S3 — DASHBOARD (live panel, like Agora's Square) */}
        <section className={`${styles.section} ${styles.py}`} ref={sec(2)}>
          <div className={styles.pyBg} />
          <div className={styles.pyWrap}>
            <div className={`${styles.pySplit} ${styles.pySplitTextRight}`}>
              <InView delay={0.2} className={styles.pyVisual}>
                <div className={`${styles.pyFrame} ${styles.pyFrameTilt}`}>
                  <div className={styles.pyFrameLabel}>voithos / dashboard · live</div>
                  <div className={styles.pyFrameBody} style={{ paddingTop: 0 }}><MiniDashboard /></div>
                </div>
              </InView>
              <div className={styles.pyText}>
                <InView><p className={styles.pyEyebrow}>The caregiver · Live</p></InView>
                <SlideUp className={styles.pyTitle} delay={0.05}>Every request,</SlideUp>
                <SlideUp className={`${styles.pyTitle} ${styles.pyTitleItalic}`} delay={0.13}>already sorted.</SlideUp>
                <InView delay={0.22}><p className={styles.pySub}>Claude reads loose speech and decides how fast it moves. Pain and falls go to the top. Water waits its turn. Lights and messages are simply done.</p></InView>
                <InView delay={0.32}><Link href="/dashboard" className={styles.pyLink}>Open the dashboard →</Link></InView>
              </div>
            </div>
          </div>
        </section>

        {/* S4 — VOICE (scripted chat, like Agora's Agent) */}
        <section className={`${styles.section} ${styles.py}`} ref={sec(3)}>
          <div className={styles.pyBg} />
          <div className={styles.pyWrap}>
            <div className={`${styles.pySplit} ${styles.pySplitTextRight}`}>
              <InView delay={0.2} className={styles.pyVisual}>
                <div className={`${styles.pyFrame} ${styles.pyFramePortrait} ${styles.demoFrame}`}>
                  <div className={styles.pyFrameBody}><BedsideChat /></div>
                </div>
              </InView>
              <div className={styles.pyText}>
                <InView><p className={styles.pyEyebrow}>The conversation · Recorded</p></InView>
                <SlideUp className={styles.pyTitle} delay={0.05}>It listens.</SlideUp>
                <SlideUp className={`${styles.pyTitle} ${styles.pyTitleItalic}`} delay={0.13}>Then it acts.</SlideUp>
                <InView delay={0.22}><p className={styles.pySub}>Three exchanges on a loop: back pain, a quiet night, and a fall. No wake word, no menu, no buttons.</p></InView>
                <InView delay={0.32} className={styles.pyLinkRow}>
                  <Link href="/bedside" className={`${styles.pyLink} ${styles.pyLinkPrimary}`}>Try it yourself →</Link>
                  <Link href="/dashboard" className={styles.pyLink}>Watch the dashboard →</Link>
                </InView>
              </div>
            </div>
          </div>
        </section>

        {/* S5 — TRY IT */}
        <section className={`${styles.section} ${styles.py}`} ref={sec(4)}>
          <div className={styles.pyBg} />
          <div className={styles.pyWrap}>
            <div className={`${styles.pySplit} ${styles.pySplitTextLeft}`}>
              <div className={styles.pyText}>
                <InView><p className={styles.pyEyebrow}>Try it · Live</p></InView>
                <SlideUp className={styles.pyTitle} delay={0.05}>Say anything.</SlideUp>
                <SlideUp className={`${styles.pyTitle} ${styles.pyTitleItalic}`} delay={0.13}>See where it goes.</SlideUp>
                <InView delay={0.22}><p className={styles.pySub}>Type the way a tired patient talks at 3am. Voithos decides how fast it moves and what happens next.</p></InView>
              </div>
              <InView delay={0.2} className={styles.pyVisual}><TrySort /></InView>
            </div>
          </div>
        </section>

        {/* S6 — PULSE */}
        <section className={`${styles.section} ${styles.py}`} ref={sec(5)}>
          <div className={styles.pyBg} />
          <div className={styles.pyWrap}>
            <div className={styles.pulseWrap}>
              <div className={styles.pulseHead}>
                <InView><p className={styles.pyEyebrow}>Voithos · in numbers</p></InView>
                <SlideUp className={`${styles.pyTitle} ${styles.pulseHeadTitle}`} delay={0.05}>Every request</SlideUp>
                <SlideUp className={`${styles.pyTitle} ${styles.pyTitleItalic} ${styles.pulseHeadTitle}`} delay={0.13}>is remembered.</SlideUp>
              </div>
              <div className={`${styles.pulseCounters} ${styles.pulseCounters4}`}>
                <PulseCounter label="Buttons to press" value={0} />
                <PulseCounter label="Urgency levels" value={3} />
                <PulseCounter label="Kinds of action" value={3} />
                <PulseCounter label="Steps to a caregiver" value={4} />
              </div>
              <div className={styles.pulseRow}>
                <div className={styles.pulseCard}>
                  <div className={styles.pulseCardHead}>
                    <p className={styles.pulseCardLabel}>Back pain, one night</p>
                    <p className={styles.pulseCardHint}>every report, in order</p>
                  </div>
                  <NightTimeline />
                </div>
                <div className={styles.pulseCard}>
                  <div className={styles.pulseCardHead}>
                    <p className={styles.pulseCardLabel}>The flow</p>
                    <p className={styles.pulseCardHint}>speech to action</p>
                  </div>
                  <PulseFlow />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* S6 — BEGIN (like Agora's Settlement) */}
        <section className={`${styles.section} ${styles.py}`} ref={sec(6)}>
          <div className={styles.pyBg} />
          <div className={styles.pyWrap}>
            <div className={`${styles.pySplit} ${styles.pySplitTextLeft}`}>
              <div className={styles.pyText}>
                <InView><p className={styles.pyEyebrow}>Logged · Shared</p></InView>
                <SlideUp className={styles.pyTitle} delay={0.05}>One night.</SlideUp>
                <SlideUp className={`${styles.pyTitle} ${styles.pyTitleItalic}`} delay={0.13}>Seen clearly.</SlideUp>
                <InView delay={0.22}><p className={styles.pySub}>Every request is kept. The dashboard spots the pattern, like back pain climbing from 4 to 8 after midnight, so the morning team knows before rounds.</p></InView>
                <InView delay={0.32} className={styles.pyCtaRow}>
                  <Btn href="/bedside" className={styles.btnRed}><span className={styles.btnRedGlow} /><span>Try the bedside</span></Btn>
                  <Btn href="/dashboard" className={styles.btnLive}>Caregiver dashboard</Btn>
                </InView>
              </div>
              <InView delay={0.2} className={styles.pyVisual}>
                <div className={styles.pyFrame}>
                  <div className={styles.pyFrameLabel}>voithos / dashboard · sample night</div>
                  <div className={styles.pyFrameBody}><Shot src="/shot-dashboard.jpg" alt="The Voithos caregiver dashboard with a night of requests" /></div>
                </div>
              </InView>
            </div>
            <p className={styles.credit}>
              Built by{" "}
              {TEAM.map((t, i) => (
                <span key={t.url}>{i > 0 && <span className={styles.sep}>·</span>}<a href={t.url} target="_blank" rel="noopener noreferrer">{t.name}</a></span>
              ))}
            </p>
            <p className={styles.pyFooter}>Voithos · prototype · works alongside the nurse call system, never instead of it</p>
          </div>
        </section>

        {/* S7 — SPONSORS: Terminal X26 */}
        <section className={`${styles.section} ${styles.py}`} ref={sec(7)}>
          <div className={styles.pyBg} />
          <div className={`${styles.pyWrap} ${styles.spWrap}`}>
            <InView><p className={styles.pyEyebrow}>Built at Terminal X26 · Toronto</p></InView>
            <SlideUp className={styles.pyTitle} delay={0.05}>Thank you to</SlideUp>
            <SlideUp className={`${styles.pyTitle} ${styles.pyTitleItalic}`} delay={0.13}>our sponsors.</SlideUp>
            <InView delay={0.2}><p className={`${styles.pySub} ${styles.spSub}`}>Voithos was built in six hours at Terminal X26, a CANtutor AI hackathon at Toronto Metropolitan University.</p></InView>

            <InView delay={0.26} className={styles.spYc}>
              <div className={styles.spYcHead}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/sponsors/ycombinator.svg" alt="" className={styles.spYcLogo} /><span>Backed by Y Combinator</span></div>
              <div className={styles.spYcGrid}>
                {YC_SPONSORS.map((sp) => (
                  <div key={sp.slug} className={`${styles.spCard} ${sp.star ? styles.spCardStar : ""}`}>
                    <div className={styles.spLogoBox}><SponsorLogo slug={sp.slug} name={sp.name} mode={sp.mode} big /></div>
                    <p className={styles.spDesc}>{sp.desc}</p>
                    {sp.star && <span className={styles.spBadge}>Powers Voithos</span>}
                  </div>
                ))}
              </div>
            </InView>

            <InView delay={0.34} className={styles.spRest}>
              <div className={`${styles.spTile} ${styles.spOrg}`}><span className={styles.spOrgLabel}>Organiser</span><SponsorLogo slug="cantutor" name="CANtutor AI" mode="color" /></div>
              {SPONSORS.map((sp) => (
                <div key={sp.slug} className={styles.spTile}><SponsorLogo slug={sp.slug} name={sp.name} mode={sp.mode} withName={sp.withName} /></div>
              ))}
            </InView>
          </div>
        </section>
      </div>
    </div>
  );
}
