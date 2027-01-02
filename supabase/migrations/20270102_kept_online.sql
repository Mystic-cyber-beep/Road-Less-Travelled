-- Road Less Travelled: migration 2027-01-02: walks, notes, trip photos and pins, kept online for their owner.
-- PREPARED, NOT APPLIED. docs/BACKUP_SWITCH_ON.md has the order. It arrives CLOSED: nothing can be put in until somebody
-- opens it (supabase/kept/open.sql), and it can be closed again at any time (close.sql) without losing anything.
--
-- It only adds: one table, one private photo store, and what guards them. No table that is there is altered, so:
--  * versions of the app from before this don't know of it, and can't empty or overwrite anything in it;
--  * nothing here is reached by the rules for family, groups or live sharing. Only the owner can read or write their own.
-- One rule is added to `journeys`: a drive deleted there takes its note with it here, also when an older version deletes it.
-- (20261223_journal_privacy.sql, never applied, kept notes in `journeys` itself. Leave it out: this takes its place.)
-- Safe to run again.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- ─────────────────────────────────────────── how much, and whether it is open: one row, only for whoever runs the server
create table if not exists private.kept_settings (
  one boolean primary key default true check (one),
  open boolean not null default false,
  things_each integer not null default 20000,            -- what one person has: walks, notes, pins… What is deleted doesn't count
  bytes_each bigint not null default 6000000,            -- their text. Measured: a keen person has 0.6 MB of it, which takes 1 MB on the disk
  roads_each integer not null default 5000,              -- squares with roads driven only for work: room of their own, so they never keep a walk out
  road_bytes_each bigint not null default 6000000,       -- about 1,800 km of such roads
  bytes_all bigint not null default 120000000,           -- everybody's: about 215 MB on the disk, of a free project's 500 MB
  photos_each integer not null default 200,
  photo_bytes_each bigint not null default 160000000,
  photo_bytes_all bigint not null default 800000000      -- everybody's, with the photos of saved places, of a free project's 1 GB: the rest is for those
);
insert into private.kept_settings default values on conflict do nothing;

-- ─────────────────────────────────────────── the things: a walk, a note on a drive, a pin, a board, a day, where a trip stays…
create table if not exists public.kept_things (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind ~ '^[a-z_]{1,24}$'),
  id text not null check (char_length(id) between 1 and 200),
  data jsonb,                                            -- null: deleted. Nothing of what it was is kept, only that it is gone, and `held`
  held boolean not null default false,                   -- of a deleted drive: it was for work, or nobody was sure. Its roads don't go back to family by themselves
  rev bigint not null default 1,                         -- goes up with every change: a phone writes only over what it has read
  size integer not null default 0 check (size <= 600000),
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, id)
);
-- where an earlier try of this file made the table: of what was deleted by then, nobody can say what it was for
do $$ begin
  if not exists (select 1 from pg_attribute where attrelid = 'public.kept_things'::regclass and attname = 'held' and not attisdropped) then
    alter table public.kept_things add column held boolean not null default false;
    update public.kept_things set held = true where kind = 'trip' and data is null;
  end if;
end $$;

-- how much each person has here, kept as it changes: counting it all each time would be slow
create table if not exists private.kept_people (
  user_id uuid primary key references auth.users (id) on delete cascade,
  things integer not null default 0,                     -- there now, without roads and photos
  roads integer not null default 0,
  photos integer not null default 0,
  gone integer not null default 0,                       -- deleted: only that it is gone
  bytes bigint not null default 0,
  road_bytes bigint not null default 0,
  trimmed timestamptz                                    -- when the server itself last took something out: a phone that hasn't seen that looks at all of it again
);
alter table private.kept_settings enable row level security;
alter table private.kept_people enable row level security;

