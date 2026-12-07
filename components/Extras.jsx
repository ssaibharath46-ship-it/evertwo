"use client";
import { useEffect, useRef, useState } from "react";
import { supabase, friendlyErr } from "../lib/supabase";

/* ---------- Photos ---------- */
export function Photos({ me }) {
  const [list, setList] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [cap, setCap] = useState("");
  async function load() {
    const { data } = await supabase.from("photos").select("*").order("created_at", { ascending: false });
    const rows = data || [];
    const { data: urls } = rows.length ? await supabase.storage.from("photos").createSignedUrls(rows.map((r) => r.path), 3600) : { data: [] };
    setList(rows.map((r, i) => ({ ...r, url: urls?.[i]?.signedUrl })));
  }
  useEffect(() => { load(); }, []);
  async function upload(e) {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) return setErr("Max 5 MB per photo.");
    setBusy(true); setErr("");
    const path = `${me.couple_id}/${Date.now()}-${f.name.replace(/[^\w.-]/g, "_")}`;
    const up = await supabase.storage.from("photos").upload(path, f, { contentType: f.type });
    if (up.error) setErr(friendlyErr(up.error.message));
    else {
      const ins = await supabase.from("photos").insert({ couple_id: me.couple_id, uploader_id: me.id, path, caption: cap || null });
      if (ins.error) setErr(ins.error.message); else setCap("");
    }
    setBusy(false); load();
  }
  async function del(p) {
    await supabase.storage.from("photos").remove([p.path]);
    await supabase.from("photos").delete().eq("id", p.id); load();
  }
  return (
    <>
      <div className="card">
        <h2>Our photos</h2>
        <input placeholder="Caption (optional)" value={cap} onChange={(e) => setCap(e.target.value)} />
        <input type="file" accept="image/*" onChange={upload} disabled={busy} />
        {busy && <p className="muted">Uploading…</p>}{err && <p className="err">{err}</p>}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        {list.map((p) => (
          <div className="card" key={p.id} style={{ padding: 8 }}>
            {p.url && <img src={p.url} alt={p.caption || ""} style={{ width: "100%", borderRadius: 12 }} />}
            {p.caption && <p className="muted">{p.caption}</p>}
            {p.uploader_id === me.id && <button className="ghost" onClick={() => del(p)}>Delete</button>}
          </div>
        ))}
      </div>
    </>
  );
}

/* ---------- Music ---------- */
const ytId = (u) => (u.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/) || [])[1];
export function Music({ me }) {
  const [list, setList] = useState([]);
  const [f, setF] = useState({ title: "", artist: "", url: "" });
  const [now, setNow] = useState(null);
  const [err, setErr] = useState("");
  const load = () => supabase.from("songs").select("*").order("created_at").then(({ data }) => setList(data || []));
  useEffect(() => {
    load();
    const ch = supabase.channel("songs").on("postgres_changes", { event: "*", schema: "public", table: "songs" }, load).subscribe();
    return () => supabase.removeChannel(ch);
  }, []);
  async function add(e) {
    e.preventDefault(); setErr("");
    const id = ytId(f.url);
    if (!id) return setErr("Paste a valid YouTube link.");
    const { error } = await supabase.from("songs").insert({ couple_id: me.couple_id, added_by: me.id, title: f.title, artist: f.artist || null, video_id: id });
    if (error) setErr(error.message); else setF({ title: "", artist: "", url: "" });
  }
  return (
    <>
      <form className="card" onSubmit={add}>
        <h2>Our playlist</h2>
        <input placeholder="Song title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required />
        <input placeholder="Artist" value={f.artist} onChange={(e) => setF({ ...f, artist: e.target.value })} />
        <input placeholder="YouTube link" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} required />
        {err && <p className="err">{err}</p>}<button>Add song</button>
      </form>
      {now && <iframe title="player" style={{ width: "100%", aspectRatio: "16/9", border: 0, borderRadius: 16, marginBottom: 12 }}
        src={`https://www.youtube-nocookie.com/embed/${now}?autoplay=1`} allow="autoplay; encrypted-media" allowFullScreen />}
      {list.map((s) => (
        <div className="card row" key={s.id}>
          <button onClick={() => setNow(s.video_id)}>▶</button>
          <span style={{ flex: 1 }}>{s.title}<br /><span className="muted">{s.artist}</span></span>
          <button className="ghost" onClick={() => supabase.from("songs").delete().eq("id", s.id)}>✕</button>
        </div>
      ))}
    </>
  );
}

