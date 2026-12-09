"use client";
import { useEffect, useRef, useState } from "react";
import { supabase, friendlyErr } from "../lib/supabase";

/* Moments: one place for everything you share.
   How long it lasts decides where it is stored:
     ♾ Keep       video → reels table · photo → Memories › Photos
     ⏳ 24 hours   stories (deleted automatically after a day)
     👻 View once  snaps (photo only; opens once, then it's gone)  */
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
const LIFE = [["keep", "♾ Keep"], ["24h", "⏳ 24 hours"], ["once", "👻 View once"]];
const LIFE_HELP = { keep: "Videos are saved here for good; photos are saved to Memories › Photos.", "24h": "Photos and videos (up to 60 seconds), deleted automatically after 24 hours.", once: "A photo your partner can open once, then it’s gone. Unopened snaps are deleted after 24 hours." };
const FILTERS = [["all", "All"], ["photo", "Photos"], ["video", "Videos"], ["snap", "Snaps"]];
const ago = (t) => { const s = (Date.now() - new Date(t)) / 1000; return s < 60 ? "just now" : s < 3600 ? Math.round(s / 60) + " min ago" : s < 86400 ? Math.round(s / 3600) + " h ago" : new Date(t).toLocaleDateString(); };
const left = (t) => { const h = (new Date(t) - Date.now()) / 36e5; return h >= 1 ? Math.floor(h) + "h left" : Math.max(1, Math.round(h * 60)) + " min left"; };

function Clip({ src }) {
  const ref = useRef(null);
  useEffect(() => {
    const v = ref.current; if (!v) return;
    const io = new IntersectionObserver(([e]) => (e.isIntersecting ? v.play().catch(() => {}) : v.pause()), { threshold: 0.6 });
    io.observe(v); return () => io.disconnect();
  }, [src]);
  return <video ref={ref} src={src} controls loop muted playsInline style={{ width: "100%", maxHeight: "72vh", borderRadius: 18, background: "#000" }} />;
}

