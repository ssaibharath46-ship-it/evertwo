"use client";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { getPref, setPref } from "./SettingsHub";

const safeUrl = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; } };

/* ---------- Decision spinner ---------- */
const MODES = [["eat", "🍽", "What to eat"], ["watch", "🎬", "What to watch"], ["do", "🎈", "What to do"], ["any", "✨", "Anything"]];
const KEYWORDS = { eat: /restaurant|food|eat|cafe|dinner|lunch/i, watch: /movie|watch|show|series|film/i, do: /do|trip|activity|date|plan/i, any: /./ };
const PLACE_CATS = { eat: ["restaurant", "cafe"], watch: ["movie night"], do: ["activity", "trip", "other"], any: null };
const polar = (deg, r) => { const t = (deg * Math.PI) / 180; return [130 + r * Math.sin(t), 130 - r * Math.cos(t)]; };

function Wheel({ items, angle, spinning }) {
  const n = items.length, s = 360 / n;
  return (
    <div style={{ position: "relative", width: 280, margin: "0 auto" }}>
      <div style={{ position: "absolute", left: "50%", top: -6, transform: "translateX(-50%)", zIndex: 2, fontSize: 28, filter: "drop-shadow(0 2px 4px #0008)" }}>▼</div>
      <svg viewBox="0 0 260 260" width="280" height="280">
        <g style={{ transform: `rotate(${angle}deg)`, transformOrigin: "130px 130px", transition: spinning ? "transform 4s cubic-bezier(.12,.7,.15,1)" : "none" }}>
          {items.map((it, i) => {
            const [x1, y1] = polar(i * s, 124), [x2, y2] = polar((i + 1) * s, 124), [tx, ty] = polar(i * s + s / 2, 80);
            return (<g key={i}><path d={`M130 130 L${x1} ${y1} A124 124 0 ${s > 180 ? 1 : 0} 1 ${x2} ${y2} Z`} fill={`hsl(${(i * 360) / n + 320} 70% ${i % 2 ? 42 : 50}%)`} stroke="#fff3" />
              <text x={tx} y={ty} fill="#fff" fontSize="11" fontWeight="600" textAnchor="middle" dominantBaseline="middle" transform={`rotate(${i * s + s / 2 - 90} ${tx} ${ty})`}>{it.length > 13 ? it.slice(0, 12) + "…" : it}</text></g>);
          })}
          <circle cx="130" cy="130" r="14" fill="#fff" />
        </g>
      </svg>
    </div>
  );
}