/* ---------- Games ---------- */
const LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
const calc = (b) => { for (const [a, c, d] of LINES) if (b[a] !== "-" && b[a] === b[c] && b[a] === b[d]) return b[a]; return b.includes("-") ? null : "draw"; };
const DARES = ["Send your partner a voice note singing your favourite song.", "Share your most embarrassing moment.", "Give a 60-second shoulder rub.", "Plan our next date in 30 seconds.", "Tell me 3 things you love about me.", "Do your best dance for 20 seconds.", "Truth: what was your first impression of me?", "Truth: what's a secret wish for us?"];
export function Games({ me, partner }) {
  const [g, setG] = useState(null);
  const [dare, setDare] = useState("");
  const load = () => supabase.from("ttt").select("*").maybeSingle().then(({ data }) => setG(data));
  useEffect(() => {
    load();
    const ch = supabase.channel("ttt").on("postgres_changes", { event: "*", schema: "public", table: "ttt" }, load).subscribe();
    return () => supabase.removeChannel(ch);
  }, []);
  const start = () => supabase.from("ttt").upsert({ couple_id: me.couple_id, board: "---------", next_mark: "X", x_player: me.id, o_player: partner?.id || null, winner: null, updated_at: new Date().toISOString() });
  async function move(i) {
    if (!g || g.winner || g.board[i] !== "-") return;
    const mine = g.next_mark === "X" ? g.x_player === me.id : g.o_player === me.id;
    if (!mine) return;
    const b = g.board.slice(0, i) + g.next_mark + g.board.slice(i + 1);
    await supabase.from("ttt").update({ board: b, next_mark: g.next_mark === "X" ? "O" : "X", winner: calc(b), updated_at: new Date().toISOString() }).eq("couple_id", me.couple_id);
  }
  const myMark = g ? (g.x_player === me.id ? "X" : g.o_player === me.id ? "O" : "?") : "";
  return (
    <>
      <div className="card">
        <h2>Tic-tac-toe</h2>
        {!partner && <p className="muted">Waiting for your partner to join.</p>}
        {!g ? <button onClick={start} disabled={!partner}>Start game</button> : (
          <>
            <p className="muted">You are {myMark} · {g.winner ? (g.winner === "draw" ? "It’s a draw!" : g.winner === myMark ? "You won! 🎉" : "Your partner won!") : g.next_mark === myMark ? "Your turn" : "Partner’s turn"}</p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3,80px)", gap: 6, justifyContent: "center" }}>
              {g.board.split("").map((c, i) => <button key={i} className="ghost" style={{ height: 80, fontSize: 32, borderRadius: 16 }} onClick={() => move(i)}>{c === "-" ? "" : c}</button>)}
            </div>
            <button style={{ marginTop: 10 }} onClick={start}>New game</button>
          </>
        )}
      </div>
      <div className="card"><h2>Truth or dare</h2>{dare && <p>{dare}</p>}
        <button onClick={() => setDare(DARES[Math.floor(Math.random() * DARES.length)])}>Give me one</button></div>
    </>
  );
}

