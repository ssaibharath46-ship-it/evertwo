# Evertwo

A private web space for two: chat, voice & video calls, live map and route tracking, moments (reels / stories / snaps),
memories & photo albums, games, shared music, vault, journal, calendar, money, level & rewards, and more.

**Stack:** Next.js 14 (App Router) · Supabase (Auth, Postgres + RLS, Realtime, Storage, Edge Functions, pg_cron) · LiveKit (calls) · OpenAI (Twin AI) · MapTiler / MapLibre (maps) · Vercel.

## 1. Supabase (new project)
1. Create a project. In **SQL Editor** run `supabase/schema.sql` once. Before running the last block (section 20), replace
   `<PROJECT_REF>` with your project ref and `<ANON_KEY>` with the anon public key (Settings → API).
   If `create extension pg_cron / pg_net` fails, enable them under Database → Extensions first.
2. Deploy the cleanup function: `supabase functions deploy cleanup-expired` (source in `supabase/functions/cleanup-expired`).
   It permanently deletes expired stories and snaps; the 15-minute cron job calls it.
3. Authentication → Providers → Email: turn **off** "Confirm email" while testing.
   Optional: enable **Google** (add your Google OAuth client ID and secret).
4. Authentication → URL Configuration: set **Site URL** to your Vercel address and add `https://YOUR-APP.vercel.app/**` as a Redirect URL.

## 2. Environment variables (Vercel → Settings → Environment Variables, all environments)
| Name | Where it comes from |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Settings → API (anon / publishable key) |
| `NEXT_PUBLIC_MAPTILER_KEY` | MapTiler Cloud. Restrict it to your site under "Allowed HTTP origins". |
| `NEXT_PUBLIC_LIVEKIT_URL` | LiveKit Cloud project URL (`wss://…livekit.cloud`) |
| `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` | LiveKit Cloud (keep the secret in Vercel only) |
| `OPENAI_API_KEY` | platform.openai.com (server-side only, never commit it) |

## 3. Deploy
Push this folder to GitHub, import the repo in Vercel (framework: Next.js), add the variables above, deploy.
Run locally with `npm install && npm run dev` (copy `.env.example` to `.env.local` first).

## Notes & limits
- Per-couple media limit is 500 MB (change the number in `couple_quota_bytes()` in the schema). Stories and snaps are removed automatically after 24 hours.
- Tracking, location sharing and notification alerts work while the app is open in the browser; browsers pause them when the page is closed or the screen is locked.
- Not included: Cinema / Watch Together, background push notifications.
