"use client";

/* ═══════════════════════════════════════════════════════════
   VOITHOS — shared chrome (from Trim's SiteChrome)
   Video slot, floating glass nav, section dots, snap viewport.
═══════════════════════════════════════════════════════════ */
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import c from "./chrome.module.css";
import { Logo } from "./Logo";

/* The night-city loop under a heavy veil, so working screens stay readable. */
export function VideoBackdrop() {
  const ref = useRef(null);
  useEffect(() => { const v = ref.current; if (v) { v.muted = true; v.play().catch(() => {}); } }, []);
  return (
    <div className={c.video} aria-hidden>
      <video ref={ref} className={c.videoEl} autoPlay muted loop playsInline preload="auto">
        <source src="/background.mp4" type="video/mp4" />
      </video>
      <div className={`${c.veil} ${c.veilHeavy}`} />
    </div>
  );
}

export function Wordmark({ onClick, href = "/" }) {
  const inner = <Logo />;
  return onClick
    ? <button className={c.logo} onClick={onClick}>{inner}</button>
    : <Link className={c.logo} href={href}>{inner}</Link>;
}

/* links: [{ label, sections?, onClick?, href? }] */
export function SiteNav({ links = [], active = -1, scrolled = false, logo, right }) {
  return (
    <header className={`${c.nav} ${scrolled ? c.navScrolled : ""}`}>
      <div className={c.navBar}>
        <Wordmark {...logo} />
        <nav className={c.navLinks}>
          {links.map((l) => {
            const on = l.sections?.includes(active);
            const cls = `${c.navLink} ${on ? c.navLinkOn : ""}`;
            return l.href
              ? <Link key={l.label} href={l.href} className={cls}>{l.label}</Link>
              : <button key={l.label} className={cls} onClick={l.onClick}>{l.label}</button>;
          })}
        </nav>
        <div className={c.navRight}>{right}</div>
      </div>
    </header>
  );
}

export function NavDots({ active, count, onJump }) {
  return (
    <div className={c.dots}>
      {Array.from({ length: count }).map((_, i) => (
        <button key={i} className={`${c.dot} ${active === i ? c.dotOn : ""}`} onClick={() => onJump(i)} aria-label={`Section ${i + 1}`} />
      ))}
    </div>
  );
}

export function useSnapSections() {
  const viewportRef = useRef(null);
  const refs = useRef([]);
  const [active, setActive] = useState(0);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const node = viewportRef.current; if (!node) return;
    let raf = 0;
    const fn = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; setScrolled(node.scrollTop > 60); }); };
    node.addEventListener("scroll", fn, { passive: true });
    return () => { node.removeEventListener("scroll", fn); cancelAnimationFrame(raf); };
  }, []);

  useEffect(() => {
    const node = viewportRef.current; if (!node) return;
    const obs = new IntersectionObserver((es) => es.forEach((e) => {
      if (e.isIntersecting) { const i = refs.current.indexOf(e.target); if (i !== -1) setActive(i); }
    }), { threshold: 0.55, root: node });
    refs.current.filter(Boolean).forEach((s) => obs.observe(s));
    return () => obs.disconnect();
  }, []);

  const jumpTo = useCallback((i) => {
    const v = viewportRef.current; const el = refs.current[i];
    if (v && el) v.scrollTo({ top: el.offsetTop, behavior: "smooth" });
  }, []);
  const sectionRef = useCallback((i) => (n) => { refs.current[i] = n; }, []);
  return { viewportRef, sectionRef, active, scrolled, jumpTo };
}

/* Buttons: text only, no icons. */
export function Btn({ children, href, onClick, kind = "red", className = "", ...rest }) {
  const cls = `${kind === "red" ? c.btnRed : kind === "outline" ? c.btnOutline : c.btnGhost} ${className}`;
  const inner = kind === "red" ? <><span className={c.btnRedGlow} /><span className={c.btnLabel}>{children}</span></> : children;
  if (href) return <Link href={href} className={cls} {...rest}>{inner}</Link>;
  return <button type="button" className={cls} onClick={onClick} {...rest}>{inner}</button>;
}
