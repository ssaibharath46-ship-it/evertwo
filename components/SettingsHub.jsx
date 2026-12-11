"use client";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { PairByPhone } from "./Extras";
import { usePush } from "./Push";

export const getPref = (k, d) => { try { const v = JSON.parse(localStorage.getItem("ev_" + k)); return v ?? d; } catch { return d; } };
export const setPref = (k, v) => { try { localStorage.setItem("ev_" + k, JSON.stringify(v)); } catch {} applyPrefs(); };
export function applyPrefs() {
  const r = document.documentElement, a = getPref("accent", ["#D81B8F", "#8A0E5F"]);
  r.style.setProperty("--accent", a[0]); r.style.setProperty("--accent2", a[1]);
  r.style.fontSize = getPref("fs", 16) + "px";
  const th = getPref("theme", "dark");
  r.dataset.theme = th === "auto" ? (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark") : th;
  r.classList.toggle("nomotion", !!getPref("nomotion", false));
  const wall = { glow: "", plain: "rgba(0,0,0,.2)", hearts: "radial-gradient(circle at 20% 20%,rgba(216,27,143,.2) 0 2px,transparent 3px) 0 0/34px 34px, rgba(0,0,0,.22)" }[getPref("wall", "glow")];
  wall ? r.style.setProperty("--wall", wall) : r.style.removeProperty("--wall");
}
const sha = async (pin) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(pin + "evertwo")))).map((b) => b.toString(16).padStart(2, "0")).join("");

export function LockScreen({ onUnlock }) {
  const [pin, setPin] = useState(""), [err, setErr] = useState("");
  async function go(e) { e.preventDefault(); if ((await sha(pin)) === getPref("lock", "")) onUnlock(); else { setErr("Wrong PIN"); setPin(""); } }
  return (
    <div className="wrap" style={{ paddingTop: 90, textAlign: "center" }}>
      <div className="logo" style={{ width: 64, height: 64, fontSize: 30, margin: "0 auto 14px" }}>🔒</div>
      <h1>Evertwo is locked</h1>
      <form className="card" onSubmit={go}><input type="password" inputMode="numeric" placeholder="Enter PIN" value={pin} onChange={(e) => setPin(e.target.value)} autoFocus />
        {err && <p className="err">{err}</p>}<button style={{ width: "100%" }}>Unlock</button></form>
    </div>
  );
}

const ACCENTS = [["#D81B8F", "#8A0E5F", "Rose"], ["#8B5CF6", "#5B21B6", "Violet"], ["#3B82F6", "#1D4ED8", "Ocean"], ["#10B981", "#047857", "Mint"], ["#F59E0B", "#B45309", "Amber"]];
const FAQ = [["How do I connect with my partner?", "One of you taps “Create our space” and shares the invite code. The other chooses “Enter your partner’s code”."], ["Who can see my data?", "Only the two of you. Everything is protected by database rules. Vault notes are encrypted on your device with your PIN."], ["What is the difference between Delete for me and for everyone?", "Delete for me hides it only on your side. Delete for everyone replaces it with “This message was deleted” for both."], ["Why can’t I get a call or location?", "Allow camera, microphone and location in your browser’s site settings, and use HTTPS."], ["I forgot my Vault PIN.", "It cannot be recovered. That is what keeps your notes private even from us."], ["Do you send push notifications?", "Alerts show while Evertwo is open in a browser tab. Background push is not set up yet."]];

function Row({ icon, title, sub, val, onClick, danger }) {
  return (
    <button className={"srow" + (danger ? " danger-t" : "")} onClick={onClick}>
      <span className="sico">{icon}</span><span className="stxt"><b>{title}</b><small>{sub}</small></span>{val && <span className="sval">{val}</span>}<span className="chev">›</span>
    </button>
  );
}
const Toggle = ({ on, onChange, label, hint }) => (
  <label className="srow" style={{ cursor: "pointer" }}><span className="stxt"><b>{label}</b>{hint && <small>{hint}</small>}</span>
    <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} style={{ width: 22, height: 22 }} /></label>
);

