"use client";
import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { Vault } from "./Extras";

const today = () => new Date().toLocaleDateString("en-CA");
const sel = { width: "100%", padding: 12, margin: "6px 0", borderRadius: 12, background: "rgba(0,0,0,.25)", color: "inherit", border: "1px solid var(--line)" };
function useRows(table, order = "created_at", asc = false) {
  const [rows, setRows] = useState([]);
  const load = () => supabase.from(table).select("*").order(order, { ascending: asc }).then(({ data }) => setRows(data || []));
  useEffect(() => { load(); }, []);
  return [rows, load];
}

/* ---------- Places (wishlist & visited) ---------- */
export function Places({ me }) {
  const [rows, load] = useRows("wish_places");
  const [f, setF] = useState({ name: "", category: "restaurant", notes: "" });
  async function add(e) {
    e.preventDefault();
    await supabase.from("wish_places").insert({ ...f, notes: f.notes || null, couple_id: me.couple_id });
    setF({ ...f, name: "", notes: "" }); load();
  }
  const list = (v) => rows.filter((r) => r.visited === v).map((r) => (
    <div className="card row" key={r.id}>
      <input type="checkbox" style={{ width: 20 }} checked={r.visited} onChange={async () => { await supabase.from("wish_places").update({ visited: !r.visited }).eq("id", r.id); load(); }} />
      <span style={{ flex: 1 }}>{r.name} <span className="muted">· {r.category}</span>{r.notes && <><br /><span className="muted">{r.notes}</span></>}</span>
      <button className="ghost" onClick={async () => { await supabase.from("wish_places").delete().eq("id", r.id); load(); }}>✕</button>
    </div>));
  return (
    <>
      <form className="card" onSubmit={add}>
        <h2>Places to go</h2>
        <input placeholder="Place name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
        <select style={sel} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{["restaurant", "cafe", "trip", "movie night", "activity", "other"].map((c) => <option key={c}>{c}</option>)}</select>
        <input placeholder="Notes (optional)" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /><button>Add</button>
      </form>
      <h2>Want to go</h2>{list(false)}<h2>Been there ♥</h2>{list(true)}
    </>
  );
}

/* ---------- Search ---------- */
export function Search() {
  const [q, setQ] = useState("");
  const [res, setRes] = useState(null);
  async function go(e) {
    e.preventDefault();
    const t = q.trim().replace(/[%,()*]/g, " ").trim(); if (!t) return;
    const p = `%${t}%`, run = (tb, filter, lab, f) => supabase.from(tb).select("*").or(filter).limit(8).then(({ data }) => ({ lab, items: (data || []).map(f) }));
    const all = await Promise.all([
      run("messages", `body.ilike.${p}`, "Chat", (x) => x.body),
      run("memories", `title.ilike.${p},note.ilike.${p}`, "Memories", (x) => x.title + (x.note ? " — " + x.note : "")),
      run("love_notes", `body.ilike.${p}`, "Love notes", (x) => x.body),
      run("events", `title.ilike.${p},place.ilike.${p},notes.ilike.${p}`, "Calendar", (x) => `${x.title} (${x.starts_on})`),
      run("bucket_items", `title.ilike.${p}`, "Bucket list", (x) => x.title),
      run("wish_places", `name.ilike.${p},notes.ilike.${p}`, "Places", (x) => x.name),
      run("songs", `title.ilike.${p},artist.ilike.${p}`, "Music", (x) => x.title),
    ]);
    setRes(all.filter((a) => a.items.length));
  }
  return (
    <>
      <form className="row" onSubmit={go}><input placeholder="Search everything…" value={q} onChange={(e) => setQ(e.target.value)} /><button>Search</button></form>
      {res && !res.length && <p className="muted">No matches.</p>}
      {res?.map((g) => <div className="card" key={g.lab}><h2>{g.lab}</h2>{g.items.map((x, i) => <p key={i}>{x}</p>)}</div>)}
    </>
  );
}

/* ---------- My Space (private journal) ---------- */
function Journal({ me }) {
  const [rows, load] = useRows("journal");
  const [f, setF] = useState({ mood: "😊", body: "" });
  async function add(e) { e.preventDefault(); await supabase.from("journal").insert({ user_id: me.id, ...f }); setF({ ...f, body: "" }); load(); }
  return (
    <>
      <form className="card" onSubmit={add}><h2>📔 Daily journal</h2><p className="muted">Your everyday private journal. Only you can read this.</p>
        <select style={sel} value={f.mood} onChange={(e) => setF({ ...f, mood: e.target.value })}>{["😍", "😊", "😌", "😴", "😢", "😡"].map((m) => <option key={m}>{m}</option>)}</select>
        <textarea placeholder="How was your day?" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} required /><button>Save entry</button></form>
      {rows.map((r) => <div className="card" key={r.id}><p className="muted">{r.mood} {new Date(r.created_at).toLocaleString()}</p><p style={{ whiteSpace: "pre-wrap" }}>{r.body}</p>
        <button className="ghost" onClick={async () => { await supabase.from("journal").delete().eq("id", r.id); load(); }}>Delete</button></div>)}
    </>
  );
}

