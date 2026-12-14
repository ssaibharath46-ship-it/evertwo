-- =====================================================================================
-- Evertwo — COMPLETE Supabase schema (all 19 migrations, in the order they were applied).
-- Run once in a NEW Supabase project (SQL Editor), then read the notes at the very bottom.
-- Your current live project already has all of this; do NOT re-run it there.
-- =====================================================================================

-- ---------- 1. core: couples, profiles, chat, memories, bucket list, moods ----------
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

-- ---------- 2. anniversary, daily questions, love notes ----------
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

-- ---------- 3. live locations ----------
create table locations (user_id uuid primary key default auth.uid() references profiles(id) on delete cascade, couple_id uuid not null references couples(id) on delete cascade, lat double precision not null check (lat between -90 and 90), lng double precision not null check (lng between -180 and 180), accuracy real, updated_at timestamptz default now());
create index on locations(couple_id);
alter table locations enable row level security;
create policy "couple sees locations" on locations for select to authenticated using (couple_id = my_couple());
create policy "share own" on locations for insert to authenticated with check (user_id = auth.uid() and couple_id = my_couple());
create policy "update own" on locations for update to authenticated using (user_id = auth.uid()) with check (couple_id = my_couple());
create policy "stop sharing" on locations for delete to authenticated using (user_id = auth.uid());
alter table locations replica identity full;
alter publication supabase_realtime add table locations;

-- ---------- 4. photos (bucket), music, tic-tac-toe, places, period tracker, vault ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('photos','photos',false,5242880,array['image/jpeg','image/png','image/webp','image/gif']);
create policy "couple photos read" on storage.objects for select to authenticated using (bucket_id='photos' and (storage.foldername(name))[1] = public.my_couple()::text);
create policy "couple photos upload" on storage.objects for insert to authenticated with check (bucket_id='photos' and (storage.foldername(name))[1] = public.my_couple()::text);
create policy "couple photos delete" on storage.objects for delete to authenticated using (bucket_id='photos' and (storage.foldername(name))[1] = public.my_couple()::text);
create table photos (id bigint generated always as identity primary key, couple_id uuid not null references couples(id) on delete cascade, uploader_id uuid not null default auth.uid() references profiles(id), path text not null, caption text, created_at timestamptz default now());
create index on photos(couple_id);
alter table photos enable row level security;
create policy "couple read" on photos for select to authenticated using (couple_id = my_couple());
create policy "couple add" on photos for insert to authenticated with check (couple_id = my_couple() and uploader_id = auth.uid());
create policy "delete own" on photos for delete to authenticated using (uploader_id = auth.uid());
create table songs (id bigint generated always as identity primary key, couple_id uuid not null references couples(id) on delete cascade, added_by uuid not null default auth.uid() references profiles(id), title text not null, artist text, video_id text not null check (video_id ~ '^[A-Za-z0-9_-]{11}$'), created_at timestamptz default now());
create index on songs(couple_id);
alter table songs enable row level security;
create policy "couple all" on songs for all to authenticated using (couple_id = my_couple()) with check (couple_id = my_couple() and added_by = auth.uid());
create table ttt (couple_id uuid primary key references couples(id) on delete cascade, board text not null default '---------' check (length(board) = 9), next_mark text not null default 'X' check (next_mark in ('X','O')), x_player uuid references profiles(id), o_player uuid references profiles(id), winner text, updated_at timestamptz default now());
alter table ttt enable row level security;
create policy "couple all" on ttt for all to authenticated using (couple_id = my_couple()) with check (couple_id = my_couple());
create table places (id bigint generated always as identity primary key, couple_id uuid not null references couples(id) on delete cascade, name text not null, lat double precision not null, lng double precision not null, created_at timestamptz default now());
create index on places(couple_id);
alter table places enable row level security;
create policy "couple all" on places for all to authenticated using (couple_id = my_couple()) with check (couple_id = my_couple());
alter table profiles add column period_shared boolean not null default false;
grant update (period_shared) on profiles to authenticated;
create table period_logs (id bigint generated always as identity primary key, user_id uuid not null default auth.uid() references profiles(id) on delete cascade, couple_id uuid not null references couples(id) on delete cascade, start_date date not null, unique (user_id, start_date));
alter table period_logs enable row level security;
create policy "own or shared" on period_logs for select to authenticated using (user_id = auth.uid() or (couple_id = my_couple() and exists (select 1 from profiles p where p.id = period_logs.user_id and p.period_shared)));
create policy "add own" on period_logs for insert to authenticated with check (user_id = auth.uid() and couple_id = my_couple());
create policy "delete own" on period_logs for delete to authenticated using (user_id = auth.uid());
create table vault_keys (user_id uuid primary key default auth.uid() references profiles(id) on delete cascade, salt text not null, verifier text not null);
create table vault_items (id bigint generated always as identity primary key, user_id uuid not null default auth.uid() references profiles(id) on delete cascade, ciphertext text not null, created_at timestamptz default now());
alter table vault_keys enable row level security; alter table vault_items enable row level security;
create policy "own" on vault_keys for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own" on vault_items for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
alter publication supabase_realtime add table ttt, songs, places, photos;

