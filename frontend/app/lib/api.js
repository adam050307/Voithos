"use client";
/* ══════════════════════════════════════════════════════════════════
   Voithos backend client (FastAPI, ../backend). See docs/API.md.

   Where the backend lives:
   - NEXT_PUBLIC_VOITHOS_API if set (e.g. a hosted backend), else
   - http://<this host>:8000 when the site runs on the Next dev server (:3000), else
   - the same origin: the backend serves this site's build at :8000.
   ══════════════════════════════════════════════════════════════════ */
import { useCallback, useEffect, useRef, useState } from "react";

export function apiBase() {
  const env = process.env.NEXT_PUBLIC_VOITHOS_API;
  if (env) return env.replace(/\/$/, "");
  if (typeof window === "undefined") return "";
  const { protocol, hostname, port } = window.location;
  if (port === "3000") return `${protocol}//${hostname}:8000`;
  return "";
}
function wsUrl() {
  const base = apiBase() || window.location.origin;
  return base.replace(/^http/, "ws") + "/ws";
}

async function call(method, path, body) {
  const r = await fetch(apiBase() + path, {
    method, headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) {
    let detail = `HTTP ${r.status}`;
    try { detail = (await r.json()).detail || detail; } catch {}
    throw new Error(detail);
  }
  return r.json();
}

export const api = {
  request: (text, source = "bedside", language) => call("POST", "/api/requests", { text, source, language: language || null }),
  ack: (id, by) => call("POST", `/api/requests/${id}/ack`, { by }),
  resolve: (id, by) => call("POST", `/api/requests/${id}/resolve`, { by }),
  triage: (text, language) => call("POST", "/api/triage", { text, language: language || null }),
  live: (text, room) => call("POST", "/api/live", { text, room }),
  summary: () => call("POST", "/api/summary"),
  seed: () => call("POST", "/api/demo/seed"),
  reset: () => call("POST", "/api/demo/reset"),
  health: () => call("GET", "/api/health"),
  setProfile: (p) => call("PUT", "/api/profile", p),   // { name?, room? }
  getProfile: () => call("GET", "/api/profile"),
};

/* Debounced live words, so the dashboard isn't flooded while someone talks. */
let liveTimer = null, lastLive = "";
export function sendLive(text, room) {
  if (text === lastLive) return;
  lastLive = text;
  clearTimeout(liveTimer);
  liveTimer = setTimeout(() => { api.live(text, room).catch(() => {}); }, text ? 180 : 0);
}

/* ── live state over the WebSocket ───────────────────────────────── */
const EMPTY = {
  patient: { name: "", room: "" }, contacts: [], room: {}, requests: [], insights: [], stats: {},
  config: {}, live: null, server_time: 0,
};

export function useVoithos() {
  const [state, setState] = useState(EMPTY);
  const [summary, setSummary] = useState(null);
  const [connected, setConnected] = useState(false);
  const [everConnected, setEverConnected] = useState(false);
  const listeners = useRef(new Set());
  const offset = useRef(0);   // server clock minus ours, in seconds

  useEffect(() => {
    let ws, retry, ping, dead = false;
    const emit = (type, data) => listeners.current.forEach((fn) => fn(type, data));
    const upsert = (rec) => setState((s) => {
      const i = s.requests.findIndex((r) => r.id === rec.id);
      const requests = i === -1 ? [rec, ...s.requests] : s.requests.map((r) => (r.id === rec.id ? rec : r));
      return { ...s, requests };
    });
    const connect = () => {
      try { ws = new WebSocket(wsUrl()); } catch { retry = setTimeout(connect, 1500); return; }
      ws.onopen = () => {
        setConnected(true); setEverConnected(true);
        ping = setInterval(() => { try { ws.send("ping"); } catch {} }, 20000);
      };
      ws.onclose = () => { setConnected(false); clearInterval(ping); if (!dead) retry = setTimeout(connect, 1500); };
      ws.onerror = () => { try { ws.close(); } catch {} };
      ws.onmessage = (e) => {
        let msg; try { msg = JSON.parse(e.data); } catch { return; }
        const { type, data } = msg;
        if (type === "snapshot") { offset.current = (data.server_time || Date.now() / 1000) - Date.now() / 1000; setState({ ...EMPTY, ...data }); }
        else if (type === "request.created" || type === "request.updated") upsert(data);
        else if (type === "room.updated") setState((s) => ({ ...s, room: data }));
        else if (type === "insights.updated") setState((s) => ({ ...s, ...data }));
        else if (type === "live.updated") setState((s) => ({ ...s, live: data }));
        else if (type === "summary.updated") setSummary(data);
        emit(type, data);
      };
    };
    connect();
    return () => { dead = true; clearTimeout(retry); clearInterval(ping); try { ws?.close(); } catch {} };
  }, []);

  const on = useCallback((fn) => { listeners.current.add(fn); return () => listeners.current.delete(fn); }, []);
  const now = useCallback(() => Date.now() / 1000 + offset.current, []);

  return { ...state, summary, setSummary, connected, everConnected, on, now };
}

/* ── shared display helpers ─────────────────────────────────────── */
export const URG = {
  URGENT:  { key: "now",   label: "Urgent",  lane: "Now" },
  ROUTINE: { key: "queue", label: "Routine", lane: "Queue" },
  ACTION:  { key: "done",  label: "Done",    lane: "Done for them" },
};

const LANG_NAMES = { en: "English", fr: "Français", es: "Español", ar: "العربية", zh: "中文", hi: "हिन्दी", pa: "ਪੰਜਾਬੀ", pt: "Português", it: "Italiano", de: "Deutsch", tl: "Tagalog", vi: "Tiếng Việt", ko: "한국어", ja: "日本語", fa: "فارسی", ur: "اردو", ru: "Русский", uk: "Українська", pl: "Polski", ta: "தமிழ்" };
export const langName = (code) => LANG_NAMES[(code || "en").split("-")[0]] || code;
export const isEnglish = (code) => !code || code.split("-")[0] === "en";

/* Action labels from the backend start with an emoji; the site uses words only. */
export const plain = (s) => (s || "").replace(/^[\p{Extended_Pictographic}️‍\s]+/u, "").trim();

export function headline(r) {
  let t = r.summary_en || r.text;
  if (r.pain_score != null && !/\d+\s*\/\s*10/.test(t)) t += ` · ${r.pain_score}/10`;
  return t;
}

export function ago(sec) {
  const s = Math.max(0, Math.round(sec));
  if (s < 10) return "now";
  if (s < 60) return `${s}s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h ${m % 60 ? `${m % 60}m` : ""}`.trim() : `${Math.round(h / 24)}d`;
}

export function fmtDuration(s) {
  if (s == null) return "–";
  if (s < 60) return `${Math.round(s)}s`;
  const m = Math.floor(s / 60), r = Math.round(s % 60);
  return m < 10 && r ? `${m}m ${r}s` : `${m}m`;
}

/* ── who is using this screen (a pretend sign-in, stored on this device) ── */
export const ROLE_KEY = "voithos_role";            // "patient" | "nurse"
export function getRole() { try { return localStorage.getItem(ROLE_KEY) || ""; } catch { return ""; } }
export function setRole(r) { try { r ? localStorage.setItem(ROLE_KEY, r) : localStorage.removeItem(ROLE_KEY); } catch {} }
/* Send people who haven't picked a role to the sign-in screen first. */
export function useRequireRole() {
  useEffect(() => {
    const as = new URLSearchParams(window.location.search).get("as");   // demo links: ?as=nurse / ?as=patient
    if (as === "nurse" || as === "patient") setRole(as);
    if (!getRole()) window.location.replace("/login/");
  }, []);
}
