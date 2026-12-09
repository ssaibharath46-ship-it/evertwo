"use client";
import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";

/* Date / Hangout: games, truth-or-dare and listen-together in one place.
   Used as a full page, as a sheet inside Chat, and as a dock during a call. */

const LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
const calc = (b) => { for (const [a, c, d] of LINES) if (b[a] !== "-" && b[a] === b[c] && b[a] === b[d]) return b[a]; return b.includes("-") ? null : "draw"; };

/* ---------- invites (sent as ordinary chat messages) ---------- */
const GAME_LABELS = { ttt: "Tic-tac-toe", rps: "Rock · Paper · Scissors", tot: "This or that" };
export const inviteText = (panel, game) => panel === "listen" ? "🎵 Let’s listen together" : panel === "dare" ? "🎮 Let’s play Truth or dare" : `🎮 Let’s play ${GAME_LABELS[game] || GAME_LABELS.ttt}`;
export function parseInvite(body = "") {
  if (body.startsWith("🎵 Let’s listen together")) return { panel: "listen", label: "listen to music together" };
  const m = body.match(/^🎮 Let’s play (.+)$/); if (!m) return null;
  if (m[1] === "Truth or dare") return { panel: "dare", label: "play Truth or dare" };
  const g = Object.entries(GAME_LABELS).find(([, l]) => l === m[1]); if (!g) return null;
  return { panel: "games", game: g[0], label: "play " + m[1] };
}

function TicTacToe({ me, partner }) {
  const [g, setG] = useState(null);
  const load = () => supabase.from("ttt").select("*").maybeSingle().then(({ data }) => setG(data));
  useEffect(() => {
    load();
    const ch = supabase.channel("ttt").on("postgres_changes", { event: "*", schema: "public", table: "ttt" }, load).subscribe();
    return () => supabase.removeChannel(ch);
  }, []);
  const start = () => supabase.from("ttt").upsert({ couple_id: me.couple_id, board: "---------", next_mark: "X", x_player: me.id, o_player: partner?.id || null, winner: null, updated_at: new Date().toISOString() });
  async function move(i) {
    if (!g || g.winner || g.board[i] !== "-") return;
    const mine = g.next_mark === "X" ? g.x_player === me.id : g.o_player === me.id;
    if (!mine) return;
    const b = g.board.slice(0, i) + g.next_mark + g.board.slice(i + 1);
    await supabase.from("ttt").update({ board: b, next_mark: g.next_mark === "X" ? "O" : "X", winner: calc(b), updated_at: new Date().toISOString() }).eq("couple_id", me.couple_id);
  }
  const myMark = g ? (g.x_player === me.id ? "X" : g.o_player === me.id ? "O" : "?") : "";
  return (
    <>
      <div className="card">
        <h2>Tic-tac-toe</h2>
        {!partner && <p className="muted">Waiting for your partner to join.</p>}
        {!g ? <button onClick={start} disabled={!partner}>Start game</button> : (
          <>
            <p className="muted">You are {myMark} · {g.winner ? (g.winner === "draw" ? "It’s a draw!" : g.winner === myMark ? "You won! 🎉" : "Your partner won!") : g.next_mark === myMark ? "Your turn" : "Partner’s turn"}</p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3,80px)", gap: 6, justifyContent: "center" }}>
              {g.board.split("").map((c, i) => <button key={i} className="ghost" style={{ height: 80, fontSize: 32, borderRadius: 16 }} onClick={() => move(i)}>{c === "-" ? "" : c}</button>)}
            </div>
            <button style={{ marginTop: 10 }} onClick={start}>New game</button>
          </>
        )}
      </div>
    </>
  );
}