-- ---------- 5. calendar, money, leave couple ----------
create table events (id bigint generated always as identity primary key, couple_id uuid not null references couples(id) on delete cascade, created_by uuid not null default auth.uid() references profiles(id), title text not null, kind text not null default 'event' check (kind in ('event','meetup','birthday')), starts_on date not null, starts_at time, place text, notes text, created_at timestamptz default now());
create index on events(couple_id, starts_on);
alter table events enable row level security;
create policy "couple all" on events for all to authenticated using (couple_id = my_couple()) with check (couple_id = my_couple() and created_by = auth.uid());
create table expenses (id bigint generated always as identity primary key, couple_id uuid not null references couples(id) on delete cascade, paid_by uuid not null default auth.uid() references profiles(id), title text not null, amount numeric(12,2) not null check (amount > 0), category text not null default 'general', spent_on date not null default current_date, created_at timestamptz default now());
create index on expenses(couple_id, spent_on);
alter table expenses enable row level security;
create policy "couple read" on expenses for select to authenticated using (couple_id = my_couple());
create policy "couple add" on expenses for insert to authenticated with check (couple_id = my_couple() and paid_by = auth.uid());
create policy "delete own" on expenses for delete to authenticated using (paid_by = auth.uid());
create function leave_couple() returns void language plpgsql security definer set search_path = public as $$ declare c uuid; begin
  c := my_couple(); if c is null then return; end if;
  update profiles set couple_id = null where id = auth.uid();
  delete from locations where user_id = auth.uid();
  if not exists (select 1 from profiles where couple_id = c) then delete from couples where id = c; end if; end $$;
revoke execute on function leave_couple() from public, anon; grant execute on function leave_couple() to authenticated;

-- ---------- 6. wishlist places, journal, study, fights, surprises, routines ----------
create table wish_places (id bigint generated always as identity primary key, couple_id uuid not null references couples(id) on delete cascade, name text not null, category text not null default 'other', notes text, visited boolean not null default false, created_at timestamptz default now());
create table journal (id bigint generated always as identity primary key, user_id uuid not null default auth.uid() references profiles(id) on delete cascade, mood text, body text not null, created_at timestamptz default now());
create table study_sessions (id bigint generated always as identity primary key, couple_id uuid not null references couples(id) on delete cascade, user_id uuid not null default auth.uid() references profiles(id), subject text not null, minutes int not null check (minutes between 1 and 600), created_at timestamptz default now());
create table fights (id bigint generated always as identity primary key, couple_id uuid not null references couples(id) on delete cascade, created_by uuid not null default auth.uid() references profiles(id), topic text not null, details text, status text not null default 'open' check (status in ('open','resolved')), resolution text, created_at timestamptz default now());
create table surprises (id bigint generated always as identity primary key, couple_id uuid not null references couples(id) on delete cascade, created_by uuid not null default auth.uid() references profiles(id), title text not null, message text, reveal_on date not null, created_at timestamptz default now());
create table routines (id bigint generated always as identity primary key, couple_id uuid not null references couples(id) on delete cascade, created_by uuid not null default auth.uid() references profiles(id), title text not null, created_at timestamptz default now());
create table routine_checks (routine_id bigint not null references routines(id) on delete cascade, user_id uuid not null default auth.uid() references profiles(id) on delete cascade, couple_id uuid not null references couples(id) on delete cascade, day date not null default current_date, primary key (routine_id, user_id, day));
create index on wish_places(couple_id); create index on study_sessions(couple_id); create index on fights(couple_id); create index on surprises(couple_id); create index on routines(couple_id); create index on routine_checks(couple_id, day); create index on journal(user_id);
alter table wish_places enable row level security; alter table journal enable row level security; alter table study_sessions enable row level security; alter table fights enable row level security; alter table surprises enable row level security; alter table routines enable row level security; alter table routine_checks enable row level security;
create policy "couple all" on wish_places for all to authenticated using (couple_id = my_couple()) with check (couple_id = my_couple());
create policy "own only" on journal for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "couple read" on study_sessions for select to authenticated using (couple_id = my_couple());
create policy "add own" on study_sessions for insert to authenticated with check (couple_id = my_couple() and user_id = auth.uid());
create policy "delete own" on study_sessions for delete to authenticated using (user_id = auth.uid());
create policy "couple read" on fights for select to authenticated using (couple_id = my_couple());
create policy "couple add" on fights for insert to authenticated with check (couple_id = my_couple() and created_by = auth.uid());
create policy "couple resolve" on fights for update to authenticated using (couple_id = my_couple());
create policy "delete own" on fights for delete to authenticated using (created_by = auth.uid());
create policy "creator or revealed" on surprises for select to authenticated using (couple_id = my_couple() and (created_by = auth.uid() or reveal_on <= current_date));
create policy "create own" on surprises for insert to authenticated with check (couple_id = my_couple() and created_by = auth.uid());
create policy "delete own" on surprises for delete to authenticated using (created_by = auth.uid());
create policy "couple read" on routines for select to authenticated using (couple_id = my_couple());
create policy "couple add" on routines for insert to authenticated with check (couple_id = my_couple() and created_by = auth.uid());
create policy "delete own" on routines for delete to authenticated using (created_by = auth.uid());
create policy "couple read" on routine_checks for select to authenticated using (couple_id = my_couple());
create policy "check own" on routine_checks for insert to authenticated with check (couple_id = my_couple() and user_id = auth.uid());
create policy "uncheck own" on routine_checks for delete to authenticated using (user_id = auth.uid());

