"use client";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { getPref } from "./SettingsHub";

const ICON = { note: "💌", reel: "🎬", story: "⭕", snap: "👻", memory: "📖", photo: "📷", event: "📅", signal: "💕", letter: "⏳", daily: "❓", money: "💰", place: "📍", song: "🎵" };
const GO = { note: "notes", reel: "reels", story: "stories", snap: "snaps", memory: "memories", photo: "photos", event: "calendar", signal: "home", letter: "letters", daily: "daily", money: "money", place: "map", song: "music" };
const SIG = { hug: "a hug 🤗", touch: "a touch ❤️", miss: "“I miss you” 🥺", call_voice: "a voice call 📞", call_video: "a video call 🎥" };
export const ago = (t) => { const s = (Date.now() - new Date(t)) / 1000; return s < 60 ? "just now" : s < 3600 ? Math.round(s / 60) + " min ago" : s < 86400 ? Math.round(s / 3600) + " h ago" : Math.round(s / 86400) + " d ago"; };
const text = (n, who) => `${who} ${n.verb}${n.kind === "signal" && SIG[n.title] ? " — " + SIG[n.title] : n.title ? ": " + n.title : ""}`;

export function useNotifs(me, partner) {
  const [items, setItems] = useState([]);
  const load = () => supabase.from("notifications").select("*").order("created_at", { ascending: false }).limit(60).then(({ data }) => setItems(data || []));
  useEffect(() => {
    if (!me?.id) return;
    load();
    const ch = supabase.channel("notifs-" + me.id).on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${me.id}` }, (p) => {
      setItems((x) => [p.new, ...x]);
      if (getPref("notif", false) && typeof Notification !== "undefined" && Notification.permission === "granted" && document.hidden)
        new Notification(text(p.new, partner?.name || "Your partner"));
    }).subscribe();
    return () => supabase.removeChannel(ch);
  }, [me?.id]);
  const unread = items.filter((n) => !n.read).length;
  const markAll = async () => { await supabase.from("notifications").update({ read: true }).eq("user_id", me.id).eq("read", false); load(); };
  const clear = async () => { await supabase.from("notifications").delete().eq("user_id", me.id); load(); };
  const markOne = async (n) => { if (!n.read) { await supabase.from("notifications").update({ read: true }).eq("id", n.id); load(); } };
  return { items, unread, markAll, clear, markOne };
}

export function NotificationCenter({ nf, partner, onGo, onClose, onHistory }) {
  const who = partner?.name || "Your partner";
  return (
    <div className="sheetbg" onClick={onClose}><div className="sheet" style={{ maxHeight: "80vh", overflow: "auto" }} onClick={(e) => e.stopPropagation()}>
      <div className="row" style={{ justifyContent: "space-between" }}><h2 style={{ margin: 0 }}>Notifications</h2>
        <span className="row"><button className="ghost" style={{ padding: "6px 12px", width: "auto" }} onClick={nf.markAll}>Mark all read</button><button className="ghost" style={{ padding: "6px 12px", width: "auto" }} onClick={nf.clear}>Clear</button></span></div>
      {!nf.items.length && <p className="muted" style={{ textAlign: "center", padding: 24 }}>You’re all caught up 🎉</p>}
      {nf.items.map((n) => (
        <button key={n.id} className="srow" style={{ borderRadius: 14, background: n.read ? "transparent" : "rgba(216,27,143,.14)" }} onClick={() => { nf.markOne(n); onGo(GO[n.kind] || "home"); onClose(); }}>
          <span className="sico">{ICON[n.kind] || "🔔"}</span><span className="stxt"><b style={{ fontWeight: n.read ? 500 : 700 }}>{text(n, who)}</b><small>{ago(n.created_at)}</small></span>{!n.read && <span style={{ color: "var(--accent)" }}>●</span>}</button>))}
      <button className="ghost" onClick={() => { onHistory(); onClose(); }}>🕘 See full activity history</button>
    </div></div>
  );
}

export function ActivityHistory({ me, partner }) {
  const [rows, setRows] = useState(null), [kind, setKind] = useState("all");
  useEffect(() => { supabase.from("activities").select("*").order("created_at", { ascending: false }).limit(150).then(({ data }) => setRows(data || [])); }, []);
  if (!rows) return <p className="muted">Loading…</p>;
  const list = rows.filter((r) => kind === "all" || r.kind === kind), kinds = ["all", ...new Set(rows.map((r) => r.kind))];
  let last = "";
  return (
    <>
      <div className="row" style={{ flexWrap: "wrap", marginBottom: 10 }}>{kinds.map((k) => <button key={k} className={kind === k ? "" : "ghost"} style={{ padding: "6px 12px" }} onClick={() => setKind(k)}>{k === "all" ? "All" : ICON[k] + " " + k}</button>)}</div>
      {!list.length && <p className="muted">No activity yet — things you both do together will show up here.</p>}
      {list.map((r) => {
        const d = new Date(r.created_at).toLocaleDateString([], { weekday: "long", day: "numeric", month: "short" }), show = d !== last; last = d;
        const who = r.actor_id === me.id ? "You" : partner?.name || "Your partner";
        return <div key={r.id}>{show && <h3>{d}</h3>}<div className="card row"><span style={{ fontSize: 22 }}>{ICON[r.kind] || "•"}</span><span style={{ flex: 1 }}>{text(r, who)}</span><span className="muted" style={{ fontSize: 12 }}>{new Date(r.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span></div></div>;
      })}
    </>
  );
}

export function MiniFeed({ me, partner, onMore }) {
  const [rows, setRows] = useState([]);
  const load = () => supabase.from("activities").select("*").order("created_at", { ascending: false }).limit(4).then(({ data }) => setRows(data || []));
  useEffect(() => { load(); const ch = supabase.channel("homefeed").on("postgres_changes", { event: "INSERT", schema: "public", table: "activities" }, load).subscribe(); return () => supabase.removeChannel(ch); }, []);
  if (!rows.length) return null;
  return (
    <div className="card"><div className="row" style={{ justifyContent: "space-between" }}><h2 style={{ margin: 0 }}>Recent</h2><button className="ghost" style={{ padding: "6px 14px" }} onClick={onMore}>All ›</button></div>
      {rows.map((r) => <p key={r.id}>{ICON[r.kind] || "•"} {text(r, r.actor_id === me.id ? "You" : partner?.name || "Your partner")} <span className="muted">· {ago(r.created_at)}</span></p>)}</div>
  );
}