/* ---------- Music ---------- */
const ytId = (u) => (u.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/) || [])[1];
function loadYT() {
  return new Promise((res) => {
    if (window.YT?.Player) return res(window.YT);
    const prev = window.onYouTubeIframeAPIReady; window.onYouTubeIframeAPIReady = () => { prev && prev(); res(window.YT); };
    if (!document.getElementById("yt-api")) { const t = document.createElement("script"); t.id = "yt-api"; t.src = "https://www.youtube.com/iframe_api"; document.head.appendChild(t); }
  });
}
// One shared player: play / pause / seek on one phone is mirrored on the other (via the now_playing row).
function SyncPlayer({ videoId, together, np, me }) {
  const box = useRef(null), pl = useRef(null), mute = useRef(false), last = useRef(""), npRef = useRef(np);
  npRef.current = np;
  const push = (playing) => {
    if (!together || !pl.current) return;
    supabase.from("now_playing").upsert({ couple_id: me.couple_id, video_id: videoId, by_user: me.id, playing, position: pl.current.getCurrentTime?.() || 0, updated_at: new Date().toISOString() });
  };
  const apply = (p, n) => {
    mute.current = true;
    try { const cur = p.getCurrentTime?.() || 0; if (Math.abs(cur - (n.position || 0)) > 2) p.seekTo(n.position || 0, true); n.playing ? p.playVideo() : p.pauseVideo(); } catch {}
    setTimeout(() => { mute.current = false; }, 1200);
  };
  useEffect(() => {
    let dead = false;
    (async () => {
      const YT = await loadYT(); if (dead || !box.current) return;
      const el = document.createElement("div"); box.current.innerHTML = ""; box.current.appendChild(el);
      pl.current = new YT.Player(el, { videoId, width: "100%", height: "100%", playerVars: { autoplay: 1, playsinline: 1, rel: 0 }, events: {
        onReady: (e) => { const n = npRef.current; if (together && n && n.video_id === videoId && n.by_user !== me.id) apply(e.target, n); },
        onStateChange: (e) => { if (mute.current) return; if (e.data === 1) push(true); else if (e.data === 2) push(false); },
      } });
    })();
    return () => { dead = true; try { pl.current?.destroy(); } catch {} pl.current = null; };
  }, [videoId]);
  useEffect(() => {
    const p = pl.current; if (!together || !np || !p || np.video_id !== videoId || np.by_user === me.id) return;
    if (last.current === np.updated_at) return; last.current = np.updated_at; apply(p, np);
  }, [np?.updated_at, together]);
  return <div ref={box} style={{ width: "100%", aspectRatio: "16/9", borderRadius: 16, overflow: "hidden", marginTop: 8, background: "#000" }} />;
}

