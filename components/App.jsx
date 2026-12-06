"use client";
import { useEffect, useRef, useState, useCallback } from "react";
import "maplibre-gl/dist/maplibre-gl.css";
import { supabase } from "../lib/supabase";
import { Places, Search, Level, MySpace, Study, Fights, Surprises, Routine } from "./Rest";
import { Calendar, Money, Settings } from "./More";
import { Photos, Period, Vault, GlobeView } from "./Extras";
import { Chat, Music, Games } from "./Deep";

const MAIN = ["home", "chat", "call", "ai", "menu"];
const TABS = [["daily","Daily Q","❓"],["notes","Notes","💌"],["memories","Memories","📖"],["bucket","Bucket","🪣"],["photos","Photos","📷"],["music","Music","🎵"],["games","Games","🎮"],["map","Live map","📍"],["globe","Globe","🌍"],["calendar","Calendar","📅"],["places","Places","🍽"],["money","Money","💰"],["routine","Routine","✅"],["study","Study","📚"],["surprises","Surprises","🎁"],["fights","Talk it out","🕊"],["period","Period","🌸"],["vault","Vault","🔒"],["myspace","My space","🧘"],["level","Level","⭐"],["search","Search","🔎"],["settings","Settings","⚙️"]];
const MOODS = ["😍", "😊", "😌", "😴", "😢", "😡"];

export default function App() {
  const [session, setSession] = useState(undefined);
  const [me, setMe] = useState(null);
  const [partner, setPartner] = useState(null);
  const [tab, setTab] = useState("home");

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const loadProfiles = useCallback(async () => {
    if (!session) return;
    const { data } = await supabase.from("profiles").select("*");
    setMe(data?.find((p) => p.id === session.user.id) || null);
    setPartner(data?.find((p) => p.id !== session.user.id) || null);
  }, [session]);
  useEffect(() => { loadProfiles(); }, [loadProfiles]);

  if (session === undefined) return <div className="wrap muted">Loading…</div>;
  if (!session) return <Auth />;
  if (!me) return <div className="wrap muted">Loading…</div>;
  if (!me.couple_id) return <Pair onDone={loadProfiles} />;

  return (
    <div className="wrap">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1>Evertwo</h1>
        <button className="ghost" onClick={() => supabase.auth.signOut()}>Sign out</button>
      </div>
      {!partner && <Invite coupleId={me.couple_id} onPaired={loadProfiles} />}
      {tab === "home" && <Home me={me} partner={partner} />}
      {tab === "chat" && <Chat me={me} partner={partner} />}
      {tab === "places" && <Places me={me} />}
      {tab === "search" && <Search />}
      {tab === "level" && <Level />}
      {tab === "myspace" && <MySpace me={me} />}
      {tab === "study" && <Study me={me} partner={partner} />}
      {tab === "fights" && <Fights me={me} />}
      {tab === "surprises" && <Surprises me={me} />}
      {tab === "routine" && <Routine me={me} partner={partner} />}
      {tab === "menu" && <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>{TABS.map(([k, l, e]) => <button key={k} className="ghost" style={{ borderRadius: 18, padding: "16px 4px" }} onClick={() => setTab(k)}>{e}<br />{l}</button>)}</div>}
      {!MAIN.includes(tab) && tab !== "menu" && <button className="ghost" style={{ marginBottom: 10 }} onClick={() => setTab("menu")}>← All features</button>}
      {tab === "calendar" && <Calendar me={me} />}
      {tab === "money" && <Money me={me} partner={partner} />}
      {tab === "settings" && <Settings me={me} partner={partner} onChange={loadProfiles} />}
      {tab === "photos" && <Photos me={me} />}
      {tab === "music" && <Music me={me} partner={partner} />}
      {tab === "games" && <Games me={me} partner={partner} />}
      {tab === "period" && <Period me={me} partner={partner} />}
      {tab === "vault" && <Vault me={me} />}
      {tab === "globe" && <GlobeView me={me} partner={partner} />}
      {tab === "ai" && <TwinAI />}
      {tab === "map" && <LiveMap me={me} partner={partner} />}
      {tab === "call" && <Call partner={partner} />}
      {tab === "daily" && <Daily me={me} partner={partner} />}
      {tab === "notes" && <Notes me={me} />}
      {tab === "memories" && <Memories me={me} />}
      {tab === "bucket" && <Bucket me={me} />}
      <nav>
        {[["home", "Home"], ["chat", "Chat"], ["call", "Call"], ["ai", "AI"], ["menu", "☰ More"]].map(([k, l]) => (
          <button key={k} className={tab === k || (k === "menu" && !MAIN.includes(tab)) ? "on" : ""} onClick={() => setTab(k)}>{l}</button>
        ))}
      </nav>
    </div>
  );
}