export function Moments({ me, partner, start }) {
  const [reels, setReels] = useState([]), [likes, setLikes] = useState([]), [cmts, setCmts] = useState([]), [saves, setSaves] = useState([]), [onlySaved, setOnlySaved] = useState(false), [stories, setStories] = useState([]), [snaps, setSnaps] = useState([]), [urls, setUrls] = useState({});
  const [filter, setFilter] = useState(FILTERS.some(([k]) => k === start) ? start : "all"), [life, setLife] = useState("24h"), [cap, setCap] = useState("");
  const [busy, setBusy] = useState(false), [err, setErr] = useState(""), [note, setNote] = useState(""), [open, setOpen] = useState(null), [text, setText] = useState(""), [show, setShow] = useState(null), [limit, setLimit] = useState(20);
  const vref = useRef(null), streamRef = useRef(null), blobRef = useRef(null), mrRef = useRef({ mr: null, chunks: [], timer: null });
  const [cam, setCam] = useState(false), [camKey, setCamKey] = useState(0), [facing, setFacing] = useState("user"), [mode, setMode] = useState("photo"), [recording, setRecording] = useState(false), [secs, setSecs] = useState(0), [shot, setShot] = useState(null);

  async function load() {
    const [r, l, c, s, n, sv] = await Promise.all([
      supabase.from("reels").select("*").order("created_at", { ascending: false }),
      supabase.from("reel_likes").select("*"), supabase.from("reel_comments").select("*").order("created_at"),
      supabase.from("stories").select("*").order("created_at", { ascending: false }),
      supabase.from("snaps").select("id,couple_id,sender_id,caption,viewed_at,created_at").order("created_at", { ascending: false }).limit(200),
      supabase.from("reel_saves").select("*"),
    ]);
    setReels(r.data || []); setLikes(l.data || []); setCmts(c.data || []); setSaves(sv.data || []);
    setStories((s.data || []).filter((x) => new Date(x.expires_at) > new Date())); setSnaps(n.data || []);
  }
  useEffect(() => {
    load();
    const ch = supabase.channel("moments").on("postgres_changes", { event: "*", schema: "public", table: "reels" }, load).on("postgres_changes", { event: "*", schema: "public", table: "stories" }, load).on("postgres_changes", { event: "*", schema: "public", table: "snaps" }, load).subscribe();
    const t1 = setInterval(load, 60000), t2 = setInterval(() => setUrls({}), 45 * 60000); // refresh expiry labels; re-sign links before they lapse
    return () => { supabase.removeChannel(ch); clearInterval(t1); clearInterval(t2); };
  }, []);

  /* ----- unified feed ----- */
  const fresh = (s) => Date.now() - new Date(s.created_at) < 864e5;
  const items = [
    ...reels.map((r) => ({ k: "reel", id: "r" + r.id, at: r.created_at, media: "video", r })),
    ...stories.map((s) => ({ k: "story", id: "s" + s.id, at: s.created_at, media: s.kind === "video" ? "video" : "photo", s })),
    ...snaps.filter((s) => s.sender_id === me.id ? true : !s.viewed_at && fresh(s)).slice(0, 30).map((s) => ({ k: "snap", id: "n" + s.id, at: s.created_at, media: "snap", s })),
  ].sort((a, b) => new Date(b.at) - new Date(a.at));
  const shownAll = items.filter((x) => filter === "all" || x.media === filter);
  const shown = shownAll.slice(0, limit);
  const need = shown.filter((x) => x.k !== "snap").map((x) => (x.r || x.s).path).filter((p) => !urls[p]).join("|");
  useEffect(() => { if (!need) return; signed(need.split("|")).then((m) => setUrls((u) => ({ ...u, ...m }))); }, [need]);
  const cnt = (f) => items.filter((x) => f === "all" || x.media === f).length;

  /* ----- camera ----- */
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
  function pickLife(l) { setLife(l); if (l === "once" && mode === "video") { setMode("photo"); if (cam) startCam(facing, "photo"); } if (shot?.kind === "video" && l === "once") setShot(null); }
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

  /* ----- publish ----- */
  async function publish(file, kind) {
    setBusy(true); setErr(""); setNote("");
    try {
      if (life === "once") {
        if (kind !== "image") throw new Error("View-once moments are photos only.");
        const path = await uploadMedia(me, "snap", file);
        const { error } = await supabase.from("snaps").insert({ couple_id: me.couple_id, sender_id: me.id, path, caption: cap || null }); if (error) throw error;
        setNote("Sent 👻 — it disappears once it’s opened.");
      } else if (life === "24h") {
        const path = await uploadMedia(me, "story", file);
        const { error } = await supabase.from("stories").insert({ couple_id: me.couple_id, author_id: me.id, path, kind, caption: cap || null }); if (error) throw error;
        setNote("Posted for 24 hours ⏳");
      } else if (kind === "video") {
        const path = await uploadMedia(me, "reel", file);
        const { error } = await supabase.from("reels").insert({ couple_id: me.couple_id, author_id: me.id, path, caption: cap || null }); if (error) throw error;
        setNote("Saved ♾");
      } else {
        if (file.size > 5 * 1024 * 1024) throw new Error("Photos saved to Memories can be up to 5 MB.");
        const path = `${me.couple_id}/${Date.now()}-${file.name.replace(/[^\w.-]/g, "_")}`;
        const up = await supabase.storage.from("photos").upload(path, file, { contentType: file.type }); if (up.error) throw new Error(friendlyErr(up.error.message));
        const { error } = await supabase.from("photos").insert({ couple_id: me.couple_id, uploader_id: me.id, path, caption: cap || null }); if (error) throw error;
        setNote("Saved to Memories › Photos ♾");
      }
      setCap(""); setShot(null);
    } catch (x) { setErr(x.message || "Something went wrong."); }
    setBusy(false); load();
  }
  const postShot = () => publish(new File([shot.blob], "moment." + (shot.mime.includes("mp4") ? "mp4" : shot.kind === "image" ? "jpg" : "webm"), { type: shot.mime }), shot.kind);
  const addFile = (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) publish(f, f.type.startsWith("video") ? "video" : "image"); };

  /* ----- reels: likes & comments ----- */
  const react = async (r, emoji) => {
    const cur = likes.find((l) => l.reel_id === r.id && l.user_id === me.id);
    if (cur && cur.emoji === emoji) await supabase.from("reel_likes").delete().match({ reel_id: r.id, user_id: me.id });
    else await supabase.from("reel_likes").upsert({ reel_id: r.id, user_id: me.id, couple_id: me.couple_id, emoji }, { onConflict: "reel_id,user_id" });
    load();
  };
  const toggleSave = async (r) => {
    if (saves.some((x) => x.reel_id === r.id)) await supabase.from("reel_saves").delete().match({ reel_id: r.id, user_id: me.id });
    else await supabase.from("reel_saves").insert({ reel_id: r.id, user_id: me.id, couple_id: me.couple_id });
    load();
  };
  async function comment(r) { if (!text.trim()) return; await supabase.from("reel_comments").insert({ reel_id: r.id, user_id: me.id, couple_id: me.couple_id, body: text.trim() }); setText(""); load(); }
  const delReel = async (r) => { await supabase.storage.from("media").remove([r.path]); await supabase.from("reels").delete().eq("id", r.id); load(); };
  const delStory = async (s) => { await supabase.storage.from("media").remove([s.path]); await supabase.from("stories").delete().eq("id", s.id); load(); };

  /* ----- snaps: view once ----- */
  useEffect(() => { if (!show) return; if (show.left <= 0) return closeSnap(); const t = setTimeout(() => setShow((s) => s && { ...s, left: s.left - 1 }), 1000); return () => clearTimeout(t); }, [show]);
  async function openSnap(s) {
    const { data: path, error } = await supabase.rpc("view_snap", { sid: s.id });
    if (error || !path) return load();
    const u = (await signed([path], 60))[path];
    setShow({ url: u, path, caption: s.caption, left: 10 }); load();
  }
  async function closeSnap() { const p = show?.path; setShow(null); if (p) await supabase.storage.from("media").remove([p]); }
  const days = {}; snaps.forEach((s) => { const d = new Date(s.created_at).toLocaleDateString("en-CA"); (days[d] ||= new Set()).add(s.sender_id); });
  let streak = 0; const d0 = new Date(); if (!days[d0.toLocaleDateString("en-CA")]?.has(me.id) || days[d0.toLocaleDateString("en-CA")].size < 2) d0.setDate(d0.getDate() - 1);
  while (days[d0.toLocaleDateString("en-CA")]?.size >= 2) { streak++; d0.setDate(d0.getDate() - 1); }

  const who = (id) => (id === me.id ? "You" : partner?.name || "Partner");
  const accept = life === "once" ? "image/*" : "image/*,video/*";
  return (
    <>
      <div className="card">
        <h2>Share a moment ✨ {streak > 0 && <span className="pill">🔥 {streak} day snap streak</span>}</h2>
        <div className="seg">{LIFE.map(([k, l]) => <button key={k} className={life === k ? "on" : ""} onClick={() => pickLife(k)}>{l}</button>)}</div>
        <p className="muted">{LIFE_HELP[life]}</p>
        {!cam && !shot && <><button style={{ width: "100%" }} onClick={() => startCam()} disabled={life === "once" && !partner}>📸 Open camera</button>
          <p className="muted" style={{ margin: "10px 0 2px" }}>or choose a file</p><input type="file" accept={accept} onChange={addFile} disabled={busy || (life === "once" && !partner)} /></>}
        {cam && <div className="snapstage"><video ref={vref} playsInline muted className={facing === "user" ? "mirror" : ""} />
          {recording && <div className="calltop"><span className="pill">🔴 {String(Math.floor(secs / 60)).padStart(2, "0")}:{String(secs % 60).padStart(2, "0")} / 01:00</span></div>}
          {!recording && life !== "once" && <div className="modebar"><button className={mode === "photo" ? "" : "ghost"} onClick={() => switchMode("photo")}>Photo</button><button className={mode === "video" ? "" : "ghost"} onClick={() => switchMode("video")}>Video</button></div>}
          <div className="snapbar"><button className="ghost" onClick={stopCam} disabled={recording}>✕</button>
            {mode === "photo" ? <button className="shutter" onClick={snapPhoto} aria-label="Take photo" /> : recording ? <button className="shutter rec" onClick={stopRec} aria-label="Stop recording" /> : <button className="shutter redbtn" onClick={startRec} aria-label="Start recording" />}
            <button className="ghost" onClick={flip} disabled={recording}>🔄</button></div></div>}
        {shot && <>{shot.kind === "video" ? <video src={shot.url} controls playsInline loop autoPlay muted className="snapprev" /> : <img src={shot.url} alt="" className="snapprev" />}
          <input placeholder="Add a caption (optional)" value={cap} onChange={(e) => setCap(e.target.value)} />
          <div className="row"><button className="ghost" onClick={() => { setShot(null); startCam(); }}>Retake</button><button style={{ flex: 1 }} onClick={postShot} disabled={busy}>{busy ? "Sending…" : life === "once" ? "Send snap ➤" : life === "24h" ? "Post for 24h ➤" : "Save ➤"}</button></div></>}
        {!cam && !shot && <input placeholder="Caption for the next file (optional)" value={cap} onChange={(e) => setCap(e.target.value)} />}
        {busy && !shot && <p className="muted">Uploading…</p>}{err && <p className="err">{err}</p>}{note && <p className="muted">{note}</p>}
      </div>

      <div className="seg">{FILTERS.map(([k, l]) => <button key={k} className={filter === k ? "on" : ""} onClick={() => { setFilter(k); setLimit(20); }}>{l}{cnt(k) ? ` · ${cnt(k)}` : ""}</button>)}</div>

      <div className="row" style={{ margin: "4px 0 10px" }}><button className={onlySaved ? "" : "ghost"} onClick={() => setOnlySaved(!onlySaved)}>🔖 Saved reels ({saves.length})</button></div>
      {shown.filter((x) => !onlySaved || (x.k === "reel" && saves.some((v) => v.reel_id === x.r.id))).map((x) => {
        if (x.k === "reel") {
          const r = x.r, mine = r.author_id === me.id, myR = likes.find((l) => l.reel_id === r.id && l.user_id === me.id), saved = saves.some((v) => v.reel_id === r.id), cs = cmts.filter((c) => c.reel_id === r.id), counts = likes.filter((l) => l.reel_id === r.id).reduce((a, l) => ({ ...a, [l.emoji || "❤️"]: (a[l.emoji || "❤️"] || 0) + 1 }), {});
          return (
            <div className="card" key={x.id}>
              <p><b>{who(r.author_id)}</b> <span className="muted">· 🎬 kept · {ago(r.created_at)}</span></p>
              {urls[r.path] ? <Clip src={urls[r.path]} /> : <p className="muted">Loading…</p>}
              {r.caption && <p>{r.caption}</p>}
              <div className="row" style={{ flexWrap: "wrap" }}>{["❤️", "😂", "😍", "🔥", "😮", "😢"].map((e) => <button key={e} className={myR?.emoji === e || (myR && !myR.emoji && e === "❤️") ? "" : "ghost"} style={{ padding: "6px 10px" }} onClick={() => react(r, e)}>{e}{counts[e] ? " " + counts[e] : ""}</button>)}</div>
              <div className="row" style={{ marginTop: 6 }}><button className={saved ? "" : "ghost"} onClick={() => toggleSave(r)}>{saved ? "🔖 Saved" : "🔖 Save"}</button>
                <button className="ghost" onClick={() => setOpen(open === r.id ? null : r.id)}>💬 {cs.length}</button>{mine && <button className="ghost" onClick={() => delReel(r)}>🗑</button>}</div>
              {open === r.id && <>{cs.map((c) => <p key={c.id}><b>{who(c.user_id)}</b> {c.body}</p>)}
                <div className="row"><input placeholder="Add a comment…" value={text} onChange={(e) => setText(e.target.value)} /><button onClick={() => comment(r)}>Post</button></div></>}
            </div>);
        }
        if (x.k === "story") {
          const s = x.s, mine = s.author_id === me.id;
          return (
            <div className="card" key={x.id}>
              <p><b>{who(s.author_id)}</b> <span className="muted">· ⏳ {left(s.expires_at)} · {ago(s.created_at)}</span></p>
              {!urls[s.path] ? <p className="muted">Loading…</p> : s.kind === "video" ? <Clip src={urls[s.path]} /> : <img src={urls[s.path]} alt="" style={{ width: "100%", maxHeight: "72vh", objectFit: "contain", borderRadius: 18, background: "#000" }} />}
              {s.caption && <p>{s.caption}</p>}
              {mine && <button className="ghost" onClick={() => delStory(s)}>🗑 Delete now</button>}
            </div>);
        }
        const s = x.s, mine = s.sender_id === me.id;
        return mine
          ? <p key={x.id} className="muted">👻 You sent a snap{s.caption ? ` “${s.caption}”` : ""} · {ago(s.created_at)} · {s.viewed_at ? "Opened ✓" : fresh(s) ? "Delivered" : "Expired"}</p>
          : <div className="card row" key={x.id}><span style={{ flex: 1 }}>👻 New snap from {who(s.sender_id)} · <span className="muted">{ago(s.created_at)}</span></span><button onClick={() => openSnap(s)}>Open</button></div>;
      })}
      {shownAll.length > limit && <button className="ghost" style={{ width: "100%" }} onClick={() => setLimit(limit + 20)}>Show more</button>}
      {!shownAll.length && <p className="muted" style={{ textAlign: "center", marginTop: 20 }}>{filter === "all" ? "No moments yet — share the first one!" : "Nothing here yet."}</p>}

      {show && <div className="toast" style={{ background: "rgba(0,0,0,.95)" }} onClick={closeSnap}><div style={{ background: "none", border: 0, padding: 0 }}>
        <img src={show.url} alt="" style={{ maxWidth: "94vw", maxHeight: "74vh", borderRadius: 18 }} />{show.caption && <h2>{show.caption}</h2>}<p className="muted">Closes in {show.left}s · tap to close</p></div></div>}
    </>
  );
}
