"use client";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { Photos, GlobeView } from "./Extras";
import { Places } from "./Rest";

/* One Memories space: Timeline · Photos · Places · Globe.
   Tag a location on a photo and it lands on the Globe and in Places automatically. */
function Timeline({ me }) {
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
