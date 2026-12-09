"use client";
import { useEffect, useRef, useState } from "react";
import { supabase, friendlyErr } from "../lib/supabase";
import { Hangout, parseInvite } from "./Hangout";

const EMO = ["❤️", "😂", "😍", "👍", "😮", "😢"];

/* ---------- Chat ---------- */
const dayLabel = (d) => { const x = new Date(d), t = new Date(), y = new Date(Date.now() - 864e5); const k = (a) => a.toLocaleDateString("en-CA"); return k(x) === k(t) ? "Today" : k(x) === k(y) ? "Yesterday" : x.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" }); };
export function Chat({ me, partner, onCall, peer, onTyping, hangReq }) {
  const [hang, setHang] = useState(hangReq ? { ...hangReq } : null);
  useEffect(() => { if (hangReq?.n) setHang({ ...hangReq }); }, [hangReq?.n]);
  const typingT = useRef(null);
  const [msgs, setMsgs] = useState([]);
  const [urls, setUrls] = useState({});
  const [aurls, setAurls] = useState({});
  const [text, setText] = useState("");
  const [reply, setReply] = useState(null);
  const [sheet, setSheet] = useState(null);
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [secs, setSecs] = useState(0);
  const recRef = useRef({ mr: null, chunks: [], cancel: false, timer: null });
  const end = useRef(null);
  const load = async () => {
    const { data } = await supabase.from("messages").select("*").order("created_at", { ascending: false }).limit(300);
    const rows = (data || []).reverse().filter((m) => !(m.deleted_for || []).includes(me.id));
    setMsgs(rows);
    const imgs = rows.filter((m) => m.image_path), vox = rows.filter((m) => m.audio_path);
    if (imgs.length) { const { data: u } = await supabase.storage.from("photos").createSignedUrls(imgs.map((m) => m.image_path), 3600); setUrls(Object.fromEntries(imgs.map((m, i) => [m.id, u?.[i]?.signedUrl]))); }
    if (vox.length) { const { data: u } = await supabase.storage.from("media").createSignedUrls(vox.map((m) => m.audio_path), 3600); setAurls(Object.fromEntries(vox.map((m, i) => [m.id, u?.[i]?.signedUrl]))); }
    if (rows.some((m) => m.sender_id !== me.id && !m.read_at)) supabase.rpc("mark_read");
  };
  useEffect(() => {
    load();
    const ch = supabase.channel("chat").on("postgres_changes", { event: "*", schema: "public", table: "messages" }, load).subscribe();
    return () => supabase.removeChannel(ch);
  }, []);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs.length]);
  async function send(e, image_path) {
    e?.preventDefault();
    const body = image_path ? "📷 Photo" : text.trim(); if (!body) return;
    setText(""); onTyping?.(false); const r = reply; setReply(null);
    await supabase.from("messages").insert({ body, couple_id: me.couple_id, sender_id: me.id, reply_to: r?.id || null, image_path: image_path || null });
  }
  async function attach(e) {
    const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
    if (f.size > 5 * 1024 * 1024) return alert("Max 5 MB.");
    setBusy(true);
    const path = `${me.couple_id}/chat-${Date.now()}-${f.name.replace(/[^\w.-]/g, "_")}`;
    const up = await supabase.storage.from("photos").upload(path, f, { contentType: f.type });
    if (up.error) alert(friendlyErr(up.error.message)); else await send(null, path);
    setBusy(false);
  }
  async function startRec() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : MediaRecorder.isTypeSupported("audio/mp4") ? "audio/mp4" : "";
      const r = recRef.current; r.chunks = []; r.cancel = false;
      const mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined); r.mr = mr;
      mr.ondataavailable = (e) => e.data.size && r.chunks.push(e.data);
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop()); clearInterval(r.timer); setRecording(false);
        if (r.cancel || !r.chunks.length) return;
        const mime = (mr.mimeType || type || "audio/webm").split(";")[0], ext = mime.includes("mp4") ? "m4a" : "webm";
        setBusy(true);
        const path = `${me.couple_id}/voice-${Date.now()}.${ext}`;
        const up = await supabase.storage.from("media").upload(path, new Blob(r.chunks, { type: mime }), { contentType: mime });
        if (up.error) alert(friendlyErr(up.error.message));
        else await supabase.from("messages").insert({ body: "🎤 Voice message", couple_id: me.couple_id, sender_id: me.id, audio_path: path });
        setBusy(false);
      };
      mr.start(); setSecs(0); setRecording(true);
      r.timer = setInterval(() => setSecs((x) => { if (x >= 179) mr.state !== "inactive" && mr.stop(); return x + 1; }), 1000);
    } catch { alert("Microphone permission is needed to record."); }
  }
  const stopRec = (cancel) => { const r = recRef.current; r.cancel = cancel; if (r.mr && r.mr.state !== "inactive") r.mr.stop(); };
  async function del(m, everyone) {
    setSheet(null);
    const { error } = await supabase.rpc("delete_message", { mid: m.id, everyone });
    if (error) return alert(error.message);
    if (everyone) { if (m.image_path) supabase.storage.from("photos").remove([m.image_path]); if (m.audio_path) supabase.storage.from("media").remove([m.audio_path]); }
    load();
  }
  const byId = Object.fromEntries(msgs.map((m) => [m.id, m]));
  const lastMine = [...msgs].reverse().find((m) => m.sender_id === me.id);
  let lastDay = "";
  const sm = sheet, smine = sm && sm.sender_id === me.id, stext = sm && !sm.image_path && !sm.audio_path;
  return (
    <>
      <div className="chathead">
        <div className="avatar b" style={{ width: 42, height: 42, fontSize: 18 }}>{(partner?.name || "?").charAt(0).toUpperCase()}</div>
        <div style={{ flex: 1 }}><b>{partner?.name || "Waiting for partner"}</b><div className="muted" style={{ fontSize: 12 }}>{peer?.typing ? <i style={{ color: "#f9a8d4" }}>typing…</i> : peer ? "● Online" : partner ? "○ Offline" : "Share your invite code"}</div></div>
        <button className="ghost" title="Date / Hangout: games, truth or dare, listen together" disabled={!partner} onClick={() => setHang({ panel: "games", n: Date.now() })}>🎮</button>
        <button className="ghost" title="Voice call" disabled={!partner} onClick={() => onCall?.("voice")}>📞</button>
        <button className="ghost" title="Video call" disabled={!partner} onClick={() => onCall?.("video")}>🎥</button>
      </div>
      <div className="chatbg">
        {msgs.map((m) => {
          const mine = m.sender_id === me.id, q = m.reply_to && byId[m.reply_to], dead = !!m.deleted_at;
          const counts = Object.values(m.reactions || {}).reduce((a, e) => ({ ...a, [e]: (a[e] || 0) + 1 }), {});
          const dl = dayLabel(m.created_at), showDay = dl !== lastDay; lastDay = dl;
          return (
            <div key={m.id}>
              {showDay && <div className="dsep"><span>{dl}</span></div>}
              <div className={"bub" + (mine ? " me" : "")} onClick={() => !dead && setSheet(m)} style={{ cursor: dead ? "default" : "pointer" }}>
                {q && !dead && <div className="quote-in">{q.deleted_at ? "Deleted message" : q.body.slice(0, 60)}</div>}
                {dead ? <i className="muted">🚫 This message was deleted</i> : <>
                  {m.image_path && (urls[m.id] ? <img src={urls[m.id]} alt="" style={{ maxWidth: "100%", borderRadius: 14, display: "block" }} /> : <span className="muted">Loading photo…</span>)}
                  {m.audio_path && (aurls[m.id] ? <audio controls preload="none" src={aurls[m.id]} style={{ width: 230, maxWidth: "100%" }} onClick={(e) => e.stopPropagation()} /> : <span className="muted">🎤 Loading…</span>)}
                  {!m.image_path && !m.audio_path && <span style={{ whiteSpace: "pre-wrap" }}>{m.body}</span>}
                  {!m.image_path && !m.audio_path && parseInvite(m.body) && <div style={{ marginTop: 6 }}><button style={{ padding: "6px 14px" }} onClick={(e) => { e.stopPropagation(); setHang({ ...parseInvite(m.body), n: Date.now() }); }}>{mine ? "Open ▸" : "Join ▸"}</button></div>}
                  {m.edited_at && <span className="muted"> (edited)</span>}</>}
                {Object.keys(counts).length > 0 && !dead && <div className="reacts">{Object.entries(counts).map(([e, n]) => <span key={e}>{e}{n > 1 ? n : ""}</span>)}</div>}
                <div className="meta">{new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}{mine && m.id === lastMine?.id && !dead && (m.read_at ? " ✓✓" : " ✓")}</div>
              </div>
            </div>);
        })}
        <div ref={end} />
      </div>
      {reply && <div className="replybar">↩ {reply.body.slice(0, 50)} <a onClick={() => setReply(null)}>✕</a></div>}
      {recording && <div className="replybar" style={{ justifyContent: "space-between" }}><span>🔴 Recording {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")}</span>
        <span className="row"><button className="ghost" onClick={() => stopRec(true)}>Cancel</button><button onClick={() => stopRec(false)}>Send ➤</button></span></div>}
      <form className="composer" onSubmit={send}>
        <label className="icon">📷<input type="file" accept="image/*" hidden onChange={attach} disabled={busy} /></label>
        <input placeholder={busy ? "Sending…" : "Message"} value={text} onChange={(e) => { setText(e.target.value); onTyping?.(true); clearTimeout(typingT.current); typingT.current = setTimeout(() => onTyping?.(false), 2000); }} />
        {text.trim() ? <button className="icon go">➤</button> : <button type="button" className="icon go" onClick={startRec} disabled={recording || busy}>🎤</button>}
      </form>
      {hang && <div className="hangbg" onClick={() => setHang(null)}><div className="hang" onClick={(e) => e.stopPropagation()}><Hangout me={me} partner={partner} req={hang} onClose={() => setHang(null)} /></div></div>}
      {sm && <div className="sheetbg" onClick={() => setSheet(null)}><div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: "space-around" }}>{EMO.map((e) => <button key={e} className="ghost" style={{ fontSize: 24, padding: "8px 10px" }} onClick={() => { supabase.rpc("react_message", { mid: sm.id, emo: e }); setSheet(null); }}>{e}</button>)}</div>
        <button className="ghost" onClick={() => { setReply(sm); setSheet(null); }}>↩ Reply</button>
        {stext && <button className="ghost" onClick={() => { navigator.clipboard?.writeText(sm.body); setSheet(null); }}>📋 Copy</button>}
        {smine && stext && <button className="ghost" onClick={async () => { const b = window.prompt("Edit message", sm.body); setSheet(null); if (b?.trim()) await supabase.from("messages").update({ body: b.trim(), edited_at: new Date().toISOString() }).eq("id", sm.id); }}>✎ Edit</button>}
        <button className="ghost" onClick={() => del(sm, false)}>🗑 Delete for me</button>
        {smine && <button className="danger" onClick={() => window.confirm("Delete for everyone? Your partner will see “This message was deleted”.") && del(sm, true)}>🗑 Delete for everyone</button>}
      </div></div>}
    </>
  );
}

