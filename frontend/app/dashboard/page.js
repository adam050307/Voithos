"use client";

/* ══════════════════════════════════════════════════════════════════
   /dashboard — the caregiver screen, live from the Voithos backend
   (WebSocket /ws; see docs/API.md).
   Urgent → "Now" lane with sound · Routine → "Queue" · Actions →
   "Done for them" with the smart-room state · backend insights,
   pain series, full log and a Claude-written handover note.
   ══════════════════════════════════════════════════════════════════ */

import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import s from "./dashboard.module.css";
import { VideoBackdrop, Wordmark } from "../components/Chrome";
import { useVoithos, api, plain, headline, ago, fmtDuration, langName, isEnglish } from "../lib/api";

const CAREGIVERS = ["Nurse Amira", "Aide Marc", "Nurse Priya", "Nurse Daniel"];
const SIMULATE = [
  "my back's killing me again, like a seven", "Could I get some water please?", "turn off the lights",
  "J'ai mal au dos, environ six sur dix", "text my daughter that I'm okay", "I think I fell", "is someone coming?",
];

function chime(urgent) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    (urgent ? [740, 988, 1318] : [660, 880]).forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * 0.15;
      o.type = "sine"; o.frequency.value = f;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.55);
    });
    setTimeout(() => ctx.close(), 1500);
  } catch {}
}

