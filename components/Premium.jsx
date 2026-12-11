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
const STATS = [["messages", "💬", "Messages"], ["memories", "📖", "Memories"], ["love_notes", "💌", "Love notes"], ["photos", "📷", "Photos"], ["reels", "🎬", "Reels"], ["answers", "❓", "Daily answers"], ["events", "📅", "Plans"], ["songs", "🎵", "Songs"], ["bucket_items", "🌟", "Bucket goals"], ["places", "📍", "Places pinned"]];
const BADGES = [["messages", 100, "Chatterbox"], ["messages", 1000, "Soulmate talk"], ["memories", 10, "Memory keeper"], ["love_notes", 10, "Romantic"], ["photos", 25, "Photographers"], ["answers", 30, "Know-it-all couple"], ["songs", 20, "Playlist pros"]];
export function Journey({ me, partner }) {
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
      <Wrapped me={me} partner={partner} />
      <div className="tiles">{STATS.map(([t, i, l]) => <div className="card tile" key={t}><div style={{ fontSize: 26 }}>{i}</div><b>{c[t]}</b><div className="muted">{l}</div></div>)}</div>
      <h3>Milestones</h3>
      <div className="card">{ms.length ? ms.map(([i, l, d]) => <p key={l} className="row" style={{ justifyContent: "space-between" }}><span>{i} {l}</span><b>{d}</b></p>) : <p className="muted">Set your anniversary in Settings to see your milestones.</p>}</div>
      <h3>Badges</h3>
      <div className="grid">{BADGES.map(([t, n, l]) => { const got = c[t] >= n; return <div key={l} className="card tile" style={{ opacity: got ? 1 : 0.4 }}><div style={{ fontSize: 26 }}>{got ? "🏅" : "🔒"}</div><b style={{ fontSize: 13 }}>{l}</b><div className="muted" style={{ fontSize: 11 }}>{n} {t.replace("_", " ")}</div></div>; })}</div>
    </>
  );
}