/* My space = your private corner: the daily journal, plus a PIN-locked Vault folder for photos and secrets. */
export function MySpace({ me, start }) {
  const [t, setT] = useState(start === "vault" ? "vault" : "journal");
  return (
    <>
      <div className="seg">{[["journal", "📔 Journal"], ["vault", "🔒 Vault"]].map(([k, l]) => <button key={k} className={t === k ? "on" : ""} onClick={() => setT(k)}>{l}</button>)}</div>
      {t === "journal" ? <Journal me={me} /> : <Vault me={me} />}
    </>
  );
}

/* ---------- Study ---------- */
export function Study({ me, partner }) {
  const [rows, load] = useRows("study_sessions");
  const [subject, setSubject] = useState(""), [mins, setMins] = useState(25), [left, setLeft] = useState(null);
  const endRef = useRef(null), subj = useRef("");
  useEffect(() => {
    if (left === null) return;
    const t = setInterval(async () => {
      const s = Math.round((endRef.current - Date.now()) / 1000);
      if (s > 0) return setLeft(s);
      clearInterval(t); setLeft(null);
      await supabase.from("study_sessions").insert({ couple_id: me.couple_id, user_id: me.id, subject: subj.current, minutes: Number(mins) });
      load();
    }, 1000);
    return () => clearInterval(t);
  }, [left === null]);
  const start = (e) => { e.preventDefault(); subj.current = subject; endRef.current = Date.now() + mins * 60000; setLeft(mins * 60); };
  const dset = (id) => new Set(rows.filter((r) => r.user_id === id).map((r) => new Date(r.created_at).toLocaleDateString("en-CA")));
  const sstreak = (id) => { const s0 = dset(id); let n = 0, d = new Date(); if (!s0.has(d.toLocaleDateString("en-CA"))) d.setDate(d.getDate() - 1); while (s0.has(d.toLocaleDateString("en-CA"))) { n++; d.setDate(d.getDate() - 1); } return n; };
  const todayK = new Date().toLocaleDateString("en-CA"), bothToday = !!partner && dset(me.id).has(todayK) && dset(partner.id).has(todayK);
  const week = Date.now() - 7 * 864e5, sum = (id) => rows.filter((r) => r.user_id === id && new Date(r.created_at) > week).reduce((s, r) => s + r.minutes, 0);
  return (
    <>
      <form className="card" onSubmit={start}><h2>Study together</h2>
        {left === null ? <>
          <input placeholder="What are you studying?" value={subject} onChange={(e) => setSubject(e.target.value)} required />
          <input type="number" min="1" max="180" value={mins} onChange={(e) => setMins(e.target.value)} /><button>Start focus timer</button></> :
          <><h2>{String(Math.floor(left / 60)).padStart(2, "0")}:{String(left % 60).padStart(2, "0")}</h2><p className="muted">{subj.current}</p>
            <button type="button" className="ghost" onClick={() => setLeft(null)}>Cancel</button></>}
        <p className="muted">This week: you {sum(me.id)} min · {partner?.name || "partner"} {partner ? sum(partner.id) : 0} min</p></form>
      <div className="card"><p>🔥 Study streak — you {sstreak(me.id)}d · {partner?.name || "partner"} {partner ? sstreak(partner.id) : 0}d</p>
        <p>{bothToday ? <span className="pill">✅ You both studied today</span> : <span className="muted">Study together today to keep the streak going.</span>} {[sstreak(me.id), partner ? sstreak(partner.id) : 0].some((n) => n >= 7) && <span className="pill">🏅 7-day streak</span>}</p></div>
      {rows.slice(0, 20).map((r) => <div className="card" key={r.id}><p>{r.subject} · {r.minutes} min</p><p className="muted">{r.user_id === me.id ? "You" : partner?.name} · {new Date(r.created_at).toLocaleDateString()}</p></div>)}
    </>
  );
}

/* ---------- Fights (resolve together) ---------- */
export function Fights({ me }) {
  const [rows, load] = useRows("fights");
  const [f, setF] = useState({ topic: "", details: "" });
  async function add(e) { e.preventDefault(); await supabase.from("fights").insert({ couple_id: me.couple_id, created_by: me.id, topic: f.topic, details: f.details || null }); setF({ topic: "", details: "" }); load(); }
  async function resolve(r) { const note = window.prompt("How did you resolve it?"); if (note === null) return; await supabase.from("fights").update({ status: "resolved", resolution: note }).eq("id", r.id); load(); }
  return (
    <>
      <form className="card" onSubmit={add}><h2>Talk it out</h2><p className="muted">Write what’s bothering you, calmly. Resolve it together, then close it.</p>
        <input placeholder="What’s the issue?" value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })} required />
        <textarea placeholder="How do you feel? What would help?" value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} /><button>Add</button></form>
      {rows.map((r) => <div className="card" key={r.id}><p><b>{r.topic}</b> <span className="muted">· {r.status === "open" ? "🟠 open" : "🟢 resolved"} · {r.created_by === me.id ? "you" : "partner"}</span></p>
        {r.details && <p>{r.details}</p>}{r.resolution && <p className="muted">Resolution: {r.resolution}</p>}
        <div className="row">{r.status === "open" && <button onClick={() => resolve(r)}>Mark resolved</button>}{r.created_by === me.id && <button className="ghost" onClick={async () => { await supabase.from("fights").delete().eq("id", r.id); load(); }}>Delete</button>}</div></div>)}
    </>
  );
}