/* ---------- Period tracker ---------- */
const dstr = (d) => d.toLocaleDateString("en-CA");
export function Period({ me, partner }) {
  const [logs, setLogs] = useState([]);
  const [date, setDate] = useState(dstr(new Date()));
  const [shared, setShared] = useState(me.period_shared);
  const load = () => supabase.from("period_logs").select("*").order("start_date", { ascending: false }).then(({ data }) => setLogs(data || []));
  useEffect(() => { load(); }, []);
  const predict = (rows) => {
    const d = rows.map((r) => new Date(r.start_date + "T00:00:00")).sort((a, b) => b - a);
    if (!d.length) return null;
    const gaps = d.slice(0, 6).slice(1).map((x, i) => (d[i] - x) / 864e5).filter((g) => g >= 18 && g <= 45);
    const avg = gaps.length ? Math.round(gaps.reduce((a, b) => a + b) / gaps.length) : 28;
    const next = new Date(d[0].getTime() + avg * 864e5);
    return { avg, next, inDays: Math.round((next - new Date(dstr(new Date()) + "T00:00:00")) / 864e5) };
  };
  const mine = logs.filter((l) => l.user_id === me.id), theirs = logs.filter((l) => l.user_id !== me.id);
  const pm = predict(mine), pt = predict(theirs);
  const text = (p) => (p.inDays >= 0 ? `Next period expected ${dstr(p.next)} (in ${p.inDays} days)` : `Expected ${dstr(p.next)} — ${-p.inDays} days late`);
  async function add(e) { e.preventDefault(); await supabase.from("period_logs").insert({ user_id: me.id, couple_id: me.couple_id, start_date: date }); load(); }
  async function toggle() { const v = !shared; setShared(v); await supabase.from("profiles").update({ period_shared: v }).eq("id", me.id); }
  return (
    <>
      <div className="card">
        <h2>Period tracker</h2>
        <p className="muted">Private to you unless you choose to share. Estimates only, not medical advice.</p>
        <form className="row" onSubmit={add}><input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /><button>Log start</button></form>
        {pm && <p>{text(pm)} · avg cycle {pm.avg} days</p>}
        <label className="row" style={{ marginTop: 8 }}><input type="checkbox" style={{ width: 20 }} checked={shared} onChange={toggle} /> Share my predictions with {partner?.name || "my partner"}</label>
      </div>
      {pt && <div className="card"><p className="muted">{partner?.name}’s cycle (shared with you)</p><p>{text(pt)}</p></div>}
      {mine.map((l) => <div className="card row" key={l.id}><span style={{ flex: 1 }}>{l.start_date}</span><button className="ghost" onClick={async () => { await supabase.from("period_logs").delete().eq("id", l.id); load(); }}>✕</button></div>)}
    </>
  );
}

/* ---------- Vault (end-to-end encrypted in the browser) ---------- */
const b64 = (u) => btoa(String.fromCharCode(...new Uint8Array(u)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function deriveKey(pin, salt) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt: unb64(salt), iterations: 250000, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
async function enc(key, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(text));
  return b64(iv) + ":" + b64(ct);
}
async function dec(key, s) {
  const [iv, ct] = s.split(":");
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, key, unb64(ct)));
}
export function Vault({ me }) {
  const [meta, setMeta] = useState(undefined);
  const [key, setKey] = useState(null);
  const [pin, setPin] = useState("");
  const [items, setItems] = useState([]);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => { supabase.from("vault_keys").select("*").maybeSingle().then(({ data }) => setMeta(data)); }, []);
  async function loadItems(k) {
    const { data } = await supabase.from("vault_items").select("*").order("created_at", { ascending: false });
    const out = [];
    for (const r of data || []) { try { out.push({ id: r.id, text: await dec(k, r.ciphertext) }); } catch {} }
    setItems(out);
  }
  async function unlock(e) {
    e.preventDefault(); setErr("");
    try {
      if (!meta) {
        if (pin.length < 6) return setErr("Use at least 6 characters.");
        const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
        const k = await deriveKey(pin, salt);
        const row = { user_id: me.id, salt, verifier: await enc(k, "evertwo-ok") };
        const { error } = await supabase.from("vault_keys").insert(row);
        if (error) throw error;
        setMeta(row); setKey(k); setItems([]);
      } else {
        const k = await deriveKey(pin, meta.salt);
        if ((await dec(k, meta.verifier)) !== "evertwo-ok") throw new Error();
        setKey(k); await loadItems(k);
      }
      setPin("");
    } catch { setErr("Wrong PIN or setup failed."); }
  }
  async function add(e) {
    e.preventDefault(); if (!text.trim()) return;
    await supabase.from("vault_items").insert({ user_id: me.id, ciphertext: await enc(key, text.trim()) });
    setText(""); loadItems(key);
  }
  if (meta === undefined) return <p className="muted">Loading…</p>;
  if (!key) return (
    <form className="card" onSubmit={unlock}>
      <h2>Vault</h2>
      <p className="muted">{meta ? "Enter your vault PIN." : "Create a vault PIN. Everything is encrypted on your device; if you forget the PIN, it can’t be recovered — not even by us or your partner."}</p>
      <input type="password" placeholder="PIN / passphrase" value={pin} onChange={(e) => setPin(e.target.value)} required />
      {err && <p className="err">{err}</p>}<button>{meta ? "Unlock" : "Create vault"}</button>
    </form>
  );
  return (
    <>
      <form className="card" onSubmit={add}>
        <h2>Vault</h2><textarea placeholder="A private note only you can read…" value={text} onChange={(e) => setText(e.target.value)} />
        <div className="row"><button>Save</button><button type="button" className="ghost" onClick={() => { setKey(null); setItems([]); }}>Lock</button></div>
      </form>
      {items.map((i) => <div className="card" key={i.id}><p style={{ whiteSpace: "pre-wrap" }}>{i.text}</p>
        <button className="ghost" onClick={async () => { await supabase.from("vault_items").delete().eq("id", i.id); loadItems(key); }}>Delete</button></div>)}
    </>
  );
}

