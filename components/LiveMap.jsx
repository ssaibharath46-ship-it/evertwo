"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";

const KEY = process.env.NEXT_PUBLIC_MAPTILER_KEY;
const LAYERS = [["streets-v2", "🗺 Map"], ["hybrid", "🛰 Satellite"], ["globe", "🌍 3D Globe"]];
const CATS = [["home", "🏠", "Home"], ["college", "🎓", "College"], ["office", "💼", "Office"], ["gym", "🏋️", "Gym"], ["cafe", "☕", "Café"], ["other", "📍", "Other"]];
const catIcon = (c) => (CATS.find((x) => x[0] === c) || CATS[5])[1];
const hav = (a, b) => { const r = (x) => (x * Math.PI) / 180, d = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2; return 12742 * Math.asin(Math.sqrt(d)); };
const fmtKm = (k) => (k < 1 ? Math.round(k * 1000) + " m" : k.toFixed(1) + " km");
const ago = (t) => { const s = (Date.now() - new Date(t)) / 1000; return s < 60 ? "just now" : s < 3600 ? Math.round(s / 60) + " min ago" : s < 86400 ? Math.round(s / 3600) + " h ago" : Math.round(s / 86400) + " d ago"; };
const gmaps = (p) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
async function geocode(q) { try { const r = await fetch(`https://api.maptiler.com/geocoding/${encodeURIComponent(q)}.json?key=${KEY}&limit=6`); const j = await r.json(); return (j.features || []).map((f) => ({ name: f.place_name, text: f.text, lng: f.center[0], lat: f.center[1] })); } catch { return []; } }
async function reverse(p) { try { const r = await fetch(`https://api.maptiler.com/geocoding/${p.lng},${p.lat}.json?key=${KEY}&limit=1`); const j = await r.json(); return j.features?.[0]?.place_name || ""; } catch { return ""; } }

/* Location sharing that keeps running while the app is open (used by App) */
export function useShare(me) {
  const [sharing, setSharing] = useState(false), [err, setErr] = useState("");
  const w = useRef(null), last = useRef({ t: 0, h: 0, pt: null });
  const stop = useCallback(async (remove = true) => {
    if (w.current != null) navigator.geolocation.clearWatch(w.current);
    w.current = null; setSharing(false);
    try { localStorage.setItem("ev_share", "0"); } catch {}
    if (remove && me) await supabase.from("locations").delete().eq("user_id", me.id);
  }, [me?.id]);
  const start = useCallback(() => {
    if (!me?.couple_id || w.current != null) return;
    if (!navigator.geolocation) return setErr("Location is not supported on this device.");
    setErr("");
    w.current = navigator.geolocation.watchPosition(async (pos) => {
      const now = Date.now(); if (now - last.current.t < 5000) return; last.current.t = now;
      const { latitude: lat, longitude: lng, accuracy } = pos.coords;
      const { error } = await supabase.from("locations").upsert({ user_id: me.id, couple_id: me.couple_id, lat, lng, accuracy, updated_at: new Date().toISOString() });
      if (error) return setErr(error.message);
      const p = last.current.pt;
      if (!p || hav(p, { lat, lng }) > 0.04 || now - last.current.h > 120000) { last.current.pt = { lat, lng }; last.current.h = now; supabase.from("location_history").insert({ user_id: me.id, couple_id: me.couple_id, lat, lng, accuracy }); }
    }, (e) => { setErr(e.code === 1 ? "Location permission was denied. Allow it in your browser’s site settings." : e.message); stop(true); }, { enableHighAccuracy: true, maximumAge: 5000 });
    setSharing(true); try { localStorage.setItem("ev_share", "1"); } catch {}
  }, [me?.id, me?.couple_id]);
  useEffect(() => {
    if (!me?.couple_id) return;
    let on = false; try { on = localStorage.getItem("ev_share") === "1"; } catch {}
    if (on) start();
    return () => { if (w.current != null) navigator.geolocation.clearWatch(w.current); w.current = null; };
  }, [me?.id, me?.couple_id]);
  return { sharing, start, stop, err };
}

