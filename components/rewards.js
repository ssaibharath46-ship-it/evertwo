import { supabase } from "../lib/supabase";
import { getPref, setPref } from "./SettingsHub";

/* Couple XP is earned from the loops you already do together:
   Daily Q (answers, days you both answer, best streak), Study minutes, Routine habits and Love notes.
   A few small extras (memories, photos, plans, songs, chat) count too, but they are not the main engine. */
export const RULES = {
  daily: { answer: 4, bothDay: 6, streakDay: 5 },
  study: { per5min: 1, bothDay: 10 },
  routine: { check: 2, bothDay: 5 },
  notes: { each: 5 },
  extras: { memory: 10, photo: 5, plan: 4, song: 2, per10msgs: 1 },
};
const ONE = 864e5;
const dkey = (d) => new Date(d).toLocaleDateString("en-CA");

async function fetchAll(table, cols, order) {
  const out = [];
  for (let from = 0; from < 10000; from += 1000) {
    let q = supabase.from(table).select(cols);
    for (const o of order) q = q.order(o);
    const { data, error } = await q.range(from, from + 999);
    if (error || !data) break;
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}
const count = (t) => supabase.from(t).select("id", { count: "exact", head: true }).then((r) => r.count || 0);
const byDay = (rows, dayOf) => { const m = {}; rows.forEach((r) => (m[dayOf(r)] ||= new Set()).add(r.user_id)); return m; };
const bothDays = (m) => new Set(Object.keys(m).filter((d) => m[d].size >= 2));
function streaks(days) {
  let best = 0, run = 0, prev = null;
  for (const d of [...days].sort()) { const t = new Date(d + "T00:00:00").getTime(); run = prev !== null && Math.round((t - prev) / ONE) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = t; }
  let cur = 0; const c = new Date(); c.setHours(0, 0, 0, 0);
  if (!days.has(dkey(c))) c.setDate(c.getDate() - 1);
  while (days.has(dkey(c))) { cur++; c.setDate(c.getDate() - 1); }
  return { best, cur };
}
export const levelFromXp = (xp) => { const lvl = Math.floor(Math.sqrt(xp / 40)) + 1; return { lvl, cur: 40 * (lvl - 1) ** 2, nxt: 40 * lvl ** 2 }; };

export async function computeProgress() {
  const [answers, study, checks, notes, memories, photos, events, songs, msgs] = await Promise.all([
    fetchAll("answers", "user_id,qdate", ["qdate", "user_id"]),
    fetchAll("study_sessions", "user_id,minutes,created_at", ["created_at", "id"]),
    fetchAll("routine_checks", "user_id,day", ["day", "user_id", "routine_id"]),
    count("love_notes"), count("memories"), count("photos"), count("events"), count("songs"), count("messages"),
  ]);
  const R = RULES;
  const dBoth = bothDays(byDay(answers, (r) => r.qdate)), ds = streaks(dBoth);
  const dailyXp = answers.length * R.daily.answer + dBoth.size * R.daily.bothDay + ds.best * R.daily.streakDay;
  const mins = study.reduce((s, r) => s + (r.minutes || 0), 0), sBoth = bothDays(byDay(study, (r) => dkey(r.created_at)));
  const studyXp = Math.floor(mins / 5) * R.study.per5min + sBoth.size * R.study.bothDay;
  const rBoth = bothDays(byDay(checks, (r) => r.day));
  const routineXp = checks.length * R.routine.check + rBoth.size * R.routine.bothDay;
  const notesXp = notes * R.notes.each;
  const ex = R.extras, extraXp = memories * ex.memory + photos * ex.photo + events * ex.plan + songs * ex.song + Math.floor(msgs / 10) * ex.per10msgs;
  const xp = dailyXp + studyXp + routineXp + notesXp + extraXp;
  return {
    xp, ...levelFromXp(xp),
    loops: [
      { key: "daily", tab: "daily", emoji: "❓", label: "Daily Q", xp: dailyXp, cta: "Answer today’s question", lines: [`🔥 ${ds.cur}-day streak · best ${ds.best}`, `${dBoth.size} days you both answered`], rule: `+${R.daily.answer} per answer · +${R.daily.bothDay} per day you both answer · +${R.daily.streakDay} per day of your best streak` },
      { key: "study", tab: "study", emoji: "📚", label: "Study together", xp: studyXp, cta: "Start a focus session", lines: [`${mins} minutes studied`, `${sBoth.size} days you both studied`], rule: `+${R.study.per5min} per 5 minutes · +${R.study.bothDay} per day you both study` },
      { key: "routine", tab: "routine", emoji: "✅", label: "Routine habits", xp: routineXp, cta: "Check in today", lines: [`${checks.length} check-ins`, `${rBoth.size} days you both checked in`], rule: `+${R.routine.check} per check-in · +${R.routine.bothDay} per day you both check in` },
      { key: "notes", tab: "notes", emoji: "💌", label: "Love notes", xp: notesXp, cta: "Write a love note", lines: [`${notes} notes sent`], rule: `+${R.notes.each} per note` },
    ],
    extras: { xp: extraXp, line: `${memories} memories · ${photos} photos · ${events} plans · ${songs} songs · ${msgs} messages` },
  };
}

/* ---------- rewards ---------- */
export const TITLES = [[1, "Newly in love"], [2, "Sweethearts"], [3, "Partners in crime"], [4, "Soulmates"], [5, "Power couple"], [6, "Ride or die"], [7, "Forever duo"], [8, "Written in the stars"], [10, "Legends"]];
const RING_BG = {
  rose: "linear-gradient(135deg,#fda4af,#f43f5e)",
  gold: "conic-gradient(from 0deg,#fde68a,#f59e0b,#fff7d6,#f59e0b,#fde68a)",
  aurora: "conic-gradient(from 0deg,#22d3ee,#a78bfa,#f472b6,#34d399,#22d3ee)",
  diamond: "conic-gradient(from 0deg,#ffffff,#93c5fd,#e0f2fe,#c4b5fd,#ffffff)",
};
export const RINGS = [["none", "Plain", 1], ["rose", "Rose", 2], ["gold", "Gold", 4], ["aurora", "Aurora", 6], ["diamond", "Diamond", 9]];
export const ACCENT_REWARDS = [[3, "Sunset", "#F97316", "#9A3412"], [5, "Gold", "#EAB308", "#854D0E"], [7, "Aurora", "#22D3EE", "#7C3AED"], [10, "Midnight rose", "#F43F5E", "#4C1D95"]];
const BLUE = "linear-gradient(135deg,#3b82f6,#6d28d9)", ACC = "linear-gradient(135deg,var(--accent),var(--accent2))";
export const ringStyle = (id, partner) => RING_BG[id] ? { border: "4px solid transparent", background: `${partner ? BLUE : ACC} padding-box, ${RING_BG[id]} border-box` } : undefined;

export const unlockedTitle = (lvl) => TITLES.filter(([l]) => l <= lvl).pop();
export function currentTitle(lvl) { const want = getPref("ctitle", null), t = TITLES.find(([l]) => l === want); return t && t[0] <= lvl ? t : unlockedTitle(lvl); }
export function activeRing(lvl) { const id = getPref("ring", "none"), r = RINGS.find((x) => x[0] === id); return r && r[2] <= lvl ? id : "none"; }

/* The level is cached on the device so Home can show it without recomputing everything. */
export const cachedLevel = () => getPref("lvl", null);
export const saveLevelCache = (p) => setPref("lvl", { lvl: p.lvl, xp: p.xp, at: Date.now() });
export async function refreshLevel(maxAgeMs = 6 * 36e5) {
  const c = cachedLevel(); if (c && Date.now() - c.at < maxAgeMs) return c;
  try { const p = await computeProgress(); saveLevelCache(p); return { lvl: p.lvl, xp: p.xp, at: Date.now() }; } catch { return c; }
}