/* ---------- Globe 3D ---------- */
export function GlobeView({ me, partner }) {
  const box = useRef(null), mapRef = useRef(null), mlRef = useRef(null), marks = useRef({}), pendM = useRef(null), first = useRef(true);
  const [places, setPlaces] = useState([]), [locs, setLocs] = useState([]), [ready, setReady] = useState(false);
  const [q, setQ] = useState(""), [res, setRes] = useState([]), [pending, setPending] = useState(null), [style, setStyle] = useState("streets-v2"), [err, setErr] = useState("");
  const key = process.env.NEXT_PUBLIC_MAPTILER_KEY;
  const styleUrl = (st) => `https://api.maptiler.com/maps/${st}/style.json?key=${key}`;
  const loadPlaces = () => supabase.from("places").select("*").order("created_at").then(({ data }) => setPlaces(data || []));
  useEffect(() => {
    let dead = false;
    (async () => {
      const ml = (await import("maplibre-gl")).default;
      if (dead || !box.current) return;
      mlRef.current = ml;
      const map = new ml.Map({ container: box.current, center: [78, 20], zoom: 1.6, style: styleUrl("streets-v2") });
      mapRef.current = map;
      map.addControl(new ml.NavigationControl(), "top-right");
      map.on("style.load", () => map.setProjection({ type: "globe" }));
      map.on("click", (e) => setPending({ lng: e.lngLat.lng, lat: e.lngLat.lat, name: "" }));
      setReady(true);
    })();
    loadPlaces();
    supabase.from("locations").select("*").then(({ data }) => setLocs(data || []));
    return () => { dead = true; mapRef.current?.remove(); mapRef.current = null; };
  }, []);
  useEffect(() => { if (first.current) { first.current = false; return; } mapRef.current?.setStyle(styleUrl(style)); }, [style]);
  useEffect(() => {
    const map = mapRef.current, ml = mlRef.current; if (!map || !ml) return;
    Object.values(marks.current).forEach((m) => m.remove()); marks.current = {};
    const add = (id, lng, lat, color, label) => {
      const el = document.createElement("div");
      el.style.cssText = `width:16px;height:16px;border-radius:50%;border:3px solid #fff;background:${color};box-shadow:0 0 0 4px ${color}55`;
      marks.current[id] = new ml.Marker({ element: el }).setLngLat([lng, lat]).setPopup(new ml.Popup({ offset: 14 }).setText(label)).addTo(map);
    };
    places.forEach((p) => add("p" + p.id, p.lng, p.lat, "#D81B8F", p.name));
    locs.forEach((l) => add("u" + l.user_id, l.lng, l.lat, "#2b7fff", l.user_id === me.id ? "You (live)" : (partner?.name || "Partner") + " (live)"));
  }, [places, locs, ready]);
  useEffect(() => {
    const map = mapRef.current, ml = mlRef.current; if (!map || !ml) return;
    pendM.current?.remove(); pendM.current = null;
    if (pending) { const el = document.createElement("div"); el.textContent = "📍"; el.style.cssText = "font-size:30px;line-height:1;transform:translateY(-12px)"; pendM.current = new ml.Marker({ element: el }).setLngLat([pending.lng, pending.lat]).addTo(map); }
  }, [pending?.lng, pending?.lat, ready]);
  useEffect(() => {
    const t = q.trim(); if (t.length < 2) return setRes([]);
    const id = setTimeout(async () => {
      try {
        const r = await fetch(`https://api.maptiler.com/geocoding/${encodeURIComponent(t)}.json?key=${key}&limit=6`);
        const j = await r.json();
        setRes((j.features || []).map((f) => ({ name: f.place_name, text: f.text, lng: f.center[0], lat: f.center[1] }))); setErr("");
      } catch { setErr("Search is unavailable right now."); }
    }, 350);
    return () => clearTimeout(id);
  }, [q]);
  const fly = (lng, lat, zoom = 11) => mapRef.current?.flyTo({ center: [lng, lat], zoom, speed: 1.4 });
  const pick = (r) => { fly(r.lng, r.lat); setPending({ lng: r.lng, lat: r.lat, name: r.text || r.name }); setRes([]); setQ(""); };
  async function save() {
    if (!pending?.name.trim()) return;
    const { error } = await supabase.from("places").insert({ couple_id: me.couple_id, name: pending.name.trim(), lat: pending.lat, lng: pending.lng });
    if (error) return setErr(error.message);
    setPending(null); loadPlaces();
  }
  return (
    <>
      <div className="card" style={{ position: "relative", zIndex: 5 }}>
        <h2>Our globe 🌍</h2>
        <input placeholder="🔍 Search a city, place or address to pin…" value={q} onChange={(e) => setQ(e.target.value)} />
        {res.length > 0 && <div className="slist" style={{ marginTop: 6 }}>{res.map((r, i) => <button key={i} className="srow" onClick={() => pick(r)}><span className="sico">📍</span><span className="stxt"><b>{r.text}</b><small>{r.name}</small></span></button>)}</div>}
        <div className="row" style={{ marginTop: 8 }}>{[["streets-v2", "🗺 Map"], ["hybrid", "🛰 Satellite"]].map(([k, l]) => <button key={k} className={style === k ? "" : "ghost"} onClick={() => setStyle(k)}>{l}</button>)}</div>
        <p className="muted">Search, or tap anywhere on the globe, to drop a pin. Blue dots are live locations.</p>
        {!key && <p className="err">Set NEXT_PUBLIC_MAPTILER_KEY.</p>}{err && <p className="err">{err}</p>}
      </div>
      {pending && <div className="card"><p className="muted">New pin · {pending.lat.toFixed(3)}, {pending.lng.toFixed(3)}</p>
        <input placeholder="Name this place (e.g. Our first date)" value={pending.name} onChange={(e) => setPending({ ...pending, name: e.target.value })} autoFocus />
        <div className="row"><button onClick={save} disabled={!pending.name.trim()}>📍 Save pin</button><button className="ghost" onClick={() => setPending(null)}>Cancel</button></div></div>}
      <div ref={box} style={{ height: 440, borderRadius: 20, overflow: "hidden" }} />
      {places.map((p) => <div className="card row" key={p.id}><span style={{ flex: 1, cursor: "pointer" }} onClick={() => fly(p.lng, p.lat, 12)}>📍 {p.name}</span>
        <button className="ghost" onClick={async () => { await supabase.from("places").delete().eq("id", p.id); loadPlaces(); }}>✕</button></div>)}
    </>
  );
}

