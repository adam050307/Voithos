/* ══════════════════════════════════════════════════════════════════
   VOITHOS — triage vocabulary + the rules fallback.
   Runs on both server and client. The server prefers Claude (see
   app/lib/claude.js); these rules are what it falls back to when no
   API key is set or the call fails, so the demo never stalls.
   ══════════════════════════════════════════════════════════════════ */

export const URGENCY = {
  now:   { id: "now",   label: "Now",   rank: 0, color: "#ff8a5b" },
  soon:  { id: "soon",  label: "Soon",  rank: 1, color: "#e8c07a" },
  queue: { id: "queue", label: "Queue", rank: 2, color: "rgba(240,236,228,.62)" },
};

export const CATEGORIES = [
  "pain", "fall", "breathing", "chest", "emergency", "toileting", "nausea",
  "medication", "reposition", "hydration", "food", "temperature", "comfort",
  "message", "home", "other",
];

const WORD_NUM = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

export function painScore(text) {
  const t = text.toLowerCase();
  const m = t.match(/\b(10|[0-9])\s*(?:\/\s*10|out of (?:10|ten))?\b/) ||
            t.match(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten)\b/);
  if (!m) return null;
  const n = WORD_NUM[m[1]] ?? Number(m[1]);
  return n >= 0 && n <= 10 ? n : null;
}

const PARTS = ["back", "head", "neck", "leg", "arm", "stomach", "chest", "hip", "shoulder", "knee", "foot", "hand", "throat", "side"];
function part(t) { return PARTS.find((p) => new RegExp(`\\b${p}s?\\b`, "i").test(t)) || null; }

const RELATIONS = /\b(daughter|son|wife|husband|mom|mum|mother|dad|father|sister|brother|partner|family|friend|neighbou?r)\b/i;