-- ---------- 7. chat upgrades, music extras, rock-paper-scissors, this-or-that ----------
alter table messages add column reply_to bigint references messages(id) on delete set null, add column reactions jsonb not null default '{}', add column read_at timestamptz, add column edited_at timestamptz, add column image_path text;
revoke update on messages from authenticated, anon; grant update (body, edited_at) on messages to authenticated;
create policy "edit own" on messages for update to authenticated using (sender_id = auth.uid());
create policy "delete own" on messages for delete to authenticated using (sender_id = auth.uid());
create function react_message(mid bigint, emo text) returns void language plpgsql security definer set search_path = public as $$ begin
  if length(emo) > 8 then raise exception 'bad emoji'; end if;
  update messages set reactions = case when reactions->>auth.uid()::text = emo then reactions - auth.uid()::text else reactions || jsonb_build_object(auth.uid()::text, emo) end where id = mid and couple_id = my_couple(); end $$;
create function mark_read() returns void language sql security definer set search_path = public as $$ update messages set read_at = now() where couple_id = my_couple() and sender_id <> auth.uid() and read_at is null $$;
revoke execute on function react_message(bigint, text), mark_read() from public, anon; grant execute on function react_message(bigint, text), mark_read() to authenticated;
alter table songs add column dedication text, add column favorite boolean not null default false;
create table now_playing (couple_id uuid primary key references couples(id) on delete cascade, video_id text not null check (video_id ~ '^[A-Za-z0-9_-]{11}$'), by_user uuid default auth.uid() references profiles(id), updated_at timestamptz default now());
alter table now_playing enable row level security;
create policy "couple all" on now_playing for all to authenticated using (couple_id = my_couple()) with check (couple_id = my_couple());
create table rps (couple_id uuid primary key references couples(id) on delete cascade, picks jsonb not null default '{}', score jsonb not null default '{}', round int not null default 1, resolved boolean not null default false);
alter table rps enable row level security;
create policy "couple all" on rps for all to authenticated using (couple_id = my_couple()) with check (couple_id = my_couple());
create table this_or_that (user_id uuid not null default auth.uid() references profiles(id) on delete cascade, couple_id uuid not null references couples(id) on delete cascade, qidx int not null, choice int not null check (choice in (0,1)), primary key (user_id, qidx));
create function has_tot(q int) returns boolean language sql stable security definer set search_path = public as $$ select exists (select 1 from this_or_that where user_id = auth.uid() and qidx = q) $$;
revoke execute on function has_tot(int) from public, anon; grant execute on function has_tot(int) to authenticated;
alter table this_or_that enable row level security;
create policy "mine or after answering" on this_or_that for select to authenticated using (couple_id = my_couple() and (user_id = auth.uid() or has_tot(qidx)));
create policy "answer own" on this_or_that for insert to authenticated with check (user_id = auth.uid() and couple_id = my_couple());
create policy "reset own" on this_or_that for delete to authenticated using (user_id = auth.uid());
alter publication supabase_realtime add table now_playing, rps;

-- ---------- 8. lock down the signup trigger function ----------
revoke execute on function public.handle_new_user() from authenticated, anon, public;

-- ---------- 9. love / call signals ----------
create table signals (id bigint generated always as identity primary key, couple_id uuid not null references couples(id) on delete cascade, sender_id uuid not null default auth.uid() references profiles(id), kind text not null, created_at timestamptz default now());
alter table signals add constraint signals_kind_check check (kind in ('hug','touch','miss','call_voice','call_video'));
create index on signals(couple_id, kind);
alter table signals enable row level security;
create policy "couple read" on signals for select to authenticated using (couple_id = my_couple());
create policy "send own" on signals for insert to authenticated with check (couple_id = my_couple() and sender_id = auth.uid());
alter publication supabase_realtime add table signals;