export function Decide({ me, partner, go }) {
  const [mode, setMode] = useState("eat"), [src, setSrc] = useState({ places: true, bucket: true, lists: true, own: false, ai: false });
  const [own, setOwn] = useState(""), [items, setItems] = useState([]), [angle, setAngle] = useState(0), [spinning, setSpinning] = useState(false), [win, setWin] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const label = MODES.find((m) => m[0] === mode)[2].replace("What to ", "");
  async function askAI() {
    const { data } = await supabase.auth.getSession();
    const res = await fetch("/api/twin-ai", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + data.session.access_token },
      body: JSON.stringify({ messages: [{ role: "user", content: `Suggest exactly 8 different ${mode === "any" ? "date ideas" : label + " ideas"} for a couple. Reply with ONLY a comma-separated list, each idea at most 4 words, no numbering.` }], tone: getPref("aitone", "romantic"), length: "short" }) });
    const j = await res.json(); if (!res.ok) throw new Error(j.error || "Twin AI is unavailable");
    return j.reply.split(/[,\n]/).map((x) => x.replace(/^\s*[\d.\-•*)]+\s*/, "").replace(/[.]+$/, "").trim()).filter(Boolean).slice(0, 10);
  }
  async function gather() {
    let all = [];
    if (src.places) { const { data } = await supabase.from("wish_places").select("name,category").eq("visited", false); all.push(...(data || []).filter((p) => !PLACE_CATS[mode] || PLACE_CATS[mode].includes(p.category)).map((p) => p.name)); }
    if (src.bucket && (mode === "do" || mode === "any")) { const { data } = await supabase.from("bucket_items").select("title").eq("done", false); all.push(...(data || []).map((b) => b.title)); }
    if (src.lists) {
      const { data: ls } = await supabase.from("lists").select("id,name"); const ids = (ls || []).filter((l) => KEYWORDS[mode].test(l.name)).map((l) => l.id);
      if (ids.length) { const { data } = await supabase.from("list_items").select("text").in("list_id", ids).eq("done", false); all.push(...(data || []).map((x) => x.text)); }
    }
    if (src.own) all.push(...own.split(/[,\n]/).map((x) => x.trim()).filter(Boolean));
    if (src.ai) all.push(...(await askAI()));
    all = [...new Set(all.map((x) => x.trim()).filter(Boolean))].sort(() => Math.random() - 0.5);
    return all.slice(0, 12);
  }
  async function spin(keep) {
    setErr(""); setWin(null); setBusy(true);
    try {
      const list = keep || (await gather());
      if (list.length < 2) { setBusy(false); return setErr("I need at least 2 options. Add some to your Wishlist places, Bucket list or Lists — or type your own, or turn on Twin AI."); }
      setItems(list);
      requestAnimationFrame(() => {
        const s = 360 / list.length, target = angle + 360 * 5 + Math.random() * 360;
        setSpinning(true); setAngle(target);
        setTimeout(() => { setSpinning(false); setWin(list[Math.floor(((360 - (target % 360)) % 360) / s)]); setBusy(false); }, 4200);
      });
    } catch (e) { setErr(e.message); setBusy(false); }
  }
  const chip = (k, l) => <button key={k} className={src[k] ? "" : "ghost"} style={{ padding: "7px 12px" }} onClick={() => setSrc({ ...src, [k]: !src[k] })}>{l}</button>;
  return (
    <>
      <div className="card"><h2>I don’t know — you pick! 🎡</h2><p className="muted">Let fate decide your next date night.</p>
        <div className="row" style={{ flexWrap: "wrap", margin: "8px 0" }}>{MODES.map(([k, i, l]) => <button key={k} className={mode === k ? "" : "ghost"} style={{ padding: "8px 14px" }} onClick={() => { setMode(k); setItems([]); setWin(null); }}>{i} {l}</button>)}</div>
        <p className="muted" style={{ margin: "10px 0 4px" }}>Pick from:</p>
        <div className="row" style={{ flexWrap: "wrap" }}>{chip("places", "📍 Wishlist places")}{chip("bucket", "🌟 Bucket list")}{chip("lists", "📝 My lists")}{chip("own", "✍️ My own")}{chip("ai", "🤖 Twin AI ideas")}</div>
        {src.own && <textarea placeholder="Type your options, separated by commas" value={own} onChange={(e) => setOwn(e.target.value)} />}
      </div>
      {items.length > 1 && <div className="card" style={{ textAlign: "center" }}><Wheel items={items} angle={angle} spinning={spinning} />
        {win && <><p className="muted" style={{ marginTop: 10 }}>Tonight we’re doing…</p><h1 className="display" style={{ fontSize: 34 }}>{win} 🎉</h1>
          <div className="row" style={{ justifyContent: "center" }}><button className="ghost" onClick={() => spin(items.filter((x) => x !== win))} disabled={items.length < 3}>Not that one — spin again</button><button className="ghost" onClick={() => go?.("calendar")}>📅 Plan it</button></div></>}</div>}
      {err && <p className="err">{err}</p>}
      <button style={{ width: "100%", padding: 16, fontSize: 17 }} onClick={() => spin()} disabled={busy}>{busy ? (spinning ? "Spinning…" : "Gathering ideas…") : items.length > 1 ? "🎡 Spin again" : "🎡 Spin the wheel"}</button>
    </>
  );
}