export function Settings({ me, partner, onChange }) {
  const [page, setPage] = useState(null), [q, setQ] = useState(""), [email, setEmail] = useState(""), [couple, setCouple] = useState(null);
  const [, bump] = useState(0), re = () => bump((x) => x + 1);
  useEffect(() => { supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email || "")); supabase.from("couples").select("*").eq("id", me.couple_id).single().then(({ data }) => setCouple(data)); }, []);
  const initial = (n) => (n || "?").charAt(0).toUpperCase();
  const groups = [
    ["Account", [["profile", "👤", "Profile", "Names, photo and important dates"], ["partner", "💞", "Partner Connection", "Link, requests and removal", partner ? "Connected" : "Not connected"]]],
    ["Data", [["storage", "🗄", "Storage & Data", "Your data, backup and export"], ["logout", "↪", "Log Out", "Your cloud data stays safe"]]],
    ["Preferences", [["notif", "🔔", "Notifications", "Alerts and quiet hours", getPref("notif", false) ? "On" : "Off"], ["look", "🎨", "Appearance", "Theme, colour and text size", getPref("theme", "dark")[0].toUpperCase() + getPref("theme", "dark").slice(1)], ["chat", "💬", "Chat & Media", "Wallpaper, photos and voice"], ["ai", "✨", "Twin AI", "Couple assistant preferences"]]],
    ["Security", [["privacy", "🛡", "Privacy & Security", "App lock, password and sessions"]]],
    ["Support", [["help", "🛟", "Customer Care & Help", "FAQs and contact"]]],
    ["About", [["info", "ℹ️", "App Info", "Version and privacy"]]],
  ];
  const match = (r) => !q.trim() || (r[2] + r[3]).toLowerCase().includes(q.toLowerCase());
  const open = (k) => (k === "logout" ? window.confirm("Log out of Evertwo?") && supabase.auth.signOut() : setPage(k));
  if (page) return <Sub k={page} back={() => setPage(null)} {...{ me, partner, onChange, email, couple, re }} />;
  return (
    <>
      <div className="card sethead" onClick={() => setPage("profile")}>
        <div className="pair2"><div className="avatar">{initial(me.name)}</div><div className="avatar b" style={{ marginLeft: -16 }}>{initial(partner?.name)}</div></div>
        <div style={{ flex: 1 }}><b style={{ fontSize: 18 }}>{me.name} &amp; {partner?.name || "Partner"}</b><div className="muted">{couple?.anniversary ? "Together since " + couple.anniversary : "Add your anniversary"}</div></div><span className="chev">›</span>
      </div>
      <input className="ssearch" placeholder="🔍  Search settings" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="scols">{groups.map(([t, rows]) => { const r = rows.filter(match); return r.length > 0 && <div key={t} className="sgroup"><h3>{t}</h3><div className="slist">{r.map(([k, i, ti, su, v]) => <Row key={k} icon={i} title={ti} sub={su} val={v} danger={k === "logout"} onClick={() => open(k)} />)}</div></div>; })}</div>
    </>
  );
}

const fmt = (b) => (b >= 1073741824 ? (b / 1073741824).toFixed(2) + " GB" : b >= 1048576 ? (b / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1024)) + " KB");
const catOf = (p) => { const f = p.split("/").pop(); return f.startsWith("reel-") ? ["🎬", "Reels"] : f.startsWith("story-") ? ["⭕", "Stories"] : f.startsWith("snap-") ? ["👻", "Snaps"] : f.startsWith("voice-") ? ["🎤", "Voice messages"] : f.startsWith("chat-") ? ["💬", "Chat photos"] : ["📷", "Gallery photos"]; };