-- ---------- 10. media bucket, reels, stories, snaps ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('media','media',false,52428800,array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime','audio/webm','audio/mp4','audio/ogg']);
create policy "couple media read" on storage.objects for select to authenticated using (bucket_id='media' and (storage.foldername(name))[1] = public.my_couple()::text);
create policy "couple media delete" on storage.objects for delete to authenticated using (bucket_id='media' and (storage.foldername(name))[1] = public.my_couple()::text);
-- (upload policies for 'photos' and 'media' are (re)created in section 13 with the storage quota check)
create table reels (id bigint generated always as identity primary key, couple_id uuid not null references couples(id) on delete cascade, author_id uuid not null default auth.uid() references profiles(id), path text not null, caption text, created_at timestamptz default now());
create table reel_likes (reel_id bigint not null references reels(id) on delete cascade, user_id uuid not null default auth.uid() references profiles(id) on delete cascade, couple_id uuid not null references couples(id) on delete cascade, primary key (reel_id, user_id));
create table reel_comments (id bigint generated always as identity primary key, reel_id bigint not null references reels(id) on delete cascade, user_id uuid not null default auth.uid() references profiles(id), couple_id uuid not null references couples(id) on delete cascade, body text not null check (length(body) between 1 and 500), created_at timestamptz default now());
create table stories (id bigint generated always as identity primary key, couple_id uuid not null references couples(id) on delete cascade, author_id uuid not null default auth.uid() references profiles(id), path text not null, kind text not null check (kind in ('image','video')), caption text, created_at timestamptz default now(), expires_at timestamptz not null default (now() + interval '24 hours'));
create table snaps (id bigint generated always as identity primary key, couple_id uuid not null references couples(id) on delete cascade, sender_id uuid not null default auth.uid() references profiles(id), path text not null, caption text, viewed_at timestamptz, created_at timestamptz default now());
create index on reels(couple_id); create index on reel_comments(reel_id); create index on stories(couple_id, expires_at); create index on snaps(couple_id, created_at);
alter table reels enable row level security; alter table reel_likes enable row level security; alter table reel_comments enable row level security; alter table stories enable row level security; alter table snaps enable row level security;
create policy "couple read" on reels for select to authenticated using (couple_id = my_couple());
create policy "add own" on reels for insert to authenticated with check (couple_id = my_couple() and author_id = auth.uid());
create policy "delete own" on reels for delete to authenticated using (author_id = auth.uid());
create policy "couple read" on reel_likes for select to authenticated using (couple_id = my_couple());
create policy "like own" on reel_likes for insert to authenticated with check (couple_id = my_couple() and user_id = auth.uid());
create policy "unlike own" on reel_likes for delete to authenticated using (user_id = auth.uid());
create policy "couple read" on reel_comments for select to authenticated using (couple_id = my_couple());
create policy "comment own" on reel_comments for insert to authenticated with check (couple_id = my_couple() and user_id = auth.uid());
create policy "delete own" on reel_comments for delete to authenticated using (user_id = auth.uid());
create policy "live or own stories" on stories for select to authenticated using (couple_id = my_couple() and (expires_at > now() or author_id = auth.uid()));
create policy "add own" on stories for insert to authenticated with check (couple_id = my_couple() and author_id = auth.uid());
create policy "delete own" on stories for delete to authenticated using (author_id = auth.uid());
create policy "couple read" on snaps for select to authenticated using (couple_id = my_couple());
create policy "send own" on snaps for insert to authenticated with check (couple_id = my_couple() and sender_id = auth.uid());
-- snaps: the file path is hidden from clients; view_snap() hands it out once
revoke select on snaps from authenticated, anon;
grant select (id, couple_id, sender_id, caption, viewed_at, created_at) on snaps to authenticated;
create function view_snap(sid bigint) returns text language plpgsql security definer set search_path = public as $$ declare p text; begin
  update snaps set viewed_at = now() where id = sid and couple_id = my_couple() and sender_id <> auth.uid() and viewed_at is null and path <> '' and created_at > now() - interval '24 hours' returning path into p;
  return p; end $$;
revoke execute on function view_snap(bigint) from public, anon; grant execute on function view_snap(bigint) to authenticated;
alter publication supabase_realtime add table snaps, stories, reels;

-- ---------- 11. voice messages ----------
alter table messages add column audio_path text;

-- ---------- 12. delete for me / delete for everyone ----------
alter table messages add column deleted_for uuid[] not null default '{}', add column deleted_at timestamptz;
create function delete_message(mid bigint, everyone boolean) returns void language plpgsql security definer set search_path = public as $$ begin
  if everyone then
    update messages set deleted_at = now(), body = '🚫 This message was deleted', image_path = null, audio_path = null, reactions = '{}' where id = mid and sender_id = auth.uid() and couple_id = my_couple();
  else
    update messages set deleted_for = array_append(deleted_for, auth.uid()) where id = mid and couple_id = my_couple() and not (auth.uid() = any(deleted_for));
  end if; end $$;
revoke execute on function delete_message(bigint, boolean) from public, anon; grant execute on function delete_message(bigint, boolean) to authenticated;

-- ---------- 13. per-couple storage quota (500 MB) + cleanup helpers ----------
-- change 524288000 below to change the media limit for every couple
create function couple_quota_bytes() returns bigint language sql immutable as $$ select 524288000::bigint $$;
create function couple_media_bytes(cid uuid) returns bigint language sql stable security definer set search_path = public, storage as $$
  select case when cid is not null and cid = public.my_couple() then (select coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects where bucket_id in ('photos','media') and (storage.foldername(name))[1] = cid::text) else 0 end $$;
create function my_media_items() returns table(bucket text, path text, bytes bigint, created_at timestamptz, mine boolean) language sql stable security definer set search_path = public, storage as $$
  select o.bucket_id::text, o.name::text, coalesce((o.metadata->>'size')::bigint, 0), o.created_at, (o.owner_id::text = auth.uid()::text)
  from storage.objects o where o.bucket_id in ('photos','media') and (storage.foldername(o.name))[1] = public.my_couple()::text order by 3 desc limit 300 $$;
create function my_storage_summary() returns jsonb language plpgsql stable security definer set search_path = public, storage as $$ declare c uuid := public.my_couple(); begin
  if c is null then return null; end if;
  return jsonb_build_object('quota', couple_quota_bytes(), 'media', couple_media_bytes(c), 'text', jsonb_build_object(
    'messages', (select coalesce(sum(pg_column_size(t.*)),0) from messages t where couple_id = c),
    'memories', (select coalesce(sum(pg_column_size(t.*)),0) from memories t where couple_id = c),
    'love notes', (select coalesce(sum(pg_column_size(t.*)),0) from love_notes t where couple_id = c),
    'calendar', (select coalesce(sum(pg_column_size(t.*)),0) from events t where couple_id = c),
    'money', (select coalesce(sum(pg_column_size(t.*)),0) from expenses t where couple_id = c))); end $$;
create function delete_my_media(p text) returns text language plpgsql security definer set search_path = public, storage as $$ declare me uuid := auth.uid(); n int; begin
  if (storage.foldername(p))[1] is distinct from public.my_couple()::text then raise exception 'Not your file'; end if;
  delete from reels where path = p and author_id = me; get diagnostics n = row_count; if n > 0 then return 'reel'; end if;
  delete from stories where path = p and author_id = me; get diagnostics n = row_count; if n > 0 then return 'story'; end if;
  delete from snaps where path = p and sender_id = me; get diagnostics n = row_count; if n > 0 then return 'snap'; end if;
  delete from photos where path = p and uploader_id = me; get diagnostics n = row_count; if n > 0 then return 'photo'; end if;
  update messages set deleted_at = now(), body = '🚫 This message was deleted', image_path = null, audio_path = null, reactions = '{}' where (image_path = p or audio_path = p) and sender_id = me; get diagnostics n = row_count; if n > 0 then return 'message'; end if;
  if exists (select 1 from storage.objects where name = p and owner_id::text = me::text) then return 'orphan'; end if;
  raise exception 'Not your file'; end $$;
revoke execute on function couple_media_bytes(uuid), my_media_items(), my_storage_summary(), delete_my_media(text) from public, anon;
grant execute on function couple_media_bytes(uuid), my_media_items(), my_storage_summary(), delete_my_media(text), couple_quota_bytes() to authenticated;
drop policy "couple photos upload" on storage.objects;
create policy "couple photos upload" on storage.objects for insert to authenticated with check (bucket_id = 'photos' and (storage.foldername(name))[1] = public.my_couple()::text and public.couple_media_bytes(public.my_couple()) < public.couple_quota_bytes());
create policy "couple media upload" on storage.objects for insert to authenticated with check (bucket_id = 'media' and (storage.foldername(name))[1] = public.my_couple()::text and public.couple_media_bytes(public.my_couple()) < public.couple_quota_bytes());

-- ---------- 14. extensions for the scheduled jobs (jobs themselves are in section 20) ----------
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- ---------- 15. phone number + connect-by-number with approval ----------
alter table profiles add column phone text;
create unique index profiles_phone_key on profiles(phone) where phone is not null;
grant update (phone) on profiles to authenticated;
create or replace function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
declare ph text := nullif(regexp_replace(coalesce(new.raw_user_meta_data->>'phone',''), '[^0-9+]', '', 'g'), '');
        nm text := coalesce(new.raw_user_meta_data->>'name', new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1));
