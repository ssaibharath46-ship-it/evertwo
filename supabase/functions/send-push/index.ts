import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

// Called by a database trigger for every new notification. Sends a Web Push to every device the recipient registered.
// Needs three secrets (set in Supabase > Edge Functions > Secrets): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT.
const SIG: Record<string, string> = { hug: "a hug 🤗", touch: "a touch ❤️", miss: "“I miss you” 🥺", call_voice: "a voice call 📞", call_video: "a video call 🎥" };

Deno.serve(async (req) => {
  const pub = Deno.env.get("VAPID_PUBLIC_KEY"), priv = Deno.env.get("VAPID_PRIVATE_KEY");
  const subject = Deno.env.get("VAPID_SUBJECT") ?? "mailto:admin@example.com";
  if (!pub || !priv) return Response.json({ error: "VAPID keys are not set" }, { status: 500 });
  const b = await req.json().catch(() => null);
  if (!b?.user_id) return Response.json({ error: "bad request" }, { status: 400 });

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const [subsRes, actorRes] = await Promise.all([
    sb.from("push_subscriptions").select("id,endpoint,p256dh,auth").eq("user_id", b.user_id),
    b.actor_id ? sb.from("profiles").select("name").eq("id", b.actor_id).single() : Promise.resolve({ data: null }),
  ]);
  const subs = subsRes.data ?? [];
  if (!subs.length) return Response.json({ sent: 0 });

  webpush.setVapidDetails(subject, pub, priv);
  const who = (actorRes as any).data?.name ?? "Your partner";
  const detail = b.kind === "signal" && SIG[b.title] ? " — " + SIG[b.title] : b.title && b.kind !== "letter" ? ": " + b.title : "";
  const payload = JSON.stringify({ title: "Evertwo", body: `${who} ${b.verb}${detail}`, kind: b.kind, url: "/" });

  let sent = 0; const dead: number[] = [];
  await Promise.all(subs.map(async (s: any) => {
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload); sent++; }
    catch (e) { const code = (e as any)?.statusCode; if (code === 404 || code === 410) dead.push(s.id); }
  }));
  if (dead.length) await sb.from("push_subscriptions").delete().in("id", dead);
  return Response.json({ sent, removed: dead.length });
});