-- whatever a phone says, the server sets these itself
create or replace function private.kept_stamp() returns trigger language plpgsql set search_path = '' as $$
begin
  -- one phone of theirs at a time puts new things in: of two that both read "nothing there", the second finds the first's
  if tg_op = 'INSERT' then perform pg_advisory_xact_lock(hashtextextended('kept ' || new.user_id::text, 0)); end if;
  if tg_op = 'UPDATE' then
    if new.rev <> old.rev then return null; end if; -- it says which one it read, and another phone has written since: left as it is, and not answered
    new.rev := old.rev + 1;
  elsif not exists (select 1 from public.kept_things k where k.user_id = new.user_id and k.kind = new.kind and k.id = new.id) then
    new.rev := 1;
  end if; -- there already: what it says it read is looked at as it is written over
  -- written on a drive that isn't in the backup (any more): it would stay behind with nobody to delete it
  if new.kind = 'trip' and new.data is not null and coalesce(new.data ->> 'activity', 'drive') <> 'walk'
    and not exists (select 1 from public.journeys j where j.user_id = new.user_id and j.id::text = new.id) then raise exception 'kept_no_trip' using errcode = '23503'; end if;
  -- a deleted drive: held, unless it says here that it wasn't for work, and the phone that deletes it says so too (kept_forget). An older version says nothing
  new.held := new.kind = 'trip' and new.data is null and case when tg_op = 'INSERT' then true when old.data is null then old.held or new.held
    when old.data ->> 'activity' = 'walk' then false
    else coalesce(old.data ->> 'purpose' = 'work', false) or old.data ->> 'unsure' is not null or coalesce(current_setting('rlt.forget', true), '') = ''
      or new.id = any (string_to_array(current_setting('rlt.forget', true), ',')) end;
  new.size := coalesce(octet_length(new.data::text), 0);
  new.updated_at := date_trunc('milliseconds', clock_timestamp()); -- a phone that says it back mustn't say a little less
  return new;
end $$;
drop trigger if exists kept_stamp on public.kept_things;
create trigger kept_stamp before insert or update on public.kept_things for each row execute function private.kept_stamp();

create or replace function private.kept_count() returns trigger language plpgsql security definer set search_path = '' as $$
declare s private.kept_settings; d private.kept_people; p private.kept_people; q text := '';
begin
  if tg_op <> 'DELETE' then q := 'select user_id, kind, data is null as no, size, 1 as n from came'; end if;
  if tg_op <> 'INSERT' then q := q || case when q = '' then '' else ' union all ' end || 'select user_id, kind, data is null as no, -size as size, -1 as n from gone'; end if;
  for d in execute 'select user_id, coalesce(sum(n) filter (where not no and kind not in (''road'', ''photo'')), 0), coalesce(sum(n) filter (where not no and kind = ''road''), 0),
      coalesce(sum(n) filter (where not no and kind = ''photo''), 0), coalesce(sum(n) filter (where no), 0), coalesce(sum(size) filter (where kind <> ''road''), 0), coalesce(sum(size) filter (where kind = ''road''), 0)
    from (' || q || ') x group by user_id order by user_id' loop
    if tg_op = 'INSERT' then insert into private.kept_people (user_id) values (d.user_id) on conflict do nothing; end if;
    update private.kept_people k set things = k.things + d.things, roads = k.roads + d.roads, photos = k.photos + d.photos, gone = k.gone + d.gone, bytes = k.bytes + d.bytes, road_bytes = k.road_bytes + d.road_bytes
      where k.user_id = d.user_id returning * into p;
    select * into s from private.kept_settings;
    -- only more of what is full is turned down: getting smaller, or going, always goes, and so does all that there is room for. So does a
    -- word changed in what is there: that a drive was for work has to be told, full or not
    if tg_op = 'UPDATE' and d.bytes between 0 and 200 then d.bytes := 0; end if;
    if (d.things > 0 and p.things > s.things_each) or (d.bytes > 0 and p.bytes > s.bytes_each) or (d.roads > 0 and p.roads > s.roads_each) or (d.road_bytes > 0 and p.road_bytes > s.road_bytes_each)
      or (d.photos > 0 and p.photos > s.photos_each) then raise exception 'kept_full' using errcode = '54000', detail = 'you'; end if;
    if d.bytes + d.road_bytes > 0 and (select sum(bytes + road_bytes) from private.kept_people) > s.bytes_all then raise exception 'kept_full' using errcode = '54000', detail = 'all'; end if;
    -- that something is gone is remembered for long, and not for ever
    if d.gone > 0 and p.gone > 2 * s.things_each then
      delete from public.kept_things k where k.user_id = d.user_id and k.data is null; update private.kept_people set trimmed = clock_timestamp() where user_id = d.user_id; end if;
  end loop;
  return null;
