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
  things_each integer not null default 30000,            -- rows for one person
  bytes_each bigint not null default 10000000,           -- their text. Measured: a keen person has 0.6 MB of it, which takes 1 MB on the disk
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
  data jsonb,                                            -- null: deleted. Nothing of what it was is kept, only that it is gone
  rev bigint not null default 1,                         -- goes up with every change: a phone writes only over what it has read
  size integer not null default 0 check (size <= 600000),
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, id)
);

-- how much each person has here, kept as it changes: counting it all each time would be slow
create table if not exists private.kept_people (
  user_id uuid primary key references auth.users (id) on delete cascade,
  things integer not null default 0,
  bytes bigint not null default 0
);
alter table private.kept_settings enable row level security;
alter table private.kept_people enable row level security;

-- whatever a phone says, the server sets these itself
create or replace function private.kept_stamp() returns trigger language plpgsql set search_path = '' as $$
begin
  new.rev := case when tg_op = 'UPDATE' then old.rev + 1 else 1 end;
  new.size := coalesce(octet_length(new.data::text), 0);
  new.updated_at := date_trunc('milliseconds', clock_timestamp()); -- a phone that says it back mustn't say a little less
  return new;
end $$;
drop trigger if exists kept_stamp on public.kept_things;
create trigger kept_stamp before insert or update on public.kept_things for each row execute function private.kept_stamp();

create or replace function private.kept_count() returns trigger language plpgsql security definer set search_path = '' as $$
declare s private.kept_settings; r record;
begin
  if tg_op = 'DELETE' then
    update private.kept_people p set things = p.things - o.n, bytes = p.bytes - o.b
      from (select user_id, count(*) n, sum(size) b from gone group by 1) o where p.user_id = o.user_id;
    return null;
  end if;
  if tg_op = 'UPDATE' then
    for r in select user_id, sum(b) b from (select user_id, size b from came union all select user_id, -size from gone) x group by 1 loop
      update private.kept_people set bytes = bytes + r.b where user_id = r.user_id;
    end loop;
    if not exists (select 1 from came c join gone g using (user_id, kind, id) where c.size > g.size) then return null; end if; -- getting smaller, or going, is always allowed
  else
    insert into private.kept_people as p (user_id, things, bytes) select user_id, count(*), sum(size) from came group by 1
      on conflict (user_id) do update set things = p.things + excluded.things, bytes = p.bytes + excluded.bytes;
  end if;
  select * into s from private.kept_settings;
  if exists (select 1 from private.kept_people p where p.user_id in (select user_id from came) and (p.things > s.things_each or p.bytes > s.bytes_each)) then
    raise exception 'kept_full' using errcode = '54000', detail = 'you'; end if;
  if (select sum(bytes) from private.kept_people) > s.bytes_all then
    raise exception 'kept_full' using errcode = '54000', detail = 'all'; end if;
  return null;
end $$;
drop trigger if exists kept_in on public.kept_things;
create trigger kept_in after insert on public.kept_things referencing new table as came for each statement execute function private.kept_count();
drop trigger if exists kept_changed on public.kept_things;
create trigger kept_changed after update on public.kept_things referencing old table as gone new table as came for each statement execute function private.kept_count();
drop trigger if exists kept_out on public.kept_things;
create trigger kept_out after delete on public.kept_things referencing old table as gone for each statement execute function private.kept_count();

-- a drive deleted from the backup, by any version of the app: what was written on it goes too
create or replace function private.kept_trip_gone() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.kept_things k set data = null from gone g
    where k.user_id = g.user_id and k.kind = 'trip' and k.id = g.id::text and k.data is not null;
  return null;
end $$;
drop trigger if exists kept_trip_gone on public.journeys;
create trigger kept_trip_gone after delete on public.journeys referencing old table as gone for each statement execute function private.kept_trip_gone();

-- ─────────────────────────────────────────── only your own, and nothing new while it is closed
create or replace function private.kept_open() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select open from private.kept_settings), false) $$;

alter table public.kept_things enable row level security;
drop policy if exists kept_read on public.kept_things;
create policy kept_read on public.kept_things for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists kept_add on public.kept_things;
create policy kept_add on public.kept_things for insert to authenticated with check (user_id = (select auth.uid()) and (select private.kept_open()));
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
    'room', private.kept_room())
  from private.kept_settings s where (select auth.uid()) is not null $$;
create or replace function public.kept_state() returns jsonb language sql stable security invoker set search_path = '' as $$ select private.kept_state() $$;
revoke all on function private.kept_state(), private.kept_room(), private.kept_open(), private.kept_stamp(), private.kept_count(), private.kept_trip_gone(), private.kept_person_gone() from public, anon, authenticated;
grant execute on function private.kept_state(), private.kept_room(), private.kept_open() to authenticated;
revoke execute on function public.kept_state() from public, anon;
grant execute on function public.kept_state() to authenticated;

notify pgrst, 'reload schema'; -- so the app can ask at once
