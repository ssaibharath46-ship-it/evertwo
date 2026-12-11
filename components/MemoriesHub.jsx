"use client";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { Photos, GlobeView } from "./Extras";
import { Places } from "./Rest";

/* One Memories space: Timeline · Photos · Places · Globe.
   Tag a location on a photo and it lands on the Globe and in Places automatically. */
function Timeline({ me }) {
  const [list, setList] = useState([]);
  const [f, setF] = useState({ title: "", note: "", happened_on: "" }), [pq, setPq] = useState(""), [pres, setPres] = useState([]), [pl, setPl] = useState(null);
  useEffect(() => { const q = pq.trim(); if (q.length < 3) return setPres([]); const id = setTimeout(async () => { try { const r = await fetch(`https://api.maptiler.com/geocoding/${encodeURIComponent(q)}.json?key=${process.env.NEXT_PUBLIC_MAPTILER_KEY}&limit=5`); const j = await r.json(); setPres((j.features || []).map((x) => ({ name: x.place_name, lat: x.center[1], lng: x.center[0] }))); } catch {} }, 350); return () => clearTimeout(id); }, [pq]);
  const load = () => supabase.from("memories").select("*").order("happened_on", { ascending: false }).then(({ data }) => setList(data || []));
  useEffect(() => { load(); }, []);
  async function add(e) {
    e.preventDefault();
    await supabase.from("memories").insert({ title: f.title, note: f.note, happened_on: f.happened_on || undefined, couple_id: me.couple_id, author_id: me.id, ...(pl ? { place_name: pl.name, lat: pl.lat, lng: pl.lng } : {}) });
    if (pl) await supabase.from("places").insert({ couple_id: me.couple_id, created_by: me.id, name: pl.name.split(",")[0], lat: pl.lat, lng: pl.lng, category: "other" });
    setF({ title: "", note: "", happened_on: "" }); setPl(null); setPq(""); load();
  }
  return (
    <>
      <form className="card" onSubmit={add}>
        <input placeholder="Title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required />
        <textarea placeholder="What happened?" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        <input type="date" value={f.happened_on} onChange={(e) => setF({ ...f, happened_on: e.target.value })} />
        <input placeholder="📍 Tag a place (optional) — search a city or address" value={pl ? pl.name : pq} onChange={(e) => { setPl(null); setPq(e.target.value); }} />
        {!pl && pres.length > 0 && <div className="slist" style={{ marginBottom: 8 }}>{pres.map((p, i) => <button type="button" key={i} className="srow" onClick={() => { setPl(p); setPres([]); }}><span className="sico">📍</span><span className="stxt"><b>{p.name.split(",")[0]}</b><small>{p.name}</small></span></button>)}</div>}
        {pl && <p className="muted">📍 Tagged — it will also be pinned on your Globe and added to your places.</p>}
        <button>Save memory</button>
      </form>
      {list.map((m) => (
        <div className="card" key={m.id}>
          <h2>{m.title}</h2><p className="muted">{m.happened_on}{m.place_name ? ` · 📍 ${m.place_name.split(",")[0]}` : ""}</p><p>{m.note}</p>
          <button className="ghost" onClick={async () => { await supabase.from("memories").delete().eq("id", m.id); load(); }}>Delete</button>
        </div>
      ))}
    </>
  );
}

const TABS = [["timeline", "📖 Timeline"], ["photos", "📷 Photos"], ["places", "🍽 Places"], ["globe", "🌍 Globe"]];
export function MemoriesHub({ me, partner, start }) {
  const [t, setT] = useState(TABS.some(([k]) => k === start) ? start : "timeline");
  return (
    <>
      <div className="seg">{TABS.map(([k, l]) => <button key={k} className={t === k ? "on" : ""} onClick={() => setT(k)}>{l}</button>)}</div>
      {t === "timeline" && <Timeline me={me} />}
      {t === "photos" && <Photos me={me} />}
      {t === "places" && <>
        <div className="card"><p className="muted">Tag a location on any photo and it shows up here as a place you’ve been, and as a pin on the Globe.</p>
          <div className="row"><button className="ghost" onClick={() => setT("photos")}>📷 Photos</button><button className="ghost" onClick={() => setT("globe")}>🌍 Open Globe</button></div></div>
        <Places me={me} /></>}
      {t === "globe" && <GlobeView me={me} partner={partner} />}
    </>
  );
}