end $$;
drop trigger if exists kept_in on public.kept_things;
create trigger kept_in after insert on public.kept_things referencing new table as came for each statement execute function private.kept_count();
drop trigger if exists kept_changed on public.kept_things;
create trigger kept_changed after update on public.kept_things referencing old table as gone new table as came for each statement execute function private.kept_count();
drop trigger if exists kept_out on public.kept_things;
create trigger kept_out after delete on public.kept_things referencing old table as gone for each statement execute function private.kept_count();

-- a drive deleted from the backup, by any version of the app: what was written on it goes too, and so do the work roads that no other
-- drive of theirs has. (A phone is given such a road only together with a drive that has it: services/keepOnline.ts.)
create or replace function private.kept_trip_gone() returns trigger language plpgsql security definer set search_path = '' as $$
declare who uuid; said text := coalesce(current_setting('rlt.forget', true), '');
begin
  -- one that is remembered as deleted already, and nothing could be written on since (paused, or full), is deleted once more: `rev` goes up
  -- each time, as what somebody said after the deletion before counts only for that one
  update public.kept_things k set data = null, held = k.held or said = '' or k.id = any (string_to_array(said, ',')) from gone g
    where k.user_id = g.user_id and k.kind = 'trip' and k.id = g.id::text;
  -- that it was deleted is remembered, also of one nothing was written on: only its number. If another phone sends it again, its roads stay
  -- from family until somebody says what it was for, as the phone that deleted it may have called it work. Gone with the account
  insert into public.kept_things (user_id, kind, id, data) select g.user_id, 'trip', g.id::text, null from gone g where exists (select 1 from auth.users u where u.id = g.user_id) on conflict do nothing;
  for who in select distinct user_id from gone g where exists (select 1 from public.kept_things k where k.user_id = g.user_id and k.kind = 'road') loop
    with own as materialized (select distinct p from public.journeys j, unnest(string_to_array(j.pieces, ',')) p where j.user_id = who)
      update public.kept_things k set data = (select jsonb_object_agg(e.key, e.value) from jsonb_each(k.data) e where e.key in (select p from own))
        where k.user_id = who and k.kind = 'road' and exists (select 1 from jsonb_object_keys(k.data) e where e not in (select p from own));
    if found then update private.kept_people set trimmed = clock_timestamp() where user_id = who; end if;
    delete from public.kept_things k where k.user_id = who and k.kind = 'road' and k.data is null; -- a square says where: nothing is left of it
  end loop;
  return null;
end $$;
drop trigger if exists kept_trip_gone on public.journeys;
create trigger kept_trip_gone after delete on public.journeys referencing old table as gone for each statement execute function private.kept_trip_gone();

-- a phone deletes these drives, and says in the same moment which were for work, or not known to it (`held`): it may never have said so before.
-- `by`: only those last written before that moment
create or replace function public.kept_forget(ids text[], held text[], by timestamptz) returns void language plpgsql security invoker set search_path = '' as $$
begin
  perform set_config('rlt.forget', 'said,' || array_to_string(kept_forget.held, ','), true);
  delete from public.journeys j where j.user_id = (select auth.uid()) and j.id::text = any (ids) and (by is null or j.updated_at <= by);
  perform set_config('rlt.forget', '', true);
  -- deleted before, by another phone, and called work here since: that is newer, also if it was held already
  update public.kept_things k set held = true where k.user_id = (select auth.uid()) and k.kind = 'trip' and k.id = any (kept_forget.held) and k.data is null;
end $$;
revoke execute on function public.kept_forget(text[], text[], timestamptz) from public, anon;
grant execute on function public.kept_forget(text[], text[], timestamptz) to authenticated;

-- ─────────────────────────────────────────── only your own, and nothing new while it is closed
create or replace function private.kept_open() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select open from private.kept_settings), false) $$;

