# Evertwo

A private web space for two: chat, voice & video calls, live map with route tracking, moments (reels / stories / snaps), memories & photo albums,
games, shared music, vault, journal, calendar, money, level & rewards, decision spinner, shared lists, gift wishlist, monthly "Wrapped" recap, and more.
Installable as an app (PWA) with push notifications.

**Stack:** Next.js 14 (App Router) · Supabase (Auth, Postgres + RLS, Realtime, Storage, Edge Functions, pg_cron) · LiveKit (calls) · OpenAI (Twin AI) · MapTiler / MapLibre (maps) · Web Push · Vercel.

## 1. Supabase (new project)
1. Create a project. In **SQL Editor** run `supabase/schema.sql` once. Before running it, replace every `<PROJECT_REF>` (your project ref) and
   `<ANON_KEY>` (Settings → API → anon public key) in the file. If `create extension pg_cron / pg_net` fails, enable them under Database → Extensions first.
2. Deploy the two edge functions (Supabase CLI): `supabase functions deploy cleanup-expired` and `supabase functions deploy send-push`.
3. **Push notifications (optional):** after deploying `send-push`, generate its keys once (the private key is stored inside Supabase and never shown):
   `curl -X POST https://YOUR-REF.supabase.co/functions/v1/send-push -H "Authorization: Bearer YOUR-ANON-KEY" -H "Content-Type: application/json" -d '{"action":"init"}'`.
   It returns a `publicKey` — put it in Vercel as `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and redeploy. (Optional: `update app_secrets set value = 'mailto:you@example.com' where key = 'vapid_subject';` in the SQL Editor.)
4. Authentication → Providers → Email: turn **off** "Confirm email" while testing. Optional: enable **Google** (OAuth client ID + secret).
5. Authentication → URL Configuration: set **Site URL** to your Vercel address and add `https://YOUR-APP.vercel.app/**` as a Redirect URL.

## 2. Environment variables (Vercel → Settings → Environment Variables, all environments)
| Name | Where it comes from |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Settings → API (anon / publishable key) |
| `NEXT_PUBLIC_MAPTILER_KEY` | MapTiler Cloud. Restrict it to your site under "Allowed HTTP origins". |
| `NEXT_PUBLIC_LIVEKIT_URL` | LiveKit Cloud project URL (`wss://…livekit.cloud`) |
| `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` | LiveKit Cloud (keep the secret in Vercel only) |
| `OPENAI_API_KEY` | platform.openai.com (server-side only, never commit it) |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | the `publicKey` returned in step 1.3 (needed for push) |

## 3. Deploy
Push this folder to GitHub, import the repo in Vercel (framework: Next.js), add the variables above, deploy.
Run locally with `npm install && npm run dev` (copy `.env.example` to `.env.local` first).

## Notes & limits
- Per-couple media limit is 500 MB (change the number in `couple_quota_bytes()` in the schema). Stories and snaps are removed automatically after 24 hours.
- Live location, route tracking and in-app alerts work while the app is open. Web Push reaches installed/subscribed devices even when it is closed
  (on iPhone, first add the app to the Home Screen: Share → Add to Home Screen).
- The weather on Home uses the free Open-Meteo service and only appears when your partner shares their location.
- Not included: Cinema / Watch Together.
