-- Evertwo schema (already applied to your Supabase project "evertwo").
-- Only run this again if you create a fresh Supabase project.
create table couples (id uuid primary key default gen_random_uuid(), invite_code text unique not null, created_at timestamptz default now());
create table profiles (id uuid primary key references auth.users on delete cascade, name text not null default 'Me', couple_id uuid references couples(id) on delete set null, created_at timestamptz default now());
create table messages (id bigint generated always as identity primary key, couple_id uuid not null references couples(id) on delete cascade, sender_id uuid not null default auth.uid() references profiles(id), body text not null check (length(body) between 1 and 2000), created_at timestamptz default now());
create table memories (id bigint generated always as identity primary key, couple_id uuid not null references couples(id) on delete cascade, author_id uuid not null default auth.uid() references profiles(id), title text not null, note text, happened_on date default current_date, created_at timestamptz default now());
create table bucket_items (id bigint generated always as identity primary key, couple_id uuid not null references couples(id) on delete cascade, title text not null, done boolean default false, created_at timestamptz default now());
create table moods (user_id uuid primary key references profiles(id) on delete cascade, couple_id uuid not null references couples(id) on delete cascade, mood text not null, updated_at timestamptz default now());
create index on messages(couple_id, created_at); create index on memories(couple_id); create index on bucket_items(couple_id); create index on profiles(couple_id);

create function my_couple() returns uuid language sql stable security definer set search_path = public as $$ select couple_id from profiles where id = auth.uid() $$;
create function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$ begin
  insert into profiles(id, name) values (new.id, coalesce(new.raw_user_meta_data->>'name', split_part(new.email,'@',1))); return new; end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();
create function create_couple() returns text language plpgsql security definer set search_path = public as $$ declare c uuid; code text; begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if my_couple() is not null then raise exception 'Already paired'; end if;
  code := upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));
  insert into couples(invite_code) values (code) returning id into c;
  update profiles set couple_id = c where id = auth.uid(); return code; end $$;
create function join_couple(code text) returns void language plpgsql security definer set search_path = public as $$ declare c uuid; begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if my_couple() is not null then raise exception 'Already paired'; end if;
  select id into c from couples where invite_code = upper(trim(code));
  if c is null then raise exception 'Invalid code'; end if;
  if (select count(*) from profiles where couple_id = c) >= 2 then raise exception 'This couple is full'; end if;
  update profiles set couple_id = c where id = auth.uid(); end $$;
revoke execute on function my_couple(), handle_new_user(), create_couple(), join_couple(text) from public, anon;
grant execute on function my_couple(), create_couple(), join_couple(text) to authenticated;

alter table couples enable row level security; alter table profiles enable row level security; alter table messages enable row level security;
alter table memories enable row level security; alter table bucket_items enable row level security; alter table moods enable row level security;
create policy "own couple" on couples for select to authenticated using (id = my_couple());
create policy "me and partner" on profiles for select to authenticated using (id = auth.uid() or couple_id = my_couple());
create policy "edit own name" on profiles for update to authenticated using (id = auth.uid());
revoke update on profiles from authenticated, anon; grant update (name) on profiles to authenticated;
create policy "couple read" on messages for select to authenticated using (couple_id = my_couple());
create policy "couple send" on messages for insert to authenticated with check (couple_id = my_couple() and sender_id = auth.uid());
create policy "couple read" on memories for select to authenticated using (couple_id = my_couple());
create policy "couple add" on memories for insert to authenticated with check (couple_id = my_couple() and author_id = auth.uid());
create policy "couple delete" on memories for delete to authenticated using (couple_id = my_couple());
create policy "couple all" on bucket_items for all to authenticated using (couple_id = my_couple()) with check (couple_id = my_couple());
create policy "couple read" on moods for select to authenticated using (couple_id = my_couple());
create policy "own mood" on moods for insert to authenticated with check (user_id = auth.uid() and couple_id = my_couple());
create policy "own mood upd" on moods for update to authenticated using (user_id = auth.uid());
alter publication supabase_realtime add table messages, moods;

