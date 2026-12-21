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
create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists explored_touch on public.explored_pieces;
create trigger explored_touch before insert or update on public.explored_pieces for each row execute function public.touch_updated_at();

-- ─────────────────────────────────────────── helpers
-- Is `other` in the same family as the signed-in user?
create or replace function public.is_family_peer(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from family_members a join family_members b on a.family_id = b.family_id
    where a.user_id = auth.uid() and b.user_id = other
  );
$$;

-- Does `other` currently share their exploration history?
create or replace function public.shares_history(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select share_history from profiles where id = other), false);
$$;

-- ─────────────────────────────────────────── row level security
alter table public.profiles enable row level security;
alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.explored_pieces enable row level security;
alter table public.journeys enable row level security;
alter table public.discoveries enable row level security;
alter table public.place_visits enable row level security;

drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select using (id = auth.uid() or public.is_family_peer(id));
drop policy if exists profiles_write on public.profiles;
create policy profiles_write on public.profiles for all using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists families_read on public.families;
create policy families_read on public.families for select using (
  exists (select 1 from public.family_members m where m.family_id = id and m.user_id = auth.uid())
);

drop policy if exists members_read on public.family_members;
create policy members_read on public.family_members for select using (user_id = auth.uid() or public.is_family_peer(user_id));
drop policy if exists members_leave on public.family_members;
create policy members_leave on public.family_members for delete using (user_id = auth.uid());

-- Explored roads: yours, plus family members who have sharing turned on.
drop policy if exists explored_own on public.explored_pieces;
create policy explored_own on public.explored_pieces for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists explored_family on public.explored_pieces;
create policy explored_family on public.explored_pieces for select using (public.is_family_peer(user_id) and public.shares_history(user_id));

-- Journeys (dates, routes) stay private to their owner.
drop policy if exists journeys_own on public.journeys;
create policy journeys_own on public.journeys for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists discoveries_own on public.discoveries;
create policy discoveries_own on public.discoveries for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists discoveries_family on public.discoveries;
create policy discoveries_family on public.discoveries for select using (shared and public.is_family_peer(user_id) and public.shares_history(user_id));

drop policy if exists places_own on public.place_visits;
create policy places_own on public.place_visits for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ─────────────────────────────────────────── family RPCs
create or replace function public.create_family(family_name text) returns public.families
language plpgsql security definer set search_path = public as $$
declare f families; code text;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if exists (select 1 from family_members where user_id = auth.uid()) then raise exception 'You are already in a family group'; end if;
  code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into families (name, invite_code, created_by) values (family_name, code, auth.uid()) returning * into f;
  insert into family_members (family_id, user_id, role) values (f.id, auth.uid(), 'owner');
  return f;
end $$;

create or replace function public.join_family(code text) returns public.families
language plpgsql security definer set search_path = public as $$
declare f families;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into f from families where invite_code = upper(trim(code));
  if f.id is null then raise exception 'That invite code is not valid'; end if;
  if exists (select 1 from family_members where user_id = auth.uid() and family_id <> f.id) then raise exception 'Leave your current family group first'; end if;
  insert into family_members (family_id, user_id) values (f.id, auth.uid()) on conflict do nothing;
  return f;
end $$;

-- Only the owner can regenerate the invite code; doing so stops old invites working.
create or replace function public.regenerate_invite() returns text
language plpgsql security definer set search_path = public as $$
declare code text; fid uuid;
begin
  select family_id into fid from family_members where user_id = auth.uid() and role = 'owner';
  if fid is null then raise exception 'Only the family owner can do that'; end if;
  code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  update families set invite_code = code where id = fid;
  return code;
end $$;

create or replace function public.remove_member(member uuid) returns void
language plpgsql security definer set search_path = public as $$
declare fid uuid;
begin
  select family_id into fid from family_members where user_id = auth.uid() and role = 'owner';
  if fid is null then raise exception 'Only the family owner can remove members'; end if;
  delete from family_members where family_id = fid and user_id = member and user_id <> auth.uid();
end $$;

-- Permanently delete the signed-in account and everything belonging to it.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth, storage as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  -- The app removes photo files through the Storage API first; this sweeps up anything left.
  -- Supabase refuses direct deletes from storage tables unless the transaction opts in.
  begin
    perform set_config('storage.allow_delete_query', 'true', true);
    delete from storage.objects where bucket_id = 'photos' and (storage.foldername(name))[1] = uid::text;
  exception when others then null;
  end;
  delete from families where created_by = uid and not exists (
    select 1 from family_members m where m.family_id = families.id and m.user_id <> uid);
  delete from auth.users where id = uid; -- cascades to all tables above
end $$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
grant execute on function public.create_family(text), public.join_family(text), public.regenerate_invite(), public.remove_member(uuid) to authenticated;

-- ─────────────────────────────────────────── table access
-- Newer Supabase projects don't expose new tables to app users automatically, so access is
-- granted explicitly. These grants only open the door: the row-level security policies
-- above decide which rows each person can actually see or change.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on
  public.profiles, public.families, public.family_members, public.explored_pieces,
  public.journeys, public.discoveries, public.place_visits
  to authenticated;
-- the keep-alive ping reads this table without signing in; its policies return no rows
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
revoke execute on function public.create_family(text), public.join_family(text), public.regenerate_invite(),
  public.remove_member(uuid), public.is_family_peer(uuid), public.shares_history(uuid),
  public.delete_my_account() from public, anon;
grant execute on function public.is_family_peer(uuid), public.shares_history(uuid) to authenticated;

-- ─────────────────────────────────────────── photo storage (private bucket)
insert into storage.buckets (id, name, public) values ('photos', 'photos', false) on conflict (id) do nothing;

drop policy if exists photos_own on storage.objects;
create policy photos_own on storage.objects for all
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists photos_family on storage.objects;
create policy photos_family on storage.objects for select
  using (bucket_id = 'photos' and public.is_family_peer(((storage.foldername(name))[1])::uuid)
         and public.shares_history(((storage.foldername(name))[1])::uuid)
         and exists (select 1 from public.discoveries d
                     where d.id::text = (storage.foldername(name))[2] and d.shared));