begin
  begin insert into profiles(id, name, phone) values (new.id, nm, ph);
  exception when unique_violation then insert into profiles(id, name) values (new.id, nm); end;
  return new; end $$;
create table pair_requests (id bigint generated always as identity primary key, from_user uuid not null references profiles(id) on delete cascade, to_user uuid not null references profiles(id) on delete cascade, status text not null default 'pending' check (status in ('pending','accepted','declined')), created_at timestamptz default now());
create index on pair_requests(to_user, status);
alter table pair_requests enable row level security;
create policy "mine" on pair_requests for select to authenticated using (from_user = auth.uid() or to_user = auth.uid());
create function request_pair(p text) returns void language plpgsql security definer set search_path = public as $$
declare t uuid; tc uuid; mc uuid; ph text := nullif(regexp_replace(coalesce(p,''), '[^0-9]', '', 'g'), '');
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if ph is null or length(ph) < 8 then raise exception 'Enter a valid mobile number'; end if;
  select id, couple_id into t, tc from profiles where phone is not null and right(regexp_replace(phone, '[^0-9]', '', 'g'), 10) = right(ph, 10) limit 1;
  if t is null then raise exception 'No Evertwo account found with that number'; end if;
  if t = auth.uid() then raise exception 'That is your own number'; end if;
  select couple_id into mc from profiles where id = auth.uid();
  if mc is not null and (select count(*) from profiles where couple_id = mc) >= 2 then raise exception 'You are already connected'; end if;
  if tc is not null and (select count(*) from profiles where couple_id = tc) >= 2 then raise exception 'That person is already connected'; end if;
  if mc is not null and tc is not null then raise exception 'You both already have your own spaces'; end if;
  if not exists (select 1 from pair_requests where from_user = auth.uid() and to_user = t and status = 'pending') then insert into pair_requests(from_user, to_user) values (auth.uid(), t); end if; end $$;
create function my_pair_requests() returns table(id bigint, from_name text) language sql stable security definer set search_path = public as $$ select r.id, p.name from pair_requests r join profiles p on p.id = r.from_user where r.to_user = auth.uid() and r.status = 'pending' $$;
create function respond_pair(rid bigint, accept boolean) returns void language plpgsql security definer set search_path = public as $$
declare r pair_requests; mc uuid; fc uuid; c uuid;
begin
  select * into r from pair_requests where id = rid and to_user = auth.uid() and status = 'pending';
  if r.id is null then raise exception 'Request not found'; end if;
  if not accept then update pair_requests set status = 'declined' where id = rid; return; end if;
  select couple_id into mc from profiles where id = auth.uid(); select couple_id into fc from profiles where id = r.from_user;
  if mc is not null and fc is not null then raise exception 'You both already have your own spaces'; end if;
  if mc is not null then
    if (select count(*) from profiles where couple_id = mc) >= 2 then raise exception 'You are already connected'; end if;
    update profiles set couple_id = mc where id = r.from_user;
  elsif fc is not null then
    if (select count(*) from profiles where couple_id = fc) >= 2 then raise exception 'That person is already connected'; end if;
    update profiles set couple_id = fc where id = auth.uid();
  else
    insert into couples(invite_code) values (upper(substr(replace(gen_random_uuid()::text,'-',''),1,8))) returning id into c;
    update profiles set couple_id = c where id in (auth.uid(), r.from_user);
  end if;
  update pair_requests set status = 'accepted' where id = rid; end $$;