function Auth() {
  const [mode, setMode] = useState("in");
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [msg, setMsg] = useState("");
  async function submit(e) {
    e.preventDefault(); setMsg("");
    const { error } = mode === "in"
      ? await supabase.auth.signInWithPassword({ email: f.email, password: f.password })
      : await supabase.auth.signUp({ email: f.email, password: f.password, options: { data: { name: f.name } } });
    if (error) setMsg(error.message);
    else if (mode === "up") setMsg("Account created. If asked, confirm your email, then sign in.");
  }
  return (
    <div className="wrap">
      <h1>Evertwo</h1>
      <p className="muted">A private space for two.</p>
      <form className="card" onSubmit={submit}>
        {mode === "up" && <input placeholder="Your name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />}
        <input type="email" placeholder="Email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required />
        <input type="password" placeholder="Password (min 6)" minLength={6} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required />
        {msg && <p className="err">{msg}</p>}
        <div className="row" style={{ marginTop: 8 }}>
          <button>{mode === "in" ? "Sign in" : "Create account"}</button>
          <button type="button" className="ghost" onClick={() => setMode(mode === "in" ? "up" : "in")}>
            {mode === "in" ? "New here?" : "Have an account?"}
          </button>
        </div>
      </form>
    </div>
  );
}

function Pair({ onDone }) {
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  async function create() {
    const { error } = await supabase.rpc("create_couple");
    error ? setErr(error.message) : onDone();
  }
  async function join(e) {
    e.preventDefault();
    const { error } = await supabase.rpc("join_couple", { code });
    error ? setErr(error.message) : onDone();
  }
  return (
    <div className="wrap">
      <h1>Connect with your partner</h1>
      <div className="card"><p>Start a new space and share the code.</p><button onClick={create}>Create our space</button></div>
      <form className="card" onSubmit={join}>
        <p>Or enter your partner’s code.</p>
        <input placeholder="INVITE CODE" value={code} onChange={(e) => setCode(e.target.value)} required />
        <button>Join</button>
      </form>
      {err && <p className="err">{err}</p>}
    </div>
  );
}

function Invite({ coupleId, onPaired }) {
  const [code, setCode] = useState("");
  useEffect(() => {
    supabase.from("couples").select("invite_code").eq("id", coupleId).single().then(({ data }) => setCode(data?.invite_code || ""));
  }, [coupleId]);
  return (
    <div className="card">
      <p>Share this code with your partner:</p>
      <h2>{code}</h2>
      <button className="ghost" onClick={onPaired}>Check if they joined</button>
    </div>
  );
}

function Home({ me, partner }) {
  const [moods, setMoods] = useState({});
  const [ann, setAnn] = useState(null);
  useEffect(() => {
    supabase.from("couples").select("anniversary").eq("id", me.couple_id).single().then(({ data }) => setAnn(data?.anniversary || ""));
  }, [me.couple_id]);
  async function saveAnn(v) {
    setAnn(v);
    await supabase.from("couples").update({ anniversary: v || null }).eq("id", me.couple_id);
  }
  const days = ann ? Math.floor((Date.now() - new Date(ann + "T00:00:00").getTime()) / 864e5) : null;
  let next = null;
  if (ann) {
    const a = new Date(ann + "T00:00:00"), n = new Date(); n.setHours(0, 0, 0, 0);
    let t = new Date(n.getFullYear(), a.getMonth(), a.getDate());
    if (t < n) t = new Date(n.getFullYear() + 1, a.getMonth(), a.getDate());
    next = Math.round((t - n) / 864e5);
  }
  useEffect(() => {
    const load = () => supabase.from("moods").select("*").then(({ data }) => setMoods(Object.fromEntries((data || []).map((m) => [m.user_id, m.mood]))));
    load();
    const ch = supabase.channel("moods").on("postgres_changes", { event: "*", schema: "public", table: "moods" }, load).subscribe();
    return () => supabase.removeChannel(ch);
  }, []);
  async function setMood(mood) {
    await supabase.from("moods").upsert({ user_id: me.id, couple_id: me.couple_id, mood, updated_at: new Date().toISOString() });
  }
  return (
    <>
      <div className="card">
        <p className="muted">Hello, {me.name} ♥ {partner ? partner.name : "waiting for your partner"}</p>
        <div className="row" style={{ justifyContent: "space-around" }}>
          <div>You<h2>{moods[me.id] || "–"}</h2></div>
          <div>{partner?.name || "Partner"}<h2>{(partner && moods[partner.id]) || "–"}</h2></div>
        </div>
      </div>
      <div className="card">
        <p className="muted">Our anniversary</p>
        <input type="date" value={ann || ""} onChange={(e) => saveAnn(e.target.value)} />
        {days !== null && days >= 0 && <p>♥ {days} days together{next !== null && (next === 0 ? " — happy anniversary! 🎉" : ` · next anniversary in ${next} days`)}</p>}
      </div>
      <div className="card"><p>How are you feeling?</p><div className="moods row">{MOODS.map((m) => <button key={m} onClick={() => setMood(m)}>{m}</button>)}</div></div>
    </>
  );
}

function Memories({ me }) {
  const [list, setList] = useState([]);
  const [f, setF] = useState({ title: "", note: "", happened_on: "" });
  const load = () => supabase.from("memories").select("*").order("happened_on", { ascending: false }).then(({ data }) => setList(data || []));
  useEffect(() => { load(); }, []);
  async function add(e) {
    e.preventDefault();
    await supabase.from("memories").insert({ title: f.title, note: f.note, happened_on: f.happened_on || undefined, couple_id: me.couple_id, author_id: me.id });
    setF({ title: "", note: "", happened_on: "" }); load();
  }
  return (
    <>
      <form className="card" onSubmit={add}>
        <input placeholder="Title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required />
        <textarea placeholder="What happened?" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        <input type="date" value={f.happened_on} onChange={(e) => setF({ ...f, happened_on: e.target.value })} />
        <button>Save memory</button>
      </form>
      {list.map((m) => (
        <div className="card" key={m.id}>
          <h2>{m.title}</h2><p className="muted">{m.happened_on}</p><p>{m.note}</p>
          <button className="ghost" onClick={async () => { await supabase.from("memories").delete().eq("id", m.id); load(); }}>Delete</button>
        </div>
      ))}
    </>
  );
}

function Bucket({ me }) {
  const [list, setList] = useState([]);
  const [t, setT] = useState("");
  const load = () => supabase.from("bucket_items").select("*").order("created_at").then(({ data }) => setList(data || []));
  useEffect(() => { load(); }, []);
  async function add(e) {
    e.preventDefault(); if (!t.trim()) return;
    await supabase.from("bucket_items").insert({ title: t.trim(), couple_id: me.couple_id }); setT(""); load();
  }
  return (
    <>
      <form className="row" onSubmit={add}><input placeholder="Add something to do together" value={t} onChange={(e) => setT(e.target.value)} /><button>Add</button></form>
      {list.map((b) => (
        <div className="card row" key={b.id}>
          <input type="checkbox" style={{ width: 20 }} checked={b.done} onChange={async () => { await supabase.from("bucket_items").update({ done: !b.done }).eq("id", b.id); load(); }} />
          <span className={b.done ? "done" : ""} style={{ flex: 1 }}>{b.title}</span>
          <button className="ghost" onClick={async () => { await supabase.from("bucket_items").delete().eq("id", b.id); load(); }}>✕</button>
        </div>
      ))}
    </>
  );
}

const QUESTIONS = [
  "What is your favourite memory of us so far?", "What small thing did I do recently that made you smile?",
  "Where would you take me for a surprise trip?", "What song reminds you of us?",
  "What is one thing you want us to try together this year?", "When did you first know you liked me?",
  "What does a perfect lazy day with me look like?", "What is something you admire about me?",
  "What is a dream you have not told me about?", "What meal would you cook for me?",
  "What is your favourite way I show love?", "What are you most grateful for this week?",
  "What is one thing we should never stop doing?", "Which moment made you feel closest to me?",
];
const today = () => new Date().toLocaleDateString("en-CA");
function Daily({ me, partner }) {
  const day = today();
  const q = QUESTIONS[Math.floor(new Date(day + "T00:00:00") / 864e5) % QUESTIONS.length];
  const [rows, setRows] = useState([]);
  const [text, setText] = useState("");
  const load = () => supabase.from("answers").select("*").eq("qdate", day).then(({ data }) => setRows(data || []));
  useEffect(() => { load(); }, []);
  const mine = rows.find((r) => r.user_id === me.id);
  const theirs = rows.find((r) => r.user_id !== me.id);
  async function submit(e) {
    e.preventDefault(); if (!text.trim()) return;
    await supabase.from("answers").insert({ couple_id: me.couple_id, user_id: me.id, qdate: day, question: q, answer: text.trim() });
    setText(""); load();
  }
  return (
    <>
      <div className="card"><p className="muted">Today’s question</p><h2>{q}</h2></div>
      {!mine ? (
        <form className="card" onSubmit={submit}>
          <textarea placeholder="Your answer (your partner sees it after you answer)" value={text} onChange={(e) => setText(e.target.value)} />
          <button>Submit</button>
        </form>
      ) : (
        <>
          <div className="card"><p className="muted">You</p><p>{mine.answer}</p></div>
          <div className="card"><p className="muted">{partner?.name || "Partner"}</p><p>{theirs ? theirs.answer : "Hasn’t answered yet…"}</p>
            <button className="ghost" onClick={load}>Refresh</button></div>
        </>
      )}
    </>
  );
}

function Notes({ me }) {
  const [list, setList] = useState([]);
  const [text, setText] = useState("");
  useEffect(() => {
    const load = () => supabase.from("love_notes").select("*").order("created_at", { ascending: false }).then(({ data }) => setList(data || []));
    load();
    const ch = supabase.channel("notes").on("postgres_changes", { event: "*", schema: "public", table: "love_notes" }, load).subscribe();
    return () => supabase.removeChannel(ch);
  }, []);
  async function add(e) {
    e.preventDefault(); if (!text.trim()) return;
    await supabase.from("love_notes").insert({ body: text.trim(), couple_id: me.couple_id, author_id: me.id }); setText("");
  }
  return (
    <>
      <form className="card" onSubmit={add}>
        <textarea placeholder="Leave a love note for your partner…" value={text} onChange={(e) => setText(e.target.value)} />
        <button>Send note 💌</button>
      </form>
      {list.map((n) => (
        <div className="card" key={n.id}>
          <p className="muted">{n.author_id === me.id ? "You" : "Your partner"} · {new Date(n.created_at).toLocaleString()}</p>
          <p>{n.body}</p>
          {n.author_id === me.id && <button className="ghost" onClick={() => supabase.from("love_notes").delete().eq("id", n.id)}>Delete</button>}
        </div>
      ))}
    </>
  );
}

function Call({ partner }) {
  const roomRef = useRef(null);
  const remoteBox = useRef(null);
  const localBox = useRef(null);
  const [state, setState] = useState("idle");
  const [err, setErr] = useState("");
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);

  const attach = (track, box) => {
    const el = track.attach();
    el.style.cssText = "width:100%;border-radius:16px;background:#000";
    box.current?.appendChild(el);
  };
  const detach = (track) => track.detach().forEach((e) => e.remove());

  async function join() {
    setErr(""); setState("connecting");
    try {
      const { data } = await supabase.auth.getSession();
      const res = await fetch("/api/livekit-token", { method: "POST", headers: { Authorization: "Bearer " + data.session.access_token } });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Could not start call");
      const { Room, RoomEvent } = await import("livekit-client");
      const room = new Room({ adaptiveStream: true });
      roomRef.current = room;
      room.on(RoomEvent.TrackSubscribed, (t) => attach(t, remoteBox));
      room.on(RoomEvent.TrackUnsubscribed, detach);
      room.on(RoomEvent.LocalTrackPublished, (pub) => { if (pub.track?.kind === "video") attach(pub.track, localBox); });
      room.on(RoomEvent.Disconnected, () => setState("idle"));
      await room.connect(j.url, j.token);
      await room.localParticipant.setMicrophoneEnabled(true);
      await room.localParticipant.setCameraEnabled(true);
      setMic(true); setCam(true); setState("live");
    } catch (e) {
      setErr(e.message || "Call failed"); setState("idle");
      roomRef.current?.disconnect();
    }
  }
  function leave() { roomRef.current?.disconnect(); if (remoteBox.current) remoteBox.current.innerHTML = ""; if (localBox.current) localBox.current.innerHTML = ""; setState("idle"); }
  useEffect(() => () => roomRef.current?.disconnect(), []);

  return (
    <>
      <div className="card">
        <h2>Video call</h2>
        <p className="muted">Both of you press “Join call” to meet in your private room.</p>
        {state !== "live" && <button onClick={join} disabled={state === "connecting"}>{state === "connecting" ? "Connecting…" : "Join call"}</button>}
        {state === "live" && (
          <div className="row">
            <button className="ghost" onClick={() => { roomRef.current.localParticipant.setMicrophoneEnabled(!mic); setMic(!mic); }}>{mic ? "Mute" : "Unmute"}</button>
            <button className="ghost" onClick={() => { roomRef.current.localParticipant.setCameraEnabled(!cam); setCam(!cam); }}>{cam ? "Camera off" : "Camera on"}</button>
            <button onClick={leave}>Leave</button>
          </div>
        )}
        {err && <p className="err">{err}</p>}
      </div>
      <div ref={remoteBox} />
      <p className="muted" style={{ display: state === "live" ? "block" : "none" }}>{partner?.name || "Your partner"} appears above when they join. You:</p>
      <div ref={localBox} style={{ maxWidth: 180 }} />
    </>
  );
}