export function Music({ me, partner, compact }) {
  const [adding, setAdding] = useState(false);
  const [list, setList] = useState([]);
  const [f, setF] = useState({ title: "", artist: "", url: "", dedication: "" });
  const [np, setNp] = useState(null);
  const [together, setTogether] = useState(true);
  const [local, setLocal] = useState(null);
  const [err, setErr] = useState("");
  const [onlyFav, setOnlyFav] = useState(false);
  const load = () => supabase.from("songs").select("*").order("created_at").then(({ data }) => setList(data || []));
  const loadNp = () => supabase.from("now_playing").select("*").maybeSingle().then(({ data }) => setNp(data));
  useEffect(() => {
    load(); loadNp();
    const ch = supabase.channel("music").on("postgres_changes", { event: "*", schema: "public", table: "songs" }, load).on("postgres_changes", { event: "*", schema: "public", table: "now_playing" }, loadNp).subscribe();
    return () => supabase.removeChannel(ch);
  }, []);
  async function add(e) {
    e.preventDefault(); setErr("");
    const id = ytId(f.url); if (!id) return setErr("Paste a valid YouTube link.");
    const { error } = await supabase.from("songs").insert({ couple_id: me.couple_id, added_by: me.id, title: f.title, artist: f.artist || null, video_id: id, dedication: f.dedication || null });
    if (error) setErr(error.message); else setF({ title: "", artist: "", url: "", dedication: "" });
  }
  const play = (s) => together
    ? supabase.from("now_playing").upsert({ couple_id: me.couple_id, video_id: s.video_id, by_user: me.id, playing: true, position: 0, updated_at: new Date().toISOString() })
    : setLocal(s.video_id);
  const shown = list.filter((s) => !onlyFav || s.favorite);
  const cur = together ? np?.video_id : local;
  const idx = shown.findIndex((s) => s.video_id === cur);
  const step = (d) => shown.length && play(shown[(idx + d + shown.length) % shown.length]);
  const shuffle = () => shown.length && play(shown[Math.floor(Math.random() * shown.length)]);
  const playing = list.find((s) => s.video_id === cur);
  return (
    <>
      {compact && !adding && <button className="ghost" style={{ marginBottom: 8 }} onClick={() => setAdding(true)}>＋ Add a song</button>}
      {(!compact || adding) && <form className="card" onSubmit={add}>
        <h2>Our playlist</h2>
        <input placeholder="Song title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required />
        <input placeholder="Artist" value={f.artist} onChange={(e) => setF({ ...f, artist: e.target.value })} />
        <input placeholder="YouTube link" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} required />
        <input placeholder={`Dedication for ${partner?.name || "your partner"} (optional)`} value={f.dedication} onChange={(e) => setF({ ...f, dedication: e.target.value })} />
        {err && <p className="err">{err}</p>}<button>Add song</button>
      </form>}
      <div className="card">
        <label className="row"><input type="checkbox" style={{ width: 20 }} checked={together} onChange={(e) => setTogether(e.target.checked)} /> Listen together — play, pause and seeking stay in sync on both phones</label>
        {cur && <SyncPlayer key={cur} videoId={cur} together={together} np={np} me={me} />}
        {playing && <p className="muted">Now playing: {playing.title}{together && np?.by_user && np.by_user !== me.id ? ` · started by ${partner?.name || "partner"}` : ""}</p>}
        <div className="row"><button className="ghost" onClick={() => step(-1)}>⏮</button><button className="ghost" onClick={shuffle}>🔀</button><button className="ghost" onClick={() => step(1)}>⏭</button>
          <button className={onlyFav ? "" : "ghost"} onClick={() => setOnlyFav(!onlyFav)}>♥ only</button></div>
      </div>
      {shown.map((s) => (
        <div className="card row" key={s.id}>
          <button onClick={() => play(s)}>▶</button>
          <span style={{ flex: 1 }}>{s.title}<br /><span className="muted">{s.artist}{s.dedication ? ` · 💌 ${s.dedication}` : ""}</span></span>
          <button className="ghost" onClick={() => supabase.from("songs").update({ favorite: !s.favorite }).eq("id", s.id)}>{s.favorite ? "♥" : "♡"}</button>
          <button className="ghost" onClick={() => supabase.from("songs").delete().eq("id", s.id)}>✕</button>
        </div>
      ))}
    </>
  );
}