/* ---------- Everyday shared lists ---------- */
const PRESETS = [["🎬", "Movies to watch"], ["🧳", "Trip packing"], ["🛒", "Groceries"], ["🍽", "Restaurants to try"]];
export function Lists({ me }) {
  const [lists, setLists] = useState([]), [items, setItems] = useState([]), [open, setOpen] = useState(null), [text, setText] = useState(""), [name, setName] = useState("");
  const load = async () => {
    const [l, i] = await Promise.all([supabase.from("lists").select("*").order("created_at"), supabase.from("list_items").select("*").order("created_at")]);
    setLists(l.data || []); setItems(i.data || []);
  };
  useEffect(() => { load(); const ch = supabase.channel("listitems").on("postgres_changes", { event: "*", schema: "public", table: "list_items" }, load).subscribe(); return () => supabase.removeChannel(ch); }, []);
  const make = async (icon, nm) => { if (!nm.trim()) return; await supabase.from("lists").insert({ couple_id: me.couple_id, created_by: me.id, name: nm.trim(), icon }); setName(""); load(); };
  const cur = lists.find((l) => l.id === open);
  if (cur) {
    const its = items.filter((i) => i.list_id === cur.id), left = its.filter((i) => !i.done).length;
    return (
      <>
        <div className="pagehead"><button className="ghost" onClick={() => setOpen(null)}>‹</button><h2>{cur.icon} {cur.name}</h2></div>
        <form className="row" onSubmit={async (e) => { e.preventDefault(); if (!text.trim()) return; await supabase.from("list_items").insert({ list_id: cur.id, couple_id: me.couple_id, added_by: me.id, text: text.trim() }); setText(""); load(); }}>
          <input placeholder="Add an item…" value={text} onChange={(e) => setText(e.target.value)} /><button>Add</button></form>
        <p className="muted">{left} to go · {its.length - left} done · shared live with your partner</p>
        {its.map((i) => <div className="card row" key={i.id}><input type="checkbox" style={{ width: 22, height: 22 }} checked={i.done} onChange={async () => { await supabase.from("list_items").update({ done: !i.done }).eq("id", i.id); load(); }} />
          <span className={i.done ? "done" : ""} style={{ flex: 1 }}>{i.text}</span><button className="ghost" onClick={async () => { await supabase.from("list_items").delete().eq("id", i.id); load(); }}>✕</button></div>)}
        <div className="row" style={{ marginTop: 10 }}>
          {its.some((i) => i.done) && <button className="ghost" onClick={async () => { await supabase.from("list_items").delete().eq("list_id", cur.id).eq("done", true); load(); }}>🧹 Clear completed</button>}
          <button className="ghost" onClick={async () => { if (window.confirm(`Delete the list “${cur.name}” and its items?`)) { await supabase.from("lists").delete().eq("id", cur.id); setOpen(null); load(); } }}>🗑 Delete list</button></div>
      </>
    );
  }
  const have = new Set(lists.map((l) => l.name));
  return (
    <>
      {lists.map((l) => { const its = items.filter((i) => i.list_id === l.id); return <button key={l.id} className="srow card" style={{ width: "100%" }} onClick={() => setOpen(l.id)}><span className="sico">{l.icon}</span><span className="stxt"><b>{l.name}</b><small>{its.filter((i) => !i.done).length} to go · {its.length} total</small></span><span className="chev">›</span></button>; })}
      {!lists.length && <p className="muted">No lists yet — start with one below.</p>}
      <h3>Quick start</h3>
      <div className="row" style={{ flexWrap: "wrap" }}>{PRESETS.filter(([, n]) => !have.has(n)).map(([i, n]) => <button key={n} className="ghost" onClick={() => make(i, n)}>{i} {n}</button>)}</div>
      <form className="row" style={{ marginTop: 12 }} onSubmit={(e) => { e.preventDefault(); make("📝", name); }}><input placeholder="Or name your own list" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} /><button className="ghost">＋ Create</button></form>
    </>
  );
}

