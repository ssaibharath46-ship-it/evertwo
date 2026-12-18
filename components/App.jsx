"use client";
import { useEffect, useRef, useState, useCallback } from "react";
import "maplibre-gl/dist/maplibre-gl.css";
import { supabase, onBusy, getPending } from "../lib/supabase";
import { Search, MySpace, Study, Fights, Surprises, Routine } from "./Rest";
import { Level } from "./Level";
import { MemoriesHub } from "./MemoriesHub";
import { Moments } from "./Moments";
import { Hangout, parseInvite } from "./Hangout";
import { cachedLevel, refreshLevel, currentTitle, activeRing, ringStyle } from "./rewards";
import { Calendar, Money } from "./More";
import { Settings, LockScreen, applyPrefs, getPref, setPref } from "./SettingsHub";
import { useNotifs, NotificationCenter, ActivityHistory, MiniFeed, ago } from "./Inbox";
import { Decide, Lists, Gifts, PinnedTiles } from "./Everyday";
import { registerSW } from "./Push";
import { Period, setupVault, PairByPhone, CompleteProfile } from "./Extras";
import { LiveMap, useShare, LocationPrompt } from "./LiveMap";
import { FutureLetters, Journey } from "./Premium";
import { Chat } from "./Deep";

function usePresence(me, tab) {
  const [peer, setPeer] = useState(null);
  const chRef = useRef(null), st = useRef({ tab, typing: false });
  const track = () => { try { chRef.current?.track({ tab: st.current.tab, typing: st.current.typing, at: Date.now() }); } catch {} };
  useEffect(() => {
    if (!me?.couple_id) return;
    const ch = supabase.channel("presence-" + me.couple_id, { config: { presence: { key: me.id } } }); chRef.current = ch;
    ch.on("presence", { event: "sync" }, () => { const o = Object.entries(ch.presenceState()).find(([k]) => k !== me.id); setPeer(o ? o[1][0] : null); })
      .subscribe((status) => { if (status === "SUBSCRIBED") track(); });
    return () => { supabase.removeChannel(ch); chRef.current = null; setPeer(null); };
  }, [me?.id, me?.couple_id]);
  useEffect(() => { st.current.tab = tab; track(); }, [tab]);
  const setTyping = (v) => { if (st.current.typing === v) return; st.current.typing = v; track(); };
  return { peer, setTyping };
}
function TopBar() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let t; const off = onBusy((n) => { clearTimeout(t); if (n > 0) t = setTimeout(() => setOn(true), 120); else setOn(false); });
    return () => { off(); clearTimeout(t); };
  }, []);
  return on ? <div className="topbar"><i /></div> : null;
}
function Loader({ label }) {
  return <div className="loader"><div className="logo pulse"><img src="/logo-mark.svg" alt="" draggable="false" /></div><div className="bar"><i /></div><div className="lines"><i /><i /><i /></div><p className="muted">{label || "Loading…"}</p></div>;
}
function useCount(n) {
  const [v, setV] = useState(0);
  useEffect(() => { if (n == null) return; let i = 0; const step = Math.max(1, Math.ceil(n / 40)); const t = setInterval(() => { i += step; if (i >= n) { setV(n); clearInterval(t); } else setV(i); }, 25); return () => clearInterval(t); }, [n]);
  return v;
}
const MAIN = ["home", "chat", "call", "ai", "menu"];
const SECTIONS = [
  ["Us", [["level","Level","🏆"],["activity","Activity","🕘"],["journey","Our journey","🗺"],["letters","Future letters","⏳"],["daily","Daily Q","❓"],["notes","Love notes","💌"],["fights","Talk it out","🕊"]]],
  ["Plans & memories", [["memories","Memories","📖"],["calendar","Calendar","📅"],["bucket","Bucket list","🌟"],["lists","Lists","🛒"],["decide","Decide","🎡"],["gifts","Wishlist & gifts","🎁"],["routine","Routine","✅"],["surprises","Surprises","🎁"],["money","Money","💰"],["map","Live map","📍"]]],
  ["Together", [["moments","Moments","📸"],["hangout","Date / Hangout","🎮"],["study","Study","📚"]]],
  ["My space", [["myspace","My space","🧘"],["period","Period","🌸"],["search","Search","🔎"],["settings","Settings","⚙️"]]],
];
/* Old section names still work (e.g. from links or the live map): they open the merged page on the right tab. */
const ALIAS = { reels: ["moments", "video"], stories: ["moments", "all"], snaps: ["moments", "snap"], photos: ["memories", "photos"], globe: ["memories", "globe"], places: ["memories", "places"], music: ["hangout", "listen"], games: ["hangout", "games"], vault: ["myspace", "vault"] };
const META = { chat: ["💬", "Chat"], call: ["📞", "Video call"], ai: ["🤖", "Twin AI"], ...Object.fromEntries(SECTIONS.flatMap(([, i]) => i.map(([k, l, e]) => [k, [e, l]]))) };
const MOODS = ["😍", "😊", "😌", "😴", "😢", "😡"];