function StorageManager({ me, exportData }) {
  const [sum, setSum] = useState(null), [items, setItems] = useState([]), [sel, setSel] = useState({}), [busy, setBusy] = useState(false), [msg, setMsg] = useState("");
  async function load() {
    const { data: ex } = await supabase.from("stories").select("id,path").eq("author_id", me.id).lt("expires_at", new Date().toISOString());
    if (ex?.length) { await supabase.storage.from("media").remove(ex.map((x) => x.path)); await supabase.from("stories").delete().in("id", ex.map((x) => x.id)); }
    const [s, i] = await Promise.all([supabase.rpc("my_storage_summary"), supabase.rpc("my_media_items")]);
    setSum(s.data); setItems(i.data || []); setSel({});
  }
  useEffect(() => { load(); }, []);
  if (!sum) return <p className="muted">Calculating…</p>;
  const pct = Math.min(100, (sum.media / sum.quota) * 100), color = pct >= 90 ? "#ef4444" : pct >= 70 ? "#f59e0b" : "#10b981";
  const cats = {}; items.forEach((x) => { const [ic, lb] = catOf(x.path); (cats[lb] ||= { ic, lb, bytes: 0, files: 0, mine: 0 }); cats[lb].bytes += x.bytes; cats[lb].files++; if (x.mine) cats[lb].mine += x.bytes; });
  const chosen = items.filter((x) => sel[x.path]), total = chosen.reduce((a, x) => a + x.bytes, 0);
  const pickCat = (lb) => { const o = {}; items.forEach((x) => { if (x.mine && catOf(x.path)[1] === lb) o[x.path] = true; }); setSel(o); };
  const pickBig = () => { const o = {}; items.filter((x) => x.mine).slice(0, 5).forEach((x) => (o[x.path] = true)); setSel(o); };
  async function delSel() {
    if (!chosen.length || !window.confirm(`Delete ${chosen.length} file(s) and free ${fmt(total)}? This can’t be undone.`)) return;
    setBusy(true); let ok = 0;
    for (const x of chosen) {
      const { error } = await supabase.rpc("delete_my_media", { p: x.path });
      if (error) { setMsg(error.message); continue; }
      await supabase.storage.from(x.bucket).remove([x.path]); ok++;
    }
    setBusy(false); setMsg(`Deleted ${ok} file(s).`); load();
  }
  return (
    <>
      <div className="card">
        <h2>Couple storage</h2>
        <p><b>{fmt(sum.media)}</b> of {fmt(sum.quota)} used <span className="muted">· shared by both of you</span></p>
        <div className="usebar"><i style={{ width: pct + "%", background: color }} /></div>
        {pct >= 100 && <p className="err">Storage full — new uploads are blocked. Delete files below to free up space.</p>}
        {pct >= 90 && pct < 100 && <p style={{ color: "#fbbf24" }}>Almost full. Clean up a few big files to keep sharing photos and videos.</p>}
        {pct >= 70 && <button className="ghost" onClick={pickBig}>✨ Suggest: my 5 largest files</button>}
      </div>
      <h3>By category</h3>
      <div className="slist">{Object.values(cats).sort((a, b) => b.bytes - a.bytes).map((c) => (
        <div className="srow" key={c.lb}><span className="sico">{c.ic}</span><span className="stxt"><b>{c.lb}</b><small>{c.files} file(s){c.mine ? ` · yours: ${fmt(c.mine)}` : ""}</small></span><span className="sval">{fmt(c.bytes)}</span>
          {c.mine > 0 && <button className="ghost" style={{ padding: "6px 12px" }} onClick={() => pickCat(c.lb)}>Select mine</button>}</div>))}
        {!items.length && <p className="muted" style={{ padding: 14 }}>No photos, videos or voice files yet.</p>}</div>
      <h3>Largest files</h3>
      <div className="slist">{items.slice(0, 40).map((x) => { const [ic, lb] = catOf(x.path); return (
        <label className="srow" key={x.path} style={{ opacity: x.mine ? 1 : 0.55, cursor: x.mine ? "pointer" : "default" }}>
          <input type="checkbox" style={{ width: 20, height: 20 }} disabled={!x.mine} checked={!!sel[x.path]} onChange={(e) => setSel({ ...sel, [x.path]: e.target.checked })} />
          <span className="stxt"><b>{ic} {lb}</b><small>{new Date(x.created_at).toLocaleDateString()} · {x.mine ? "yours" : "your partner’s (they can delete it)"}</small></span><span className="sval">{fmt(x.bytes)}</span></label>); })}</div>
      {chosen.length > 0 && <div className="delbar"><span>{chosen.length} selected · frees {fmt(total)}</span><button className="danger" onClick={delSel} disabled={busy}>{busy ? "Deleting…" : "🗑 Delete"}</button></div>}
      {msg && <p className="muted">{msg}</p>}
      <h3>Text data (not counted in your limit)</h3>
      <div className="card">{Object.entries(sum.text).map(([k, v]) => <p key={k} className="row" style={{ justifyContent: "space-between" }}><span>{k}</span><b>{fmt(v)}</b></p>)}</div>
      <div className="card"><h2>Backup</h2><p className="muted">Download your text data (chat, memories, notes, plans, money, journal) as a file.</p><div className="row" style={{ flexWrap: "wrap" }}>
        <button onClick={() => exportData("chat")}>💬 Chat history (.txt)</button><button onClick={() => exportData("memories")}>📖 Memories</button>
        <button onClick={() => exportData("notes")}>💌 Love notes</button><button onClick={() => exportData("letters")}>⏳ Future letters</button><button className="ghost" onClick={() => exportData("all")}>📦 Everything (.json)</button></div>
      <p className="muted">Photos, reels and voice files aren’t included here — save them from their own screens.</p></div>
    </>
  );
}