/* ---------- Sign-up helpers: vault PIN, connect by mobile number, complete profile ---------- */
export async function setupVault(userId, pin) {
  const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
  const k = await deriveKey(pin, salt);
  const { error } = await supabase.from("vault_keys").insert({ user_id: userId, salt, verifier: await enc(k, "evertwo-ok") });
  return error;
}

export function PairByPhone({ onDone }) {
  const [phone, setPhone] = useState(""), [reqs, setReqs] = useState([]), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  const load = () => supabase.rpc("my_pair_requests").then(({ data }) => setReqs(data || []));
  useEffect(() => { load(); }, []);
  async function send(e) {
    e.preventDefault(); setBusy(true); setMsg("");
    const { error } = await supabase.rpc("request_pair", { p: phone });
    setBusy(false); setMsg(error ? error.message : "Request sent ✓ — ask your partner to open Evertwo and accept it.");
    if (!error) setPhone("");
  }
  async function answer(r, accept) {
    const { error } = await supabase.rpc("respond_pair", { rid: r.id, accept });
    if (error) setMsg(error.message); else { load(); if (accept) onDone?.(); }
  }
  return (
    <>
      {reqs.map((r) => (
        <div className="card" key={r.id}><p>💌 <b>{r.from_name}</b> wants to connect with you.</p>
          <div className="row"><button onClick={() => answer(r, true)}>Accept</button><button className="ghost" onClick={() => answer(r, false)}>Decline</button></div></div>
      ))}
      <form className="card" onSubmit={send}>
        <p>Or connect with your partner’s mobile number.</p>
        <p className="muted">They must already have an Evertwo account with that number, and they have to accept your request.</p>
        <input type="tel" placeholder="+91 98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} required />
        <div className="row"><button disabled={busy}>Send request</button><button type="button" className="ghost" onClick={load}>Check requests</button></div>
        {msg && <p className={msg.includes("✓") ? "muted" : "err"}>{msg}</p>}
      </form>
    </>
  );
}

