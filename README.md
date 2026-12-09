# Evertwo
A private web space for two: shared mood, live chat, memories and a bucket list.
Next.js 14 + Supabase (Auth, Postgres with RLS, Realtime). Deploys on Vercel.

## Setup
1. Backend is already created in Supabase (schema in `supabase/schema.sql`). For a fresh project, run `supabase/schema.sql` in the SQL editor.
2. `cp .env.example .env.local` and fill your Supabase URL + publishable key.
3. `npm install && npm run dev`

## Deploy
Push to GitHub, import the repo in Vercel, add the two `NEXT_PUBLIC_SUPABASE_*` env vars, deploy.
Then in Supabase > Authentication > URL Configuration set Site URL to your Vercel URL.
(For quick testing turn off "Confirm email" under Authentication > Providers > Email.)

## App structure (consolidated sections)
The sidebar went from 31 sections to 21. Nothing needed a database change: every merged page reads and writes the existing tables.

| Page | What it merges | Notes |
|---|---|---|
| **Moments** | Reels + Stories + Snaps | One composer and one feed. Filters: All / Photos / Videos / Snaps. *How long it lasts* picks the storage: ♾ Keep (video → `reels`, photo → Memories › Photos), ⏳ 24 hours (`stories`), 👻 View once (`snaps`, photo only). |
| **Memories** | Memories + Photos + Places + Globe | Tabs inside one page. Tagging a location on a photo creates a Globe/Live-map pin (`places.photo_path`) and a "visited" entry in Places (`wish_places`). The Globe tab was previously not mounted at all. |
| **Level** | XP rules | XP comes from Daily Q (answers, days you both answer, best streak), Study minutes, Routine check-ins and Love notes. Rewards: couple titles, avatar rings, theme accents (saved per device). Rules live in `components/rewards.js`. |
| **Date / Hangout** | Games + Music + Call | Tic-tac-toe, RPS, This-or-that, Truth-or-dare and Listen-together, available as a page, as a 🎮 sheet in Chat, and as a dock during a call. "Invite" sends a chat message with a Join button, and a banner appears for your partner. Truth-or-dare cards are shared through chat. |
| **My space** | My space + Vault | Journal tab plus a PIN-locked Vault tab (encrypted notes **and photos**, auto-locks after 3 minutes idle). |

Old section names (reels, stories, snaps, photos, globe, places, music, games, vault) still resolve to the right tab via `ALIAS` in `App.jsx`.