export default function App() {
  const [session, setSession] = useState(undefined);
  const [me, setMe] = useState(null);
  const [partner, setPartner] = useState(null);
  const [tab, setTab] = useState("home");
  const [loaded, setLoaded] = useState(false);
  const [locked, setLocked] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [start, setStart] = useState(null), [hangReq, setHangReq] = useState(null), [invite, setInvite] = useState(null);
  const nav = (k) => { const a = ALIAS[k]; if (a) { setStart({ tab: a[0], sub: a[1] }); setTab(a[0]); } else { setStart(null); setTab(k); } };
  const sub = (t) => (start && start.tab === t ? start.sub : undefined);
  const [switching, setSwitching] = useState(false);
  useEffect(() => {
    setSwitching(true);
    let done = false, saw = false; const start = Date.now();
    const finish = () => { if (!done) { done = true; setSwitching(false); } };
    const off = onBusy((n) => { if (n > 0) saw = true; else if (saw) setTimeout(finish, Math.max(150, 350 - (Date.now() - start))); });
    const t1 = setTimeout(() => { if (getPending() === 0) finish(); }, 450);
    const t2 = setTimeout(finish, 3500);
    return () => { off(); clearTimeout(t1); clearTimeout(t2); };
  }, [tab]);
  const [skipPhone, setSkipPhone] = useState(() => typeof window !== "undefined" && !!localStorage.getItem("ev_skipphone"));
  useEffect(() => { applyPrefs(); if (getPref("lock", "")) setLocked(true); }, []);
  const [toast, setToast] = useState(null);
  useEffect(() => {
    if (!me?.couple_id) return;
    const ch = supabase.channel("signals").on("postgres_changes", { event: "INSERT", schema: "public", table: "signals" }, (p) => {
      if (p.new.sender_id === me.id) return;
      setToast(p.new.kind);
      if (p.new.kind.startsWith("call_")) { navigator.vibrate?.([300, 150, 300, 150, 300]); setTimeout(() => setToast((t) => (t && t.startsWith("call_") ? null : t)), 45000); }
      if (getPref("notif", false) && typeof Notification !== "undefined" && Notification.permission === "granted" && document.hidden) new Notification(TOAST[p.new.kind][1]);
    }).subscribe();
    return () => supabase.removeChannel(ch);
  }, [me?.id, me?.couple_id]);

  useEffect(() => {
    if (!me?.couple_id) return;
    let t;
    const ch = supabase.channel("invites").on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (p) => {
      if (p.new.sender_id === me.id) return;
      const inv = parseInvite(p.new.body); if (!inv) return;
      setInvite(inv); clearTimeout(t); t = setTimeout(() => setInvite(null), 25000);
    }).subscribe();
    return () => { clearTimeout(t); supabase.removeChannel(ch); };
  }, [me?.id, me?.couple_id]);
  useEffect(() => { if (!hangReq) return; const t = setTimeout(() => setHangReq(null), 600); return () => clearTimeout(t); }, [hangReq]); // one-shot request
  const joinInvite = (inv) => { setInvite(null); setHangReq({ ...inv, n: Date.now() }); if (tab !== "call" && tab !== "hangout") setTab("chat"); };

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session)).catch(() => setSession(null));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const loadProfiles = useCallback(async () => {
    if (!session) return;
    const { data } = await supabase.from("profiles").select("*");
    setMe(data?.find((p) => p.id === session.user.id) || null);
    setPartner(data?.find((p) => p.id !== session.user.id) || null);
    setLoaded(true);
  }, [session]);
  useEffect(() => { setLoaded(false); }, [session?.user?.id]);
  useEffect(() => { if (session && loaded && !me) supabase.auth.signOut(); }, [session, loaded, me]);
  useEffect(() => { loadProfiles(); }, [loadProfiles]);
  const share = useShare(me);
  const [callReq, setCallReq] = useState(null);
  const { peer, setTyping } = usePresence(me, tab);
  const nf = useNotifs(me, partner);
  const [bell, setBell] = useState(false);
  useEffect(() => { registerSW(); }, []);
  useEffect(() => {
    if (!me?.id) return;
    const ping = () => supabase.from("profiles").update({ last_seen: new Date().toISOString(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone }).eq("id", me.id).then(() => {});
    ping(); const t = setInterval(ping, 60000); const v = () => { if (!document.hidden) ping(); };
    document.addEventListener("visibilitychange", v);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", v); };
  }, [me?.id]);
  const startCall = (mode) => { setCallReq({ mode, ring: true, n: Date.now() }); setTab("call"); };

  if (locked) return <LockScreen onUnlock={() => setLocked(false)} />;
  if (session === undefined) return <div className="wrap"><Loader /></div>;
  if (!session) return <Auth />;
  if (!me) return <div className="wrap"><Loader label="Getting your space ready…" /><div style={{ textAlign: "center" }}><button className="ghost" onClick={() => supabase.auth.signOut()}>Back to login</button></div></div>;
  if (!me.phone && !skipPhone) return <CompleteProfile me={me} onDone={loadProfiles} onSkip={() => { localStorage.setItem("ev_skipphone", "1"); setSkipPhone(true); }} />;
  if (!me.couple_id) return <Pair onDone={loadProfiles} />;

  return (
    <div className={"wrap" + (navOpen ? " navopen" : "")}>
      <TopBar />
      {bell && <NotificationCenter nf={nf} partner={partner} onGo={nav} onClose={() => setBell(false)} onHistory={() => nav("activity")} />}
      <LocationPrompt share={share} partner={partner} />
      {navOpen && <div className="sidebg" onClick={() => setNavOpen(false)} />}
      <aside className={"side" + (navOpen ? " open" : "")}>
        <div className="brand" style={{ marginBottom: 14 }}><div className="logo"><img src="/logo-mark.svg" alt="" draggable="false" /></div><span className="brandtxt">Evertwo</span></div>
        {[["Main", [["home", "Home", "🏠"], ["chat", "Chat", "💬"], ["call", "Video call", "📞"], ["ai", "Twin AI", "🤖"]]], ...SECTIONS].map(([t, items]) => (
          <div key={t}><h3>{t}</h3>{items.map(([k, l, e]) => <button key={k} className={"sidebtn" + (tab === k ? " on" : "")} title={l} onClick={() => { nav(k); if (window.innerWidth < 900) setNavOpen(false); }}><span className="si">{e}</span><span className="sl">{l}</span></button>)}</div>
        ))}
      </aside>
      <div className="top"><div className="brand"><button className="ghost menubtn" onClick={() => setNavOpen(!navOpen)} aria-label="Menu">☰</button><div className="logo"><img src="/logo-mark.svg" alt="" draggable="false" /></div>Evertwo</div><div className="row"><button className="ghost" title="Search" onClick={() => nav("search")}>🔎</button>
        <button className="ghost" title="Light / dark" onClick={() => setPref("theme", document.documentElement.dataset.theme === "light" ? "dark" : "light")}>🌓</button>
        <button className="ghost bell" title="Notifications" onClick={() => setBell(true)}>🔔{nf.unread > 0 && <b className="badge">{nf.unread > 9 ? "9+" : nf.unread}</b>}</button>
        <button className="ghost" onClick={() => nav("settings")}>⚙️</button></div></div>
      {!partner && <Invite coupleId={me.couple_id} onPaired={loadProfiles} />}
      {invite && <div className="invite"><span style={{ flex: 1 }}>{invite.panel === "listen" ? "🎵" : "🎮"} {partner?.name || "Your partner"} wants to {invite.label}</span><button style={{ padding: "6px 14px" }} onClick={() => joinInvite(invite)}>Join</button><button className="ghost" style={{ padding: "6px 10px" }} onClick={() => setInvite(null)}>✕</button></div>}
      <div className="screen" key={tab}>
        {switching && <div className="skelwrap">{[0, 1, 2, 3].map((i) => <div className="skelcard" key={i}><div className="skel line w40" /><div className="skel line" /><div className="skel line w70" /></div>)}</div>}
      {tab === "home" && <Home me={me} partner={partner} setTab={nav} peer={peer} />}
      {tab === "chat" && <Chat me={me} partner={partner} onCall={startCall} peer={peer} onTyping={setTyping} hangReq={hangReq} />}
      {tab === "moments" && <Moments me={me} partner={partner} start={sub("moments")} />}
      {tab === "hangout" && <Hangout me={me} partner={partner} req={hangReq || (sub("hangout") ? { panel: sub("hangout"), n: 1 } : null)} />}
      {tab === "activity" && <ActivityHistory me={me} partner={partner} />}
      {tab === "lists" && <Lists me={me} />}
      {tab === "decide" && <Decide me={me} partner={partner} go={nav} />}
      {tab === "gifts" && <Gifts me={me} partner={partner} />}
      {tab === "letters" && <FutureLetters me={me} partner={partner} />}
      {tab === "journey" && <Journey me={me} partner={partner} />}
      {tab === "search" && <Search />}
      {tab === "level" && <Level me={me} partner={partner} go={nav} />}
      {tab === "myspace" && <MySpace me={me} start={sub("myspace")} />}
      {tab === "study" && <Study me={me} partner={partner} />}
      {tab === "fights" && <Fights me={me} />}
      {tab === "surprises" && <Surprises me={me} />}
      {tab === "routine" && <Routine me={me} partner={partner} />}
      {tab === "menu" && SECTIONS.map(([t, items]) => <div key={t}><h3>{t}</h3><div className="grid">{items.map(([k, l, e]) => <button key={k} onClick={() => nav(k)}><span>{e}</span>{l}</button>)}</div></div>)}
      {tab !== "home" && tab !== "menu" && META[tab] && <div className="pagehead">{!MAIN.includes(tab) && <button className="ghost" onClick={() => setTab("menu")}>‹</button>}<h2>{META[tab][0]} {META[tab][1]}</h2></div>}
      {tab === "menu" && <h2 style={{ marginBottom: 0 }}>Everything together ✨</h2>}
      {tab === "calendar" && <Calendar me={me} />}
      {tab === "money" && <Money me={me} partner={partner} />}
      {tab === "settings" && <Settings me={me} partner={partner} onChange={loadProfiles} />}
      {tab === "period" && <Period me={me} partner={partner} />}
      {tab === "ai" && <TwinAI />}
      {tab === "map" && <LiveMap me={me} partner={partner} share={share} go={nav} onCall={startCall} />}
      {tab === "call" && <Call me={me} partner={partner} req={callReq} onUsed={() => setCallReq(null)} hangReq={hangReq} />}
      {tab === "daily" && <Daily me={me} partner={partner} />}
      {tab === "notes" && <Notes me={me} />}
      {tab === "memories" && <MemoriesHub me={me} partner={partner} start={sub("memories")} />}
      {tab === "bucket" && <Bucket me={me} />}
      </div>
      <nav>
        {[["home", "🏠", "Home"], ["chat", "💬", "Chat"], ["call", "📞", "Call"], ["ai", "🤖", "Twin"], ["menu", "☰", "More"]].map(([k, i, l]) => (
          <button key={k} className={tab === k || (k === "menu" && !MAIN.includes(tab)) ? "on" : ""} onClick={() => nav(k)}><span>{i}</span>{l}</button>
        ))}
      </nav>
      {toast && (toast.startsWith("call_")
        ? <div className="toast"><div><div className="big">{TOAST[toast][0]}</div><h2>{partner?.name || "Your partner"} is calling</h2><p className="muted">{toast === "call_voice" ? "Voice call" : "Video call"}</p>
            <div className="row" style={{ justifyContent: "center" }}><button onClick={() => { setCallReq({ mode: toast === "call_voice" ? "voice" : "video", ring: false, n: Date.now() }); setTab("call"); setToast(null); }}>Join</button><button className="ghost" onClick={() => setToast(null)}>Decline</button></div></div></div>
        : <div className="toast" onClick={() => setToast(null)}><div><div className="big">{TOAST[toast][0]}</div><h2>{TOAST[toast][1]}</h2><button>Close</button></div></div>)}
    </div>
  );
}

