"use client";
import { useEffect, useState } from "react";
import { getPref, setPref } from "./SettingsHub";
import { computeProgress, saveLevelCache, TITLES, RINGS, ACCENT_REWARDS, ringStyle, currentTitle } from "./rewards";

export function Level({ me, partner, go }) {
  const [p, setP] = useState(null), [, bump] = useState(0), re = () => bump((n) => n + 1);
  useEffect(() => { computeProgress().then((r) => { setP(r); saveLevelCache(r); }).catch(() => setP(false)); }, []);
  if (p === false) return <p className="err">Couldn’t load your level. Check your connection and try again.</p>;
  if (!p) return <p className="muted">Loading…</p>;
  const title = currentTitle(p.lvl), ring = getPref("ring", "none"), acc = getPref("accent", [])[0];
  const pct = Math.min(100, ((p.xp - p.cur) / (p.nxt - p.cur)) * 100);
  const lock = (l) => <span className="muted">🔒 Level {l}</span>;
  return (
    <>
      <div className="card">
        <p className="muted">Your couple level</p><h2>Level {p.lvl} · {title[1]}</h2>
        <div style={{ height: 10, borderRadius: 9, background: "rgba(255,255,255,.12)" }}><div style={{ height: 10, borderRadius: 9, background: "var(--accent)", width: pct + "%" }} /></div>
        <p className="muted">{p.xp} XP · {p.nxt - p.xp} to level {p.lvl + 1}</p>
      </div>

      <h3>What earns XP</h3>
      {p.loops.map((l) => (
        <div className="card" key={l.key}>
          <div className="row" style={{ justifyContent: "space-between" }}><b>{l.emoji} {l.label}</b><span className="pill">+{l.xp} XP</span></div>
          {l.lines.map((t) => <p key={t} style={{ margin: "4px 0" }}>{t}</p>)}
          <p className="muted" style={{ fontSize: 12 }}>{l.rule}</p>
          <button className="ghost" onClick={() => go?.(l.tab)}>{l.cta} ›</button>
        </div>))}
      <div className="card"><div className="row" style={{ justifyContent: "space-between" }}><b>✨ Everything else</b><span className="pill">+{p.extras.xp} XP</span></div><p className="muted">{p.extras.line}</p></div>

      <h3>Rewards</h3>
      <p className="muted">Unlock these as you level up. Your choices are saved on this device.</p>
      <div className="card">
        <b>Couple title</b>
        <div className="row" style={{ flexWrap: "wrap", marginTop: 8 }}>{TITLES.map(([l, n]) => p.lvl >= l
          ? <button key={l} className={title[0] === l ? "" : "ghost"} style={{ padding: "8px 12px" }} onClick={() => { setPref("ctitle", l); re(); }}>{n}</button>
          : <span key={l} className="pill">🔒 {n} · L{l}</span>)}</div>
      </div>
      <div className="card">
        <b>Avatar ring</b> <span className="muted">(shown around you both on Home)</span>
        <div className="row" style={{ flexWrap: "wrap", marginTop: 10, gap: 14 }}>{RINGS.map(([id, n, l]) => (
          <div key={id} style={{ textAlign: "center", opacity: p.lvl >= l ? 1 : 0.45 }}>
            <button className="avatar" style={{ ...(ringStyle(id, false) || {}), cursor: p.lvl >= l ? "pointer" : "not-allowed", outline: ring === id ? "2px solid #fff" : "none", outlineOffset: 3, padding: 0 }} disabled={p.lvl < l} onClick={() => { setPref("ring", id); re(); }} aria-label={n}>{(me.name || "?").charAt(0).toUpperCase()}</button>
            <div className="muted" style={{ fontSize: 12 }}>{p.lvl >= l ? n : lock(l)}</div>
          </div>))}</div>
      </div>
      <div className="card">
        <b>Theme accents</b>
        <div className="row" style={{ flexWrap: "wrap", marginTop: 8 }}>{ACCENT_REWARDS.map(([l, n, a, b]) => p.lvl >= l
          ? <button key={n} className={acc === a ? "" : "ghost"} onClick={() => { setPref("accent", [a, b]); re(); }}><span style={{ display: "inline-block", width: 14, height: 14, borderRadius: 7, background: a, marginRight: 6, verticalAlign: "middle" }} />{n}</button>
          : <span key={n} className="pill">🔒 {n} · L{l}</span>)}</div>
        <p className="muted" style={{ fontSize: 12 }}>The standard accents are always available in Settings.</p>
      </div>
    </>
  );
}