/* ---------- Games ---------- */
const BEATS = { rock: "scissors", paper: "rock", scissors: "paper" }, ICON = { rock: "✊", paper: "✋", scissors: "✌️" };
const TOT = [["Beach", "Mountains"], ["Coffee", "Tea"], ["Movie night", "Night out"], ["Early bird", "Night owl"], ["Sweet", "Salty"], ["Summer", "Winter"], ["Text", "Call"], ["Cook at home", "Eat out"], ["Plan everything", "Go with the flow"], ["Cats", "Dogs"]];
function RPS({ me, partner }) {
  const [g, setG] = useState(null);
  const load = () => supabase.from("rps").select("*").maybeSingle().then(({ data }) => setG(data));
  useEffect(() => {
    load();
    const ch = supabase.channel("rps").on("postgres_changes", { event: "*", schema: "public", table: "rps" }, load).subscribe();
    return () => supabase.removeChannel(ch);
  }, []);
  const picks = g?.picks || {}, mine = picks[me.id], theirs = partner && picks[partner.id], both = mine && theirs;
  useEffect(() => { // the player with the smaller id records the result once
    if (!g || !both || g.resolved || me.id > partner.id) return;
    const w = mine === theirs ? null : BEATS[mine] === theirs ? me.id : partner.id;
    const score = { ...g.score }; if (w) score[w] = (score[w] || 0) + 1;
    supabase.from("rps").update({ score, resolved: true }).eq("couple_id", me.couple_id);
  }, [g, both]);
  async function choose(c) {
    if (mine || !partner) return;
    await supabase.from("rps").upsert({ couple_id: me.couple_id, picks: { ...picks, [me.id]: c }, score: g?.score || {}, round: g?.round || 1, resolved: false });
  }
  const next = () => supabase.from("rps").update({ picks: {}, resolved: false, round: (g?.round || 1) + 1 }).eq("couple_id", me.couple_id);
  const result = both ? (mine === theirs ? "Draw!" : BEATS[mine] === theirs ? "You win this round 🎉" : `${partner.name} wins this round`) : null;
  return (
    <div className="card"><h2>Rock · Paper · Scissors</h2>
      {!partner && <p className="muted">Waiting for your partner to join.</p>}
      <p className="muted">Score — you {g?.score?.[me.id] || 0} : {g?.score?.[partner?.id] || 0} {partner?.name || "partner"}</p>
      {both ? <><p style={{ fontSize: 32 }}>{ICON[mine]} vs {ICON[theirs]}</p><p>{result}</p><button onClick={next}>Next round</button></> :
        <><div className="row">{Object.keys(ICON).map((c) => <button key={c} className={mine === c ? "" : "ghost"} style={{ fontSize: 28 }} disabled={!!mine || !partner} onClick={() => choose(c)}>{ICON[c]}</button>)}</div>
          <p className="muted">{mine ? "Waiting for your partner’s pick…" : theirs ? `${partner.name} has picked — your turn!` : "Pick one."}</p></>}
    </div>);
}
function ThisOrThat({ me, partner }) {
  const [rows, setRows] = useState([]);
  const load = () => supabase.from("this_or_that").select("*").then(({ data }) => setRows(data || []));
  useEffect(() => { load(); }, []);
  const mine = Object.fromEntries(rows.filter((r) => r.user_id === me.id).map((r) => [r.qidx, r.choice]));
  const theirs = Object.fromEntries(rows.filter((r) => r.user_id !== me.id).map((r) => [r.qidx, r.choice]));
  const q = TOT.findIndex((_, i) => mine[i] === undefined);
  const matched = Object.keys(mine).filter((i) => theirs[i] !== undefined), same = matched.filter((i) => mine[i] === theirs[i]).length;
  async function pick(i, c) { await supabase.from("this_or_that").insert({ user_id: me.id, couple_id: me.couple_id, qidx: i, choice: c }); load(); }
  return (
    <div className="card"><h2>This or that</h2>
      {q === -1 ? <p>You’ve answered all {TOT.length}!</p> : <><p className="muted">Question {q + 1} of {TOT.length}</p>
        <div className="row"><button onClick={() => pick(q, 0)}>{TOT[q][0]}</button><button onClick={() => pick(q, 1)}>{TOT[q][1]}</button></div></>}
      {matched.length > 0 && <><p>♥ You match on {same} of {matched.length} answered by both ({Math.round((same / matched.length) * 100)}%)</p>
        {matched.map((i) => <p key={i} className="muted">{TOT[i][mine[i]]} {mine[i] === theirs[i] ? "= same ✓" : `≠ ${partner?.name || "partner"} chose ${TOT[i][theirs[i]]}`}</p>)}</>}
      {Object.keys(mine).length > 0 && <button className="ghost" style={{ marginTop: 8 }} onClick={async () => { await supabase.from("this_or_that").delete().eq("user_id", me.id); load(); }}>Restart my answers</button>}
    </div>);
}

