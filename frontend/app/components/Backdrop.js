"use client";
/* The landing page's night-city loop, toned down for working screens: a heavier veil and a soft
   blur so the glass panels have something to frost without pulling attention.
   `calm` (bedside) is darker and stiller than the dashboard. Respects reduced motion. */
import { useEffect, useRef } from "react";
import b from "./backdrop.module.css";

export function Backdrop({ calm = false }) {
  const v = useRef(null);
  useEffect(() => {
    const el = v.current;
    if (!el) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { el.pause(); return; }
    el.playbackRate = calm ? 0.6 : 0.8;
    el.play().catch(() => {});
  }, [calm]);
  return (
    <div className={`${b.wrap} ${calm ? b.calm : ""}`} aria-hidden>
      <video ref={v} className={b.video} muted playsInline loop autoPlay preload="auto">
        <source src="/background.mp4" type="video/mp4" />
      </video>
      <div className={b.veil} />
    </div>
  );
}