export function CompleteProfile({ me, onDone, onSkip }) {
  const [phone, setPhone] = useState(""), [pin, setPin] = useState(""), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  async function save(e) {
    e.preventDefault(); setMsg("");
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 8 || digits.length > 15) return setMsg("Enter a valid mobile number with country code.");
    if (pin && !/^\d{4,8}$/.test(pin)) return setMsg("Vault PIN must be 4–8 digits.");
    setBusy(true);
    const { error } = await supabase.from("profiles").update({ phone: phone.replace(/[^\d+]/g, "") }).eq("id", me.id);
    if (error) { setBusy(false); return setMsg(/duplicate|unique/i.test(error.message) ? "That number is already used by another account." : error.message); }
    if (pin) {
      const { data } = await supabase.from("vault_keys").select("user_id").maybeSingle();
      if (!data) { const e2 = await setupVault(me.id, pin); if (e2) setMsg(e2.message); }
    }
    setBusy(false); onDone();
  }
  return (
    <div className="wrap" style={{ paddingTop: 40 }}>
      <h1 className="display" style={{ fontSize: 30 }}>One more <em>step</em></h1>
      <p className="muted">Add your mobile number so your partner can find you, and set a secret Vault PIN.</p>
      <form className="card" onSubmit={save}>
        <input type="tel" placeholder="Mobile number, e.g. +91 98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} required />
        <input type="password" inputMode="numeric" placeholder="Secret Vault PIN (4–8 digits, optional)" value={pin} onChange={(e) => setPin(e.target.value)} />
        <p className="muted">The Vault PIN locks your private notes. If you forget it, they can’t be recovered.</p>
        {msg && <p className="err">{msg}</p>}
        <div className="row"><button disabled={busy} style={{ flex: 1 }}>{busy ? "Saving…" : "Save & continue"}</button><button type="button" className="ghost" onClick={onSkip}>Later</button></div>
      </form>
    </div>
  );
}
