"use client";

/* VOITHOS — logo. Wordmark "voithos." and a single italic "v" mark,
   both vector outlines of Cormorant Garamond (public/logo*.svg). */
import l from "./logo.module.css";

export function LogoMark({ size = 24 }) {
  return <img src="/logo-mark.svg" width={size} height={size} alt="" aria-hidden className={l.mark} />;
}

export function Logo({ height = 19 }) {
  return <img src="/logo.svg" alt="voithos" style={{ height, width: "auto" }} className={l.word} />;
}