/* Reusable map: markers, route line, playback marker, layer switch (Map / Satellite / 3D Globe), locate button */
function MapView({ height = 400, markers = [], route = null, playPos = null, fit = 0, fly = null, onClick }) {
  const box = useRef(null), mapRef = useRef(null), mlRef = useRef(null), mk = useRef([]), pm = useRef(null), urlRef = useRef("");
  const [layer, setLayer] = useState("streets-v2"), [ready, setReady] = useState(false);
  const R = useRef({}); R.current = { layer, route, onClick };
  const styleUrl = (l) => `https://api.maptiler.com/maps/${l === "globe" ? "streets-v2" : l}/style.json?key=${KEY}`;
  const drawRoute = () => {
    const m = mapRef.current; if (!m || !m.isStyleLoaded()) return;
    const r = R.current.route, data = { type: "Feature", geometry: { type: "LineString", coordinates: r && r.length > 1 ? r : [] } };
    if (m.getSource("route")) m.getSource("route").setData(data);
    else { m.addSource("route", { type: "geojson", data }); m.addLayer({ id: "route-line", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#E0209B", "line-width": 5, "line-opacity": 0.9 } }); }
  };
  useEffect(() => {
    let dead = false;
    (async () => {
      const ml = (await import("maplibre-gl")).default; if (dead || !box.current) return;
      mlRef.current = ml; urlRef.current = styleUrl("streets-v2");
      const m = new ml.Map({ container: box.current, center: [78.5, 20.5], zoom: 3.2, style: urlRef.current }); mapRef.current = m;
      m.on("style.load", () => { m.setProjection({ type: R.current.layer === "globe" ? "globe" : "mercator" }); drawRoute(); });
      m.on("click", (e) => R.current.onClick && R.current.onClick(e.lngLat));
      setReady(true);
    })();
    return () => { dead = true; mapRef.current?.remove(); mapRef.current = null; };
  }, []);
  useEffect(() => {
    const m = mapRef.current; if (!m) return; const u = styleUrl(layer);
    if (u !== urlRef.current) { urlRef.current = u; m.setStyle(u); } else m.setProjection({ type: layer === "globe" ? "globe" : "mercator" });
  }, [layer]);
  useEffect(() => { drawRoute(); }, [route, ready]);
  useEffect(() => {
    const m = mapRef.current, ml = mlRef.current; if (!m || !ml) return;
    mk.current.forEach((x) => x.remove()); mk.current = [];
    markers.forEach((p) => {
      const el = document.createElement("div");
      if (p.emoji) { el.textContent = p.emoji; el.style.cssText = "font-size:26px;line-height:1;cursor:pointer"; if (p.pulse) el.classList.add("pulsemk"); }
      else el.style.cssText = `width:18px;height:18px;border-radius:50%;border:3px solid #fff;background:${p.color};box-shadow:0 0 0 5px ${p.color}55`;
      mk.current.push(new ml.Marker({ element: el }).setLngLat([p.lng, p.lat]).setPopup(new ml.Popup({ offset: 14 }).setText(p.label || "")).addTo(m));
    });
  }, [JSON.stringify(markers), ready]);
  useEffect(() => {
    const m = mapRef.current, ml = mlRef.current; if (!m || !ml) return;
    pm.current?.remove(); pm.current = null;
    if (playPos) { const el = document.createElement("div"); el.textContent = "🚗"; el.style.fontSize = "26px"; pm.current = new ml.Marker({ element: el }).setLngLat(playPos).addTo(m); }
  }, [playPos?.[0], playPos?.[1], ready]);
  useEffect(() => { if (fly && mapRef.current) mapRef.current.flyTo({ center: [fly.lng, fly.lat], zoom: fly.zoom || 14, speed: 1.4 }); }, [fly?.n]);
  useEffect(() => {
    const m = mapRef.current, ml = mlRef.current; if (!m || !ml || !fit) return;
    const pts = [...(route || []), ...markers.map((p) => [p.lng, p.lat])]; if (!pts.length) return;
    if (pts.length === 1) return m.flyTo({ center: pts[0], zoom: 14 });
    const b = new ml.LngLatBounds(); pts.forEach((p) => b.extend(p)); m.fitBounds(b, { padding: 60, maxZoom: 16 });
  }, [fit, ready]);
  const locate = () => navigator.geolocation?.getCurrentPosition((p) => mapRef.current?.flyTo({ center: [p.coords.longitude, p.coords.latitude], zoom: 15 }), () => alert("Allow location access to find yourself on the map."));
  const next = () => setLayer(LAYERS[(LAYERS.findIndex((l) => l[0] === layer) + 1) % LAYERS.length][0]);
  return (
    <div style={{ position: "relative" }}>
      <div ref={box} style={{ height, borderRadius: 20, overflow: "hidden" }} />
      <div className="mapctl"><button className="ghost" onClick={next} title="Change map layer">⧉</button><button className="ghost" onClick={locate} title="Find me">◎</button></div>
      <span className="pill" style={{ position: "absolute", left: 10, bottom: 10 }}>{LAYERS.find((l) => l[0] === layer)[1]}</span>
    </div>
  );
}

export function LiveMap({ me, partner, share, go, onCall }) {
  const [tab, setTab] = useState("map"), [locs, setLocs] = useState({}), [places, setPlaces] = useState([]);
  const [fly, setFly] = useState(null), [fit, setFit] = useState(0), [meet, setMeet] = useState(null), [msg, setMsg] = useState("");
  const [who, setWho] = useState("me"), [range, setRange] = useState("today");
  const key = KEY, name = partner?.name || "Partner";
  const loadLocs = () => supabase.from("locations").select("*").then(({ data }) => { const o = {}; (data || []).forEach((r) => (o[r.user_id] = r)); setLocs(o); });
  const loadPlaces = () => supabase.from("places").select("*").order("created_at").then(({ data }) => setPlaces(data || []));
  useEffect(() => {
    loadLocs(); loadPlaces();
    const ch = supabase.channel("livemap").on("postgres_changes", { event: "*", schema: "public", table: "locations" }, loadLocs).on("postgres_changes", { event: "*", schema: "public", table: "places" }, loadPlaces).subscribe();
    return () => supabase.removeChannel(ch);
  }, []);
  const [pingMode, setPingMode] = useState(false), [pings, setPings] = useState([]), pingCh = useRef(null);
  const addPing = (p) => { const id = Date.now() + Math.random(); setPings((x) => [...x, { ...p, id }]); setTimeout(() => setPings((x) => x.filter((y) => y.id !== id)), 15000); };
  useEffect(() => {
    const ch = supabase.channel("ping-" + me.couple_id, { config: { broadcast: { self: false } } });
    ch.on("broadcast", { event: "ping" }, ({ payload }) => { addPing(payload); setFly({ lat: payload.lat, lng: payload.lng, zoom: 6, n: Date.now() }); }).subscribe();
    pingCh.current = ch; return () => supabase.removeChannel(ch);
  }, []);
  const sendPing = (ll) => { const p = { lat: ll.lat, lng: ll.lng, name: me.name }; addPing(p); pingCh.current?.send({ type: "broadcast", event: "ping", payload: p }); };
  const mine = locs[me.id], theirs = partner && locs[partner.id];
  const fitted = useRef(false);
  useEffect(() => { if ((mine || theirs) && !fitted.current) { fitted.current = true; setFit((f) => f + 1); } }, [!!mine, !!theirs]);
  const dist = mine && theirs ? hav(mine, theirs) : null, eta = dist != null ? Math.max(1, Math.round((dist / 30) * 60)) : null;
  const flyTo = (p, zoom) => setFly({ lat: p.lat, lng: p.lng, zoom, n: Date.now() });
  const gotoTab = (t) => { setTab(t); setMsg(""); };
  const live = theirs && Date.now() - new Date(theirs.updated_at) < 5 * 60 * 1000;
  const mkr = [
    ...(mine ? [{ lat: mine.lat, lng: mine.lng, color: "#D81B8F", label: "You" }] : []),
    ...(theirs ? [{ lat: theirs.lat, lng: theirs.lng, color: "#2b7fff", label: name }] : []),
    ...(meet ? [{ lat: meet.lat, lng: meet.lng, emoji: "🤝", label: "Meeting point" }] : []),
    ...places.map((p) => ({ lat: p.lat, lng: p.lng, emoji: catIcon(p.category), label: p.name })),
    ...pings.map((p) => ({ lat: p.lat, lng: p.lng, emoji: "📍", pulse: true, label: p.name + " pinged here" })),
  ];
  const locateMe = () => { if (mine) return flyTo(mine, 15); navigator.geolocation?.getCurrentPosition((p) => flyTo({ lat: p.coords.latitude, lng: p.coords.longitude }, 15), () => setMsg("Allow location access to find yourself.")); };
  const locatePartner = () => (theirs ? flyTo(theirs, 15) : setMsg(`${name} hasn’t shared their location yet.`));
  const meeting = () => { if (!mine || !theirs) return setMsg("Both of you need to be sharing your location to find a meeting point."); const m = { lat: (mine.lat + theirs.lat) / 2, lng: (mine.lng + theirs.lng) / 2 }; setMeet(m); flyTo(m, 12); setMsg(`Meeting point is about ${fmtKm(dist / 2)} from each of you.`); };

  const header = (
    <div className="card row" style={{ justifyContent: "space-between" }}>
      <div className="row"><div className="pair2"><div className="avatar" style={{ width: 40, height: 40, fontSize: 16 }}>{me.name[0].toUpperCase()}</div><div className="avatar b" style={{ width: 40, height: 40, fontSize: 16, marginLeft: -12 }}>{name[0].toUpperCase()}</div></div>
        <div><b>Live Together Map</b><div className="muted" style={{ fontSize: 12 }}>{partner ? name : "Partner · not paired yet"} · {theirs ? (live ? "● Live" : "seen " + ago(theirs.updated_at)) : "not sharing"}</div></div></div>
      <label className="switch"><input type="checkbox" checked={share.sharing} onChange={(e) => (e.target.checked ? share.start() : share.stop(true))} /><i /></label>
    </div>
  );

  return (
    <>
      <div className="seg">{[["map", "🗺 Map"], ["track", "🕑 Track"], ["partner", "👤 Partner"], ["places", "♡ Places"]].map(([k, l]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => gotoTab(k)}>{l}</button>)}</div>
      {!key && <p className="err">Set NEXT_PUBLIC_MAPTILER_KEY in Vercel.</p>}
      {share.err && <p className="err">{share.err}</p>}
      {tab === "map" && <>
        {header}
        <div className="mapgrid">
          <MapView height={420} markers={mkr} fly={fly} fit={fit} onClick={pingMode ? sendPing : undefined} />
          <div>
            {!theirs && <div className="card muted">💡 {partner ? `${name} hasn’t shared their location yet.` : "Connect with your partner to see them here."}</div>}
            <div className="card row" style={{ justifyContent: "space-between" }}>
              <div><b>{eta != null ? `~${eta} min by car` : "—"}</b><div className="muted" style={{ fontSize: 12 }}>To reach {name} · {dist != null ? fmtKm(dist) + " away" : "— away"} (estimate)</div></div>
              <button disabled={!theirs} onClick={() => window.open(gmaps(theirs), "_blank")}>Get Directions ›</button></div>
            <div className="mapbtns">
              <button className="ghost" onClick={locateMe}>🧍<br />Locate Me</button><button className="ghost" onClick={locatePartner}>💞<br />Locate Partner</button><button className="ghost" onClick={meeting}>🤝<br />Meeting Point</button>
              <button className="ghost" onClick={() => onCall("video")} disabled={!partner}>🎥<br />Video Call</button><button className="ghost" onClick={() => onCall("voice")} disabled={!partner}>📞<br />Voice Call</button><button className="ghost" onClick={() => go("notes")}>💌<br />Love Note</button>
            </div>
            <button className={pingMode ? "" : "ghost"} style={{ width: "100%", marginBottom: 12 }} onClick={() => setPingMode(!pingMode)}>📡 {pingMode ? "Ping mode ON — tap the map to show " + name + " a spot" : "Ping a spot on the globe for " + name}</button>
            {meet && <div className="card"><p>{msg}</p><button className="ghost" onClick={() => window.open(gmaps(meet), "_blank")}>Open meeting point in Google Maps</button> <button className="ghost" onClick={() => setMeet(null)}>Clear</button></div>}
            {msg && !meet && <p className="muted">{msg}</p>}
          </div>
        </div>
      </>}
      {tab === "track" && <Track {...{ me, partner, who, setWho, range, setRange, name, share }} />}
      {tab === "partner" && <>
        <div className="card row" style={{ justifyContent: "space-between" }}>
          <div className="row"><div className="avatar b" style={{ width: 56, height: 56, fontSize: 22 }}>{name[0].toUpperCase()}</div><div><b style={{ fontSize: 18 }}>{name}</b><div className="muted">{partner ? "Connected ❤️" : "Not paired yet"}</div></div></div>
          <button className="ghost" onClick={() => go("chat")}>♡</button></div>
        <div className="tiles">{[["Status", theirs ? (live ? "Live" : "Idle") : "Not sharing"], ["Updated", theirs ? ago(theirs.updated_at) : "—"], ["Away from you", dist != null ? fmtKm(dist) : "—"], ["Drive ETA", eta != null ? "~" + eta + " min" : "—"]].map(([a, b]) => <div className="card tile" key={a}><b>{b}</b><div className="muted">{a}</div></div>)}</div>
        {!theirs && <div className="card muted">📍 Location not shared yet — ask {name} to turn on sharing.</div>}
        <div className="slist">
          {[["👁", "View Live Location", () => { gotoTab("map"); if (theirs) setTimeout(() => flyTo(theirs, 15), 400); }], ["🛣", "Today’s Route", () => { setWho("partner"); setRange("today"); gotoTab("track"); }], ["📍", "Important Places", () => gotoTab("places")], ["🎥", "Video Call", () => onCall("video")], ["📞", "Voice Call", () => onCall("voice")], ["🧭", `Directions to ${name}`, () => theirs && window.open(gmaps(theirs), "_blank")]].map(([i, t, f]) => (
            <button className="srow" key={t} onClick={f}><span className="sico">{i}</span><span className="stxt"><b>{t}</b></span><span className="chev">›</span></button>))}
          <label className="srow" style={{ cursor: "pointer" }}><span className="sico">📡</span><span className="stxt"><b>Share My Location</b></span><label className="switch"><input type="checkbox" checked={share.sharing} onChange={(e) => (e.target.checked ? share.start() : share.stop(true))} /><i /></label></label>
        </div>
      </>}
      {tab === "places" && <Places {...{ me, partner, places, loadPlaces, mine, name, flyTo, goMap: (p) => { gotoTab("map"); setTimeout(() => flyTo(p, 16), 500); } }} />}
    </>
  );
}

function Track({ me, partner, who, setWho, range, setRange, name, share }) {
  const [pts, setPts] = useState([]), [idx, setIdx] = useState(0), [playing, setPlaying] = useState(false), [speed, setSpeed] = useState(1), [addr, setAddr] = useState({}), [fit, setFit] = useState(0), [loading, setLoading] = useState(true);
  const uid = who === "me" ? me.id : partner?.id;
  useEffect(() => {
    if (!uid) { setPts([]); setLoading(false); return; }
    setLoading(true); setPlaying(false); setIdx(0);
    const from = range === "today" ? new Date(new Date().setHours(0, 0, 0, 0)) : new Date(Date.now() - (range === "week" ? 7 : 30) * 864e5);
    supabase.from("location_history").select("lat,lng,created_at").eq("user_id", uid).gte("created_at", from.toISOString()).order("created_at").limit(2000)
      .then(({ data }) => { setPts(data || []); setLoading(false); setFit((f) => f + 1); });
  }, [uid, range]);
  useEffect(() => { setAddr({}); if (pts.length) { reverse(pts[0]).then((a) => setAddr((x) => ({ ...x, s: a }))); reverse(pts[pts.length - 1]).then((a) => setAddr((x) => ({ ...x, e: a }))); } }, [pts.length]);
  useEffect(() => { if (!playing) return; const t = setInterval(() => setIdx((i) => { if (i >= pts.length - 1) { setPlaying(false); return i; } return i + 1; }), 700 / speed); return () => clearInterval(t); }, [playing, speed, pts.length]);
  const route = pts.map((p) => [p.lng, p.lat]);
  const km = pts.reduce((a, p, i) => (i ? a + hav(pts[i - 1], p) : 0), 0);
  const dur = pts.length > 1 ? (new Date(pts[pts.length - 1].created_at) - new Date(pts[0].created_at)) / 60000 : 0;
  const tm = (p) => new Date(p.created_at).toLocaleString([], range === "today" ? { hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const step = Math.max(1, Math.ceil(pts.length / 10));
  return (
    <>
      <div className="seg">{[["today", "Today"], ["week", "Week"], ["month", "Month"]].map(([k, l]) => <button key={k} className={range === k ? "on" : ""} onClick={() => setRange(k)}>{l}</button>)}</div>
      <div className="seg" style={{ maxWidth: 260 }}>{[["me", "You"], ["partner", name]].map(([k, l]) => <button key={k} className={who === k ? "on" : ""} onClick={() => setWho(k)}>{l}</button>)}</div>
      <MapView height={340} route={route} playPos={pts[idx] ? [pts[idx].lng, pts[idx].lat] : null} fit={fit} />
      <div className="card row" style={{ marginTop: 10 }}>
        <button onClick={() => { if (idx >= pts.length - 1) setIdx(0); setPlaying(!playing); }} disabled={pts.length < 2}>{playing ? "⏸" : "▶"}</button>
        <input type="range" min="0" max={Math.max(0, pts.length - 1)} value={idx} onChange={(e) => { setIdx(+e.target.value); setPlaying(false); }} style={{ flex: 1 }} />
        <select value={speed} onChange={(e) => setSpeed(+e.target.value)} style={{ width: 70 }}>{[1, 2, 4].map((s) => <option key={s} value={s}>{s}x</option>)}</select></div>
      {loading ? <p className="muted">Loading…</p> : !pts.length ? <div className="card muted">No tracking data yet. {who === "me" ? (share.sharing ? "Location is on — move around and your route will appear here." : <>Turn on location to start recording your route. <button style={{ marginTop: 8 }} onClick={() => share.start()}>📍 Enable location</button></>) : `${name} needs to turn on Share My Location.`}</div> : <>
        <div className="tiles">{[["Distance", fmtKm(km)], ["Duration", dur >= 60 ? (dur / 60).toFixed(1) + " h" : Math.round(dur) + " min"], ["Points", pts.length], ["Now showing", pts[idx] ? tm(pts[idx]) : "—"]].map(([a, b]) => <div className="card tile" key={a}><b>{b}</b><div className="muted">{a}</div></div>)}</div>
        <h3>Timeline</h3>
        <div className="card">
          <p>🟢 <b>Started</b> · {tm(pts[0])}<br /><span className="muted">{addr.s || "…"}</span></p>
          {pts.filter((_, i) => i % step === 0 && i > 0 && i < pts.length - 1).map((p, i) => <p key={i} className="muted">• {tm(p)}</p>)}
          {pts.length > 1 && <p>🔴 <b>Latest</b> · {tm(pts[pts.length - 1])}<br /><span className="muted">{addr.e || "…"}</span></p>}</div></>}
      {who === "me" && pts.length > 0 && <button className="ghost" onClick={async () => { if (window.confirm("Delete your saved route history?")) { await supabase.from("location_history").delete().eq("user_id", me.id); setPts([]); } }}>🗑 Clear my route history</button>}
      <p className="muted">Routes are saved only while someone shares their location, kept for 30 days, and visible only to the two of you.</p>
    </>
  );
}

function Places({ me, partner, places, loadPlaces, mine, name, flyTo, goMap }) {
  const [photo, setPhoto] = useState(null), [thumbs, setThumbs] = useState({}), [sub, setSub] = useState("mine"), [adding, setAdding] = useState(false), [f, setF] = useState({ name: "", category: "home" }), [pos, setPos] = useState(null), [q, setQ] = useState(""), [res, setRes] = useState([]), [err, setErr] = useState(""), [fly, setFly] = useState(null);
  useEffect(() => { const t = q.trim(); if (t.length < 2) return setRes([]); const id = setTimeout(async () => setRes(await geocode(t)), 350); return () => clearTimeout(id); }, [q]);
  useEffect(() => { const ps = places.filter((p) => p.photo_path); if (!ps.length) return setThumbs({}); supabase.storage.from("photos").createSignedUrls(ps.map((p) => p.photo_path), 3600).then(({ data }) => setThumbs(Object.fromEntries(ps.map((p, i) => [p.id, data?.[i]?.signedUrl])))); }, [places]);
  const isMine = (p) => !p.created_by || p.created_by === me.id;
  const list = places.filter((p) => (sub === "mine" ? isMine(p) : sub === "partner" ? !isMine(p) : p.favorite));
  async function save() {
    if (!pos || !f.name.trim()) return setErr("Pick a location and give it a name.");
    let photo_path = null;
    if (photo) {
      if (photo.size > 5 * 1024 * 1024) return setErr("Photo must be under 5 MB.");
      photo_path = `${me.couple_id}/place-${Date.now()}-${photo.name.replace(/[^\w.-]/g, "_")}`;
      const up = await supabase.storage.from("photos").upload(photo_path, photo, { contentType: photo.type });
      if (up.error) return setErr(/row-level|violates/i.test(up.error.message) ? "Storage is full — free up space in Settings › Storage & Data." : up.error.message);
    }
    const { error } = await supabase.from("places").insert({ couple_id: me.couple_id, created_by: me.id, name: f.name.trim(), category: f.category, lat: pos.lat, lng: pos.lng, photo_path });
    if (error) return setErr(error.message);
    setPhoto(null); setAdding(false); setPos(null); setF({ name: "", category: "home" }); setQ(""); setErr(""); loadPlaces();
  }
  const useHere = () => navigator.geolocation?.getCurrentPosition((p) => { const c = { lat: p.coords.latitude, lng: p.coords.longitude }; setPos(c); setFly({ ...c, zoom: 15, n: Date.now() }); }, () => setErr("Allow location access first."));
  return (
    <>
      <div className="seg">{[["mine", "My Places"], ["partner", `${name}’s`], ["fav", "Favorites"]].map(([k, l]) => <button key={k} className={sub === k ? "on" : ""} onClick={() => setSub(k)}>{l}</button>)}</div>
      {!adding && <button style={{ marginBottom: 12 }} onClick={() => setAdding(true)}>＋ Add Place</button>}
      {adding && <div className="card">
        <h2>Add a place</h2>
        <input placeholder="🔍 Search a place or address" value={q} onChange={(e) => setQ(e.target.value)} />
        {res.length > 0 && <div className="slist" style={{ marginBottom: 8 }}>{res.map((r, i) => <button key={i} className="srow" onClick={() => { setPos({ lat: r.lat, lng: r.lng }); setF((x) => ({ ...x, name: x.name || r.text })); setFly({ lat: r.lat, lng: r.lng, zoom: 15, n: Date.now() }); setRes([]); setQ(""); }}><span className="sico">📍</span><span className="stxt"><b>{r.text}</b><small>{r.name}</small></span></button>)}</div>}
        <div className="row" style={{ marginBottom: 8 }}><button className="ghost" onClick={useHere}>◎ Use my current location</button><span className="muted">or tap the map</span></div>
        <MapView height={240} markers={pos ? [{ ...pos, emoji: "📍", label: "New place" }] : []} fly={fly} onClick={(ll) => setPos({ lat: ll.lat, lng: ll.lng })} />
        <input placeholder="Name (e.g. Home, College, Office)" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} style={{ marginTop: 10 }} />
        <p className="muted" style={{ margin: "8px 0 0" }}>Attach a photo (optional)</p><input type="file" accept="image/*" onChange={(e) => setPhoto(e.target.files?.[0] || null)} />
        <div className="row" style={{ flexWrap: "wrap", margin: "6px 0" }}>{CATS.map(([k, i, l]) => <button key={k} className={f.category === k ? "" : "ghost"} style={{ padding: "8px 12px" }} onClick={() => setF({ ...f, category: k })}>{i} {l}</button>)}</div>
        {err && <p className="err">{err}</p>}
        <div className="row"><button onClick={save} disabled={!pos}>Save place</button><button className="ghost" onClick={() => { setAdding(false); setPos(null); setErr(""); }}>Cancel</button></div></div>}
      {list.map((p) => (
        <div className="card row" key={p.id}>
          {thumbs[p.id] ? <img src={thumbs[p.id]} alt="" style={{ width: 54, height: 54, borderRadius: 14, objectFit: "cover" }} /> : <span style={{ fontSize: 26 }}>{catIcon(p.category)}</span>}
          <span style={{ flex: 1 }}><b>{p.name}</b><br /><span className="muted">{p.category}{mine ? " · " + fmtKm(hav(mine, p)) + " from you" : ""}</span></span>
          <button className="ghost" title="Favorite" onClick={async () => { await supabase.from("places").update({ favorite: !p.favorite }).eq("id", p.id); loadPlaces(); }}>{p.favorite ? "♥" : "♡"}</button>
          <button className="ghost" title="Show on map" onClick={() => goMap(p)}>🗺</button>
          <button className="ghost" title="Directions" onClick={() => window.open(gmaps(p), "_blank")}>➜</button>
          {isMine(p) && <button className="ghost" title="Delete" onClick={async () => { await supabase.from("places").delete().eq("id", p.id); loadPlaces(); }}>🗑</button>}
        </div>))}
      {!list.length && !adding && <p className="muted" style={{ textAlign: "center", marginTop: 30 }}>{sub === "fav" ? "No favorites yet — tap ♡ on a place." : sub === "partner" ? `${name} hasn’t saved any places yet.` : "No places saved yet — add Home, College, Office…"}</p>}
    </>
  );
}

/* Asks for location permission once, explains why, and starts sharing/tracking when allowed */
export function LocationPrompt({ share, partner }) {
  const [state, setState] = useState(null), [msg, setMsg] = useState("");
  useEffect(() => {
    let alive = true;
    (async () => {
      if (!navigator.geolocation) return;
      let seen = false, pref = null;
      try { seen = !!localStorage.getItem("ev_locdismiss"); pref = localStorage.getItem("ev_share"); } catch {}
      let st = "prompt";
      try { if (navigator.permissions) st = (await navigator.permissions.query({ name: "geolocation" })).state; } catch {}
      if (!alive) return;
      if (st === "granted") setState(pref === "1" || seen ? null : "ready");
      else if (st === "denied") setState(seen ? null : "denied");
      else setState(seen ? null : "prompt");
    })();
    return () => { alive = false; };
  }, []);
  const close = () => { try { localStorage.setItem("ev_locdismiss", "1"); } catch {} setState(null); };
  const allow = () => {
    setMsg("");
    navigator.geolocation.getCurrentPosition(
      () => { share.start(); setState(null); },
      (e) => { if (e.code === 1) setState("denied"); else setMsg("Couldn’t get your location. Check that location is turned on for your device."); },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };
  if (!state) return null;
  const name = partner?.name || "your partner";
  return (
    <div className="toast"><div style={{ maxWidth: 360 }}>
      <div className="big">📍</div>
      {state === "denied" ? <>
        <h2>Location is blocked</h2>
        <p className="muted">To use Live Map and Track, allow location for Evertwo: tap the 🔒 icon next to the web address → <b>Site settings</b> → <b>Location</b> → <b>Allow</b>, then reload this page.</p>
        <button onClick={() => location.reload()}>I’ve allowed it — reload</button> <button className="ghost" onClick={close}>Not now</button>
      </> : <>
        <h2>Turn on location?</h2>
        <p className="muted">Evertwo uses your location to show you and {name} on the live map and to save your route in Track. Only the two of you can see it, you can stop sharing any time, and routes are deleted after 30 days.</p>
        <div className="row" style={{ justifyContent: "center" }}><button onClick={allow}>{state === "ready" ? "Start sharing" : "Allow location"}</button><button className="ghost" onClick={close}>Not now</button></div>
        {msg && <p className="err">{msg}</p>}
        <p className="muted" style={{ fontSize: 12 }}>Tracking works while Evertwo is open. Browsers pause it when the app is closed or the screen is locked.</p>
      </>}
    </div></div>
  );
}
