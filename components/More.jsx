"use client";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

const todayStr = () => new Date().toLocaleDateString("en-CA");
const daysTo = (d) => Math.round((new Date(d + "T00:00:00") - new Date(todayStr() + "T00:00:00")) / 864e5);

/* ---------- Calendar + Meet planner ---------- */
export function Calendar({ me }) {
  const [list, setList] = useState([]), [rev, setRev] = useState([]);
  const [f, setF] = useState({ title: "", kind: "event", starts_on: todayStr(), starts_at: "", place: "", notes: "" });
  const [err, setErr] = useState("");
  const load = () => supabase.from("events").select("*").order("starts_on").order("starts_at").then(({ data }) => setList(data || []));
  useEffect(() => { load(); supabase.rpc("upcoming_reveals").then(({ data }) => setRev((data || []).sort((a, b) => new Date(a.at) - new Date(b.at)))); }, []);
  async function add(e) {
    e.preventDefault(); setErr("");
    const { error } = await supabase.from("events").insert({ ...f, starts_at: f.starts_at || null, place: f.place || null, notes: f.notes || null, couple_id: me.couple_id, created_by: me.id });
    if (error) return setErr(error.message);
    setF({ ...f, title: "", place: "", notes: "" }); load();
  }
  const up = list.filter((x) => daysTo(x.starts_on) >= 0), past = list.filter((x) => daysTo(x.starts_on) < 0).reverse();
  const icon = { event: "📅", meetup: "💑", birthday: "🎂" };
  const row = (x) => (
    <div className="card" key={x.id}>
      <p>{icon[x.kind]} <b>{x.title}</b></p>
      <p className="muted">{x.starts_on}{x.starts_at ? " · " + x.starts_at.slice(0, 5) : ""}{x.place ? " · 📍 " + x.place : ""} · {daysTo(x.starts_on) === 0 ? "today!" : daysTo(x.starts_on) > 0 ? `in ${daysTo(x.starts_on)} days` : `${-daysTo(x.starts_on)} days ago`}</p>
      {x.notes && <p>{x.notes}</p>}
      <button className="ghost" onClick={async () => { await supabase.from("events").delete().eq("id", x.id); load(); }}>Delete</button>
    </div>
  );
  return (
    <>
      <form className="card" onSubmit={add}>
        <h2>Calendar & meet planner</h2>
        <input placeholder="What’s the plan?" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required />
        <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} style={{ width: "100%", padding: 12, borderRadius: 12, background: "rgba(0,0,0,.25)", color: "inherit", border: "1px solid var(--line)" }}>
          <option value="event">Event</option><option value="meetup">Meet-up / date</option><option value="birthday">Birthday</option>
        </select>
        <div className="row"><input type="date" value={f.starts_on} onChange={(e) => setF({ ...f, starts_on: e.target.value })} required /><input type="time" value={f.starts_at} onChange={(e) => setF({ ...f, starts_at: e.target.value })} /></div>
        <input placeholder="Place (optional)" value={f.place} onChange={(e) => setF({ ...f, place: e.target.value })} />
        <textarea placeholder="Notes (optional)" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
        {err && <p className="err">{err}</p>}<button>Add</button>
      </form>
      <h2>Upcoming</h2>
      {rev.map((r, i) => <div className="card row" key={"rv" + i}><span style={{ fontSize: 26 }}>{r.kind === "surprise" ? "🎁" : "⏳"}</span><span style={{ flex: 1 }}><b>{r.mine ? (r.kind === "surprise" ? "Your surprise reveals" : "Your letter unlocks") : (r.kind === "surprise" ? "Surprise waiting…" : "A letter is waiting for you…")}</b><br /><span className="muted">{new Date(r.at).toLocaleDateString()} · in {Math.max(0, Math.ceil((new Date(r.at) - new Date()) / 864e5))} days</span></span></div>)}{up.length ? up.map(row) : <p className="muted">Nothing planned yet.</p>}
      {past.length > 0 && <><h2>Past</h2>{past.slice(0, 10).map(row)}</>}
    </>
  );
}