-- Batch 2: anniversary, daily questions, love notes (already applied)
alter table couples add column anniversary date;
revoke update on couples from authenticated, anon; grant update (anniversary) on couples to authenticated;
create policy "set anniversary" on couples for update to authenticated using (id = my_couple());
create table answers (id bigint generated always as identity primary key, couple_id uuid not null references couples(id) on delete cascade, user_id uuid not null default auth.uid() references profiles(id), qdate date not null default current_date, question text not null, answer text not null check (length(answer) between 1 and 1000), unique (user_id, qdate));
create index on answers(couple_id, qdate);
create function has_answered(d date) returns boolean language sql stable security definer set search_path = public as $$ select exists(select 1 from answers where user_id = auth.uid() and qdate = d) $$;
revoke execute on function has_answered(date) from public, anon; grant execute on function has_answered(date) to authenticated;
alter table answers enable row level security;
create policy "see after answering" on answers for select to authenticated using (couple_id = my_couple() and (user_id = auth.uid() or has_answered(qdate)));
create policy "answer once" on answers for insert to authenticated with check (couple_id = my_couple() and user_id = auth.uid());
create policy "edit own answer" on answers for update to authenticated using (user_id = auth.uid());
create table love_notes (id bigint generated always as identity primary key, couple_id uuid not null references couples(id) on delete cascade, author_id uuid not null default auth.uid() references profiles(id), body text not null check (length(body) between 1 and 1000), created_at timestamptz default now());
create index on love_notes(couple_id, created_at);
alter table love_notes enable row level security;
create policy "couple read" on love_notes for select to authenticated using (couple_id = my_couple());
create policy "couple write" on love_notes for insert to authenticated with check (couple_id = my_couple() and author_id = auth.uid());
create policy "delete own" on love_notes for delete to authenticated using (author_id = auth.uid());
alter publication supabase_realtime add table love_notes;

-- Batch 3: live locations (already applied)
create table locations (user_id uuid primary key default auth.uid() references profiles(id) on delete cascade, couple_id uuid not null references couples(id) on delete cascade, lat double precision not null check (lat between -90 and 90), lng double precision not null check (lng between -180 and 180), accuracy real, updated_at timestamptz default now());
create index on locations(couple_id);
alter table locations enable row level security;
create policy "couple sees locations" on locations for select to authenticated using (couple_id = my_couple());
create policy "share own" on locations for insert to authenticated with check (user_id = auth.uid() and couple_id = my_couple());
create policy "update own" on locations for update to authenticated using (user_id = auth.uid()) with check (couple_id = my_couple());
create policy "stop sharing" on locations for delete to authenticated using (user_id = auth.uid());
alter table locations replica identity full;
alter publication supabase_realtime add table locations;

-- Batch 4: photos, music, games, globe, period, vault (already applied; see Supabase migration "evertwo_batch4_features")
-- Includes: storage bucket "photos" + policies, tables photos/songs/ttt/places/period_logs/vault_keys/vault_items,
-- profiles.period_shared, and realtime on ttt/songs/places/photos.

-- Batch 5 (already applied; migration "evertwo_batch5_calendar_money_settings"):
-- tables events, expenses (+RLS) and function leave_couple().

-- Batch 6 (already applied; migration "evertwo_batch6_eight_modules"):
-- wish_places, journal, study_sessions, fights, surprises (hidden until reveal_on), routines, routine_checks (+RLS).

-- Batch 7 (already applied; migration "evertwo_batch7_deepen_chat_music_games"):
-- messages: reply_to, reactions, read_at, edited_at, image_path + react_message()/mark_read();
-- songs: dedication, favorite; now_playing; rps; this_or_that + has_tot().

-- Batch 8 (already applied; migration "evertwo_signals"): table signals (hug/touch/miss) + RLS + realtime.

-- Batch 9 (already applied; migration "evertwo_batch9_reels_stories_snaps"):
-- storage bucket "media" (50 MB, images/video/audio) + policies; tables reels, reel_likes, reel_comments,
-- stories (24h), snaps (path hidden, view_snap() RPC) with RLS.

-- Voice messages (already applied; migration "evertwo_voice_messages"): alter table messages add column audio_path text;

-- Delete for me / everyone (already applied; migration "evertwo_delete_for_me_everyone"):
-- messages.deleted_for uuid[], messages.deleted_at, function delete_message(mid, everyone).
-- (Settings hub uses only existing tables; preferences are stored in the browser.)

-- Storage quota & cleanup (already applied; migration "evertwo_storage_quota_cleanup"):
-- couple_quota_bytes() = 500 MB per couple (edit the number to change), couple_media_bytes(), my_media_items(),
-- my_storage_summary(), delete_my_media(); storage upload policies refuse uploads once over quota.

-- Auto-expiry (already applied; migration "evertwo_auto_expire_cron" + edge function "cleanup-expired"):
-- pg_cron runs every 15 min and calls the edge function, which deletes expired story/snap FILES from storage.
-- Source of the edge function is in supabase/functions/cleanup-expired/index.ts

-- Phone numbers & connect-by-number (already applied; migration "evertwo_phone_pairing"):
-- profiles.phone (unique), new handle_new_user(), pair_requests + request_pair()/my_pair_requests()/respond_pair().

-- Live map v2 (already applied; migration "evertwo_livemap_v2"):
-- location_history (route tracking, 30-day cleanup via pg_cron), places.created_by/category/favorite.

-- Premium features (already applied; migration "evertwo_future_letters_place_photos"):
-- future_letters (sealed until unlock_at, enforced by RLS), places.photo_path.

-- Batch 10 (already applied; migration "evertwo_batch10_activity_albums_sync"):
-- activities + notifications (filled by triggers via log_activity()), scheduled love notes (deliver_at, cron),
-- reel emoji reactions (reel_likes.emoji) + reel_saves, albums + photos.album_id, now_playing.playing/position.
