"use client";
import { useEffect, useRef, useState } from "react";
import { supabase, friendlyErr } from "../lib/supabase";

const MAX = 50 * 1024 * 1024;
async function uploadMedia(me, folder, file) {
  if (file.size > MAX) throw new Error("File is too big (max 50 MB).");
  const path = `${me.couple_id}/${folder}-${Date.now()}-${file.name.replace(/[^\w.-]/g, "_")}`;
  const { error } = await supabase.storage.from("media").upload(path, file, { contentType: file.type });
  if (error) throw new Error(friendlyErr(error.message));
  return path;
}
async function signed(paths, secs = 3600) {
  if (!paths.length) return {};
  const { data } = await supabase.storage.from("media").createSignedUrls(paths, secs);
  return Object.fromEntries(paths.map((p, i) => [p, data?.[i]?.signedUrl]));
}
const ini = (n) => (n || "?").trim().charAt(0).toUpperCase();

function Clip({ src }) {
  const ref = useRef(null);
  useEffect(() => {
    const v = ref.current; if (!v) return;
    const io = new IntersectionObserver(([e]) => (e.isIntersecting ? v.play().catch(() => {}) : v.pause()), { threshold: 0.6 });
    io.observe(v); return () => io.disconnect();
  }, [src]);
  return <video ref={ref} src={src} controls loop muted playsInline style={{ width: "100%", maxHeight: "72vh", borderRadius: 18, background: "#000" }} />;
}

/* ---------- Reels ---------- */
export function Reels({ me, partner }) {
  const [reels, setReels] = useState([]), [urls, setUrls] = useState({}), [likes, setLikes] = useState([]), [cmts, setCmts] = useState([]);
  const [open, setOpen] = useState(null), [text, setText] = useState(""), [cap, setCap] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  async function load() {
    const [r, l, c] = await Promise.all([supabase.from("reels").select("*").order("created_at", { ascending: false }), supabase.from("reel_likes").select("*"), supabase.from("reel_comments").select("*").order("created_at")]);
    setReels(r.data || []); setLikes(l.data || []); setCmts(c.data || []);
    setUrls(await signed((r.data || []).map((x) => x.path)));
  }
  useEffect(() => { load(); const ch = supabase.channel("reels").on("postgres_changes", { event: "*", schema: "public", table: "reels" }, load).subscribe(); return () => supabase.removeChannel(ch); }, []);
  async function upload(e) {
    const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
    setBusy(true); setErr("");
    try { const path = await uploadMedia(me, "reel", f); const { error } = await supabase.from("reels").insert({ couple_id: me.couple_id, author_id: me.id, path, caption: cap || null }); if (error) throw error; setCap(""); }
    catch (x) { setErr(x.message); }
    setBusy(false); load();
  }
  const toggleLike = async (r) => {
    if (likes.some((l) => l.reel_id === r.id && l.user_id === me.id)) await supabase.from("reel_likes").delete().match({ reel_id: r.id, user_id: me.id });
    else await supabase.from("reel_likes").insert({ reel_id: r.id, user_id: me.id, couple_id: me.couple_id });
    load();
  };
  async function comment(r) { if (!text.trim()) return; await supabase.from("reel_comments").insert({ reel_id: r.id, user_id: me.id, couple_id: me.couple_id, body: text.trim() }); setText(""); load(); }
  async function del(r) { await supabase.storage.from("media").remove([r.path]); await supabase.from("reels").delete().eq("id", r.id); load(); }
  return (
    <>
      <div className="card"><h2>Share a reel 🎬</h2><p className="muted">Short videos just for the two of you.</p>
        <input placeholder="Caption (optional)" value={cap} onChange={(e) => setCap(e.target.value)} />
        <input type="file" accept="video/*" onChange={upload} disabled={busy} />{busy && <p className="muted">Uploading…</p>}{err && <p className="err">{err}</p>}</div>
      {reels.map((r) => {
        const mine = r.author_id === me.id, liked = likes.some((l) => l.reel_id === r.id && l.user_id === me.id), n = likes.filter((l) => l.reel_id === r.id).length, cs = cmts.filter((c) => c.reel_id === r.id);
        return (
          <div className="card" key={r.id}>
            <p><b>{mine ? "You" : partner?.name || "Partner"}</b> <span className="muted">· {new Date(r.created_at).toLocaleDateString()}</span></p>
            {urls[r.path] ? <Clip src={urls[r.path]} /> : <p className="muted">Loading…</p>}
            {r.caption && <p>{r.caption}</p>}
            <div className="row"><button className={liked ? "" : "ghost"} onClick={() => toggleLike(r)}>{liked ? "❤️" : "🤍"} {n}</button>
              <button className="ghost" onClick={() => setOpen(open === r.id ? null : r.id)}>💬 {cs.length}</button>{mine && <button className="ghost" onClick={() => del(r)}>🗑</button>}</div>
            {open === r.id && <>{cs.map((c) => <p key={c.id}><b>{c.user_id === me.id ? "You" : partner?.name}</b> {c.body}</p>)}
              <div className="row"><input placeholder="Add a comment…" value={text} onChange={(e) => setText(e.target.value)} /><button onClick={() => comment(r)}>Post</button></div></>}
          </div>);
      })}
      {!reels.length && <p className="muted">No reels yet — post the first one!</p>}
    </>
  );
}