/* ---------- Truth or dare (the card you draw is shared through chat, so both of you see it) ---------- */
const TRUTHS = ["What was your first impression of me?", "What’s a secret wish you have for us?", "What’s your most embarrassing moment?", "What’s one thing I do that you secretly love?", "When did you realise you liked me?", "What’s the most romantic thing you’ve imagined us doing?"];
const DARES = ["Send a voice note singing your favourite song.", "Give a 60-second shoulder rub (or promise one for next time).", "Plan our next date in 30 seconds.", "Tell me 3 things you love about me.", "Do your best dance for 20 seconds.", "Hold eye contact for 30 seconds without laughing."];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
function TruthOrDare({ me, partner }) {
  const [last, setLast] = useState(null);
  const load = () => supabase.from("messages").select("id,body,sender_id,created_at").like("body", "🎲 %").order("created_at", { ascending: false }).limit(1).then(({ data }) => setLast(data?.[0] || null));
  useEffect(() => {
    load();
    const ch = supabase.channel("tod").on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, load).subscribe();
    return () => supabase.removeChannel(ch);
  }, []);
  const draw = async (kind) => {
    const body = `🎲 ${kind === "truth" ? "Truth" : "Dare"}: ${pick(kind === "truth" ? TRUTHS : DARES)}`;
    setLast({ id: "x", body, sender_id: me.id });
    await supabase.from("messages").insert({ body, couple_id: me.couple_id, sender_id: me.id });
  };
  return (
    <div className="card"><h2>Truth or dare</h2>
      {last ? <><p style={{ fontSize: 18 }}>{last.body.slice(3)}</p><p className="muted">Drawn by {last.sender_id === me.id ? "you" : partner?.name || "your partner"} · it’s also in your chat</p></> : <p className="muted">Draw a card — your partner sees it too.</p>}
      <div className="row"><button disabled={!partner} onClick={() => draw("truth")}>💭 Truth</button><button disabled={!partner} onClick={() => draw("dare")}>🔥 Dare</button></div>
    </div>);
}

/* ---------- The hangout panel ---------- */
export function Hangout({ me, partner, req, onClose, dock }) {
  const [panel, setPanel] = useState(req?.panel || "games"), [game, setGame] = useState(req?.game || "ttt"), [sent, setSent] = useState("");
  useEffect(() => { if (req?.n) { setPanel(req.panel || "games"); if (req.game) setGame(req.game); } }, [req?.n]);
  async function invite() {
    const { error } = await supabase.from("messages").insert({ body: inviteText(panel, game), couple_id: me.couple_id, sender_id: me.id });
    setSent(error ? "Couldn’t send the invite." : `Invite sent to ${partner?.name || "your partner"} ✓`); setTimeout(() => setSent(""), 2500);
  }
  return (
    <>
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
        <div className="seg" style={{ flex: 1, marginBottom: 0 }}>{[["games", "🎮 Games"], ["dare", "🎲 Truth/Dare"], ["listen", "🎵 Listen"]].map(([k, l]) => <button key={k} className={panel === k ? "on" : ""} onClick={() => setPanel(k)}>{l}</button>)}</div>
        {onClose && <button className="ghost" onClick={onClose} aria-label="Close">✕</button>}
      </div>
      {panel === "games" && <div className="row" style={{ marginBottom: 10 }}>{Object.entries(GAME_LABELS).map(([k, l]) => <button key={k} className={game === k ? "" : "ghost"} style={{ padding: "8px 12px" }} onClick={() => setGame(k)}>{k === "rps" ? "RPS" : l}</button>)}</div>}
      {panel === "games" && game === "ttt" && <TicTacToe me={me} partner={partner} />}
      {panel === "games" && game === "rps" && <RPS me={me} partner={partner} />}
      {panel === "games" && game === "tot" && <ThisOrThat me={me} partner={partner} />}
      {panel === "dare" && <TruthOrDare me={me} partner={partner} />}
      {panel === "listen" && <Music me={me} partner={partner} compact={dock} />}
      <button className="ghost" disabled={!partner} onClick={invite} style={{ width: "100%" }}>📨 Invite {partner?.name || "your partner"} to join</button>
      {sent && <p className="muted" style={{ textAlign: "center" }}>{sent}</p>}
    </>
  );
}