revoke execute on function request_pair(text), my_pair_requests(), respond_pair(bigint, boolean) from public, anon;
grant execute on function request_pair(text), my_pair_requests(), respond_pair(bigint, boolean) to authenticated;

-- ---------- 16/17. live map v2: route history + richer saved places ----------
create table location_history (id bigint generated always as identity primary key, user_id uuid not null default auth.uid() references profiles(id) on delete cascade, couple_id uuid not null references couples(id) on delete cascade, lat double precision not null check (lat between -90 and 90), lng double precision not null check (lng between -180 and 180), accuracy real, created_at timestamptz default now());
create index on location_history(user_id, created_at);
alter table location_history enable row level security;
create policy "couple read" on location_history for select to authenticated using (couple_id = my_couple());
create policy "add own" on location_history for insert to authenticated with check (user_id = auth.uid() and couple_id = my_couple());
create policy "delete own" on location_history for delete to authenticated using (user_id = auth.uid());
alter table places add column created_by uuid default auth.uid() references profiles(id) on delete set null, add column category text not null default 'other', add column favorite boolean not null default false;

-- ---------- 18. future letters (sealed until unlock_at) + photo on a place ----------
create table future_letters (id bigint generated always as identity primary key, couple_id uuid not null references couples(id) on delete cascade, author_id uuid not null default auth.uid() references profiles(id), title text not null, body text not null check (length(body) between 1 and 5000), unlock_at timestamptz not null, created_at timestamptz default now());
create index on future_letters(couple_id, unlock_at);
alter table future_letters enable row level security;
create policy "author or unlocked" on future_letters for select to authenticated using (couple_id = my_couple() and (author_id = auth.uid() or unlock_at <= now()));
create policy "write own" on future_letters for insert to authenticated with check (couple_id = my_couple() and author_id = auth.uid() and unlock_at > now());
create policy "delete own" on future_letters for delete to authenticated using (author_id = auth.uid());
alter table places add column photo_path text;

-- ---------- 19. activity history, notifications, scheduled love notes, reel reactions/saves, albums, synced music ----------
create table activities (id bigint generated always as identity primary key, couple_id uuid not null references couples(id) on delete cascade, actor_id uuid references profiles(id) on delete set null, kind text not null, verb text not null, title text, created_at timestamptz default now());
create index on activities(couple_id, created_at desc);
create table notifications (id bigint generated always as identity primary key, couple_id uuid not null references couples(id) on delete cascade, user_id uuid not null references profiles(id) on delete cascade, actor_id uuid references profiles(id) on delete set null, kind text not null, verb text not null, title text, read boolean not null default false, created_at timestamptz default now());
create index on notifications(user_id, read, created_at desc);
alter table activities enable row level security; alter table notifications enable row level security;
create policy "couple read" on activities for select to authenticated using (couple_id = my_couple());
create policy "own read" on notifications for select to authenticated using (user_id = auth.uid());
create policy "own update" on notifications for update to authenticated using (user_id = auth.uid());
revoke update on notifications from authenticated, anon; grant update (read) on notifications to authenticated;
create policy "own delete" on notifications for delete to authenticated using (user_id = auth.uid());
create function log_activity() returns trigger language plpgsql security definer set search_path = public as $$
declare j jsonb := to_jsonb(NEW); a uuid; c uuid := (j->>'couple_id')::uuid; t text; r record;
begin
  a := coalesce((j->>'author_id')::uuid, (j->>'sender_id')::uuid, (j->>'created_by')::uuid, (j->>'uploader_id')::uuid, (j->>'added_by')::uuid, (j->>'paid_by')::uuid, (j->>'user_id')::uuid);
  if TG_NARGS > 2 and TG_ARGV[2] = 'hide' then t := null;
  else t := coalesce(j->>'title', j->>'name', case when TG_ARGV[0] = 'signal' then j->>'kind' end); end if;
  insert into activities(couple_id, actor_id, kind, verb, title) values (c, a, TG_ARGV[0], TG_ARGV[1], t);
  for r in select id from profiles where couple_id = c and id is distinct from a loop
    insert into notifications(couple_id, user_id, actor_id, kind, verb, title) values (c, r.id, a, TG_ARGV[0], TG_ARGV[1], t);
  end loop;
  return null; end $$;