/* ---------- Surprises (hidden until reveal date) ---------- */
export function Surprises({ me }) {
  const [rows, load] = useRows("surprises", "reveal_on", true);
  const [f, setF] = useState({ title: "", message: "", reveal_on: today() });
  async function add(e) { e.preventDefault(); await supabase.from("surprises").insert({ couple_id: me.couple_id, created_by: me.id, ...f, message: f.message || null }); setF({ ...f, title: "", message: "" }); load(); }
  return (
    <>
      <form className="card" onSubmit={add}><h2>Surprises 🎁</h2><p className="muted">Your partner can’t see it until the reveal date — the database enforces that.</p>
        <input placeholder="Title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required />
        <textarea placeholder="Message / clue" value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} />
        <input type="date" value={f.reveal_on} onChange={(e) => setF({ ...f, reveal_on: e.target.value })} required /><button>Hide until then</button></form>
      {rows.map((r) => <div className="card" key={r.id}><p><b>{r.title}</b> <span className="muted">· reveals {r.reveal_on}{r.created_by === me.id ? (r.reveal_on > today() ? " (hidden from partner)" : " (revealed)") : ""}</span></p>
        {r.message && <p>{r.message}</p>}{r.created_by === me.id && <button className="ghost" onClick={async () => { await supabase.from("surprises").delete().eq("id", r.id); load(); }}>Delete</button>}</div>)}
    </>
  );
}

/* ---------- Daily routine (shared habits) ---------- */
export function Routine({ me, partner }) {
  const [habits, loadH] = useRows("routines", "created_at", true);
  const [checks, setChecks] = useState([]);
  const [title, setTitle] = useState("");
  const loadC = () => supabase.from("routine_checks").select("*").gte("day", new Date(Date.now() - 60 * 864e5).toLocaleDateString("en-CA")).then(({ data }) => setChecks(data || []));
  useEffect(() => { loadC(); }, []);
  const has = (id, uid, day) => checks.some((c) => c.routine_id === id && c.user_id === uid && c.day === day);
  const streak = (id, uid) => { let n = 0, d = new Date(); if (!has(id, uid, d.toLocaleDateString("en-CA"))) d.setDate(d.getDate() - 1); while (has(id, uid, d.toLocaleDateString("en-CA"))) { n++; d.setDate(d.getDate() - 1); } return n; };
  async function toggle(h) {
    const day = today();
    if (has(h.id, me.id, day)) await supabase.from("routine_checks").delete().match({ routine_id: h.id, user_id: me.id, day });
    else await supabase.from("routine_checks").insert({ routine_id: h.id, user_id: me.id, couple_id: me.couple_id, day });
    loadC();
  }
  async function add(e) { e.preventDefault(); await supabase.from("routines").insert({ couple_id: me.couple_id, created_by: me.id, title }); setTitle(""); loadH(); }
  return (
    <>
      <form className="row" onSubmit={add}><input placeholder="New daily habit (e.g. Drink water)" value={title} onChange={(e) => setTitle(e.target.value)} required /><button>Add</button></form>
      {habits.length > 0 && partner && habits.every((h) => has(h.id, me.id, today()) && has(h.id, partner.id, today())) && <div className="card" style={{ textAlign: "center" }}>🎉 You both completed every habit today!</div>}
      {habits.map((h) => <div className="card row" key={h.id}>
        <button className={has(h.id, me.id, today()) ? "" : "ghost"} onClick={() => toggle(h)}>{has(h.id, me.id, today()) ? "✓" : "○"}</button>
        <span style={{ flex: 1 }}>{h.title}<br /><span className="muted">🔥 You {streak(h.id, me.id)}d · {partner?.name || "Partner"} {partner ? streak(h.id, partner.id) : 0}d {partner && has(h.id, partner.id, today()) ? "· done today" : ""}</span><br />
          {partner && has(h.id, me.id, today()) && has(h.id, partner.id, today()) && <span className="pill">✅ Both done today</span>}{" "}
          {(() => { const t = Math.min(streak(h.id, me.id), partner ? streak(h.id, partner.id) : 0); return t >= 3 && <span className="pill">🏅 {t}-day streak together</span>; })()}</span>
        {h.created_by === me.id && <button className="ghost" onClick={async () => { await supabase.from("routines").delete().eq("id", h.id); loadH(); loadC(); }}>✕</button>}</div>)}
    </>
  );
}