alter table public.kept_things enable row level security;
drop policy if exists kept_read on public.kept_things;
create policy kept_read on public.kept_things for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists kept_add on public.kept_things;
create policy kept_add on public.kept_things for insert to authenticated with check (user_id = (select auth.uid()) and data is not null and (select private.kept_open()));
drop policy if exists kept_change on public.kept_things;
-- closed, a thing can still be deleted
create policy kept_change on public.kept_things for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and (data is null or (select private.kept_open())));
drop policy if exists kept_remove on public.kept_things;
create policy kept_remove on public.kept_things for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.kept_things from public, anon, authenticated;
grant select, insert, update, delete on public.kept_things to authenticated;
revoke all on private.kept_settings, private.kept_people from public, anon, authenticated;

-- ─────────────────────────────────────────── the photos: a store of their own, <owner>/<file>. Family's rules name the other one
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('kept', 'kept', false, 1572864, '{image/jpeg}')
  on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function private.kept_room() returns boolean language sql stable security definer set search_path = '' as $$
  with s as (select * from private.kept_settings),
    mine as (select count(*) n, coalesce(sum((metadata ->> 'size')::bigint), 0) b from storage.objects where bucket_id = 'kept' and (storage.foldername(name))[1] = (select auth.uid())::text),
    everybody as (select coalesce(sum((metadata ->> 'size')::bigint), 0) b from storage.objects)
  select s.open and mine.n < s.photos_each and mine.b < s.photo_bytes_each and everybody.b < s.photo_bytes_all from s, mine, everybody $$;

drop policy if exists kept_photos_read on storage.objects;
create policy kept_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'kept' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists kept_photos_add on storage.objects;
create policy kept_photos_add on storage.objects for insert to authenticated
  with check (bucket_id = 'kept' and (storage.foldername(name))[1] = (select auth.uid())::text and name ~ '^[^/]+/[A-Za-z0-9_-]+\.[A-Za-z0-9]+$' and (select private.kept_room()));