revoke execute on function log_activity() from public, anon, authenticated;
-- scheduled love notes: the partner only sees a note once deliver_at has passed
alter table love_notes add column deliver_at timestamptz not null default now(), add column notified boolean not null default false;
drop policy "couple read" on love_notes;
create policy "author or delivered" on love_notes for select to authenticated using (couple_id = my_couple() and (author_id = auth.uid() or deliver_at <= now()));
create trigger act_notes after insert on love_notes for each row when (NEW.deliver_at <= now() + interval '1 minute') execute function log_activity('note', 'sent a love note');
create trigger act_reels after insert on reels for each row execute function log_activity('reel', 'posted a reel');
create trigger act_stories after insert on stories for each row execute function log_activity('story', 'added to their story');
create trigger act_snaps after insert on snaps for each row execute function log_activity('snap', 'sent you a snap');
create trigger act_memories after insert on memories for each row execute function log_activity('memory', 'added a memory');
create trigger act_photos after insert on photos for each row execute function log_activity('photo', 'shared a photo');
create trigger act_events after insert on events for each row execute function log_activity('event', 'planned something');
create trigger act_signals after insert on signals for each row execute function log_activity('signal', 'sent you love');
create trigger act_letters after insert on future_letters for each row execute function log_activity('letter', 'sealed a letter for the future', 'hide');
create trigger act_answers after insert on answers for each row execute function log_activity('daily', 'answered today''s question', 'hide');
create trigger act_expenses after insert on expenses for each row execute function log_activity('money', 'added an expense');
create trigger act_places after insert on places for each row execute function log_activity('place', 'saved a place');
create trigger act_songs after insert on songs for each row execute function log_activity('song', 'added a song');
create function deliver_scheduled_notes() returns void language plpgsql security definer set search_path = public as $$ declare n record; r record; begin
  for n in select id, couple_id, author_id from love_notes where not notified and deliver_at <= now() and deliver_at > created_at + interval '1 minute' loop
    insert into activities(couple_id, actor_id, kind, verb) values (n.couple_id, n.author_id, 'note', 'sent a love note');
    for r in select id from profiles where couple_id = n.couple_id and id <> n.author_id loop
      insert into notifications(couple_id, user_id, actor_id, kind, verb) values (n.couple_id, r.id, n.author_id, 'note', 'sent a love note');
    end loop;
    update love_notes set notified = true where id = n.id;
  end loop; end $$;
revoke execute on function deliver_scheduled_notes() from public, anon, authenticated;
-- reel emoji reactions + saved reels
alter table reel_likes add column emoji text not null default '❤️' check (length(emoji) <= 8);
create policy "change own reaction" on reel_likes for update to authenticated using (user_id = auth.uid());
create table reel_saves (reel_id bigint not null references reels(id) on delete cascade, user_id uuid not null default auth.uid() references profiles(id) on delete cascade, couple_id uuid not null references couples(id) on delete cascade, primary key (reel_id, user_id));
alter table reel_saves enable row level security;
create policy "own saves" on reel_saves for select to authenticated using (user_id = auth.uid());
create policy "save own" on reel_saves for insert to authenticated with check (user_id = auth.uid() and couple_id = my_couple());
create policy "unsave own" on reel_saves for delete to authenticated using (user_id = auth.uid());
-- photo albums
create table albums (id bigint generated always as identity primary key, couple_id uuid not null references couples(id) on delete cascade, name text not null check (length(name) between 1 and 60), created_by uuid not null default auth.uid() references profiles(id), created_at timestamptz default now());
alter table albums enable row level security;
create policy "couple all" on albums for all to authenticated using (couple_id = my_couple()) with check (couple_id = my_couple());
alter table photos add column album_id bigint references albums(id) on delete set null;
create policy "move own photo" on photos for update to authenticated using (uploader_id = auth.uid());
-- synchronized music
alter table now_playing add column playing boolean not null default true, add column position real not null default 0;
alter publication supabase_realtime add table notifications, activities;

-- ---------- 19b. gifts, shared lists, status/last-seen, memory place tag, reveal helpers, push ----------
create table gifts (id bigint generated always as identity primary key, couple_id uuid not null references couples(id) on delete cascade, author_id uuid not null default auth.uid() references profiles(id), kind text not null check (kind in ('want','idea')), title text not null, url text, notes text, price text, created_at timestamptz default now());
create index on gifts(couple_id, kind);
alter table gifts enable row level security;
create policy "wishes or own ideas" on gifts for select to authenticated using (couple_id = my_couple() and (kind = 'want' or author_id = auth.uid()));
create policy "add own" on gifts for insert to authenticated with check (couple_id = my_couple() and author_id = auth.uid());
create policy "edit own" on gifts for update to authenticated using (author_id = auth.uid());
create policy "delete own" on gifts for delete to authenticated using (author_id = auth.uid());
-- a claim is visible ONLY to the person who made it, so the gift's owner is never spoiled
create table gift_claims (gift_id bigint primary key references gifts(id) on delete cascade, claimer_id uuid not null default auth.uid() references profiles(id) on delete cascade, couple_id uuid not null references couples(id) on delete cascade, created_at timestamptz default now());
alter table gift_claims enable row level security;
create policy "only claimer sees" on gift_claims for select to authenticated using (claimer_id = auth.uid());
create policy "claim partner's wish" on gift_claims for insert to authenticated with check (claimer_id = auth.uid() and couple_id = my_couple() and exists (select 1 from gifts g where g.id = gift_id and g.kind = 'want' and g.author_id <> auth.uid()));
create policy "unclaim" on gift_claims for delete to authenticated using (claimer_id = auth.uid());
create table lists (id bigint generated always as identity primary key, couple_id uuid not null references couples(id) on delete cascade, name text not null check (length(name) between 1 and 60), icon text not null default '📝', created_by uuid not null default auth.uid() references profiles(id), created_at timestamptz default now());
create table list_items (id bigint generated always as identity primary key, list_id bigint not null references lists(id) on delete cascade, couple_id uuid not null references couples(id) on delete cascade, text text not null check (length(text) between 1 and 200), done boolean not null default false, added_by uuid not null default auth.uid() references profiles(id), created_at timestamptz default now());
create index on lists(couple_id); create index on list_items(list_id);
alter table lists enable row level security; alter table list_items enable row level security;
create policy "couple all" on lists for all to authenticated using (couple_id = my_couple()) with check (couple_id = my_couple());
create policy "couple all" on list_items for all to authenticated using (couple_id = my_couple()) with check (couple_id = my_couple());
alter publication supabase_realtime add table list_items;
alter table profiles add column status text, add column status_at timestamptz, add column last_seen timestamptz, add column tz text;
grant update (status, status_at, last_seen, tz) on profiles to authenticated;
alter table memories add column place_name text, add column lat double precision, add column lng double precision;
create function partner_answered(d date) returns boolean language sql stable security definer set search_path = public as $$ select exists (select 1 from answers a where a.couple_id = my_couple() and a.user_id <> auth.uid() and a.qdate = d) $$;
create function upcoming_reveals() returns table(at timestamptz, kind text, mine boolean) language sql stable security definer set search_path = public as $$
  select reveal_on::timestamptz, 'surprise'::text, (created_by = auth.uid()) from surprises where couple_id = my_couple() and reveal_on >= current_date
  union all select unlock_at, 'letter'::text, (author_id = auth.uid()) from future_letters where couple_id = my_couple() and unlock_at > now() $$;