function PainChart({ series }) {
  if (!series || series.length < 2) return <p className={s.empty}>Pain scores chart here once two are reported.</p>;
  const pts = [...series].sort((a, b) => a.t - b.t);
  const W = 420, H = 140, p = 18, t0 = pts[0].t, t1 = pts[pts.length - 1].t;
  const x = (t) => p + ((t - t0) / Math.max(1, t1 - t0)) * (W - p * 2);
  const y = (v) => H - p - (v / 10) * (H - p * 2);
  const d = pts.map((q, k) => `${k ? "L" : "M"}${x(q.t).toFixed(1)},${y(q.score).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={s.chart} role="img" aria-label="Pain scores today">
      <line x1={p} x2={W - p} y1={y(4)} y2={y(4)} className={s.chartRule} />
      <text x={W - p} y={y(4) + 11} textAnchor="end" className={s.chartTick}>4+ alerts</text>
      <path d={d} className={s.chartLine} />
      {pts.map((q, k) => (
        <g key={k}>
          <circle cx={x(q.t)} cy={y(q.score)} r={q.score >= 7 ? 5.5 : 3.5} className={q.score >= 7 ? s.chartDotHi : s.chartDot} />
          <text x={x(q.t)} y={y(q.score) - 9} textAnchor="middle" className={s.chartVal}>{q.score}</text>
        </g>
      ))}
      <text x={p} y={H - 2} className={s.chartTick}>{pts[0].time}</text>
      <text x={W - p} y={H - 2} textAnchor="end" className={s.chartTick}>{pts[pts.length - 1].time}</text>
    </svg>
  );
}

const LangBadge = ({ r }) => (isEnglish(r.language) ? null : <span className={s.lang}>{langName(r.language)}</span>);

/* ════════════════════════════ PAGE ════════════════════════════ */
export default function Dashboard() {
  const v = useVoithos();
  const { requests, room, live, insights, stats, patient, config, connected, everConnected, summary, on, now } = v;
  const [me, setMe] = useState(CAREGIVERS[0]);
  const [sound, setSound] = useState(false);
  const [tick, setTick] = useState(0);
  const [flash, setFlash] = useState(null);           // id of a request the patient asked about again
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const soundRef = useRef(false); const simIdx = useRef(0);
  useEffect(() => { soundRef.current = sound; }, [sound]);
  useEffect(() => { try { const n = localStorage.getItem("voithos_me"); if (n) setMe(n); } catch {} }, []);
  useEffect(() => { try { localStorage.setItem("voithos_me", me); } catch {} }, [me]);
  useEffect(() => { const t = setInterval(() => setTick((n) => n + 1), 10000); return () => clearInterval(t); }, []);

  useEffect(() => on((type, r) => {
    if (type === "request.created" && r.urgency !== "ACTION" && soundRef.current) chime(r.urgency === "URGENT");
    if (type === "request.reminder") {
      setFlash(r.id); setTimeout(() => setFlash((f) => (f === r.id ? null : f)), 6000);
      if (soundRef.current) chime(true);
    }
  }), [on]);

  const t = now();
  const active = requests.filter((r) => r.status === "open" || r.status === "acknowledged");
  const nowCol = active.filter((r) => r.urgency === "URGENT").sort((a, b) => (a.status === "open" ? -1 : 1) - (b.status === "open" ? -1 : 1) || b.created_at - a.created_at);
  const queueCol = active.filter((r) => r.urgency === "ROUTINE").sort((a, b) => a.created_at - b.created_at);
  const doneCol = requests.filter((r) => r.urgency === "ACTION").slice(0, 6);
  const waiting = nowCol.filter((r) => r.status === "open").length;
  const last = requests.find((r) => r.source !== "seed") || requests[0];

  const byHour = useMemo(() => {
    const h = Array(24).fill(0);
    requests.forEach((r) => { if (r.status !== "cancelled") h[new Date(r.created_at * 1000).getHours()]++; });
    return h;
  }, [requests]);
  const top = useMemo(() => Object.entries(stats?.window_by_category || {}).sort((a, b) => b[1] - a[1]).slice(0, 5), [stats]);

  const run = async (label, fn) => {
    setBusy(label); setErr("");
    try { await fn(); } catch (e) { setErr(`${label} failed: ${e.message}`); } finally { setBusy(""); }
  };
  const act = (r, kind) => run(kind === "ack" ? "On my way" : "Done", () => (kind === "ack" ? api.ack(r.id, me) : api.resolve(r.id, me)));
  const simulate = () => run("Simulate", () => api.request(SIMULATE[simIdx.current++ % SIMULATE.length], "console"));

  const engine = config?.engine === "claude" ? `Claude · ${config.model || ""}` : config?.engine ? "Keyword rules (no API key)" : "";

  return (
    <div className={s.root}>
      <VideoBackdrop />

      <header className={s.bar}>
        <Wordmark />
        <span className={s.barMid}>{patient?.name ? `${patient.name} · ${patient.room}` : "Caregiver dashboard"}</span>
        <div className={s.barRight}>
          <span className={`${s.live} ${connected ? s.liveOn : ""}`}>{connected ? "Live" : everConnected ? "Reconnecting" : "Connecting"}</span>
          <select className={s.select} value={me} onChange={(e) => setMe(e.target.value)} aria-label="I am">
            {(CAREGIVERS.includes(me) ? CAREGIVERS : [me, ...CAREGIVERS]).map((c) => <option key={c}>{c}</option>)}
          </select>
          <button className={`${s.pill} ${sound ? s.pillOn : ""}`} onClick={() => { if (!sound) chime(false); setSound(!sound); }}>{sound ? "Alarm sound on" : "Enable alarm sound"}</button>
        </div>
      </header>

      <main className={s.main}>
        {!connected && (
          <div className={s.offline} role="alert">
            {everConnected ? "Lost connection to the Voithos backend. Reconnecting…" : <>Can&apos;t reach the Voithos backend yet. Start it with <code>backend/run.sh</code> (or <code>./start.sh</code>).</>}
          </div>
        )}

        {/* live transcript */}
        <section className={`${s.glass} ${s.speaking} ${live ? s.speakingOn : ""}`}>
          <span className={s.room}>{live?.room || patient?.room || "Room"}</span>
          <span className={s.state}>{live ? "speaking" : "listening"}</span>
          <p className={s.words}>
            {live ? <>&ldquo;{live.text}&rdquo;</> : last ? <span className={s.wordsIdle}>Last: &ldquo;{last.text}&rdquo; · {ago(t - last.created_at)}</span> : <span className={s.wordsIdle}>Waiting for the first request.</span>}
          </p>
        </section>

        <div className={s.headline}>
          <div>
            <h1 className={s.h1}>{waiting ? <><em className={s.red}>{waiting} need{waiting === 1 ? "s" : ""} someone</em> now.</> : active.length ? "Everyone is covered." : "All quiet."}</h1>
            <p className={s.statLine}>
              {stats?.today_total ?? 0} requests today
              {stats?.avg_response_s != null && <> · urgent answered in {fmtDuration(stats.avg_response_s)} on average</>}
              {engine && <> · sorted by {engine}</>}
            </p>
          </div>
          <div className={s.tools}>
            <button className={s.ghost} onClick={simulate} disabled={!!busy}>Simulate</button>
            <button className={s.ghost} onClick={() => run("Load demo", api.seed)} disabled={!!busy}>Load demo afternoon</button>
            <button className={s.ghost} onClick={() => run("Reset", api.reset)} disabled={!!busy}>Reset</button>
            <a className={s.ghost} href="../bedside/" target="_blank" rel="noopener">Open bedside</a>
          </div>
        </div>
        {err && <p className={s.err}>{err}</p>}

        {/* three lanes */}
        <div className={s.lanes}>
          <section className={`${s.glass} ${s.lane}`}>
            <p className={s.laneHead}><span className={s.nowHead}>Now · urgent</span><span className={s.count}>{nowCol.length}</span></p>
            <div className={s.list}>
              <AnimatePresence initial={false}>
                {nowCol.map((r) => (
                  <motion.article key={r.id} layout className={`${s.card} ${r.status === "open" ? s.cardHot : ""} ${flash === r.id ? s.flash : ""}`}
                    initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}>
                    <div className={s.cardTop}>
                      <span className={s.cardLabel}>{headline(r)}</span>
                      {r.pain_score != null && <span className={`${s.score} ${r.pain_score >= 7 ? s.scoreHi : ""}`}>{r.pain_score}</span>}
                    </div>
                    <p className={s.quote}>&ldquo;{r.text}&rdquo; <LangBadge r={r} /></p>
                    {flash === r.id && <p className={s.again}>Asked again: still waiting</p>}
                    {r.reason && <p className={s.reason}>{/^keyword rule/i.test(r.reason) ? (r.escalated ? "Emergency phrase" : "Matched a keyword") : r.reason}{r.escalated && " · raised by safety rule"}<span className={s.engine}>{r.engine === "claude" ? "Claude" : "rules"}</span></p>}
                    {r.action?.type === "family_alert" && <p className={s.reason}>{plain(r.action.label)}{r.action.status === "simulated" ? " (simulated)" : ""}</p>}
                    <div className={s.cardFoot}>
                      <span className={s.meta}>{r.time} · {ago(t - r.created_at) === "now" ? "just now" : `${ago(t - r.created_at)} ago`}{r.status === "acknowledged" ? ` · ${r.acknowledged_by} on the way` : ""}</span>
                      {r.status === "open"
                        ? <button className={s.primary} onClick={() => act(r, "ack")}>On my way</button>
                        : <button className={s.ghost} onClick={() => act(r, "resolve")}>Done</button>}
                    </div>
                  </motion.article>
                ))}
              </AnimatePresence>
              {!nowCol.length && <p className={s.empty}>Nothing urgent.</p>}
            </div>
          </section>

          <section className={`${s.glass} ${s.lane}`}>
            <p className={s.laneHead}><span>Queue · routine</span><span className={s.count}>{queueCol.length}</span></p>
            <div className={s.list}>
              <AnimatePresence initial={false}>
                {queueCol.map((r) => (
                  <motion.div key={r.id} layout className={`${s.row} ${flash === r.id ? s.flash : ""}`} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }}>
                    <div className={s.rowMain}>
                      <span className={s.rowLabel}>{headline(r)} <LangBadge r={r} /></span>
                      <span className={s.rowQuote}>&ldquo;{r.text}&rdquo; · {ago(t - r.created_at)}{r.status === "acknowledged" ? ` · ${r.acknowledged_by}` : ""}</span>
                    </div>
                    {r.status === "open"
                      ? <button className={s.ghostSm} onClick={() => act(r, "ack")}>Take</button>
                      : <button className={s.ghostSm} onClick={() => act(r, "resolve")}>Done</button>}
                  </motion.div>
                ))}
              </AnimatePresence>
              {!queueCol.length && <p className={s.empty}>Queue is empty.</p>}
            </div>
          </section>

          <section className={`${s.glass} ${s.lane}`}>
            <p className={s.laneHead}><span>Done for them</span></p>
            <div className={s.roomState}>
              <span>Lights <b className={room?.lights === "off" ? s.off : ""}>{room?.lights === "on" && room?.lights_level < 100 ? `${room.lights_level}%` : room?.lights || "–"}</b></span>
              <span>TV <b className={room?.tv === "off" ? s.off : ""}>{room?.tv || "–"}</b></span>
              <span>Blinds <b>{room?.blinds || "–"}</b></span>
              <span>Temp <b>{room?.thermostat_c != null ? `${room.thermostat_c}°C` : "–"}</b></span>
              <span>Bed <b>{room?.bed || "–"}</b></span>
            </div>
            <div className={s.list}>
              <AnimatePresence initial={false}>
                {doneCol.map((r) => (
                  <motion.div key={r.id} layout className={s.row} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}>
                    <div className={s.rowMain}>
                      <span className={s.rowLabel}>{plain(r.action?.label) || headline(r)}</span>
                      <span className={s.rowQuote}>
                        &ldquo;{r.text}&rdquo; · {r.action?.status === "simulated" || r.action?.simulated ? "simulated" : r.action?.status === "sending" ? "sending…" : r.status === "failed" ? "failed" : "done"} · {ago(t - r.created_at)}
                      </span>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
              {!doneCol.length && <p className={s.empty}>Room controls and messages to family show here.</p>}
            </div>
          </section>
        </div>

        {/* insights, pain, handover, log */}
        <div className={s.patterns}>
          <section className={`${s.glass} ${s.pCard}`}>
            <p className={s.laneHead}><span>What we&apos;re noticing</span><span className={s.count}>{stats?.window_label || ""}</span></p>
            {insights?.length
              ? <ul className={s.notes}>{insights.map((i) => <li key={i.id} className={i.severity === "high" ? s.noteHot : i.severity === "medium" ? s.noteMed : ""}>{i.text}</li>)}</ul>
              : <p className={s.empty}>Patterns appear once there&apos;s some history. Try &ldquo;Load demo afternoon&rdquo;.</p>}
            {top.length > 0 && (
              <div className={s.top}>
                {top.map(([k, n]) => (
                  <div key={k} className={s.topRow}><span>{k.replace(/_/g, " ")}</span><span className={s.topBar}><i style={{ width: `${(n / top[0][1]) * 100}%` }} /></span><b>{n}</b></div>
                ))}
              </div>
            )}
          </section>

          <section className={`${s.glass} ${s.pCard}`}>
            <p className={s.laneHead}><span>Pain today</span></p>
            <PainChart series={stats?.pain_series} />
            <p className={s.laneHead} style={{ marginTop: "1rem" }}><span>Requests by hour</span></p>
            <div className={s.hours}>
              {byHour.map((n, h) => {
                const max = Math.max(1, ...byHour);
                return <span key={h} className={`${s.hour} ${h >= 22 || h < 6 ? s.hourNight : ""}`} title={`${h}:00 · ${n}`}><i style={{ height: `${(n / max) * 100}%` }} /></span>;
              })}
            </div>
            <div className={s.hourAxis}><span>12a</span><span>6a</span><span>12p</span><span>6p</span><span>12a</span></div>
          </section>

          <section className={`${s.glass} ${s.pCard} ${s.logCard}`}>
            <p className={s.laneHead}><span>Handover note</span><span className={s.count}>{summary ? (summary.engine === "claude" ? "written by Claude" : "from patterns") : ""}</span></p>
            {summary ? <p className={s.summary}>{summary.text}</p> : <p className={s.empty}>A short note for the next shift, written from today&apos;s log.</p>}
            <button className={s.ghost} style={{ alignSelf: "flex-start" }} onClick={() => run("Handover note", api.summary)} disabled={!!busy}>
              {busy === "Handover note" ? "Writing…" : summary ? "Rewrite handover note" : "Write handover note"}
            </button>
            <p className={s.laneHead} style={{ marginTop: ".6rem" }}><span>Log</span><span className={s.count}>today, every request</span></p>
            <div className={s.log}>
              {requests.slice(0, 50).map((r) => (
                <div key={r.id} className={s.logRow}>
                  <span className={s.logTime}>{r.time}</span>
                  <span className={`${s.logDot} ${r.urgency === "ACTION" ? s.markDone : r.urgency === "URGENT" ? s.markNow : s.markQueue}`} title={r.urgency} />
                  <span className={s.logText}>{headline(r)}<em> &ldquo;{r.text}&rdquo;</em></span>
                  <span className={s.logBy}>{r.resolved_by || r.acknowledged_by || r.status}</span>
                </div>
              ))}
              {!requests.length && <p className={s.empty}>Nothing logged yet today.</p>}
            </div>
          </section>
        </div>
        <p className={s.foot}>Voithos works alongside the nurse call system, never instead of it. Reference dashboard: <a href="../classic">/classic</a></p>
      </main>
    </div>
  );
}
