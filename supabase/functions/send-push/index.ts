import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

// Sends a Web Push to every device a user registered. Called by a database trigger for each new notification.
// Keys: read from Edge Function secrets (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT) if set,
// otherwise from the private `app_secrets` table. POST {"action":"init"} once to generate and store a key pair (returns the PUBLIC key only).
const SIG: Record<string, string> = { hug: "a hug 🤗", touch: "a touch ❤️", miss: "“I miss you” 🥺", call_voice: "a voice call 📞", call_video: "a video call 🎥" };
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

async function secret(name: string): Promise<string | null> {
  const fromEnv = Deno.env.get(name.toUpperCase());
  if (fromEnv) return fromEnv;
  const { data } = await sb.from("app_secrets").select("value").eq("key", name).maybeSingle();
  return data?.value ?? null;
}

Deno.serve(async (req) => {
  const b = await req.json().catch(() => null);
  if (!b) return Response.json({ error: "bad request" }, { status: 400 });

  if (b.action === "init") {                       // one-time, idempotent: never reveals the private key
    const have = await secret("vapid_public_key");
    if (have) return Response.json({ publicKey: have, created: false });
    const k = webpush.generateVAPIDKeys();
    const { error } = await sb.from("app_secrets").upsert([
      { key: "vapid_public_key", value: k.publicKey }, { key: "vapid_private_key", value: k.privateKey }, { key: "vapid_subject", value: "mailto:admin@example.com" }]);
    if (error) return Response.json({ error: error.message }, { status: 500 });
    return Response.json({ publicKey: k.publicKey, created: true });
  }

  const shared = await secret("push_shared_secret");           // only the database trigger knows this
  if (!shared || req.headers.get("x-push-secret") !== shared) return Response.json({ error: "forbidden" }, { status: 403 });
  if (!b.user_id) return Response.json({ error: "bad request" }, { status: 400 });

  const [pub, priv, subject] = await Promise.all([secret("vapid_public_key"), secret("vapid_private_key"), secret("vapid_subject")]);
  if (!pub || !priv) return Response.json({ error: "VAPID keys are not set (call with {\"action\":\"init\"} once)" }, { status: 500 });

  const [subsRes, actorRes] = await Promise.all([
    sb.from("push_subscriptions").select("id,endpoint,p256dh,auth").eq("user_id", b.user_id),
    b.actor_id ? sb.from("profiles").select("name").eq("id", b.actor_id).single() : Promise.resolve({ data: null }),
  ]);
  const subs = subsRes.data ?? [];
  if (!subs.length) return Response.json({ sent: 0 });

  webpush.setVapidDetails(subject ?? "mailto:admin@example.com", pub, priv);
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
