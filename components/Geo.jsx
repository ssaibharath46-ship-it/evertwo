"use client";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

const KEY = process.env.NEXT_PUBLIC_MAPTILER_KEY;
async function geocode(q) { try { const r = await fetch(`https://api.maptiler.com/geocoding/${encodeURIComponent(q)}.json?key=${KEY}&limit=6`); const j = await r.json(); return (j.features || []).map((f) => ({ name: f.place_name, text: f.text, lng: f.center[0], lat: f.center[1] })); } catch { return []; } }
async function reverse(p) { try { const r = await fetch(`https://api.maptiler.com/geocoding/${p.lng},${p.lat}.json?key=${KEY}&limit=1`); const j = await r.json(); return j.features?.[0]?.text || ""; } catch { return ""; } }

/* Pick a place by search or by current position. Calls onPick({ name, lat, lng }). */
export function LocationTagger({ onPick, onCancel, label = "Use this location" }) {
  const [q, setQ] = useState(""), [res, setRes] = useState([]), [pos, setPos] = useState(null), [name, setName] = useState(""), [err, setErr] = useState("");
  useEffect(() => { const t = q.trim(); if (t.length < 2) return setRes([]); const id = setTimeout(async () => setRes(await geocode(t)), 350); return () => clearTimeout(id); }, [q]);
  const here = () => navigator.geolocation ? navigator.geolocation.getCurrentPosition(async (p) => { const c = { lat: p.coords.latitude, lng: p.coords.longitude }; setPos(c); setErr(""); setName((n) => n || "My location"); const nm = await reverse(c); if (nm) setName(nm); }, () => setErr("Allow location access first."), { timeout: 10000 }) : setErr("Location isn’t available on this device.");
  return (
    <div style={{ margin: "8px 0" }}>
      {!KEY && <p className="err">Set NEXT_PUBLIC_MAPTILER_KEY to search places.</p>}
      <input placeholder="🔍 Search a place or address" value={q} onChange={(e) => setQ(e.target.value)} />
      {res.length > 0 && <div className="slist" style={{ margin: "6px 0" }}>{res.map((r, i) => <button type="button" key={i} className="srow" onClick={() => { setPos({ lat: r.lat, lng: r.lng }); setName(r.text); setRes([]); setQ(""); }}><span className="sico">📍</span><span className="stxt"><b>{r.text}</b><small>{r.name}</small></span></button>)}</div>}
      <div className="row" style={{ margin: "6px 0" }}><button type="button" className="ghost" onClick={here}>◎ Use my current location</button></div>
      {pos && <input placeholder="Name this place" value={name} onChange={(e) => setName(e.target.value)} />}
      {err && <p className="err">{err}</p>}
      <div className="row" style={{ marginTop: 6 }}>
        <button type="button" disabled={!pos || !name.trim()} onClick={() => onPick({ name: name.trim(), lat: pos.lat, lng: pos.lng })}>📍 {label}</button>
        {onCancel && <button type="button" className="ghost" onClick={onCancel}>Cancel</button>}
      </div>
    </div>
  );
}

/* Tagging a photo with a location:
   1. adds (or moves) a pin on the Globe / Live map, linked to the photo, and
   2. makes sure the place is in the Places list, marked as visited. */
export async function pinPhotoLocation(me, loc, photoPath) {
  const { data: ex } = await supabase.from("places").select("id").eq("photo_path", photoPath).maybeSingle();
  const row = { name: loc.name, lat: loc.lat, lng: loc.lng };
  const r1 = ex ? await supabase.from("places").update(row).eq("id", ex.id) : await supabase.from("places").insert({ ...row, couple_id: me.couple_id, created_by: me.id, category: "other", photo_path: photoPath });
  if (r1.error) return r1.error.message;
  const esc = loc.name.replace(/[\\%_]/g, "\\$&");
  const { data: wp } = await supabase.from("wish_places").select("id,visited").ilike("name", esc).limit(1);
  if (wp?.length) { if (!wp[0].visited) await supabase.from("wish_places").update({ visited: true }).eq("id", wp[0].id); }
  else await supabase.from("wish_places").insert({ couple_id: me.couple_id, name: loc.name, category: "other", notes: "📷 Tagged from a photo", visited: true });
  return null;
}
