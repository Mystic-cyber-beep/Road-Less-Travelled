-- Road Less Travelled — cloud backup & private family sharing (Supabase, free tier).
-- Run this once in the Supabase dashboard: SQL Editor → New query → paste → Run.
-- Safe to re-run: it only creates things that don't exist yet and replaces functions/policies.

-- ─────────────────────────────────────────── tables
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  color text not null default '#FF5A5F' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  emoji text default '🚗',
  share_history boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  invite_code text not null unique,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.family_members (
  family_id uuid not null references public.families (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (family_id, user_id)
);
create unique index if not exists family_members_one_family on public.family_members (user_id);

create table if not exists public.explored_pieces (
  user_id uuid not null references auth.users (id) on delete cascade,
  piece_id text not null,
  way_id bigint not null,
  seq real not null,
  lon1 double precision not null, lat1 double precision not null,
  lon2 double precision not null, lat2 double precision not null,
  len real not null,
  name text, highway text, unsealed boolean not null default false,
  first_at timestamptz not null, last_at timestamptz not null,
  times integer not null default 1,
  updated_at timestamptz not null default now(),
  primary key (user_id, piece_id)
);
create index if not exists explored_pieces_updated on public.explored_pieces (user_id, updated_at);

create table if not exists public.journeys (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  started_at timestamptz not null, ended_at timestamptz,
  role text not null default 'driver',
  distance_m real not null default 0, new_m real not null default 0, repeat_m real not null default 0,
  title text, places jsonb, route jsonb, pieces text,
  updated_at timestamptz not null default now()
);
create index if not exists journeys_user on public.journeys (user_id, started_at);

create table if not exists public.discoveries (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null, note text, category text not null,
  lat double precision not null, lon double precision not null,
  visited_at timestamptz not null,
  photos jsonb not null default '[]',
  shared boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.place_visits (
  user_id uuid not null references auth.users (id) on delete cascade,
  place text not null, state text, first_at timestamptz not null,
  primary key (user_id, place)
);

-- keep updated_at fresh so family members can sync incrementally
create or replace function public.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists explored_touch on public.explored_pieces;
create trigger explored_touch before insert or update on public.explored_pieces for each row execute function public.touch_updated_at();

-- ─────────────────────────────────────────── private helpers
-- Functions that need elevated rights live in a `private` schema, which the app's API does not
-- expose: they can't be called directly over the internet, only used by the policies and the
-- small public functions below.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- Is `other` in the same family as the signed-in user?
create or replace function private.is_family_peer(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.family_members a join public.family_members b on a.family_id = b.family_id
    where a.user_id = (select auth.uid()) and b.user_id = other
  );
$$;

-- Does `other` currently share their exploration history?
create or replace function private.shares_history(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select share_history from public.profiles where id = other), false);
$$;

-- Family members whose roads you may see (in your family and sharing), as a set: policies
-- use it once per query instead of once per row.
create or replace function private.visible_peers() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select b.user_id from public.family_members a
  join public.family_members b on a.family_id = b.family_id
  join public.profiles p on p.id = b.user_id and p.share_history
  where a.user_id = (select auth.uid()) and b.user_id <> a.user_id;
$$;

-- Everyone in your family (for names and colours), including you.
create or replace function private.family_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select b.user_id from public.family_members a
  join public.family_members b on a.family_id = b.family_id
  where a.user_id = (select auth.uid());
$$;

create or replace function private.my_family() returns uuid
language sql stable security definer set search_path = '' as $$
  select family_id from public.family_members where user_id = (select auth.uid());
$$;

-- ─────────────────────────────────────────── row level security
alter table public.profiles enable row level security;
alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.explored_pieces enable row level security;
alter table public.journeys enable row level security;
alter table public.discoveries enable row level security;
alter table public.place_visits enable row level security;

-- Every policy applies to signed-in users only; signed-out visitors match none and see nothing.
-- `(select auth.uid())` is evaluated once per query, not once per row.
drop policy if exists profiles_read on public.profiles;
drop policy if exists profiles_write on public.profiles;
drop policy if exists profiles_insert on public.profiles;
drop policy if exists profiles_update on public.profiles;
drop policy if exists profiles_delete on public.profiles;
create policy profiles_read on public.profiles for select to authenticated
  using (id = (select auth.uid()) or id in (select private.family_ids()));
create policy profiles_insert on public.profiles for insert to authenticated with check (id = (select auth.uid()));
create policy profiles_update on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy profiles_delete on public.profiles for delete to authenticated using (id = (select auth.uid()));

drop policy if exists families_read on public.families;
create policy families_read on public.families for select to authenticated using (id = (select private.my_family()));

drop policy if exists members_read on public.family_members;
create policy members_read on public.family_members for select to authenticated
  using (family_id = (select private.my_family()));
drop policy if exists members_leave on public.family_members;
create policy members_leave on public.family_members for delete to authenticated using (user_id = (select auth.uid()));

-- Explored roads: yours, plus family members who have sharing turned on.
-- (If supabase/migrations/20261223_journal_privacy.sql has been applied, run it again after
-- re-running this file: it narrows this policy so family can't read work-only roads.)
drop policy if exists explored_own on public.explored_pieces;
drop policy if exists explored_family on public.explored_pieces;
drop policy if exists explored_read on public.explored_pieces;
drop policy if exists explored_insert on public.explored_pieces;
drop policy if exists explored_update on public.explored_pieces;
drop policy if exists explored_delete on public.explored_pieces;
create policy explored_read on public.explored_pieces for select to authenticated
  using (user_id = (select auth.uid()) or user_id in (select private.visible_peers()));
create policy explored_insert on public.explored_pieces for insert to authenticated with check (user_id = (select auth.uid()));
create policy explored_update on public.explored_pieces for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy explored_delete on public.explored_pieces for delete to authenticated using (user_id = (select auth.uid()));

-- Journeys (dates, routes) stay private to their owner.
drop policy if exists journeys_own on public.journeys;
create policy journeys_own on public.journeys for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Discoveries: yours, plus family members' shared ones (if they share).
drop policy if exists discoveries_own on public.discoveries;
drop policy if exists discoveries_family on public.discoveries;
drop policy if exists discoveries_read on public.discoveries;
drop policy if exists discoveries_insert on public.discoveries;
drop policy if exists discoveries_update on public.discoveries;
drop policy if exists discoveries_delete on public.discoveries;
create policy discoveries_read on public.discoveries for select to authenticated
  using (user_id = (select auth.uid()) or (shared and user_id in (select private.visible_peers())));
create policy discoveries_insert on public.discoveries for insert to authenticated with check (user_id = (select auth.uid()));
create policy discoveries_update on public.discoveries for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy discoveries_delete on public.discoveries for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists places_own on public.place_visits;
create policy places_own on public.place_visits for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create index if not exists discoveries_user on public.discoveries (user_id);
create index if not exists families_created_by on public.families (created_by);

-- ─────────────────────────────────────────── family & account functions
-- The work is done in `private` (with the rights it needs); the public functions the app calls
-- run with the caller's own rights and only pass the request on.
create or replace function private.create_family(family_name text) returns public.families
language plpgsql security definer set search_path = '' as $$
declare f public.families; code text; uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not signed in'; end if;
  if exists (select 1 from public.family_members where user_id = uid) then raise exception 'You are already in a family group'; end if;
  code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into public.families (name, invite_code, created_by) values (family_name, code, uid) returning * into f;
  insert into public.family_members (family_id, user_id, role) values (f.id, uid, 'owner');
  return f;
end $$;

create or replace function private.join_family(code text) returns public.families
language plpgsql security definer set search_path = '' as $$
declare f public.families; uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not signed in'; end if;
  select * into f from public.families where invite_code = upper(trim(code));
  if f.id is null then raise exception 'That invite code is not valid'; end if;
  if exists (select 1 from public.family_members where user_id = uid and family_id <> f.id) then raise exception 'Leave your current family group first'; end if;
  insert into public.family_members (family_id, user_id) values (f.id, uid) on conflict do nothing;
  return f;
end $$;

create or replace function private.regenerate_invite() returns text
language plpgsql security definer set search_path = '' as $$
declare code text; fid uuid;
begin
  select family_id into fid from public.family_members where user_id = (select auth.uid()) and role = 'owner';
  if fid is null then raise exception 'Only the family owner can do that'; end if;
  code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  update public.families set invite_code = code where id = fid;
  return code;
end $$;

create or replace function private.remove_member(member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare fid uuid; uid uuid := (select auth.uid());
begin
  select family_id into fid from public.family_members where user_id = uid and role = 'owner';
  if fid is null then raise exception 'Only the family owner can remove members'; end if;
  delete from public.family_members where family_id = fid and user_id = member and user_id <> uid;
end $$;

-- Permanently delete the signed-in account and everything belonging to it.
create or replace function private.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not signed in'; end if;
  -- The app removes photo files through the Storage API first; this sweeps up anything left.
  -- Supabase refuses direct deletes from storage tables unless the transaction opts in.
  begin
    perform set_config('storage.allow_delete_query', 'true', true);
    delete from storage.objects where bucket_id = 'photos' and (storage.foldername(name))[1] = uid::text;
  exception when others then null;
  end;
  delete from public.families f where f.created_by = uid and not exists (
    select 1 from public.family_members m where m.family_id = f.id and m.user_id <> uid);
  delete from auth.users where id = uid; -- cascades to all tables above
end $$;

-- the public entry points (what the app calls)
create or replace function public.create_family(family_name text) returns public.families
language sql security invoker set search_path = '' as $$ select * from private.create_family(family_name) $$;
create or replace function public.join_family(code text) returns public.families
language sql security invoker set search_path = '' as $$ select * from private.join_family(code) $$;
create or replace function public.regenerate_invite() returns text
language sql security invoker set search_path = '' as $$ select private.regenerate_invite() $$;
create or replace function public.remove_member(member uuid) returns void
language sql security invoker set search_path = '' as $$ select private.remove_member(member) $$;
create or replace function public.delete_my_account() returns void
language sql security invoker set search_path = '' as $$ select private.delete_my_account() $$;

-- ─────────────────────────────────────────── photo storage (private bucket)
insert into storage.buckets (id, name, public) values ('photos', 'photos', false) on conflict (id) do nothing;

-- Photos live under <owner id>/<discovery id>/<file>. Yours: full access. Family: read only, for
-- shared discoveries of members who share.
drop policy if exists photos_own on storage.objects;
create policy photos_own on storage.objects for all to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists photos_family on storage.objects;
create policy photos_family on storage.objects for select to authenticated
  using (bucket_id = 'photos'
         and (storage.foldername(name))[1] in (select p::text from private.visible_peers() p)
         and exists (select 1 from public.discoveries d
                     where d.id::text = (storage.foldername(name))[2] and d.shared));

-- ─────────────────────────────────────────── access
-- Newer Supabase projects don't expose new tables to app users automatically, so access is
-- granted explicitly. Grants only open the door: the policies above decide which rows each
-- person can see or change.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on
  public.profiles, public.families, public.family_members, public.explored_pieces,
  public.journeys, public.discoveries, public.place_visits
  to authenticated;
-- The keep-alive ping reads this table without signing in; no policy lets it see any row.
grant select on public.families to anon;
-- nothing else for signed-out visitors, and no table-level powers the app never uses
-- (TRUNCATE would bypass row-level security)
revoke insert, update, delete, truncate, references, trigger on
  public.profiles, public.families, public.family_members, public.explored_pieces,
  public.journeys, public.discoveries, public.place_visits
  from anon;
revoke select on public.profiles, public.family_members, public.explored_pieces,
  public.journeys, public.discoveries, public.place_visits from anon;
revoke truncate, references, trigger on
  public.profiles, public.families, public.family_members, public.explored_pieces,
  public.journeys, public.discoveries, public.place_visits
  from authenticated;

-- functions: signed-in users only; the private ones only through the public entry points/policies
revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;
revoke execute on function public.create_family(text), public.join_family(text), public.regenerate_invite(),
  public.remove_member(uuid), public.delete_my_account(), public.touch_updated_at() from public, anon;
grant execute on function public.create_family(text), public.join_family(text), public.regenerate_invite(),
  public.remove_member(uuid), public.delete_my_account() to authenticated;

-- old public helpers (replaced by the private ones above)
drop function if exists public.is_family_peer(uuid);
drop function if exists public.shares_history(uuid);