revoke execute on function partner_answered(date), upcoming_reveals() from public, anon; grant execute on function partner_answered(date), upcoming_reveals() to authenticated;
alter table future_letters add column notified boolean not null default false;
create function deliver_unlocked_letters() returns void language plpgsql security definer set search_path = public as $$ declare l record; r record; begin
  for l in select id, couple_id, author_id from future_letters where not notified and unlock_at <= now() loop
    for r in select id from profiles where couple_id = l.couple_id and id <> l.author_id loop
      insert into notifications(couple_id, user_id, actor_id, kind, verb) values (l.couple_id, r.id, l.author_id, 'letter', 'has a letter for you — it just unlocked ⏳');
    end loop;
    update future_letters set notified = true where id = l.id;
  end loop; end $$;
revoke execute on function deliver_unlocked_letters() from public, anon, authenticated;
create table push_subscriptions (id bigint generated always as identity primary key, user_id uuid not null default auth.uid() references profiles(id) on delete cascade, endpoint text not null unique, p256dh text not null, auth text not null, created_at timestamptz default now());
create index on push_subscriptions(user_id);
alter table push_subscriptions enable row level security;
create policy "own" on push_subscriptions for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
-- private key/value store (RLS on, no policies, no client privileges: only the database owner and edge functions can read it)
create table app_secrets (key text primary key, value text not null);
alter table app_secrets enable row level security;
revoke all on app_secrets from anon, authenticated;
insert into app_secrets(key, value) values ('push_shared_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')) on conflict (key) do nothing;
-- replace <PROJECT_REF> and <ANON_KEY> below (same values as in section 20)
create function notify_push() returns trigger language plpgsql security definer set search_path = public as $$ begin
  perform net.http_post(url := 'https://<PROJECT_REF>.supabase.co/functions/v1/send-push',
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer <ANON_KEY>','x-push-secret', (select value from app_secrets where key = 'push_shared_secret')),
    body := jsonb_build_object('user_id', NEW.user_id, 'actor_id', NEW.actor_id, 'kind', NEW.kind, 'verb', NEW.verb, 'title', NEW.title));
  return null;
exception when others then return null;   -- a push problem must never block the notification itself
end $$;
revoke execute on function notify_push() from public, anon, authenticated;
create trigger push_on_notification after insert on notifications for each row execute function notify_push();

-- ---------- 20. scheduled jobs (pg_cron) ----------
-- Replace <PROJECT_REF> (e.g. fgtgqqodukvckzmvzoca) and <ANON_KEY> (Settings > API > anon public key) before running this block.
select cron.schedule('evertwo-deliver-notes', '* * * * *', 'select public.deliver_scheduled_notes()');
select cron.schedule('evertwo-unlock-letters', '* * * * *', 'select public.deliver_unlocked_letters()');
select cron.schedule('evertwo-history-cleanup', '0 3 * * *', $$ delete from public.location_history where created_at < now() - interval '30 days' $$);
select cron.schedule('evertwo-activity-cleanup', '30 3 * * *', $$ delete from public.notifications where created_at < now() - interval '90 days'; delete from public.activities where created_at < now() - interval '90 days'; $$);
select cron.schedule('evertwo-expire-cleanup', '*/15 * * * *', $job$
  select net.http_post(url := 'https://<PROJECT_REF>.supabase.co/functions/v1/cleanup-expired',
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer <ANON_KEY>'), body := '{}'::jsonb); $job$);

-- ---------- notes ----------
-- 1) Deploy the edge functions:  supabase functions deploy cleanup-expired   and   supabase functions deploy send-push
--    cleanup-expired deletes expired story/snap FILES (called every 15 min by the job above).
--    send-push delivers Web Push notifications. After deploying it, generate its keys ONCE (it stores the private key in app_secrets and returns only the public key):
--      curl -X POST https://<PROJECT_REF>.supabase.co/functions/v1/send-push -H "Authorization: Bearer <ANON_KEY>" -H "Content-Type: application/json" -d '{"action":"init"}'
--    Put the returned publicKey in Vercel as NEXT_PUBLIC_VAPID_PUBLIC_KEY and redeploy. To use your own email as the push contact:
--      update app_secrets set value = 'mailto:you@example.com' where key = 'vapid_subject';
-- 2) Auth > Providers > Email: turn OFF "Confirm email" while testing (avoids the built-in email rate limit).
-- 3) Auth > Providers > Google (optional): enable it and add your Google OAuth client ID + secret.
-- 4) Auth > URL Configuration: set Site URL to your Vercel address and add  https://<your-app>.vercel.app/**  as a Redirect URL.