/* ---------- Monthly "Wrapped" recap with a shareable image ---------- */
export function Wrapped({ me, partner }) {
  const now = new Date();
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() }), [d, setD] = useState(null);
  const name = partner?.name || "Partner";
  const from = new Date(ym.y, ym.m, 1), to = new Date(ym.y, ym.m + 1, 1), label = from.toLocaleDateString([], { month: "long", year: "numeric" });
  const iso = (x) => x.toISOString(), dk = (x) => x.toLocaleDateString("en-CA");
  useEffect(() => {
    setD(null);
    const rng = (q) => q.gte("created_at", iso(from)).lt("created_at", iso(to));
    const cnt = (t) => rng(supabase.from(t).select("id", { count: "exact", head: true })).then((r) => r.count || 0);
    Promise.all([
      cnt("messages"), cnt("memories"), cnt("photos"), cnt("love_notes"), cnt("reels"), cnt("places"),
      rng(supabase.from("signals").select("kind,sender_id").in("kind", ["hug", "touch", "miss"])).limit(5000),
      rng(supabase.from("study_sessions").select("user_id,minutes")).limit(5000),
      supabase.from("answers").select("qdate,user_id").gte("qdate", dk(from)).lt("qdate", dk(to)),
      supabase.from("expenses").select("paid_by,amount,category").gte("spent_on", dk(from)).lt("spent_on", dk(to)),
    ]).then(([messages, memories, photos, notes, reels, places, sig, study, ans, exp]) => {
      const sg = sig.data || [], by = (k) => sg.filter((x) => x.kind === k).length;
      const mins = (id) => (study.data || []).filter((x) => x.user_id === id).reduce((a, x) => a + x.minutes, 0);
      const days = {}; (ans.data || []).forEach((r) => (days[r.qdate] ||= new Set()).add(r.user_id));
      const both = Object.keys(days).filter((k) => days[k].size >= 2).sort(); let best = 0, run = 0, prev = null;
      both.forEach((k) => { const t = new Date(k + "T00:00:00"); run = prev && t - prev === 864e5 ? run + 1 : 1; best = Math.max(best, run); prev = t; });
      const spend = (exp.data || []).filter((x) => !String(x.category).startsWith("settle")), tot = spend.reduce((a, x) => a + Number(x.amount), 0), mine = spend.filter((x) => x.paid_by === me.id).reduce((a, x) => a + Number(x.amount), 0);
      setD({ messages, memories, photos, notes, reels, places, hugs: by("hug"), touches: by("touch"), miss: by("miss"), studyMe: mins(me.id), studyThem: partner ? mins(partner.id) : 0, dailyDays: both.length, dailyBest: best, spend: tot, mine });
    });
  }, [ym.y, ym.m]);
  const lines = d && [["🤗", "Hugs, touches & miss-yous", `${d.hugs} · ${d.touches} · ${d.miss}`], ["💬", "Messages", d.messages], ["📖", "Memories added", d.memories], ["📷", "Photos shared", d.photos], ["💌", "Love notes", d.notes], ["🎬", "Reels posted", d.reels], ["📍", "Places pinned", d.places], ["📚", "Study minutes", `${d.studyMe} + ${d.studyThem}`], ["❓", "Daily Q days together", `${d.dailyDays} (best streak ${d.dailyBest})`], ["💰", "Spent together", `${d.spend.toFixed(2)} (you ${d.mine.toFixed(2)})`]];
  const shift = (n) => setYm((v) => { const x = new Date(v.y, v.m + n, 1); return { y: x.getFullYear(), m: x.getMonth() }; });
  async function saveImage() {
    const c = document.createElement("canvas"); c.width = 1080; c.height = 1400; const g = c.getContext("2d");
    const bg = g.createLinearGradient(0, 0, 0, 1400); bg.addColorStop(0, "#c21a8b"); bg.addColorStop(1, "#2a0720"); g.fillStyle = bg; g.fillRect(0, 0, 1080, 1400);
    g.fillStyle = "#fff"; g.textAlign = "center"; g.font = "bold 40px sans-serif"; g.fillText("EVERTWO WRAPPED", 540, 120);
    g.font = "bold 84px serif"; g.fillText(label, 540, 230); g.font = "38px sans-serif"; g.globalAlpha = 0.85; g.fillText(`${me.name} ♥ ${name}`, 540, 295); g.globalAlpha = 1;
    lines.forEach(([e, l, v], i) => { const y = 410 + i * 92; g.fillStyle = "rgba(255,255,255,.12)"; g.beginPath(); g.roundRect(80, y - 56, 920, 76, 22); g.fill(); g.fillStyle = "#fff"; g.textAlign = "left"; g.font = "32px sans-serif"; g.fillText(`${e}  ${l}`, 105, y - 8); g.textAlign = "right"; g.font = "bold 34px sans-serif"; g.fillText(String(v), 975, y - 8); });
    g.textAlign = "center"; g.font = "30px sans-serif"; g.globalAlpha = 0.7; g.fillText("made with Evertwo", 540, 1340);
    const blob = await new Promise((r) => c.toBlob(r, "image/png")), file = new File([blob], `evertwo-wrapped-${ym.y}-${ym.m + 1}.png`, { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) { try { return await navigator.share({ files: [file], title: "Our month on Evertwo" }); } catch {} }
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
  }
  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between" }}><button className="ghost" onClick={() => shift(-1)}>‹</button><h2 style={{ margin: 0 }}>Wrapped · {label}</h2><button className="ghost" onClick={() => shift(1)} disabled={ym.y === now.getFullYear() && ym.m >= now.getMonth()}>›</button></div>
      {!d ? <p className="muted">Counting your month…</p> : <>
        {lines.map(([e, l, v]) => <p key={l} className="row" style={{ justifyContent: "space-between" }}><span>{e} {l}</span><b>{v}</b></p>)}
        <button style={{ width: "100%", marginTop: 8 }} onClick={saveImage}>📤 Share / save as image</button></>}
    </div>
  );
}