drop policy if exists kept_photos_remove on storage.objects;
create policy kept_photos_remove on storage.objects for delete to authenticated
  using (bucket_id = 'kept' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- an account deleted by a version that doesn't know of this store: its photos are taken out of reach with it
create or replace function private.kept_person_gone() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform set_config('storage.allow_delete_query', 'true', true);
    delete from storage.objects where bucket_id = 'kept' and (storage.foldername(name))[1] = old.user_id::text;
  exception when others then null; -- never keeps somebody from deleting their account
  end;
  return null;
end $$;
drop trigger if exists kept_person_gone on private.kept_people;
create trigger kept_person_gone after delete on private.kept_people for each row execute function private.kept_person_gone();

-- ─────────────────────────────────────────── what the app asks first
create or replace function private.kept_state() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('open', s.open, 'photos_each', s.photos_each,
    'photos', (select count(*) from storage.objects where bucket_id = 'kept' and (storage.foldername(name))[1] = (select auth.uid())::text),
    'gone', (select max(updated_at) from public.kept_things where user_id = (select auth.uid()) and size = 0), -- when something was last deleted
    'trips', (select max(updated_at) from public.kept_things where user_id = (select auth.uid()) and kind = 'trip' and size > 0), -- and something last written on a trip
    'drives', (select count(*) || ' ' || coalesce(max(updated_at)::text, '') from public.journeys where user_id = (select auth.uid())), -- goes up or down with every drive, and changes with one
    'trimmed', (select trimmed from private.kept_people where user_id = (select auth.uid())),
    'room', private.kept_room())
  from private.kept_settings s where (select auth.uid()) is not null $$;
create or replace function public.kept_state() returns jsonb language sql stable security invoker set search_path = '' as $$ select private.kept_state() $$;
-- which photos there should be, said by what is online and by no phone. `unshown`: in the store, and nothing of theirs shows it: those that a
-- phone says it has taken off, and any other once it is a day old. `shown`: all that something of theirs shows, and whether it is there
create or replace function private.kept_photos(gone text[]) returns jsonb language sql stable security definer set search_path = '' as $$
  with mine as (select kind, data from public.kept_things where user_id = (select auth.uid()) and kind <> 'photo' and data is not null),
    store as (select split_part(name, '/', 2) f, created_at from storage.objects where bucket_id = 'kept' and (storage.foldername(name))[1] = (select auth.uid())::text),
    shown as (select p ->> 'f' f from mine, jsonb_array_elements(case when jsonb_typeof(data -> 'photos') = 'array' then data -> 'photos' else '[]' end) p where kind = 'trip'
      union select data ->> 'f' from mine where kind = 'cover' union select data ->> 'file' from mine where kind = 'media' and data ->> 'kind' is distinct from 'video')
  select jsonb_build_object(
    'unshown', (select coalesce(jsonb_agg(f), '[]') from store where (f = any (gone) or created_at < now() - interval '1 day') and not exists (select 1 from mine where position(store.f in mine.data::text) > 0)),
    'shown', (select coalesce(jsonb_object_agg(f, exists (select 1 from store where store.f = shown.f)
      and exists (select 1 from public.kept_things k where k.user_id = (select auth.uid()) and k.kind = 'photo' and k.id = shown.f and k.data is not null)), '{}') from shown where f is not null)) $$;
create or replace function public.kept_photos(gone text[]) returns jsonb language sql stable security invoker set search_path = '' as $$ select private.kept_photos(gone) $$;
-- which roads family may see, said by all their drives that are online and what each was for, and by no phone: one of two phones doesn't
-- know the other's drives. `missing`: a drive that wasn't for work has it, and it isn't there. `hidden`: there, and every drive on it was for work
create or replace function private.kept_drives() returns table (id text, p text, work boolean, said boolean) language sql stable security definer set search_path = '' as $$
  select j.id::text, p, coalesce(k.data ->> 'purpose' = 'work', false), k.id is not null and k.data ->> 'unsure' is null
  from public.journeys j left join public.kept_things k on k.user_id = j.user_id and k.kind = 'trip' and k.id = j.id::text and k.data is not null, unnest(string_to_array(j.pieces, ',')) p
  where j.user_id = (select auth.uid()) and p <> '' $$;
create or replace function private.kept_roads() returns jsonb language sql stable security definer set search_path = '' as $$
  with own as materialized (select p, bool_or(said and not work) as open, bool_and(said and work) as shut from private.kept_drives() group by p),
    lit as materialized (select piece_id from public.explored_pieces where user_id = (select auth.uid()))
  select jsonb_build_object('missing', (select coalesce(jsonb_agg(p), '[]') from own where open and p not in (select piece_id from lit)),
    'hidden', (select coalesce(jsonb_agg(p), '[]') from own where shut and p in (select piece_id from lit))) $$;
create or replace function public.kept_roads() returns jsonb language sql stable security invoker set search_path = '' as $$ select private.kept_roads() $$;
-- of these roads, those that a drive has which wasn't for work, and which the phone asking doesn't know (`mine`: those it does)
create or replace function private.kept_ordinary(among text[], mine text[]) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(distinct p), '[]') from private.kept_drives() where said and not work and p = any (among) and not id = any (mine) $$;
create or replace function public.kept_ordinary(among text[], mine text[]) returns jsonb language sql stable security invoker set search_path = '' as $$ select private.kept_ordinary(among, mine) $$;
revoke all on function private.kept_drives(), private.kept_roads(), private.kept_ordinary(text[], text[]) from public, anon, authenticated;
grant execute on function private.kept_roads(), private.kept_ordinary(text[], text[]) to authenticated;
revoke execute on function public.kept_roads(), public.kept_ordinary(text[], text[]) from public, anon;
grant execute on function public.kept_roads(), public.kept_ordinary(text[], text[]) to authenticated;
revoke all on function private.kept_photos(text[]), private.kept_state(), private.kept_room(), private.kept_open(), private.kept_stamp(), private.kept_count(), private.kept_trip_gone(), private.kept_person_gone() from public, anon, authenticated;
grant execute on function private.kept_photos(text[]), private.kept_state(), private.kept_room(), private.kept_open() to authenticated;
revoke execute on function public.kept_state(), public.kept_photos(text[]) from public, anon;
grant execute on function public.kept_state(), public.kept_photos(text[]) to authenticated;

notify pgrst, 'reload schema'; -- so the app can ask at once
