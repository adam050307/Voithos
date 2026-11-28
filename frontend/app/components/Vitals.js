"use client";

/* ═══════════════════════════════════════════════════════════
   VOITHOS — vitals sweep
   A bedside-monitor trace in red: ECG on top, pleth below.
   Drawn like a real monitor: the pen moves left to right and
   erases a short gap ahead of itself, so the old trace is
   overwritten rather than scrolled. Decorative only.
═══════════════════════════════════════════════════════════ */
import { useEffect, useRef } from "react";
import v from "./vitals.module.css";

const g = (p, c, w, a) => a * Math.exp(-(((p - c) / w) ** 2));
/* one heartbeat, phase 0..1 → amplitude (P, Q, R, S, T) */
const ecg = (p) => g(p, 0.16, 0.035, 0.12) + g(p, 0.29, 0.009, -0.16) + g(p, 0.32, 0.011, 1) + g(p, 0.35, 0.011, -0.34) + g(p, 0.6, 0.06, 0.26);
/* pulse-oximeter wave, lagging the ECG */
const pleth = (p) => g(p, 0.48, 0.11, 1) + g(p, 0.7, 0.05, 0.22);

export default function Vitals({ className = "", readouts = true, height = 150 }) {
  const wrap = useRef(null), cvs = useRef(null), head = useRef(null), head2 = useRef(null);
  const hrRef = useRef(null), spRef = useRef(null), beatRef = useRef(null);

  useEffect(() => {
    const el = wrap.current, c = cvs.current; if (!el || !c) return;
    const ctx = c.getContext("2d");
    let W = 0, H = 0, dpr = 1, raf = 0, visible = true, running = true;
    let x = 0, last = performance.now(), beatT = 0, beatLen = 0.83, hr = 72, prevPhase = 0;

    const size = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = el.clientWidth; H = el.clientHeight;
      c.width = W * dpr; c.height = H * dpr; c.style.width = W + "px"; c.style.height = H + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H); x = 0;
    };
    size();
    const ro = new ResizeObserver(size); ro.observe(el);

    const ecgY = (a) => H * 0.62 - a * H * 0.48;
    const plY = (a) => H * 0.86 - a * H * 0.12;

    const tick = (now) => {
      raf = requestAnimationFrame(tick);
      if (!visible || !running) { last = now; return; }
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const speed = Math.max(140, W * 0.13);               // px per second
      const steps = Math.max(1, Math.round((speed * dt) / 1.5));
      const stepT = dt / steps, stepX = (speed * dt) / steps;

      ctx.lineJoin = ctx.lineCap = "round";
      for (let i = 0; i < steps; i++) {
        const p0 = beatT / beatLen;
        const x0 = x, y0 = ecgY(ecg(p0)), q0 = plY(pleth(p0));
        beatT += stepT; x += stepX;
        if (beatT >= beatLen) {                            // next beat: a little natural variation
          beatT -= beatLen;
          hr = Math.round(70 + Math.random() * 6); beatLen = 60 / hr;
        }
        const p1 = beatT / beatLen;
        if (prevPhase < 0.32 && p1 >= 0.32) {              // R peak: pulse the readout
        }
        prevPhase = p1;
        if (x > W) { x = 0; continue; }

        ctx.clearRect(x, 0, 46, H);                        // the gap ahead of the pen

        ctx.shadowBlur = 4; ctx.shadowColor = "rgba(125,211,192,.5)";
        ctx.strokeStyle = "rgba(125,211,192,.75)"; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x, ecgY(ecg(p1))); ctx.stroke();

      }
      const pE = beatT / beatLen;
      if (head.current) head.current.style.transform = `translate(${x}px, ${ecgY(ecg(pE))}px)`;
    };
    raf = requestAnimationFrame(tick);

    const io = new IntersectionObserver((e) => { visible = e[0].isIntersecting; }, { threshold: 0 });
    io.observe(el);
    const vis = () => { running = !document.hidden; };
    document.addEventListener("visibilitychange", vis);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reduce.matches) running = false;

    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); document.removeEventListener("visibilitychange", vis); };
  }, []);

  return (
    <div className={`${v.wrap} ${className}`} style={{ height }} ref={wrap} aria-hidden>
      <div className={v.trace}>
        <canvas ref={cvs} className={v.canvas} />
        <span className={v.head} ref={head} />
      </div>
    </div>
  );
}