/* Each rule: test → result. First match wins; most serious first. */
const RULES = [
  /* a bare "help" from someone who can't move is always urgent */
  [/^\s*(help|help me|help please|please help|nurse|someone|anyone)[\s!.,]*$/i,
    () => ({ category: "emergency", label: "Call for help", urgency: "now", reason: "A bare call for help: go now." })],
  [/\b(i fell|i'?ve fallen|fallen|on the floor|slipped|can'?t get up)\b/i,
    () => ({ category: "fall", label: "Fall", urgency: "now", reason: "Possible fall: needs someone in the room." })],
  [/\b(can'?t|cannot|hard to|trouble|struggling to) (breathe|breath)|short(ness)? of breath|choking/i,
    () => ({ category: "breathing", label: "Breathing difficulty", urgency: "now", reason: "Breathing trouble is always urgent." })],
  [/\bchest (pain|hurts?|tight|pressure)|heart (racing|pounding)/i,
    () => ({ category: "chest", label: "Chest pain", urgency: "now", reason: "Chest symptoms are always urgent." })],
  [/\b(emergency|bleeding|blood|faint|passing out|dizzy|can'?t feel)\b/i,
    () => ({ category: "emergency", label: "Emergency", urgency: "now", reason: "Distress words: alert right away." })],
  [/\b(pain|hurts?|hurting|ache|aching|sore|killing me|agony|throbbing)|\b(back|neck|leg|hip|head|stomach|knee|shoulder)s? (is|are|feels?) (really |so |very )?(bad|terrible|awful|worse)/i,
    (t) => {
      const score = painScore(t); const p = part(t);
      return {
        category: "pain", painScore: score,
        label: `${p ? p[0].toUpperCase() + p.slice(1) + " pain" : "Pain"}${score != null ? ` · ${score}/10` : ""}`,
        urgency: score != null && score < 4 ? "soon" : "now",
        reason: score != null ? `Pain reported at ${score}/10.` : "Pain with no score: treat as urgent until checked.",
      };
    }],
  [/\b(call|phone|ring|text|message|tell) (my )?/i,
    (t) => {
      const who = (t.match(RELATIONS) || [])[1];
      if (!who) return null;
      return { category: "message", label: `Message ${who}`, urgency: "queue",
        action: { type: "message", target: who, command: "Please call me when you can." },
        reason: "Contact request: sent as a message, no caregiver needed." };
    }],
  [/\b(lights?|lamp|tv|television|blinds|curtains?|fan|heat(ing|er)?|thermostat)\b.*\b(on|off|up|down|open|close)\b|\b(turn|switch) (on|off)/i,
    (t) => {
      const device = (t.match(/\b(lights?|lamp|tv|television|blinds|curtains?|fan|thermostat|heater)\b/i) || ["", "lights"])[1].toLowerCase().replace(/s$/, "");
      const state = /\b(off|down|close)\b/i.test(t) ? "off" : "on";
      const NAMES = { light: "Lights", tv: "TV", television: "TV", blind: "Blinds", curtain: "Curtains" };
      const name = NAMES[device] || device[0].toUpperCase() + device.slice(1);
      return { category: "home", label: `${name} ${state}`, urgency: "queue",
        action: { type: "home", target: device, command: state },
        reason: "Smart-home command: done automatically." };
    }],
  [/\b(bathroom|toilet|restroom|pee|bedpan|commode|wet the bed|soiled)\b/i,
    () => ({ category: "toileting", label: "Bathroom", urgency: "soon", reason: "Toileting can't wait for the next round." })],
  [/\b(nause|sick to my stomach|throw up|vomit|going to be sick|feel sick)/i,
    () => ({ category: "nausea", label: "Nausea", urgency: "soon", reason: "Nausea: check soon." })],
  [/\b(medication|medicine|meds|pill|painkiller|dose)\b/i,
    () => ({ category: "medication", label: "Medication", urgency: "soon", reason: "Medication request: nurse to review." })],
  [/\b(turn me|roll me|move me|turn over|roll over|sit (me )?up|reposition|slid(e|ing) down|uncomfortable)\b/i,
    () => ({ category: "reposition", label: "Reposition", urgency: "soon", reason: "Repositioning helps prevent pressure sores." })],
  [/\b(water|thirsty|drink|ice chips|juice)\b/i,
    () => ({ category: "hydration", label: "Water", urgency: "queue", reason: "Comfort request: queued for the next round." })],
  [/\b(hungry|food|eat|snack|meal)\b/i,
    () => ({ category: "food", label: "Food", urgency: "queue", reason: "Comfort request: queued." })],
  [/\b(cold|freezing|blanket|hot|too warm|sweating)\b/i,
    () => ({ category: "temperature", label: "Temperature", urgency: "queue", reason: "Comfort request: queued." })],
  [/\b(pillow|sheets|bed (up|down)|raise the bed|lower the bed)\b/i,
    () => ({ category: "comfort", label: "Bed / pillow", urgency: "queue", reason: "Comfort request: queued." })],
];

export function triageRules(text) {
  const t = (text || "").trim();
  for (const [re, fn] of RULES) {
    if (re.test(t)) {
      const r = fn(t);
      if (r) return normalize(r, "rules");
    }
  }
  return normalize({ category: "other", label: "Request", urgency: "soon",
    reason: "Not understood: a person should check." }, "rules");
}

/* One shape, whoever produced it. */
export function normalize(r, engine) {
  const urgency = URGENCY[r.urgency] ? r.urgency : "soon";
  const action = r.action && ["alert", "message", "home"].includes(r.action.type)
    ? { type: r.action.type, target: r.action.target || null, command: r.action.command || null }
    : { type: "alert", target: null, command: null };
  return {
    category: CATEGORIES.includes(r.category) ? r.category : "other",
    label: String(r.label || "Request").slice(0, 60),
    painScore: Number.isFinite(r.painScore) ? Math.max(0, Math.min(10, Math.round(r.painScore))) : null,
    urgency,
    action,
    reason: String(r.reason || "").slice(0, 160),
    engine,
  };
}

export function timeAgo(ts, now = Date.now()) {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 10) return "now";
  if (s < 60) return `${s}s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h` : `${Math.round(h / 24)}d`;
}

export function clock(ts) {
  return new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/* What the bedside says back, out loud. */
export function spokenReply(item) {
  const a = item.action || {};
  if (a.type === "home") return `Okay. ${item.label}.`;
  if (a.type === "message") return `I've messaged your ${a.target}.`;
  if (item.urgency === "now") return item.category === "pain"
    ? "I've told your nurse you're in pain. Someone is coming now."
    : "I've sent an urgent alert. Someone is coming now.";
  if (item.urgency === "soon") return "I've let your nurse know. They'll be with you soon.";
  return "Got it. I've added that to your nurse's list.";
}
