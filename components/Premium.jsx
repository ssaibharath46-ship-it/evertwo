"use client";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

const daysTo = (iso) => Math.ceil((new Date(iso) - new Date()) / 864e5);

/* ---------- Future Letters: sealed until a chosen date ---------- */
export function FutureLetters({ me, partner }) {
  const [rows, setRows] = useState([]), [f, setF] = useState({ title: "", body: "", date: "" }), [err, setErr] = useState("");
  const load = () => supabase.from("future_letters").select("*").order("unlock_at").then(({ data }) => setRows(data || []));
  useEffect(() => { load(); }, []);
  async function add(e) {
    e.preventDefault(); setErr("");
    const at = new Date(f.date + "T08:00:00");
    if (!(at > new Date())) return setErr("Pick a date in the future.");
    const { error } = await supabase.from("future_letters").insert({ couple_id: me.couple_id, author_id: me.id, title: f.title, body: f.body, unlock_at: at.toISOString() });
    if (error) return setErr(error.message);
    setF({ title: "", body: "", date: "" }); load();
  }
  const open = rows.filter((r) => new Date(r.unlock_at) <= new Date()), sealed = rows.filter((r) => new Date(r.unlock_at) > new Date());
  const who = (r) => (r.author_id === me.id ? "You" : partner?.name || "Your partner");
  return (
    <>
      <form className="card" onSubmit={add}>
        <h2>Write a future letter ✉️</h2><p className="muted">It stays sealed — even from {partner?.name || "your partner"} — until the date you pick. The database enforces that.</p>
        <input placeholder="Title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required />
        <textarea placeholder="Dear…" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} required />
        <input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required />
        {err && <p className="err">{err}</p>}<button>Seal it 🔒</button>
      </form>
      {sealed.length > 0 && <h3>Sealed</h3>}
      {sealed.map((r) => (
        <div className="card row" key={r.id}><span style={{ fontSize: 28 }}>🔒</span>
          <span style={{ flex: 1 }}><b>{r.title}</b><br /><span className="muted">from {who(r)} · opens {new Date(r.unlock_at).toLocaleDateString()} (in {daysTo(r.unlock_at)} days)</span></span>
          <button className="ghost" onClick={async () => { if (window.confirm("Delete this sealed letter?")) { await supabase.from("future_letters").delete().eq("id", r.id); load(); } }}>🗑</button></div>))}
      {open.length > 0 && <h3>Opened</h3>}
      {open.map((r) => (
        <div className="card" key={r.id}><p><b>💌 {r.title}</b></p><p className="muted">from {who(r)} · written {new Date(r.created_at).toLocaleDateString()}</p><p style={{ whiteSpace: "pre-wrap" }}>{r.body}</p></div>))}
      {!rows.length && <p className="muted">No letters yet. Write one for a birthday, an anniversary — or a random Tuesday.</p>}
    </>
  );
}

/* ---------- Our Journey: shared statistics and milestones ---------- */
const STATS = [["messages", "💬", "Messages"], ["memories", "📖", "Memories"], ["love_notes", "💌", "Love notes"], ["photos", "📷", "Photos"], ["reels", "🎬", "Reels"], ["answers", "❓", "Daily answers"], ["events", "📅", "Plans"], ["songs", "🎵", "Songs"], ["bucket_items", "🌟", "Bucket goals"]];
const BADGES = [["messages", 100, "Chatterbox"], ["messages", 1000, "Soulmate talk"], ["memories", 10, "Memory keeper"], ["love_notes", 10, "Romantic"], ["photos", 25, "Photographers"], ["answers", 30, "Know-it-all couple"], ["songs", 20, "Playlist pros"]];
export function Journey({ me }) {
  const [c, setC] = useState(null), [first, setFirst] = useState({}), [ann, setAnn] = useState(null);
  useEffect(() => {
    Promise.all(STATS.map(([t]) => supabase.from(t).select("id", { count: "exact", head: true }).then((r) => [t, r.count || 0]))).then((a) => setC(Object.fromEntries(a)));
    supabase.from("couples").select("anniversary,created_at").eq("id", me.couple_id).single().then(({ data }) => setAnn(data));
    Promise.all(["messages", "memories"].map((t) => supabase.from(t).select("created_at").order("created_at").limit(1).then(({ data }) => [t, data?.[0]?.created_at]))).then((a) => setFirst(Object.fromEntries(a)));
  }, []);
  if (!c) return <p className="muted">Loading your journey…</p>;
  const since = ann?.anniversary || ann?.created_at, days = since ? Math.max(0, Math.floor((Date.now() - new Date(since)) / 864e5)) : null;
  const fd = (d) => (d ? new Date(d).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" }) : "—");
  const ms = [ann?.anniversary && ["💕", "Day one", fd(ann.anniversary)], first.messages && ["💬", "First message", fd(first.messages)], first.memories && ["📖", "First memory", fd(first.memories)], ann?.created_at && ["✨", "Joined Evertwo", fd(ann.created_at)]].filter(Boolean);
  return (
    <>
      <div className="card hero"><p className="muted">Our journey so far</p><h1 className="display">{days !== null ? <>{days} <em>days</em></> : "Just beginning"}</h1><p className="muted">{ann?.anniversary ? "together" : "since you joined Evertwo"}</p></div>
      <div className="tiles">{STATS.map(([t, i, l]) => <div className="card tile" key={t}><div style={{ fontSize: 26 }}>{i}</div><b>{c[t]}</b><div className="muted">{l}</div></div>)}</div>
      <h3>Milestones</h3>
      <div className="card">{ms.length ? ms.map(([i, l, d]) => <p key={l} className="row" style={{ justifyContent: "space-between" }}><span>{i} {l}</span><b>{d}</b></p>) : <p className="muted">Set your anniversary in Settings to see your milestones.</p>}</div>
      <h3>Badges</h3>
      <div className="grid">{BADGES.map(([t, n, l]) => { const got = c[t] >= n; return <div key={l} className="card tile" style={{ opacity: got ? 1 : 0.4 }}><div style={{ fontSize: 26 }}>{got ? "🏅" : "🔒"}</div><b style={{ fontSize: 13 }}>{l}</b><div className="muted" style={{ fontSize: 11 }}>{n} {t.replace("_", " ")}</div></div>; })}</div>
    </>
  );
}