/* ---------- Shared wishlist & secret gift tracker ---------- */
export function Gifts({ me, partner }) {
  const [rows, setRows] = useState([]), [claims, setClaims] = useState([]), [tab, setTab] = useState("mine"), [f, setF] = useState({ title: "", url: "", notes: "", price: "" }), [err, setErr] = useState("");
  const name = partner?.name || "Partner";
  const load = async () => { const [g, c] = await Promise.all([supabase.from("gifts").select("*").order("created_at", { ascending: false }), supabase.from("gift_claims").select("*")]); setRows(g.data || []); setClaims(c.data || []); };
  useEffect(() => { load(); }, []);
  async function add(e, kind) {
    e.preventDefault(); setErr("");
    const u = f.url.trim() ? safeUrl(/^https?:/i.test(f.url.trim()) ? f.url.trim() : "https://" + f.url.trim()) : null;
    if (f.url.trim() && !u) return setErr("That link doesn’t look right.");
    const { error } = await supabase.from("gifts").insert({ couple_id: me.couple_id, author_id: me.id, kind, title: f.title.trim(), url: u, notes: f.notes.trim() || null, price: f.price.trim() || null });
    if (error) return setErr(error.message);
    setF({ title: "", url: "", notes: "", price: "" }); load();
  }
  const toggleClaim = async (g) => {
    if (claims.some((c) => c.gift_id === g.id)) await supabase.from("gift_claims").delete().eq("gift_id", g.id);
    else await supabase.from("gift_claims").insert({ gift_id: g.id, claimer_id: me.id, couple_id: me.couple_id });
    load();
  };
  const del = async (g) => { await supabase.from("gifts").delete().eq("id", g.id); load(); };
  const form = (kind, hint) => (
    <form className="card" onSubmit={(e) => add(e, kind)}>
      <p className="muted">{hint}</p>
      <input placeholder="Item (e.g. Blue hoodie)" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required />
      <input placeholder="Link (optional)" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} />
      <div className="row"><input placeholder="Size / colour / notes" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /><input placeholder="Price" style={{ maxWidth: 110 }} value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></div>
      {err && <p className="err">{err}</p>}<button>Add</button></form>
  );
  const card = (g, extra) => <div className="card" key={g.id}><p><b>{g.title}</b>{g.price && <span className="muted"> · {g.price}</span>}</p>{g.notes && <p className="muted">{g.notes}</p>}{g.url && safeUrl(g.url) && <p><a href={safeUrl(g.url)} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent)" }}>🔗 Open link</a></p>}{extra}</div>;
  const mine = rows.filter((g) => g.kind === "want" && g.author_id === me.id), theirs = rows.filter((g) => g.kind === "want" && g.author_id !== me.id), ideas = rows.filter((g) => g.kind === "idea" && g.author_id === me.id);
  return (
    <>
      <div className="seg">{[["mine", "My wishlist"], ["theirs", `${name}’s`], ["ideas", "Secret ideas"]].map(([k, l]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => { setTab(k); setErr(""); }}>{l}</button>)}</div>
      {tab === "mine" && <>{form("want", `Things you’d love — sizes, links, ideas. ${name} can see this and secretly claim items; you won’t see who.`)}
        {mine.map((g) => card(g, <button className="ghost" onClick={() => del(g)}>🗑 Remove</button>))}{!mine.length && <p className="muted">Your wishlist is empty.</p>}</>}
      {tab === "theirs" && <>{theirs.map((g) => { const c = claims.some((x) => x.gift_id === g.id); return card(g, <button className={c ? "" : "ghost"} onClick={() => toggleClaim(g)}>{c ? "✓ You’ll get this 🤫 (tap to undo)" : "🎁 I’ll get this (secret)"}</button>); })}
        {!theirs.length && <p className="muted">{name} hasn’t added anything yet.</p>}<p className="muted">🤫 Claims are visible only to you — {name} is never told.</p></>}
      {tab === "ideas" && <>{form("idea", `Private notes for yourself: gift ideas you’ve spotted for ${name}. Nobody else can see these.`)}
        {ideas.map((g) => card(g, <button className="ghost" onClick={() => del(g)}>🗑 Remove</button>))}{!ideas.length && <p className="muted">No secret ideas saved yet.</p>}</>}
    </>
  );
}

/* ---------- pinned shortcuts for Home ---------- */
export const PINNABLE = [["daily", "❓", "Daily Q"], ["notes", "💌", "Love notes"], ["bucket", "🌟", "Bucket list"], ["money", "💰", "Money"], ["lists", "🛒", "Lists"], ["decide", "🎡", "Decide"], ["gifts", "🎁", "Wishlist"], ["routine", "✅", "Routine"], ["calendar", "📅", "Calendar"], ["study", "📚", "Study"]];
export function PinnedTiles({ go }) {
  const [pins, setPins] = useState(() => getPref("pins", ["daily", "notes", "decide"])), [edit, setEdit] = useState(false);
  const toggle = (k) => { const next = pins.includes(k) ? pins.filter((x) => x !== k) : pins.length < 3 ? [...pins, k] : pins; setPins(next); setPref("pins", next); };
  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between" }}><h2 style={{ margin: 0 }}>Quick access</h2><button className="ghost" style={{ padding: "6px 14px" }} onClick={() => setEdit(!edit)}>{edit ? "Done" : "✎ Pin"}</button></div>
      {!edit && <div className="grid" style={{ marginTop: 10 }}>{pins.map((k) => { const p = PINNABLE.find((x) => x[0] === k); return p && <button key={k} onClick={() => go(k)}><span>{p[1]}</span>{p[2]}</button>; })}{!pins.length && <p className="muted">Tap ✎ Pin to choose up to 3 shortcuts.</p>}</div>}
      {edit && <><p className="muted">Choose up to 3 ({pins.length}/3)</p><div className="row" style={{ flexWrap: "wrap" }}>{PINNABLE.map(([k, i, l]) => <button key={k} className={pins.includes(k) ? "" : "ghost"} style={{ padding: "7px 12px" }} onClick={() => toggle(k)}>{i} {l}</button>)}</div></>}
    </div>
  );
}
