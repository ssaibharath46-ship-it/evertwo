import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

export async function POST(req) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return Response.json({ error: "Twin AI is not configured on the server." }, { status: 500 });

  const auth = req.headers.get("authorization") || "";
  if (!auth.startsWith("Bearer ")) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: auth } },
  });
  const { data: u } = await sb.auth.getUser(auth.slice(7));
  if (!u?.user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const history = (Array.isArray(body.messages) ? body.messages : [])
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .slice(-12)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 1500) }));
  if (!history.length) return Response.json({ error: "Empty message" }, { status: 400 });

  const { data: people } = await sb.from("profiles").select("id,name");
  const me = people?.find((p) => p.id === u.user.id)?.name || "there";
  const partner = people?.find((p) => p.id !== u.user.id)?.name;

  const tone = ["romantic", "playful", "calm", "practical"].includes(body.tone) ? body.tone : "romantic";
  const words = { short: 60, normal: 150, detailed: 300 }[body.length] || 150;
  const system =
    `You are Twin AI, a warm, thoughtful companion inside Evertwo, a private app for couples. ` +
    `You are talking with ${me}${partner ? `, whose partner is ${partner}` : ""}. ` +
    `Help with date ideas, thoughtful messages, gift ideas, communication advice, and relationship questions. ` +
    `Use a ${tone} tone. Keep replies under ${words} words unless asked. Be kind and practical. Never take sides against the partner. ` +
    `If someone seems unsafe or in serious distress, respond with care and encourage reaching a trusted person or local emergency/crisis services.`;

  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
      max_tokens: 400,
      messages: [{ role: "system", content: system }, ...history],
    }),
  });
  const j = await r.json();
  if (!r.ok) return Response.json({ error: j.error?.message || "AI request failed" }, { status: 502 });
  return Response.json({ reply: j.choices?.[0]?.message?.content || "" });
}
