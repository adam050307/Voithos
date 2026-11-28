"use client";
/* Sign-in (pretend): pick who you are, then go to the right screen.
   Patient -> sets the patient's name/room on the backend, opens /bedside.
   Nurse   -> remembers the nurse's name on this device, opens /dashboard. */
import { useEffect, useState } from "react";
import l from "./login.module.css";
import { Logo } from "../components/Logo";
import { Backdrop } from "../components/Backdrop";
import { api, setRole } from "../lib/api";

export default function Login() {
  const [role, setR] = useState(null);          // null | "patient" | "nurse"
  const [name, setName] = useState("");
  const [room, setRoom] = useState("");
  const [staffId, setStaffId] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    // Each form starts empty: you type your own name, nothing is pre-filled.
    setName(""); setRoom(""); setStaffId(""); setPassword("");
  }, [role]);

  const submit = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true); setErr("");
    try {
      if (role === "patient") {
        await api.setProfile({ name: name.trim(), room: room.trim() });
        try { localStorage.setItem("voithos_name_asked", "1"); } catch {}
        setRole("patient");
        window.location.href = "/bedside/";
      } else {
        const n = name.trim().replace(/^nurse\s+/i, "");
        try { localStorage.setItem("voithos_me", `Nurse ${n}`); } catch {}
        setRole("nurse");
        window.location.href = "/dashboard/";
      }
    } catch {
      setErr("Couldn't reach Voithos. Check that the backend is running, then try again.");
      setBusy(false);
    }
  };

  return (
    <div className={l.root}>
      <Backdrop calm />
      <main className={l.wrap}>
        <a href="/" className={l.logo} aria-label="Voithos home"><Logo height={26} /></a>

        {!role ? (
          <section className={l.card}>
            <h1 className={l.h1}>Welcome</h1>
            <p className={l.sub}>Who&apos;s using this screen?</p>
            <div className={l.choices}>
              <button className={l.choice} onClick={() => setR("patient")}>
                <span className={l.choiceT}>I&apos;m a patient</span>
                <span className={l.choiceD}>Ask for help by voice or with one tap.</span>
              </button>
              <button className={l.choice} onClick={() => setR("nurse")}>
                <span className={l.choiceT}>I&apos;m a nurse or caregiver</span>
                <span className={l.choiceD}>See requests, alerts and patterns.</span>
              </button>
            </div>
          </section>
        ) : (
          <form className={l.card} onSubmit={submit}>
            <button type="button" className={l.back} onClick={() => { setR(null); setErr(""); }}>← Back</button>
            <h1 className={l.h1}>{role === "patient" ? "Hello" : "Staff sign in"}</h1>
            <p className={l.sub}>{role === "patient" ? "Tell us your name so your care team knows who they're helping." : "Your name is shown to patients when you're on the way."}</p>
            <label className={l.field}><span>Your name</span>
              {role === "nurse" ? (
                <span className={l.prefixed}><span className={l.prefix}>Nurse</span>
                  <input value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={40} aria-label="Your name" />
                </span>
              ) : (
                <input value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={40} />
              )}
            </label>
            {role === "patient" ? (
              <label className={l.field}><span>Room <em>(optional)</em></span>
                <input value={room} onChange={(e) => setRoom(e.target.value)} maxLength={40} placeholder="e.g. Room 12 or Home" />
              </label>
            ) : (
              <>
                <label className={l.field}><span>Staff ID</span>
                  <input value={staffId} onChange={(e) => setStaffId(e.target.value)} maxLength={20} placeholder="e.g. 10482" inputMode="numeric" />
                </label>
                <label className={l.field}><span>Password</span>
                  <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} maxLength={40} placeholder="Any password works in the demo" autoComplete="off" />
                </label>
              </>
            )}
            {err && <p className={l.err}>{err}</p>}
            <button className={l.go} type="submit" disabled={!name.trim() || busy}>{busy ? "One moment…" : "Continue"}</button>
            <p className={l.note}>Demo sign-in: nothing is checked, and your details stay on this device and the Voithos server.</p>
          </form>
        )}
      </main>
    </div>
  );
}