/* ---------- Stories (disappear after 24h) ---------- */
export function Stories({ me, partner }) {
  const [list, setList] = useState([]), [urls, setUrls] = useState({}), [view, setView] = useState(null), [busy, setBusy] = useState(false), [cap, setCap] = useState(""), [err, setErr] = useState("");
  const vref = useRef(null), streamRef = useRef(null), mrRef = useRef({ mr: null, chunks: [], timer: null });
  const [cam, setCam] = useState(false), [camKey, setCamKey] = useState(0), [facing, setFacing] = useState("user"), [mode, setMode] = useState("video");
  const [recording, setRecording] = useState(false), [secs, setSecs] = useState(0), [shot, setShot] = useState(null);
  async function load() {
    const { data } = await supabase.from("stories").select("*").order("created_at");
    const live = (data || []).filter((x) => new Date(x.expires_at) > new Date());
    setList(live); setUrls(await signed(live.map((x) => x.path)));
  }
  useEffect(() => { load(); }, []);
  function stopCam() { clearInterval(mrRef.current.timer); streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null; setCam(false); setRecording(false); }
  async function startCam(f = facing, m = mode) {
    stopCam(); setErr("");
    try {
      const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: f }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: m === "video" });
      streamRef.current = st; setShot(null); setCam(true); setCamKey((k) => k + 1);
    } catch { setErr(m === "video" ? "Camera and microphone permission are needed to record. Allow them in your browser’s site settings." : "Camera permission is needed. Allow it in your browser’s site settings."); }
  }
  useEffect(() => () => stopCam(), []);
  useEffect(() => { const v = vref.current, st = streamRef.current; if (cam && v && st) { v.srcObject = st; v.muted = true; v.play().catch(() => {}); } }, [camKey]);
  async function flip() {
    const devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
    if (devs.length < 2) return setErr("This device has only one camera to switch to.");
    const f = facing === "user" ? "environment" : "user"; setFacing(f); startCam(f, mode);
  }
  function switchMode(m) { setMode(m); startCam(facing, m); }
  function snapPhoto() {
    const v = vref.current; if (!v || !v.videoWidth) return;
    const c = document.createElement("canvas"); c.width = v.videoWidth; c.height = v.videoHeight;
    const x = c.getContext("2d"); if (facing === "user") { x.translate(c.width, 0); x.scale(-1, 1); }
    x.drawImage(v, 0, 0);
    c.toBlob((b) => { setShot({ url: URL.createObjectURL(b), blob: b, kind: "image", mime: "image/jpeg" }); stopCam(); }, "image/jpeg", 0.85);
  }
  function startRec() {
    const st = streamRef.current; if (!st) return;
    const type = ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"].find((t) => MediaRecorder.isTypeSupported(t)) || "";
    const r = mrRef.current; r.chunks = [];
    const mr = new MediaRecorder(st, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 1500000, audioBitsPerSecond: 64000 }); r.mr = mr;
    mr.ondataavailable = (e) => e.data.size && r.chunks.push(e.data);
    mr.onstop = () => {
      clearInterval(r.timer);
      const mime = (mr.mimeType || type || "video/webm").split(";")[0], blob = new Blob(r.chunks, { type: mime });
      setShot({ url: URL.createObjectURL(blob), blob, kind: "video", mime }); stopCam();
    };
    mr.start(); setRecording(true); setSecs(0);
    r.timer = setInterval(() => setSecs((x) => { if (x >= 59 && mr.state !== "inactive") mr.stop(); return x + 1; }), 1000);
  }
  const stopRec = () => { const mr = mrRef.current.mr; if (mr && mr.state !== "inactive") mr.stop(); };
  async function post(file, kind) {
    setBusy(true); setErr("");
    try { const path = await uploadMedia(me, "story", file); const { error } = await supabase.from("stories").insert({ couple_id: me.couple_id, author_id: me.id, path, kind, caption: cap || null }); if (error) throw error; setCap(""); setShot(null); }
    catch (x) { setErr(x.message); }
    setBusy(false); load();
  }
  const postShot = () => post(new File([shot.blob], "story." + (shot.mime.includes("mp4") ? "mp4" : shot.kind === "image" ? "jpg" : "webm"), { type: shot.mime }), shot.kind);
  const addFile = (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) post(f, f.type.startsWith("video") ? "video" : "image"); };
  const by = (id) => list.filter((s) => s.author_id === id);
  const ring = (id, name) => by(id).length > 0 && (
    <div style={{ textAlign: "center", cursor: "pointer" }} onClick={() => setView({ items: by(id), i: 0 })}>
      <div className="avatar" style={{ outline: "3px solid #E0209B", outlineOffset: 3 }}>{ini(name)}</div><div className="muted">{id === me.id ? "Your story" : name}</div></div>);
  const cur = view && view.items[view.i];
  return (
    <>
      <div className="card"><h2>Stories ⭕</h2><p className="muted">Photos and videos (up to 60 seconds) that are deleted automatically after 24 hours.</p>
        {!cam && !shot && <><button style={{ width: "100%" }} onClick={() => startCam()}>🎥 Open camera</button>
          <p className="muted" style={{ margin: "10px 0 2px" }}>or choose a file</p><input type="file" accept="image/*,video/*" onChange={addFile} disabled={busy} /></>}
        {cam && <div className="snapstage"><video ref={vref} playsInline muted className={facing === "user" ? "mirror" : ""} />
          {recording && <div className="calltop"><span className="pill">🔴 {String(Math.floor(secs / 60)).padStart(2, "0")}:{String(secs % 60).padStart(2, "0")} / 01:00</span></div>}
          {!recording && <div className="modebar"><button className={mode === "photo" ? "" : "ghost"} onClick={() => switchMode("photo")}>Photo</button><button className={mode === "video" ? "" : "ghost"} onClick={() => switchMode("video")}>Video</button></div>}
          <div className="snapbar"><button className="ghost" onClick={stopCam} disabled={recording}>✕</button>
            {mode === "photo" ? <button className="shutter" onClick={snapPhoto} aria-label="Take photo" /> : recording ? <button className="shutter rec" onClick={stopRec} aria-label="Stop recording" /> : <button className="shutter redbtn" onClick={startRec} aria-label="Start recording" />}
            <button className="ghost" onClick={flip} disabled={recording}>🔄</button></div></div>}
        {shot && <>{shot.kind === "video" ? <video src={shot.url} controls playsInline loop autoPlay muted className="snapprev" /> : <img src={shot.url} alt="" className="snapprev" />}
          <input placeholder="Add a caption (optional)" value={cap} onChange={(e) => setCap(e.target.value)} />
          <div className="row"><button className="ghost" onClick={() => { setShot(null); startCam(); }}>Retake</button><button style={{ flex: 1 }} onClick={postShot} disabled={busy}>{busy ? "Posting…" : "Post story ➤"}</button></div></>}
        {err && <p className="err">{err}</p>}</div>
      <div className="row" style={{ gap: 18, margin: "6px 0 14px" }}>{ring(me.id, me.name)}{partner && ring(partner.id, partner.name)}{!list.length && <p className="muted">No stories right now.</p>}</div>
      {by(me.id).map((s) => <div className="card row" key={s.id}><span style={{ flex: 1 }}>{s.kind === "video" ? "🎞" : "🖼"} {s.caption || "Your story"}<br /><span className="muted">deleted automatically {new Date(s.expires_at).toLocaleString([], { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" })}</span></span>
        <button className="ghost" onClick={async () => { await supabase.storage.from("media").remove([s.path]); await supabase.from("stories").delete().eq("id", s.id); load(); }}>🗑</button></div>)}
      {cur && <div className="toast" style={{ background: "rgba(0,0,0,.92)" }} onClick={() => setView(view.i + 1 < view.items.length ? { ...view, i: view.i + 1 } : null)}>
        <div style={{ background: "none", border: 0, padding: 0, maxWidth: "94vw" }}>
          {cur.kind === "video" ? <video src={urls[cur.path]} autoPlay playsInline controls style={{ maxWidth: "94vw", maxHeight: "78vh", borderRadius: 18 }} /> : <img src={urls[cur.path]} alt="" style={{ maxWidth: "94vw", maxHeight: "78vh", borderRadius: 18 }} />}
          {cur.caption && <p>{cur.caption}</p>}<p className="muted">Tap to continue · {view.i + 1}/{view.items.length}</p></div></div>}
    </>
  );
}

/* ---------- Snaps (view once + streak) ---------- */
export function Snaps({ me, partner }) {
  const [list, setList] = useState([]), [cap, setCap] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState(""), [show, setShow] = useState(null);
  const load = () => supabase.from("snaps").select("id,couple_id,sender_id,caption,viewed_at,created_at").order("created_at", { ascending: false }).limit(200).then(({ data }) => setList(data || []));
  useEffect(() => { load(); const ch = supabase.channel("snaps").on("postgres_changes", { event: "*", schema: "public", table: "snaps" }, load).subscribe(); return () => supabase.removeChannel(ch); }, []);
  useEffect(() => { if (!show) return; if (show.left <= 0) return close(); const t = setTimeout(() => setShow((s) => s && { ...s, left: s.left - 1 }), 1000); return () => clearTimeout(t); }, [show]);
  const vref = useRef(null), streamRef = useRef(null), blobRef = useRef(null);
  const [cam, setCam] = useState(false), [facing, setFacing] = useState("user"), [shot, setShot] = useState(null), [camKey, setCamKey] = useState(0);
  function stopCam() { streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null; setCam(false); }
  async function startCam(f = facing) {
    stopCam(); setErr("");
    try {
      const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: f }, width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false });
      streamRef.current = st; setShot(null); setCam(true); setCamKey((k) => k + 1);
    } catch { setErr("Camera permission is needed to take a snap. Allow it in your browser’s site settings."); }
  }
  useEffect(() => () => stopCam(), []);
  useEffect(() => { const v = vref.current, st = streamRef.current; if (cam && v && st) { v.srcObject = st; v.muted = true; v.play().catch(() => {}); } }, [camKey]);
  function capture() {
    const v = vref.current; if (!v || !v.videoWidth) return;
    const c = document.createElement("canvas"); c.width = v.videoWidth; c.height = v.videoHeight;
    const x = c.getContext("2d"); if (facing === "user") { x.translate(c.width, 0); x.scale(-1, 1); }
    x.drawImage(v, 0, 0);
    c.toBlob((b) => { blobRef.current = b; setShot(URL.createObjectURL(b)); stopCam(); }, "image/jpeg", 0.85);
  }
  async function flip() {
    const devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
    if (devs.length < 2) return setErr("This device has only one camera to switch to.");
    const f = facing === "user" ? "environment" : "user"; setFacing(f); startCam(f);
  }
  async function send() {
    const b = blobRef.current; if (!b) return;
    setBusy(true); setErr("");
    try {
      const path = await uploadMedia(me, "snap", new File([b], "snap.jpg", { type: "image/jpeg" }));
      const { error } = await supabase.from("snaps").insert({ couple_id: me.couple_id, sender_id: me.id, path, caption: cap || null });
      if (error) throw error; setCap(""); setShot(null); blobRef.current = null;
    } catch (x) { setErr(x.message); }
    setBusy(false); load();
  }
  async function open(s) {
    const { data: path, error } = await supabase.rpc("view_snap", { sid: s.id });
    if (error || !path) return load();
    const u = (await signed([path], 60))[path];
    setShow({ url: u, path, caption: s.caption, left: 10 }); load();
  }
  async function close() { const p = show?.path; setShow(null); if (p) await supabase.storage.from("media").remove([p]); }
  const days = {}; list.forEach((s) => { const d = new Date(s.created_at).toLocaleDateString("en-CA"); (days[d] ||= new Set()).add(s.sender_id); });
  let streak = 0; const d = new Date(); if (!days[d.toLocaleDateString("en-CA")]?.has(me.id) || days[d.toLocaleDateString("en-CA")].size < 2) d.setDate(d.getDate() - 1);
  while (days[d.toLocaleDateString("en-CA")]?.size >= 2) { streak++; d.setDate(d.getDate() - 1); }
  const fresh = (s) => Date.now() - new Date(s.created_at) < 864e5;
  const inbox = list.filter((s) => s.sender_id !== me.id && !s.viewed_at && fresh(s)), sent = list.filter((s) => s.sender_id === me.id).slice(0, 8);
  return (
    <>
      <div className="card"><h2>Snaps 👻 <span className="pill">🔥 {streak} day streak</span></h2><p className="muted">Open the camera, tap the button, done. Your partner can open it once, then it’s gone. Unopened snaps are deleted after 24 hours. Snap every day to build your streak.</p>
        {!cam && !shot && <button style={{ width: "100%" }} onClick={() => startCam()} disabled={!partner}>📸 Open camera</button>}
        {cam && <div className="snapstage"><video ref={vref} playsInline muted className={facing === "user" ? "mirror" : ""} />
          <div className="snapbar"><button className="ghost" onClick={stopCam}>✕</button><button className="shutter" onClick={capture} aria-label="Take snap" /><button className="ghost" onClick={flip}>🔄</button></div></div>}
        {shot && <><img src={shot} alt="" className="snapprev" /><input placeholder="Add a caption (optional)" value={cap} onChange={(e) => setCap(e.target.value)} />
          <div className="row"><button className="ghost" onClick={() => { setShot(null); startCam(); }}>Retake</button><button style={{ flex: 1 }} onClick={send} disabled={busy}>{busy ? "Sending…" : "Send snap ➤"}</button></div></>}
        {err && <p className="err">{err}</p>}</div>
      <h3>From {partner?.name || "your partner"}</h3>
      {inbox.length ? inbox.map((s) => <div className="card row" key={s.id}><span style={{ flex: 1 }}>📸 New snap · <span className="muted">{new Date(s.created_at).toLocaleString()}</span></span><button onClick={() => open(s)}>Open</button></div>) : <p className="muted">No new snaps.</p>}
      <h3>Sent</h3>
      {sent.map((s) => <p key={s.id} className="muted">📤 {new Date(s.created_at).toLocaleString()} · {s.viewed_at ? "Opened ✓" : fresh(s) ? "Delivered" : "Expired"}</p>)}
      {show && <div className="toast" style={{ background: "rgba(0,0,0,.95)" }} onClick={close}><div style={{ background: "none", border: 0, padding: 0 }}>
        <img src={show.url} alt="" style={{ maxWidth: "94vw", maxHeight: "74vh", borderRadius: 18 }} />{show.caption && <h2>{show.caption}</h2>}<p className="muted">Closes in {show.left}s · tap to close</p></div></div>}
    </>
  );
}