function km(a, b) {
  const r = (x) => (x * Math.PI) / 180, R = 6371;
  const d = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(d));
}
function LiveMap({ me, partner }) {
  const box = useRef(null), mapRef = useRef(null), libRef = useRef(null), markers = useRef({}), fitted = useRef(false);
  const watch = useRef(null), lastSent = useRef(0);
  const [locs, setLocs] = useState({});
  const [sharing, setSharing] = useState(false);
  const [err, setErr] = useState("");
  const key = process.env.NEXT_PUBLIC_MAPTILER_KEY;

  useEffect(() => {
    let dead = false;
    (async () => {
      const ml = (await import("maplibre-gl")).default;
      if (dead || !box.current) return;
      libRef.current = ml;
      mapRef.current = new ml.Map({
        container: box.current, center: [78.9, 20.6], zoom: 3,
        style: `https://api.maptiler.com/maps/streets-v2/style.json?key=${key}`,
      });
      mapRef.current.addControl(new ml.NavigationControl(), "top-right");
      setLocs((l) => ({ ...l }));
    })();
    const load = () => supabase.from("locations").select("*").then(({ data }) => {
      const o = {}; (data || []).forEach((r) => (o[r.user_id] = r));
      setLocs(o); setSharing(!!o[me.id]);
    });
    load();
    const ch = supabase.channel("locs").on("postgres_changes", { event: "*", schema: "public", table: "locations" }, load).subscribe();
    return () => { dead = true; supabase.removeChannel(ch); stop(false); mapRef.current?.remove(); mapRef.current = null; };
  }, []);

  useEffect(() => {
    const map = mapRef.current, ml = libRef.current;
    if (!map || !ml) return;
    const ids = Object.keys(locs);
    Object.keys(markers.current).forEach((id) => { if (!locs[id]) { markers.current[id].remove(); delete markers.current[id]; } });
    ids.forEach((id) => {
      const p = [locs[id].lng, locs[id].lat];
      if (!markers.current[id]) {
        const el = document.createElement("div");
        el.style.cssText = `width:18px;height:18px;border-radius:50%;border:3px solid #fff;background:${id === me.id ? "#C21A8B" : "#2b7fff"};box-shadow:0 0 0 4px rgba(194,26,139,.25)`;
        markers.current[id] = new ml.Marker({ element: el }).setLngLat(p).addTo(map);
      } else markers.current[id].setLngLat(p);
    });
    if (ids.length && !fitted.current) {
      fitted.current = true;
      if (ids.length === 1) map.flyTo({ center: [locs[ids[0]].lng, locs[ids[0]].lat], zoom: 14 });
      else { const b = new ml.LngLatBounds(); ids.forEach((id) => b.extend([locs[id].lng, locs[id].lat])); map.fitBounds(b, { padding: 70, maxZoom: 15 }); }
    }
  }, [locs]);

  function start() {
    setErr("");
    if (!navigator.geolocation) return setErr("Location is not supported on this device.");
    watch.current = navigator.geolocation.watchPosition(
      async (pos) => {
        if (Date.now() - lastSent.current < 5000) return;
        lastSent.current = Date.now();
        const { error } = await supabase.from("locations").upsert({
          user_id: me.id, couple_id: me.couple_id, lat: pos.coords.latitude, lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy, updated_at: new Date().toISOString(),
        });
        if (error) setErr(error.message);
      },
      (e) => { setErr(e.code === 1 ? "Location permission was denied." : e.message); stop(true); },
      { enableHighAccuracy: true, maximumAge: 5000 }
    );
    setSharing(true);
  }
  async function stop(remove) {
    if (watch.current != null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
    if (remove) { await supabase.from("locations").delete().eq("user_id", me.id); setSharing(false); }
  }
  const mine = locs[me.id], theirs = Object.values(locs).find((l) => l.user_id !== me.id);

  return (
    <>
      <div className="card">
        <h2>Live location</h2>
        <p className="muted">You only appear on the map while sharing. Stop any time.</p>
        <button onClick={sharing ? () => stop(true) : start}>{sharing ? "Stop sharing" : "Share my location"}</button>
        {mine && theirs && <p>♥ {km(mine, theirs).toFixed(1)} km apart</p>}
        {!theirs && <p className="muted">{partner?.name || "Your partner"} isn’t sharing right now.</p>}
        {theirs && <p className="muted">{partner?.name || "Partner"} updated {new Date(theirs.updated_at).toLocaleTimeString()}</p>}
        {err && <p className="err">{err}</p>}
        {!key && <p className="err">Map key missing: set NEXT_PUBLIC_MAPTILER_KEY.</p>}
      </div>
      <div ref={box} style={{ height: 380, borderRadius: 18, overflow: "hidden" }} />
    </>
  );
}

function TwinAI() {
  const [msgs, setMsgs] = useState([{ role: "assistant", content: "Hi! I’m Twin AI. Ask me for date ideas, a sweet message, gift ideas, or relationship advice 💞" }]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function send(e) {
    e.preventDefault();
    const content = text.trim(); if (!content || busy) return;
    const next = [...msgs, { role: "user", content }];
    setMsgs(next); setText(""); setBusy(true); setErr("");
    try {
      const { data } = await supabase.auth.getSession();
      const res = await fetch("/api/twin-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + data.session.access_token },
        body: JSON.stringify({ messages: next.slice(1) }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Something went wrong");
      setMsgs([...next, { role: "assistant", content: j.reply }]);
    } catch (e2) { setErr(e2.message); }
    setBusy(false);
  }
  return (
    <>
      <div>{msgs.map((m, i) => <div key={i} className={"bub" + (m.role === "user" ? " me" : "")} style={{ whiteSpace: "pre-wrap" }}>{m.content}</div>)}
        {busy && <div className="bub muted">Twin AI is thinking…</div>}</div>
      {err && <p className="err">{err}</p>}
      <form className="row" onSubmit={send}><input placeholder="Ask Twin AI…" value={text} onChange={(e) => setText(e.target.value)} /><button disabled={busy}>Send</button></form>
    </>
  );
}
