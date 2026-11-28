"use client";

/* ══════════════════════════════════════════════════════════════════
   First-time guide for the bedside. Three steps, each spotlighting
   the real control on screen with very large, plain words.
   Shown once automatically; reopen from Settings → "Show me how".
   ══════════════════════════════════════════════════════════════════ */
import { useEffect, useLayoutEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import g from "./guide.module.css";

const STEPS = [
  { target: "talk", title: "Tap here and speak.", body: "Say what you need in your own words, like “I need water” or “my back hurts, about a 7.”" },
  { target: "grid", title: "Or tap a button.", body: "Each button sends that request. Pain asks how bad it is, from 1 to 10." },
  { target: "help", title: "Need someone fast?", body: "This button always calls for help right away. A caregiver is alerted immediately." },
  { target: "status", title: "Watch this space.", body: "It tells you what was sent, and who is on the way. It is read out loud too." },
];

export default function Guide({ open, onClose }) {
  const [i, setI] = useState(0);
  const [box, setBox] = useState(null);
  const step = STEPS[i];

  useEffect(() => { if (open) setI(0); }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    const measure = () => {
      const el = document.querySelector(`[data-guide="${step.target}"]`);
      if (!el) { setBox(null); return; }
      el.scrollIntoView({ block: "nearest", behavior: "smooth" });
      const r = el.getBoundingClientRect();
      setBox({ x: r.left - 10, y: r.top - 10, w: r.width + 20, h: r.height + 20 });
    };
    measure();
    const t = setTimeout(measure, 350);
    window.addEventListener("resize", measure);
    return () => { clearTimeout(t); window.removeEventListener("resize", measure); };
  }, [open, i, step.target]);

  useEffect(() => {
    if (!open) return;
    const k = (e) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight" || e.key === "Enter") next();
      if (e.key === "ArrowLeft") setI((n) => Math.max(0, n - 1));
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  });

  const next = () => (i < STEPS.length - 1 ? setI(i + 1) : onClose());

  /* place the card below the spotlight if there's room, otherwise above */
  const cardTop = box ? (box.y + box.h + 280 < window.innerHeight ? box.y + box.h + 18 : Math.max(16, box.y - 270)) : 120;

  return (
    <AnimatePresence>
      {open && (
        <motion.div className={g.wrap} data-scan-exempt role="dialog" aria-modal="true" aria-label="How to use Voithos"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
          {box && (
            <motion.div className={g.spot} animate={{ left: box.x, top: box.y, width: box.w, height: box.h }}
              transition={{ type: "spring", stiffness: 260, damping: 30 }} />
          )}
          <motion.div className={g.card} key={i} style={{ top: cardTop }}
            initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}>
            <p className={g.count}>Step {i + 1} of {STEPS.length}</p>
            <h2 className={g.title}>{step.title}</h2>
            <p className={g.body}>{step.body}</p>
            <div className={g.row}>
              <div className={g.dots}>{STEPS.map((_, k) => <span key={k} className={k === i ? g.dotOn : ""} />)}</div>
              <div className={g.btns}>
                {i > 0 && <button className={g.ghost} onClick={() => setI(i - 1)}>Back</button>}
                <button className={g.next} onClick={next}>{i < STEPS.length - 1 ? "Next" : "Got it"}</button>
              </div>
            </div>
            <button className={g.skip} onClick={onClose}>Skip the guide</button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
