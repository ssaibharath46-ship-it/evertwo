import { AccessToken } from "livekit-server-sdk";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

export async function POST(req) {
  const { LIVEKIT_API_KEY, LIVEKIT_API_SECRET, NEXT_PUBLIC_LIVEKIT_URL } = process.env;
  if (!LIVEKIT_API_KEY || !LIVEKIT_API_SECRET || !NEXT_PUBLIC_LIVEKIT_URL)
    return Response.json({ error: "Calls are not configured on the server." }, { status: 500 });

  const auth = req.headers.get("authorization") || "";
  if (!auth.startsWith("Bearer ")) return Response.json({ error: "Unauthorized" }, { status: 401 });

  // Query as the caller so RLS decides which couple they belong to.
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: auth } },
  });
  const { data: u } = await sb.auth.getUser(auth.slice(7));
  if (!u?.user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const { data: me } = await sb.from("profiles").select("name,couple_id").eq("id", u.user.id).single();
  if (!me?.couple_id) return Response.json({ error: "Not paired" }, { status: 403 });

  const at = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, { identity: u.user.id, name: me.name, ttl: "1h" });
  at.addGrant({ roomJoin: true, room: me.couple_id, canPublish: true, canSubscribe: true });
  return Response.json({ token: await at.toJwt(), url: NEXT_PUBLIC_LIVEKIT_URL });
}