function Auth() {
  const [mode, setMode] = useState("in");
  const [f, setF] = useState({ name: "", phone: "", email: "", password: "", pin: "", pin2: "" });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function google() {
    setMsg("");
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: window.location.origin } });
    if (error) setMsg(/provider|not enabled|unsupported/i.test(error.message) ? "Google sign-in isn’t switched on yet. Ask the app owner to enable it in Supabase." : error.message);
  }
  async function submit(e) {
    e.preventDefault(); setMsg("");
    if (mode === "up") {
      const digits = f.phone.replace(/\D/g, "");
      if (digits.length < 8 || digits.length > 15) return setMsg("Enter a valid mobile number with country code.");
      if (!/^\d{4,8}$/.test(f.pin)) return setMsg("Vault PIN must be 4–8 digits.");
      if (f.pin !== f.pin2) return setMsg("The two Vault PINs don’t match.");
    }
    setBusy(true);
    if (mode === "in") {
      const { error } = await supabase.auth.signInWithPassword({ email: f.email, password: f.password });
      if (error) setMsg(error.message);
    } else {
      const { data, error } = await supabase.auth.signUp({ email: f.email, password: f.password, options: { data: { name: f.name, phone: f.phone.replace(/[^\d+]/g, "") } } });
      if (error) setMsg(error.message);
      else if (data.session) { const e2 = await setupVault(data.user.id, f.pin); if (e2) setMsg("Account created, but the Vault PIN could not be saved: " + e2.message); }
      else setMsg("Account created! Confirm your email, sign in, and set your Vault PIN when you first open the Vault.");
    }
    setBusy(false);
  }
  return (
    <div className="wrap" style={{ paddingTop: 40 }}>
      <div style={{ textAlign: "center", marginBottom: 22 }}>
        <div className="logo" style={{ width: 72, height: 72, borderRadius: 22, margin: "0 auto 14px" }}><img src="/logo-mark.svg" alt="" draggable="false" /></div>
        <h1 className="display">Your love, <em>everything</em> together.</h1>
        <p className="muted">Chat, share memories, plan meet-ups, play games — one private space built just for two.</p>
      </div>
      <div className="row" style={{ marginBottom: 12 }}>
        <button className={mode === "in" ? "" : "ghost"} style={{ flex: 1 }} onClick={() => setMode("in")}>Sign in</button>
        <button className={mode === "up" ? "" : "ghost"} style={{ flex: 1 }} onClick={() => setMode("up")}>Create account</button>
      </div>
      <form className="card" onSubmit={submit}>
        <h2>{mode === "in" ? "Welcome back ❤️" : "Start your story ✨"}</h2>
        <button type="button" className="gbtn" onClick={google}><svg width="18" height="18" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.5 30.2 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.8 6.1C12.3 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z"/><path fill="#FBBC05" d="M10.4 28.7A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.9-4.7l-7.8-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l7.8-6.1z"/><path fill="#34A853" d="M24 48c6.2 0 11.6-2 15.4-5.6l-7.5-5.8c-2.1 1.4-4.7 2.3-7.9 2.3-6.3 0-11.7-4.1-13.6-9.8l-7.8 6.1C6.5 42.6 14.6 48 24 48z"/></svg>Continue with Google</button>
        <p className="muted" style={{ textAlign: "center", margin: "10px 0" }}>or use email</p>
        {mode === "up" && <input placeholder="Your name" value={f.name} onChange={set("name")} required />}
        {mode === "up" && <input type="tel" placeholder="Mobile number, e.g. +91 98765 43210" value={f.phone} onChange={set("phone")} required />}
        {mode === "up" && <p className="muted">Your number is only used so your partner can find you. It is never shown to anyone else.</p>}
        <input type="email" placeholder="Email" value={f.email} onChange={set("email")} required />
        <input type="password" placeholder="Password (min 6)" minLength={6} value={f.password} onChange={set("password")} required />
        {mode === "up" && <>
          <input type="password" inputMode="numeric" placeholder="Secret Vault PIN (4–8 digits)" value={f.pin} onChange={set("pin")} required />
          <input type="password" inputMode="numeric" placeholder="Confirm Vault PIN" value={f.pin2} onChange={set("pin2")} required />
          <p className="muted">The Vault PIN locks your private notes and photos. If you forget it, they can’t be recovered — not even by us.</p></>}
        {msg && <p className={msg.startsWith("Account created") ? "muted" : "err"}>{msg}</p>}
        <button style={{ width: "100%", marginTop: 8 }} disabled={busy}>{busy ? "Please wait…" : mode === "in" ? "Sign in" : "Create account"}</button>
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
      <PairByPhone onDone={onDone} />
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

const QUOTES = ["Distance means so little when someone means everything.", "Every love story is beautiful, but ours is my favourite.", "Wherever you are, my heart is with you.", "You are my today and all of my tomorrows.", "Together is my favourite place to be.", "Two hearts, one story, endless chapters.", "In a sea of people, my eyes will always search for you."];
const TOAST = { hug: ["🤗", "A hug is waiting for you"], touch: ["💞", "Your partner is thinking of you"], miss: ["💓", "Someone misses you"], call_voice: ["📞", "Incoming voice call"], call_video: ["🎥", "Incoming video call"] };
const STATUSES = ["💬 Free to chat", "📞 Free to call", "📚 Studying", "💼 At work", "😴 Resting", "🥺 Missing you"];
const wxIcon = (c) => (c === 0 ? "☀️" : c <= 3 ? "⛅" : c <= 48 ? "🌫" : c <= 67 ? "🌧" : c <= 77 ? "❄️" : c <= 82 ? "🌦" : "⛈");
function Home({ me, partner, setTab, peer }) {
  const [moods, setMoods] = useState({});
  const [ann, setAnn] = useState(null);
  const [events, setEvents] = useState([]);
  const [cnt, setCnt] = useState({ hug: 0, touch: 0, miss: 0 }), [pp, setPp] = useState(partner), [loc, setLoc] = useState(null), [wx, setWx] = useState(null), [myStatus, setMyStatus] = useState(me.status || "");
  const [sent, setSent] = useState("");
  const [burst, setBurst] = useState(null);
  const [store, setStore] = useState(null), [lv, setLv] = useState(() => cachedLevel());
  useEffect(() => { refreshLevel().then((c) => c && setLv(c)); }, []);
  useEffect(() => {
    supabase.from("couples").select("anniversary").eq("id", me.couple_id).single().then(({ data }) => setAnn(data?.anniversary || ""));
    supabase.from("events").select("*").gte("starts_on", new Date().toLocaleDateString("en-CA")).order("starts_on").limit(3).then(({ data }) => setEvents(data || []));
    supabase.from("signals").select("kind").in("kind", ["hug", "touch", "miss"]).limit(5000).then(({ data }) => { const c = { hug: 0, touch: 0, miss: 0 }; (data || []).forEach((x) => c[x.kind]++); setCnt(c); });
    supabase.rpc("my_storage_summary").then(({ data }) => setStore(data));
    const load = () => supabase.from("moods").select("*").then(({ data }) => setMoods(Object.fromEntries((data || []).map((m) => [m.user_id, m.mood]))));
    load();
    const ch = supabase.channel("moods").on("postgres_changes", { event: "*", schema: "public", table: "moods" }, load).subscribe();
    return () => supabase.removeChannel(ch);
  }, [me.couple_id]);
  useEffect(() => {
    if (!partner) return;
    const load = async () => {
      const [{ data: p }, { data: l }] = await Promise.all([supabase.from("profiles").select("name,status,status_at,last_seen,tz").eq("id", partner.id).single(), supabase.from("locations").select("lat,lng").eq("user_id", partner.id).maybeSingle()]);
      if (p) setPp(p); setLoc(l || null);
    };
    load(); const t = setInterval(load, 30000); return () => clearInterval(t);
  }, [partner?.id]);
  useEffect(() => {
    if (!loc) return setWx(null);
    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lng}&current_weather=true`).then((r) => r.json()).then((j) => j.current_weather && setWx(j.current_weather)).catch(() => {});
  }, [loc ? Math.round(loc.lat * 10) : null, loc ? Math.round(loc.lng * 10) : null]);
  async function setStatus(st) { setMyStatus(st); await supabase.from("profiles").update({ status: st || null, status_at: new Date().toISOString() }).eq("id", me.id); }
  async function saveAnn(v) { setAnn(v); await supabase.from("couples").update({ anniversary: v || null }).eq("id", me.couple_id); }
  async function setMood(mood) { await supabase.from("moods").upsert({ user_id: me.id, couple_id: me.couple_id, mood, updated_at: new Date().toISOString() }); }
  async function send(kind) {
    const { error } = await supabase.from("signals").insert({ couple_id: me.couple_id, sender_id: me.id, kind });
    setSent(error ? error.message : "Sent ❤️"); if (!error) { setBurst(kind === "hug" ? "🤗" : kind === "touch" ? "❤️" : "🥺"); setTimeout(() => setBurst(null), 1200); } setTimeout(() => setSent(""), 2000);
    if (!error) setCnt((c) => ({ ...c, [kind]: c[kind] + 1 }));
  }
  const days = ann ? Math.floor((Date.now() - new Date(ann + "T00:00:00").getTime()) / 864e5) : null;
  let next = null;
  if (ann) { const a = new Date(ann + "T00:00:00"), n = new Date(); n.setHours(0, 0, 0, 0); let t = new Date(n.getFullYear(), a.getMonth(), a.getDate()); if (t < n) t = new Date(n.getFullYear() + 1, a.getMonth(), a.getDate()); next = Math.round((t - n) / 864e5); }
  const shown = useCount(days !== null && days >= 0 ? days : null);
  const hour = new Date().getHours(), greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const quote = QUOTES[Math.floor(Date.now() / 864e5) % QUOTES.length];
  const ini = (n) => (n || "?").trim().charAt(0).toUpperCase();
  return (
    <div className="home">
      {store && store.media / store.quota >= 0.9 && <div className="card warn" onClick={() => setTab("settings")}>⚠️ Storage {store.media >= store.quota ? "is full — uploads are blocked" : "is almost full"} ({Math.round((store.media / store.quota) * 100)}%). Tap to clean up in Settings › Storage &amp; Data.</div>}
      <div className="card hero">
        <div className="floaty">{[8, 22, 36, 52, 66, 80, 92].map((l, i) => <span key={i} className="fh" style={{ left: l + "%", animationDelay: i * 0.9 + "s", fontSize: 12 + (i % 3) * 6 }}>♥</span>)}</div>
        {burst && <div className="burst">{burst}</div>}
        <div className="pair">
          <div><div className="avatar" style={ringStyle(activeRing(lv?.lvl || 1), false)}>{ini(me.name)}</div><div className="muted">{me.name}</div><div style={{ fontSize: 24 }}>{moods[me.id] || "·"}</div></div>
          <div className="heart">❤️</div>
          <div><div className="avatar b" style={ringStyle(activeRing(lv?.lvl || 1), true)}>{ini(partner?.name)}</div><div className="muted">{partner?.name || "Partner"}</div><div style={{ fontSize: 24 }}>{(partner && moods[partner.id]) || "·"}</div></div>
        </div>
        {lv && <span className="pill" style={{ marginRight: 6, cursor: "pointer" }} onClick={() => setTab("level")}>⭐ Level {lv.lvl} · {currentTitle(lv.lvl)[1]}</span>}
        <span className="pill">{peer ? `● Online · ${(META[peer.tab] || [])[1] || "in the app"}` : partner ? (pp?.last_seen ? `○ Last active ${ago(pp.last_seen)}` : "○ Offline") : "○ Waiting for partner"}</span>
        {partner && (() => { const myTz = Intl.DateTimeFormat().resolvedOptions().timeZone, bits = [pp?.status && (Date.now() - new Date(pp.status_at || 0) < 864e5) ? pp.status : null, pp?.tz && pp.tz !== myTz ? `🕒 ${new Intl.DateTimeFormat([], { timeZone: pp.tz, hour: "numeric", minute: "2-digit" }).format(new Date())} their time` : null, wx ? `${wxIcon(wx.weathercode)} ${Math.round(wx.temperature)}°C there` : null].filter(Boolean); return bits.length ? <p className="muted" style={{ marginTop: 8 }}>{bits.join(" · ")}</p> : null; })()}
        <p className="muted" style={{ marginTop: 14 }}>{greet}, {me.name} 👋</p>
        <h1 className="display" style={{ fontSize: 30 }}>Love grows stronger with every <em>heartbeat</em>.</h1>
        <div className="quote">{quote}</div>
        {days !== null && days >= 0 && <p>💕 {shown} days together{next !== null && (next === 0 ? " · happy anniversary! 🎉" : ` · anniversary in ${next} days`)}</p>}
      </div>
      <div className="card">
        <h2>Send some love 💕</h2>
        <div className="love">
          <button disabled={!partner} onClick={() => send("hug")}><span>🤗</span>Hug</button>
          <button disabled={!partner} onClick={() => send("touch")}><span>❤️</span>Touch</button>
          <button disabled={!partner} onClick={() => send("miss")}><span>🥺</span>Miss you</button>
        </div>
        <p className="muted">{sent || `🤗 ${cnt.hug} · ❤️ ${cnt.touch} · 🥺 ${cnt.miss} shared so far`}</p>
      </div>
      <div className="card"><p className="muted">What are you up to?</p><div className="row" style={{ flexWrap: "wrap" }}>{STATUSES.map((st) => <button key={st} className={myStatus === st ? "" : "ghost"} style={{ padding: "7px 12px" }} onClick={() => setStatus(myStatus === st ? "" : st)}>{st}</button>)}</div></div>
      <PinnedTiles go={setTab} />
      <MiniFeed me={me} partner={partner} onMore={() => setTab("activity")} />
      <div className="card"><p className="muted">How are you feeling?</p><div className="moods row">{MOODS.map((m) => <button key={m} onClick={() => setMood(m)}>{m}</button>)}</div></div>
      <div className="card">
        <div className="row" style={{ justifyContent: "space-between" }}><h2>Countdown ⏳</h2><button className="ghost" onClick={() => setTab("calendar")}>Calendar ›</button></div>
        {(() => {
          const t0 = new Date(new Date().toLocaleDateString("en-CA") + "T00:00:00");
          const items = [...(ann && next !== null ? [{ t: "Anniversary", d: next, e: "💕" }] : []), ...events.map((e) => ({ t: e.title, d: Math.round((new Date(e.starts_on + "T00:00:00") - t0) / 864e5), e: e.kind === "birthday" ? "🎂" : e.kind === "meetup" ? "💑" : "📅" }))].sort((a, b) => a.d - b.d).slice(0, 4);
          return items.length ? <div className="cds">{items.map((c, i) => <div className="cd" key={i}><b>{c.d === 0 ? "🎉" : c.d}</b><span>{c.d === 0 ? "Today!" : c.d === 1 ? "day" : "days"}</span><small>{c.e} {c.t}</small></div>)}</div> : <p className="muted">Nothing planned yet — add a date night or your anniversary!</p>;
        })()}
      </div>
      <div className="card"><p className="muted">Our anniversary</p><input type="date" value={ann || ""} onChange={(e) => saveAnn(e.target.value)} /></div>
    </div>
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
  const [pd, setPd] = useState(false);
  useEffect(() => { supabase.rpc("partner_answered", { d: day }).then(({ data }) => setPd(!!data)); }, [!!mine]);
  async function submit(e) {
    e.preventDefault(); if (!text.trim()) return;
    await supabase.from("answers").insert({ couple_id: me.couple_id, user_id: me.id, qdate: day, question: q, answer: text.trim() });
    setText(""); load();
  }
  return (
    <>
      <div className="card"><p className="muted">Today’s question</p><h2>{q}</h2></div>
      {!mine && <div className="card" style={{ textAlign: "center" }}>{pd ? <>🔒 <b>{partner?.name || "Your partner"}</b> has answered — answer below to reveal their reply!</> : <>{partner?.name || "Your partner"} hasn’t answered yet.</>}</div>}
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
  const [when, setWhen] = useState("");
  useEffect(() => {
    const load = () => supabase.from("love_notes").select("*").order("created_at", { ascending: false }).then(({ data }) => setList(data || []));
    load();
    const ch = supabase.channel("notes").on("postgres_changes", { event: "*", schema: "public", table: "love_notes" }, load).subscribe();
    return () => supabase.removeChannel(ch);
  }, []);
  async function add(e) {
    e.preventDefault(); if (!text.trim()) return;
    const at = when ? new Date(when) : null;
    if (at && at <= new Date()) return alert("Pick a time in the future, or leave it empty to send now.");
    await supabase.from("love_notes").insert({ body: text.trim(), couple_id: me.couple_id, author_id: me.id, ...(at ? { deliver_at: at.toISOString() } : {}) }); setText(""); setWhen("");
  }
  return (
    <>
      <form className="card" onSubmit={add}>
        <textarea placeholder="Leave a love note for your partner…" value={text} onChange={(e) => setText(e.target.value)} />
        <p className="muted" style={{ margin: "6px 0 0" }}>⏰ Send later (optional)</p><input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
        <button>{when ? "Schedule note ⏰" : "Send note 💌"}</button>
      </form>
      {list.map((n) => (
        <div className="card" key={n.id}>
          <p className="muted">{n.author_id === me.id ? "You" : "Your partner"} · {new Date(n.created_at).toLocaleString()}{n.author_id === me.id && new Date(n.deliver_at) > new Date() ? <b style={{ color: "var(--accent)" }}> · ⏰ scheduled for {new Date(n.deliver_at).toLocaleString()}</b> : ""}</p>
          <p>{n.body}</p>
          {n.author_id === me.id && <button className="ghost" onClick={() => supabase.from("love_notes").delete().eq("id", n.id)}>Delete</button>}
        </div>
      ))}
    </>
  );
}

function Call({ me, partner, req, onUsed, hangReq }) {
  const [hang, setHang] = useState(null);
  useEffect(() => { if (hangReq?.n) setHang({ ...hangReq }); }, [hangReq?.n]);
  const roomRef = useRef(null), remoteBox = useRef(null), localBox = useRef(null), cancelRef = useRef(false);
  const [state, setState] = useState("idle"), [kind, setKind] = useState("video");
  const [err, setErr] = useState(""), [mic, setMic] = useState(true), [cam, setCam] = useState(false), [share, setShare] = useState(false);
  const [here, setHere] = useState(false), [secs, setSecs] = useState(0);
  const name = partner?.name || "your partner";
  const attach = (track, box) => {
    const el = track.attach();
    if (track.kind === "video") el.className = "callvid"; else el.style.display = "none";
    box.current?.appendChild(el);
  };
  const detach = (track) => track.detach().forEach((e) => e.remove());
  useEffect(() => { if (state !== "live") return; const t = setInterval(() => setSecs((x) => x + 1), 1000); return () => clearInterval(t); }, [state]);

  async function join(mode, ring) {
    setErr(""); setState("connecting"); setSecs(0); setKind(mode); cancelRef.current = false;
    try {
      if (ring && partner) await supabase.from("signals").insert({ couple_id: me.couple_id, sender_id: me.id, kind: mode === "voice" ? "call_voice" : "call_video" });
      const { data } = await supabase.auth.getSession();
      const res = await fetch("/api/livekit-token", { method: "POST", headers: { Authorization: "Bearer " + data.session.access_token } });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Could not start call");
      if (cancelRef.current) return;
      const { Room, RoomEvent, VideoPresets } = await import("livekit-client");
      const room = new Room({
        adaptiveStream: true, dynacast: true,
        videoCaptureDefaults: { resolution: VideoPresets.h540.resolution, facingMode: "user" },
        audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        publishDefaults: { simulcast: true },
      });
      roomRef.current = room;
      room.on(RoomEvent.TrackSubscribed, (t) => { if (t.kind === "video") setKind("video"); attach(t, remoteBox); });
      room.on(RoomEvent.TrackUnsubscribed, detach);
      room.on(RoomEvent.ParticipantConnected, () => setHere(true));
      room.on(RoomEvent.ParticipantDisconnected, () => setHere(room.remoteParticipants.size > 0));
      room.on(RoomEvent.LocalTrackPublished, (pub) => { if (pub.track?.kind === "video" && pub.source === "camera") attach(pub.track, localBox); });
      room.on(RoomEvent.Disconnected, () => { setState("idle"); setHere(false); });
      await Promise.race([room.connect(j.url, j.token), new Promise((_, rej) => setTimeout(() => rej(new Error("Connection timed out. Check your internet and try again.")), 20000))]);
      if (cancelRef.current) { room.disconnect(); return; }
      setHere(room.remoteParticipants.size > 0);
      await room.localParticipant.setMicrophoneEnabled(true);
      if (mode === "video") await room.localParticipant.setCameraEnabled(true);
      if (cancelRef.current) { room.disconnect(); return; }
      setMic(true); setCam(mode === "video"); setShare(false); setState("live");
    } catch (e) {
      if (!cancelRef.current) setErr(e.message || "Call failed");
      setState("idle"); roomRef.current?.disconnect();
    }
  }
  function leave() {
    cancelRef.current = true; roomRef.current?.disconnect(); roomRef.current = null;
    if (remoteBox.current) remoteBox.current.innerHTML = ""; if (localBox.current) localBox.current.innerHTML = "";
    setState("idle"); setHere(false);
  }
  useEffect(() => { if (req) { onUsed?.(); join(req.mode, req.ring); } }, [req?.n]);
  useEffect(() => () => { cancelRef.current = true; roomRef.current?.disconnect(); }, []);
  const lp = () => roomRef.current?.localParticipant;
  const live = state === "live", connecting = state === "connecting";
  const mm = `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;
  const initial = (partner?.name || "?").charAt(0).toUpperCase();
  return (
    <div className="callstage">
      <div ref={remoteBox} className="remote" />
      <div ref={localBox} className="pip" style={{ display: live && cam && kind === "video" ? "block" : "none" }} />
      {state === "idle" && (
        <div className="callwait">
          <div className="avatar b" style={{ width: 88, height: 88, fontSize: 36, margin: "0 auto" }}>{initial}</div>
          <h2>Call {name}</h2><p className="muted">Voice or video, just the two of you.</p>
          <div className="row" style={{ justifyContent: "center" }}>
            <button onClick={() => join("voice", true)} disabled={!partner}>📞 Voice call</button>
            <button onClick={() => join("video", true)} disabled={!partner}>🎥 Video call</button></div>
          <button className="ghost" style={{ marginTop: 6 }} onClick={() => join(kind, false)} disabled={!partner}>Join without ringing</button>
          {err && <p className="err">{err}</p>}
        </div>)}
      {connecting && (
        <div className="callwait">
          <div className="avatar b" style={{ width: 88, height: 88, fontSize: 36, margin: "0 auto" }}>{initial}</div>
          <h2>{kind === "voice" ? "Starting voice call…" : "Starting video call…"}</h2><p className="muted">Ringing {name}</p>
          <button className="danger" onClick={leave}>✕ Cancel</button>
        </div>)}
      {live && (kind === "voice" || !here) && (
        <div className="callwait" style={{ pointerEvents: "none" }}>
          <div className={"avatar b" + (here ? " ring" : "")} style={{ width: 96, height: 96, fontSize: 40, margin: "0 auto" }}>{initial}</div>
          <h2>{name}</h2><p className="muted">{here ? (kind === "voice" ? "Voice call" : "Connected") : "Waiting for them to join…"}</p>
        </div>)}
      {live && <div className="calltop"><span className="pill">● {mm}{here ? ` · ${name}` : ""}</span></div>}
      {live && (
        <div className="callbar">
          <button className={mic ? "" : "off"} title="Mute" onClick={() => { lp().setMicrophoneEnabled(!mic); setMic(!mic); }}>{mic ? "🎤" : "🔇"}</button>
          <button className={cam ? "" : "off"} title={cam ? "Camera off" : "Turn camera on"} onClick={async () => { await lp().setCameraEnabled(!cam); setCam(!cam); if (!cam) setKind("video"); }}>{cam ? "📷" : "🚫"}</button>
          {kind === "video" && <button className={share ? "off" : ""} title="Share screen" onClick={async () => { try { await lp().setScreenShareEnabled(!share); setShare(!share); } catch {} }}>🖥</button>}
          <button title="Date / Hangout: games, truth or dare, listen together" onClick={() => setHang(hang ? null : { panel: "games", n: Date.now() })}>🎮</button>
          <button className="end" title="End call" onClick={leave}>📞</button>
        </div>)}
      {hang && <div className="hang dock"><Hangout me={me} partner={partner} req={hang} dock onClose={() => setHang(null)} /></div>}
    </div>
  );
}

function TwinAI() {
  const [msgs, setMsgs] = useState([{ role: "assistant", content: "Hi! I’m Twin AI. Ask me for date ideas, a sweet message, gift ideas, or relationship advice 💞" }]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function send(e, preset) {
    e?.preventDefault();
    const content = (preset || text).trim(); if (!content || busy) return;
    const next = [...msgs, { role: "user", content }];
    setMsgs(next); setText(""); setBusy(true); setErr("");
    try {
      const { data } = await supabase.auth.getSession();
      const res = await fetch("/api/twin-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + data.session.access_token },
        body: JSON.stringify({ messages: next.slice(1), tone: getPref("aitone", "romantic"), length: getPref("ailen", "normal") }),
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
      <div className="row" style={{ flexWrap: "wrap", margin: "8px 0" }}>{["Date night ideas 💕", "Help us talk through something", "Anniversary gift ideas 🎁", "A sweet message for my partner", "Surprise ideas 🎉"].map((c) => <button key={c} className="ghost" style={{ padding: "7px 12px", fontSize: 13 }} disabled={busy} onClick={() => send(null, c)}>{c}</button>)}</div>
      <form className="row" onSubmit={send}><input placeholder="Ask Twin AI…" value={text} onChange={(e) => setText(e.target.value)} /><button disabled={busy}>Send</button></form>
    </>
  );
}