/* ---------- Money ---------- */
export function Money({ me, partner }) {
  const [list, setList] = useState([]);
  const [f, setF] = useState({ title: "", amount: "", category: "general" });
  const [err, setErr] = useState("");
  const load = () => supabase.from("expenses").select("*").order("spent_on", { ascending: false }).order("id", { ascending: false }).then(({ data }) => setList(data || []));
  useEffect(() => { load(); }, []);
  async function add(e, settle) {
    e?.preventDefault(); setErr("");
    const amount = parseFloat(f.amount);
    if (!(amount > 0)) return setErr("Enter an amount above 0.");
    const row = settle ? { title: "Settle up", category: "settle", amount } : { title: f.title, category: f.category, amount };
    const { error } = await supabase.from("expenses").insert({ ...row, couple_id: me.couple_id, paid_by: me.id });
    if (error) return setErr(error.message);
    setF({ title: "", amount: "", category: "general" }); load();
  }
  // balance > 0 : partner owes you. Shared expenses are split 50/50; "settle" = money handed to partner.
  const balance = list.reduce((b, x) => {
    const a = Number(x.amount), mine = x.paid_by === me.id;
    if (x.category === "settle") return b + (mine ? a : -a);
    if (x.category === "settle_in") return b + (mine ? -a : a);
    return b + (mine ? a / 2 : -a / 2);
  }, 0);
  const month = todayStr().slice(0, 7);
  async function settleUp() {
    if (Math.abs(balance) < 0.005) return;
    const amount = Math.abs(balance).toFixed(2), other0 = partner?.name || "your partner";
    if (!window.confirm(balance > 0 ? `Mark ${other0}’s ${amount} as paid back to you?` : `Record that you paid ${other0} ${amount}?`)) return;
    const row = balance > 0 ? { title: "Settled up (received)", category: "settle_in", amount } : { title: "Settle up", category: "settle", amount };
    const { error } = await supabase.from("expenses").insert({ ...row, couple_id: me.couple_id, paid_by: me.id });
    if (error) setErr(error.message); else load();
  }
  const spent = list.filter((x) => !String(x.category).startsWith("settle") && x.spent_on.startsWith(month)).reduce((s, x) => s + Number(x.amount), 0);
  const other = partner?.name || "Partner";
  return (
    <>
      <div className="card">
        <h2>Shared money</h2>
        <p>{Math.abs(balance) < 0.005 ? "You’re all square ✨" : balance > 0 ? `${other} owes you ${balance.toFixed(2)}` : `You owe ${other} ${(-balance).toFixed(2)}`}</p>
        {Math.abs(balance) >= 0.005 && <button onClick={settleUp}>✓ Settle up ({Math.abs(balance).toFixed(2)})</button>}
        <p className="muted">Spent together this month: {spent.toFixed(2)} (split 50/50)</p>
      </div>
      <form className="card" onSubmit={(e) => add(e, false)}>
        <input placeholder="What was it for?" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required />
        <div className="row"><input type="number" step="0.01" min="0" placeholder="Amount" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required />
          <select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} style={{ padding: 12, borderRadius: 12, background: "rgba(0,0,0,.25)", color: "inherit", border: "1px solid var(--line)" }}>
            {["general", "food", "travel", "gifts", "home", "fun"].map((c) => <option key={c}>{c}</option>)}</select></div>
        {err && <p className="err">{err}</p>}
        <div className="row"><button>I paid — split it</button><button type="button" className="ghost" onClick={() => add(null, true)}>I paid you back</button></div>
      </form>
      {list.map((x) => (
        <div className="card row" key={x.id}>
          <span style={{ flex: 1 }}>{x.title}<br /><span className="muted">{x.spent_on} · {x.category} · {x.paid_by === me.id ? "you" : other}</span></span>
          <b>{Number(x.amount).toFixed(2)}</b>
          {x.paid_by === me.id && <button className="ghost" onClick={async () => { await supabase.from("expenses").delete().eq("id", x.id); load(); }}>✕</button>}
        </div>
      ))}
    </>
  );
}

/* ---------- Profile + Settings + Help ---------- */
export function Settings({ me, partner, onChange }) {
  const [name, setName] = useState(me.name);
  const [pw, setPw] = useState("");
  const [msg, setMsg] = useState("");
  const [email, setEmail] = useState("");
  useEffect(() => { supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email || "")); }, []);
  async function saveName(e) {
    e.preventDefault();
    const { error } = await supabase.from("profiles").update({ name: name.trim() }).eq("id", me.id);
    setMsg(error ? error.message : "Name saved."); onChange();
  }
  async function savePw(e) {
    e.preventDefault();
    const { error } = await supabase.auth.updateUser({ password: pw });
    setMsg(error ? error.message : "Password changed."); setPw("");
  }
  async function leave() {
    if (!window.confirm("Leave this couple? You will lose access to your shared chat, photos, memories and everything else here.")) return;
    const { error } = await supabase.rpc("leave_couple");
    if (error) setMsg(error.message); else onChange();
  }
  return (
    <>
      <form className="card" onSubmit={saveName}>
        <h2>Profile</h2><p className="muted">{email} · paired with {partner?.name || "nobody yet"}</p>
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} /><button>Save name</button>
      </form>
      <form className="card" onSubmit={savePw}>
        <h2>Password</h2>
        <input type="password" minLength={6} placeholder="New password" value={pw} onChange={(e) => setPw(e.target.value)} required /><button>Change password</button>
      </form>
      {msg && <p className="muted">{msg}</p>}
      <div className="card">
        <h2>Help & getting started</h2>
        <p>1. Create your space and share the invite code, or join with your partner’s code.</p>
        <p>2. Say hi in <b>Chat</b>, set your mood on <b>Home</b>, and pick your anniversary.</p>
        <p>3. Plan dates in <b>Calendar</b>, track shared costs in <b>Money</b>, answer the <b>Daily</b> question.</p>
        <p>4. <b>Map</b> and <b>Call</b> need browser permission for location, camera and microphone.</p>
        <p>5. <b>Vault</b> is encrypted with your PIN — if you forget it, it cannot be recovered.</p>
      </div>
      <div className="card">
        <h2>Account</h2>
        <div className="row"><button className="ghost" onClick={() => supabase.auth.signOut()}>Sign out</button>
          <button className="ghost" onClick={leave}>Leave couple</button></div>
      </div>
    </>
  );
}
