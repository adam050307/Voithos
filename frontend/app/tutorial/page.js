"use client";

/* ══════════════════════════════════════════════════════════════════
   /tutorial — an animated walkthrough of Voithos, scene by scene.
   Left: the room (original line drawing). Right: the caregiver's
   dashboard. Plays on its own; pause, back, next and the scene bar
   let anyone go at their own pace. Large captions for every scene.
   ══════════════════════════════════════════════════════════════════ */
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import t from "./tutorial.module.css";
import { Logo } from "../components/Logo";

const SCENES = [
  { title: "Meet Rosa.", body: "She's recovering from surgery. Her call button has slipped off the bed, out of reach.", ms: 5200 },
  { title: "She just says it.", body: "No button, no menu. Rosa talks to the laptop beside her bed in her own words.", ms: 5600 },
  { title: "Claude sorts it.", body: "Loose speech becomes a clear request: what she needs, and how urgent it is.", ms: 5200 },
  { title: "The caregiver sees it.", body: "It lands at the top of the dashboard, with her words and her pain score.", ms: 5000 },
  { title: "One tap.", body: "Amara taps “On my way.”", ms: 4200 },
  { title: "Rosa hears who's coming.", body: "The laptop says it out loud, so she isn't left wondering if anyone heard.", ms: 5400 },
  { title: "Small things are handled too.", body: "Water waits for the next round. Lights turn off on their own. Family gets a message.", ms: 6400 },
];
const SAID = "my back's killing me again, about a 7";

/* ── the room: original line drawing ── */
function Room({ step }) {
  const speaking = step === 1;
  const ack = step >= 5;
  const lightsOff = step >= 6;
  return (
    <svg viewBox="0 0 520 360" className={t.room} role="img" aria-label="A patient in a hospital bed with a laptop beside her">
      <defs>
        <linearGradient id="lamp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f4e3b8" stopOpacity=".5" /><stop offset="1" stopColor="#f4e3b8" stopOpacity="0" /></linearGradient>
      </defs>
      {/* window with night city */}
      <rect x="300" y="24" width="190" height="120" rx="6" className={t.stroke} />
      {[...Array(9)].map((_, i) => <rect key={i} x={312 + i * 19} y={88 - (i % 3) * 14} width="12" height={56 + (i % 3) * 14} className={t.city} />)}
      {[...Array(14)].map((_, i) => <circle key={i} cx={316 + (i * 13) % 170} cy={96 + (i * 7) % 40} r="1.4" className={t.cityLight} />)}

      {/* lamp light, turns off in the last scene */}
      <motion.path d="M70 40 L30 200 L150 200 L110 40 Z" fill="url(#lamp)" animate={{ opacity: lightsOff ? 0 : 1 }} transition={{ duration: 1.2 }} />
      <line x1="90" y1="0" x2="90" y2="30" className={t.stroke} />
      <path d="M72 30 h36 l-6 12 h-24 z" className={t.stroke} />

      {/* bed */}
      <path d="M40 300 V190 a10 10 0 0 1 10 -10 h14 a10 10 0 0 1 10 10 v30" className={t.stroke} />
      <rect x="40" y="220" width="400" height="44" rx="10" className={t.bedFill} />
      <rect x="40" y="220" width="400" height="44" rx="10" className={t.stroke} />
      <line x1="60" y1="264" x2="60" y2="310" className={t.stroke} /><line x1="420" y1="264" x2="420" y2="310" className={t.stroke} />
      <rect x="80" y="198" width="80" height="26" rx="12" className={t.pillow} />
      {/* patient */}
      <circle cx="128" cy="196" r="17" className={t.skin} />
      <path d="M112 190 q14 -16 32 -2" className={t.hair} />
      <path d="M150 214 q90 -26 260 -4 v18 q-150 8 -260 2 z" className={t.blanket} />

      {/* the call button, fallen off the far side */}
      <path d="M420 226 q20 30 6 70" className={t.cord} />
      <rect x="418" y="294" width="18" height="26" rx="5" className={t.callBtn} />
      <motion.text x="446" y="314" className={t.note} animate={{ opacity: step === 0 ? 1 : 0 }}>out of reach</motion.text>

      {/* side table + laptop */}
      <rect x="450" y="250" width="56" height="8" rx="2" className={t.stroke} />
      <line x1="478" y1="258" x2="478" y2="310" className={t.stroke} />
      <motion.g animate={{ scale: speaking ? 1.04 : 1 }} style={{ originX: "478px", originY: "245px" }}>
        <rect x="452" y="206" width="52" height="38" rx="4" className={t.laptop} />
        <rect x="456" y="210" width="44" height="30" rx="2" className={ack ? t.screenOk : speaking ? t.screenOn : t.screen} />
        <path d="M446 246 h64 l-4 4 h-56 z" className={t.stroke} />
      </motion.g>

      {/* speech: Rosa's sound waves, then the laptop speaking back */}
      <g className={speaking ? t.wavesOn : t.wavesOff}>
        {[0, 1, 2].map((k) => <path key={k} d={`M${158 + k * 10} 178 q8 18 0 36`} className={t.wave} style={{ animationDelay: `${k * 0.25}s` }} />)}
      </g>
      <g className={step === 5 ? t.wavesOn : t.wavesOff}>
        {[0, 1].map((k) => <path key={k} d={`M${446 - k * 9} 212 q-8 14 0 28`} className={t.waveBack} style={{ animationDelay: `${k * 0.3}s` }} />)}
      </g>
    </svg>
  );
}