function Sub({ k, back, me, partner, onChange, email, couple, re }) {
  const push = usePush(me);
  const [msg, setMsg] = useState(""), [name, setName] = useState(me.name), [phone, setPhone] = useState(me.phone || ""), [pw, setPw] = useState(""), [pin, setPin] = useState(""), [ann, setAnn] = useState(couple?.anniversary || ""), [faq, setFaq] = useState(null), [stats, setStats] = useState(null);
  const titles = { profile: "Profile", partner: "Partner Connection", notif: "Notifications", look: "Appearance", chat: "Chat & Media", ai: "Twin AI", privacy: "Privacy & Security", storage: "Storage & Data", help: "Customer Care & Help", info: "App Info" };
  useEffect(() => {
    if (k !== "storage") return;
    const T = ["messages", "photos", "memories", "love_notes", "reels", "stories", "events", "expenses", "songs", "journal"];
    Promise.all(T.map((t) => supabase.from(t).select("id", { count: "exact", head: true }).then((r) => [t, r.count || 0]))).then((a) => setStats(a));
  }, [k]);
  async function exportData(kind = "all") {
    const get = async (t) => (await supabase.from(t).select("*").order("created_at")).data || [];
    const names = { [me.id]: me.name, ...(partner ? { [partner.id]: partner.name } : {}) };
    const save = (blob, file) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file; a.click(); };
    const stamp = new Date().toLocaleDateString("en-CA");
    if (kind === "chat") {
      const rows = await get("messages");
      const txt = rows.filter((m) => !(m.deleted_for || []).includes(me.id)).map((m) => `[${new Date(m.created_at).toLocaleString()}] ${names[m.sender_id] || "?"}: ${m.deleted_at ? "(deleted)" : m.image_path ? "📷 photo" : m.audio_path ? "🎤 voice message" : m.body}`).join("\n");
      return save(new Blob([txt], { type: "text/plain" }), `evertwo-chat-${stamp}.txt`);
    }
    const map = { memories: ["memories"], notes: ["love_notes"], letters: ["future_letters"] };
    const tables = kind === "all" ? ["messages", "memories", "love_notes", "future_letters", "bucket_items", "events", "expenses", "journal", "wish_places", "answers", "lists", "list_items", "places", "gifts"] : map[kind];
    const out = {}; for (const t of tables) out[t] = await get(t);
    save(new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }), `evertwo-${kind}-${stamp}.json`);
  }
  async function leave() { if (!window.confirm("Leave this couple? You will lose access to everything shared here.")) return; const { error } = await supabase.rpc("leave_couple"); error ? setMsg(error.message) : onChange(); }
  const ok = (e) => setMsg(e ? e.message : "Saved ✓");
  return (
    <>
      <div className="pagehead"><button className="ghost" onClick={back}>‹</button><h2>{titles[k]}</h2></div>
      {k === "profile" && <div className="card">
        <p className="muted">{email}</p><input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
        <button onClick={async () => { const { error } = await supabase.from("profiles").update({ name: name.trim() }).eq("id", me.id); ok(error); onChange(); }}>Save name</button>
        <p className="muted" style={{ marginTop: 14 }}>Mobile number (so your partner can find you)</p><input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" />
        <button onClick={async () => { const { error } = await supabase.from("profiles").update({ phone: phone.replace(/[^\d+]/g, "") || null }).eq("id", me.id); ok(error && /duplicate|unique/i.test(error.message) ? { message: "That number is already used by another account." } : error); onChange(); }}>Save number</button>
        <p className="muted" style={{ marginTop: 14 }}>Anniversary</p><input type="date" value={ann} onChange={(e) => setAnn(e.target.value)} />
        <button onClick={async () => { const { error } = await supabase.from("couples").update({ anniversary: ann || null }).eq("id", me.couple_id); ok(error); }}>Save date</button></div>}
      {k === "partner" && <div className="card"><p>{partner ? <>Connected with <b>{partner.name}</b> ❤️</> : "Your partner hasn’t joined yet."}</p>
        <p className="muted">Invite code</p><h2>{couple?.invite_code}</h2><button className="ghost" onClick={() => navigator.clipboard?.writeText(couple?.invite_code || "")}>Copy code</button>
        <hr style={{ borderColor: "var(--line)", margin: "16px 0" }} /><button className="danger" onClick={leave}>Leave couple</button></div>}
      {k === "partner" && !partner && <PairByPhone onDone={onChange} />}
      {k === "notif" && <div className="card">
        <Toggle label="Alerts for hugs, messages and snaps" hint="Shown while Evertwo is open in a browser tab" on={getPref("notif", false)} onChange={async (v) => { if (v && "Notification" in window && Notification.permission !== "granted") await Notification.requestPermission(); setPref("notif", v); re(); setMsg("Notification permission: " + (typeof Notification !== "undefined" ? Notification.permission : "unsupported")); }} />
        <p className="muted">Quiet hours (no alerts)</p><div className="row"><input type="time" value={getPref("qs", "22:00")} onChange={(e) => { setPref("qs", e.target.value); re(); }} /><input type="time" value={getPref("qe", "07:00")} onChange={(e) => { setPref("qe", e.target.value); re(); }} /></div>
        <hr style={{ borderColor: "var(--line)", margin: "16px 0" }} />
        <h2>Push notifications</h2>
        {!push.supported ? <p className="muted">This browser doesn’t support push notifications{push.ios ? " — on iPhone, first add Evertwo to your Home Screen (Share → Add to Home Screen) and open it from there." : "."}</p> : <>
          <p className="muted">Get “miss you” taps, love notes, unlocked future letters and Daily Q replies even when Evertwo is closed.</p>
          {push.subscribed ? <button className="ghost" onClick={push.unsubscribe}>🔕 Turn off push on this device</button> : <button onClick={push.subscribe}>🔔 Turn on push on this device</button>}
          {!push.hasKey && <p className="muted">Push isn’t configured on the server yet (needs a VAPID key).</p>}{push.err && <p className="err">{push.err}</p>}</>}
        <h2 style={{ marginTop: 16 }}>Install the app</h2>
        {push.installed ? <p className="muted">✓ Evertwo is installed on this device.</p> : push.canInstall ? <button onClick={push.install}>📲 Install Evertwo</button> : <p className="muted">{push.ios ? "On iPhone: tap Share → Add to Home Screen." : "Use your browser menu → “Install app” or “Add to Home screen”."}</p>}</div>}
      {k === "look" && <div className="card"><p className="muted">Theme</p><div className="row" style={{ marginBottom: 12 }}>{[["dark", "🌙 Dark"], ["light", "☀️ Light"], ["auto", "🌓 Auto"]].map(([v, l]) => <button key={v} className={getPref("theme", "dark") === v ? "" : "ghost"} onClick={() => { setPref("theme", v); re(); }}>{l}</button>)}</div><p className="muted">Accent colour</p>
        <div className="row" style={{ flexWrap: "wrap" }}>{ACCENTS.map(([a, b, n]) => <button key={n} className="ghost" style={{ borderColor: getPref("accent", ["#D81B8F"])[0] === a ? "#fff" : undefined }} onClick={() => { setPref("accent", [a, b]); re(); }}><span style={{ display: "inline-block", width: 14, height: 14, borderRadius: 7, background: a, marginRight: 6, verticalAlign: "middle" }} />{n}</button>)}</div>
        <p className="muted" style={{ marginTop: 14 }}>Text size ({getPref("fs", 16)}px)</p><input type="range" min="14" max="20" value={getPref("fs", 16)} onChange={(e) => { setPref("fs", +e.target.value); re(); }} />
        <Toggle label="Reduce motion" hint="Turns off heartbeat and button animations" on={getPref("nomotion", false)} onChange={(v) => { setPref("nomotion", v); re(); }} /></div>}
      {k === "chat" && <div className="card"><p className="muted">Chat wallpaper</p>
        <div className="row">{[["glow", "Glow"], ["plain", "Plain"], ["hearts", "Hearts"]].map(([v, l]) => <button key={v} className={getPref("wall", "glow") === v ? "" : "ghost"} onClick={() => { setPref("wall", v); re(); }}>{l}</button>)}</div>
        <p className="muted" style={{ marginTop: 14 }}>Photos up to 5 MB in chat. Reels, stories, snaps and voice up to 50 MB. Snaps can be opened only once.</p></div>}
      {k === "ai" && <div className="card"><p className="muted">Tone</p>
        <div className="row" style={{ flexWrap: "wrap" }}>{["romantic", "playful", "calm", "practical"].map((v) => <button key={v} className={getPref("aitone", "romantic") === v ? "" : "ghost"} onClick={() => { setPref("aitone", v); re(); }}>{v}</button>)}</div>
        <p className="muted" style={{ marginTop: 14 }}>Reply length</p>
        <div className="row">{["short", "normal", "detailed"].map((v) => <button key={v} className={getPref("ailen", "normal") === v ? "" : "ghost"} onClick={() => { setPref("ailen", v); re(); }}>{v}</button>)}</div></div>}
      {k === "privacy" && <><div className="card"><h2>App lock</h2><p className="muted">Ask for a PIN every time Evertwo opens on this device.</p>
        {getPref("lock", "") ? <button className="ghost" onClick={() => { setPref("lock", ""); re(); setMsg("App lock removed"); }}>Remove app lock</button> : <><input type="password" inputMode="numeric" placeholder="New PIN (4+ digits)" value={pin} onChange={(e) => setPin(e.target.value)} />
          <button onClick={async () => { if (pin.length < 4) return setMsg("Use at least 4 digits"); setPref("lock", await sha(pin)); setPin(""); re(); setMsg("App lock on ✓"); }}>Turn on</button></>}</div>
        <div className="card"><h2>Password</h2><input type="password" minLength={6} placeholder="New password" value={pw} onChange={(e) => setPw(e.target.value)} />
          <button onClick={async () => { const { error } = await supabase.auth.updateUser({ password: pw }); ok(error); setPw(""); }}>Change password</button></div>
        <div className="card"><h2>Sessions</h2><button className="ghost" onClick={() => supabase.auth.signOut({ scope: "global" })}>Sign out of all devices</button></div></>}
      {k === "storage" && <StorageManager me={me} exportData={exportData} />}
      {k === "help" && <><div className="card">{FAQ.map(([qq, a], i) => <div key={i} style={{ padding: "8px 0", borderBottom: "1px solid var(--line)" }}><b style={{ cursor: "pointer" }} onClick={() => setFaq(faq === i ? null : i)}>{faq === i ? "▾" : "▸"} {qq}</b>{faq === i && <p className="muted">{a}</p>}</div>)}</div>
        <div className="card"><h2>Contact</h2><p className="muted">Questions or problems? Email the app owner and include a screenshot.</p><a href={"mailto:" + email}><button className="ghost">✉️ Write to support</button></a></div></>}
      {k === "info" && <div className="card"><h2>Evertwo</h2><p>Version 1.0</p><p className="muted">A private space for two. Built with Next.js, Supabase, LiveKit, MapTiler and OpenAI. Your data is visible only to you and your partner; Vault notes are encrypted on your device.</p></div>}
      {msg && <p className="muted">{msg}</p>}
    </>
  );
}