/* typed speech bubble */
function Typed({ text, run }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!run) { setN(0); return; }
    setN(0); let i = 0;
    const id = setInterval(() => { i++; setN(i); if (i >= text.length) clearInterval(id); }, 55);
    return () => clearInterval(id);
  }, [run, text]);
  return <>{text.slice(0, n)}{run && n < text.length && <span className={t.caret} />}</>;
}

/* ── the stage ── */
function Stage({ step }) {
  const showBubble = step >= 1 && step <= 2;
  const showSort = step === 2;
  const card = step >= 3;
  const claimed = step >= 4;
  return (
    <div className={t.stage}>
      <div className={t.left}>
        <Room step={step} />
        <AnimatePresence>
          {showBubble && (
            <motion.div className={t.bubble} initial={{ opacity: 0, y: 10, scale: .96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: .45, ease: [0.16, 1, 0.3, 1] }}>
              &ldquo;<Typed text={SAID} run={step === 1} />{step === 2 && SAID}&rdquo;
            </motion.div>
          )}
        </AnimatePresence>
        <AnimatePresence>
          {step === 5 && (
            <motion.div className={`${t.bubble} ${t.bubbleBack}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: .45, delay: .3 }}>
              Amara R. is on the way.
            </motion.div>
          )}
        </AnimatePresence>
        <AnimatePresence>
          {showSort && (
            <motion.div className={t.sorter} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 60 }} transition={{ duration: .5, ease: [0.16, 1, 0.3, 1] }}>
              <span className={t.sorterK}>Claude</span>
              {[["Need", "Back pain"], ["Pain", "7 / 10"], ["Urgency", "Now"], ["Action", "Alert caregiver"]].map(([k, v], i) => (
                <motion.div key={k} className={t.sortRow} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: .5 + i * .45 }}>
                  <span>{k}</span><b className={k === "Urgency" ? t.nowText : ""}>{v}</b>
                </motion.div>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* caregiver dashboard */}
      <div className={t.dash}>
        <div className={t.dashTop}><span>Caregiver dashboard</span><span className={t.live}>Live</span></div>
        <div className={t.lane}>
          <p className={t.laneH}>Now</p>
          <AnimatePresence>
            {card && (
              <motion.div className={`${t.card} ${claimed ? t.cardOk : t.cardNow}`} layout
                initial={{ opacity: 0, x: 40, scale: .96 }} animate={{ opacity: 1, x: 0, scale: 1 }} transition={{ duration: .6, ease: [0.16, 1, 0.3, 1] }}>
                <div className={t.cardTop}><b>Room 4B</b><span>Back pain · 7/10</span></div>
                <p className={t.cardQ}>&ldquo;{SAID}&rdquo;</p>
                <div className={t.cardFoot}>
                  <span>{claimed ? "Amara R. en route" : "just now"}</span>
                  <motion.span className={claimed ? t.btnDone : t.btn} animate={step === 4 ? { scale: [1, .92, 1] } : {}} transition={{ delay: .7, duration: .35 }}>
                    {claimed ? "✓ On the way" : "On my way"}
                  </motion.span>
                </div>
                {step === 4 && <motion.span className={t.tap} initial={{ opacity: 0, scale: 1.6 }} animate={{ opacity: [0, 1, 0], scale: [1.6, 1, 1.4] }} transition={{ delay: .5, duration: .8 }} />}
              </motion.div>
            )}
          </AnimatePresence>
          {!card && <p className={t.empty}>Nothing urgent.</p>}
        </div>
        <div className={t.lane}>
          <p className={t.laneH}>Queue &amp; done</p>
          <AnimatePresence>
            {step >= 6 && [["Water", "next round"], ["Lights off", "done automatically"], ["Message daughter", "sent"]].map(([a, b], i) => (
              <motion.div key={a} className={t.row} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .4 + i * .6 }}>
                <b>{a}</b><span>{b}</span>
              </motion.div>
            ))}
          </AnimatePresence>
          {step < 6 && <p className={t.empty}>Water, lights, messages show here.</p>}
        </div>
      </div>
    </div>
  );
}

/* ════════ PAGE ════════ */
export default function Tutorial() {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [epoch, setEpoch] = useState(0);         // restarts the progress bar
  const timer = useRef(null);

  const go = useCallback((n) => { setStep((n + SCENES.length) % SCENES.length); setEpoch((e) => e + 1); }, []);

  useEffect(() => {
    clearTimeout(timer.current);
    if (!playing) return;
    timer.current = setTimeout(() => go(step + 1), SCENES[step].ms);
    return () => clearTimeout(timer.current);
  }, [step, playing, epoch, go]);

  useEffect(() => {
    const k = (e) => {
      if (e.key === "ArrowRight") go(step + 1);
      if (e.key === "ArrowLeft") go(step - 1);
      if (e.key === " ") { e.preventDefault(); setPlaying((p) => !p); }
    };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [step, go]);

  const sc = SCENES[step];
  return (
    <div className={t.root}>
      <header className={t.bar}>
        <Link href="/"><Logo height={20} /></Link>
        <span className={t.barMid}>How Voithos works</span>
        <div className={t.barRight}>
          <Link href="/bedside" className={t.barLink}>Try the bedside</Link>
        </div>
      </header>

      <main className={t.main}>
        {/* scene bar */}
        <div className={t.segs} role="tablist" aria-label="Scenes">
          {SCENES.map((s, i) => (
            <button key={i} className={t.seg} onClick={() => go(i)} role="tab" aria-selected={i === step} aria-label={`Scene ${i + 1}: ${s.title}`}>
              <span className={`${t.segFill} ${i === step ? t.segGrow : ""}`} key={`${i}-${epoch}`}
                style={i < step ? { transform: "scaleX(1)" } : i === step ? { animationDuration: `${s.ms}ms`, animationPlayState: playing ? "running" : "paused" } : { transform: "scaleX(0)" }} />
            </button>
          ))}
        </div>

        <div className={t.frame}><Stage step={step} /></div>

        <div className={t.captionRow}>
          <AnimatePresence mode="wait">
            <motion.div key={step} className={t.caption} initial={{ opacity: 0, y: 10, filter: "blur(4px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -6 }} transition={{ duration: .45, ease: [0.16, 1, 0.3, 1] }}>
              <p className={t.capN}>{step + 1} / {SCENES.length}</p>
              <h1 className={t.capT}>{sc.title}</h1>
              <p className={t.capB}>{sc.body}</p>
            </motion.div>
          </AnimatePresence>
          <div className={t.controls}>
            <button className={t.ctl} onClick={() => go(step - 1)} aria-label="Previous scene">Back</button>
            <button className={`${t.ctl} ${t.ctlMain}`} onClick={() => setPlaying((p) => !p)}>{playing ? "Pause" : "Play"}</button>
            <button className={t.ctl} onClick={() => go(step + 1)} aria-label="Next scene">Next</button>
          </div>
        </div>

        <AnimatePresence>
          {step === SCENES.length - 1 && (
            <motion.div className={t.end} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ delay: 2.4 }}>
              <Link href="/bedside" className={t.endMain}>Try the bedside yourself</Link>
              <Link href="/dashboard" className={t.endGhost}>Open the dashboard</Link>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
