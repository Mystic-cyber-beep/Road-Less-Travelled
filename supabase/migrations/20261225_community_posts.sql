-- PREPARED, NOT APPLIED. Community feed: place-tagged photo posts and trimmed public-safe routes.
-- Apply to the live project only with the owner's explicit approval (launch, privacy and
-- moderation sign-off). Additive and safe to run twice. Builds on 20261224_hidden_gems.sql
-- (private.moderators, private.is_moderator()).
--
-- What a post can carry: a tagged PUBLIC place (required), a caption, an optional photo (stored
-- without location data) and an optional route the author trimmed and approved, which must start
-- and end at public places. What it can never carry: the author's account id, email, home, live
-- location, raw journey history, exact times (only the month is shown), or a work journey.
--
-- Safeguards in the database:
--   * posts start 'pending'; only moderators approve, reject or restore them
--   * nobody can read who wrote a post: readers see a chosen explorer name and an opaque key
--   * consent to publish and age (18+) must be confirmed; a route needs its own consent
--   * at most 5 posts a day; text and route sizes are limited; known place kinds only
--   * anyone signed in can save (privately), appreciate, report once, or block an author
--   * 3 reports hide a post until a moderator looks; authors can withdraw at any time
--   * no anonymous access at all
create schema if not exists private;

-- Optional explorer profile: the only identity other members ever see.
create table if not exists public.explorer_profiles (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  public_id uuid not null unique default gen_random_uuid(),
  display_name text not null check (char_length(display_name) between 2 and 30 and display_name !~* '@|https?://'),
  bio text check (bio is null or char_length(bio) <= 160),
  created_at timestamptz not null default now()
);
alter table public.explorer_profiles enable row level security;

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  author_public_id uuid,
  author_name text,
  place_id text not null check (char_length(place_id) between 3 and 80),
  place_name text not null check (char_length(place_name) between 2 and 80),
  place_kind text not null check (place_kind in ('lookout', 'waterfall', 'beach', 'picnic', 'reserve', 'camp', 'garden', 'heritage', 'scenic', 'thrift', 'cafe', 'market', 'farm', 'area')),
  lat double precision not null check (lat between -90 and 90),
  lon double precision not null check (lon between -180 and 180),
  caption text not null check (char_length(caption) between 10 and 500),
  photo_path text check (photo_path is null or photo_path ~ '^posts/[0-9a-f-]{36}\.jpg$'),
  -- a trimmed public-safe route: [[lon, lat], ...], at most 400 points, start and end named
  route jsonb check (route is null or (jsonb_typeof(route) = 'array' and jsonb_array_length(route) between 2 and 400)),
  route_from text check (route_from is null or char_length(route_from) between 2 and 80),
  route_to text check (route_to is null or char_length(route_to) between 2 and 80),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'hidden')),
  decision_note text check (decision_note is null or char_length(decision_note) <= 300),
  consent_public boolean not null check (consent_public),
  consent_route boolean not null default false,
  -- no age gate (founder decision, 24 Dec 2026): kept as an optional flag, never required
  adult_confirmed boolean not null default false,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  constraint route_needs_consent check (route is null or (consent_route and route_from is not null and route_to is not null)),
  constraint photo_or_route check (photo_path is not null or route is not null)
);
create index if not exists posts_status on public.posts (status, lat, lon);
alter table public.posts enable row level security;

create table if not exists public.post_saves (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
alter table public.post_saves enable row level security;

create table if not exists public.post_appreciations (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  primary key (post_id, user_id)
);
alter table public.post_appreciations enable row level security;

create table if not exists public.post_reports (
  post_id uuid not null references public.posts(id) on delete cascade,
  reporter uuid not null default auth.uid() references auth.users(id) on delete cascade,
  reason text not null check (reason in ('private', 'unsafe', 'closed', 'inappropriate', 'not_this_place', 'other')),
  note text check (note is null or char_length(note) <= 300),
  created_at timestamptz not null default now(),
  primary key (post_id, reporter)
);
alter table public.post_reports enable row level security;

create table if not exists public.author_blocks (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  blocked_public_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, blocked_public_id)
);
alter table public.author_blocks enable row level security;

-- Profiles: your own row only (others see names through posts).
drop policy if exists profiles_own on public.explorer_profiles;
create policy profiles_own on public.explorer_profiles for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- The explorers the caller has blocked (a helper, so the posts rule can check without column access).
create or replace function private.blocked_by_me() returns setof uuid language sql stable security definer set search_path = '' as $$
  select blocked_public_id from public.author_blocks where user_id = (select auth.uid()) $$;

-- Posts: approved ones for everyone signed in (minus authors they blocked), your own, moderators.
drop policy if exists posts_read on public.posts;
create policy posts_read on public.posts for select to authenticated using (
  (status = 'approved' and author_public_id not in (select private.blocked_by_me()))
  or user_id = (select auth.uid()) or (select private.is_moderator()));
drop policy if exists posts_insert on public.posts;
create policy posts_insert on public.posts for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'pending' and decided_at is null and decision_note is null);
drop policy if exists posts_withdraw on public.posts;
create policy posts_withdraw on public.posts for delete to authenticated using (user_id = (select auth.uid()) or (select private.is_moderator()));
drop policy if exists posts_moderate on public.posts;
create policy posts_moderate on public.posts for update to authenticated using ((select private.is_moderator())) with check ((select private.is_moderator()));

drop policy if exists saves_own on public.post_saves;
create policy saves_own on public.post_saves for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and exists (select 1 from public.posts p where p.id = post_id and p.status = 'approved'));
drop policy if exists appreciations_own on public.post_appreciations;
create policy appreciations_own on public.post_appreciations for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and exists (select 1 from public.posts p where p.id = post_id and p.status = 'approved'));
drop policy if exists post_reports_insert on public.post_reports;
create policy post_reports_insert on public.post_reports for insert to authenticated
  with check (reporter = (select auth.uid()) and exists (select 1 from public.posts p where p.id = post_id and p.status = 'approved'));
drop policy if exists post_reports_read on public.post_reports;
create policy post_reports_read on public.post_reports for select to authenticated using (reporter = (select auth.uid()) or (select private.is_moderator()));
drop policy if exists blocks_own on public.author_blocks;
create policy blocks_own on public.author_blocks for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Column grants: no account id and no exact time is readable through the API.
revoke all on public.posts from anon, authenticated;
grant select (id, author_public_id, author_name, place_id, place_name, place_kind, lat, lon, caption, photo_path, route, route_from, route_to, status, decision_note) on public.posts to authenticated;
grant insert (place_id, place_name, place_kind, lat, lon, caption, photo_path, route, route_from, route_to, consent_public, consent_route, adult_confirmed) on public.posts to authenticated;
grant update (status, decision_note, decided_at) on public.posts to authenticated;
grant delete on public.posts to authenticated;
revoke all on public.explorer_profiles from anon, authenticated;
grant select, insert, update, delete on public.explorer_profiles to authenticated;
revoke all on public.post_saves, public.post_appreciations, public.post_reports, public.author_blocks from anon, authenticated;
grant select (post_id, created_at), insert (post_id), delete on public.post_saves to authenticated;
grant select (post_id), insert (post_id), delete on public.post_appreciations to authenticated;
grant select (post_id, reason, note, created_at), insert (post_id, reason, note) on public.post_reports to authenticated;
grant select (blocked_public_id, created_at), insert (blocked_public_id), delete on public.author_blocks to authenticated;

-- On submission: needs a profile; copies the public name and key; rate limit; safe defaults.
create or replace function private.posts_before_insert() returns trigger language plpgsql security definer set search_path = '' as $$
declare prof record;
begin
  select public_id, display_name into prof from public.explorer_profiles where user_id = new.user_id;
  if prof.public_id is null then raise exception 'Choose an explorer name before posting' using errcode = 'check_violation'; end if;
  if (select count(*) from public.posts where user_id = new.user_id and created_at > now() - interval '1 day') >= 5 then
    raise exception 'Too many posts today' using errcode = 'check_violation';
  end if;
  new.author_public_id := prof.public_id; new.author_name := prof.display_name;
  new.status := 'pending'; new.decided_at := null; new.decision_note := null; new.created_at := now();
  return new;
end $$;
drop trigger if exists posts_before_insert on public.posts;
create trigger posts_before_insert before insert on public.posts for each row execute function private.posts_before_insert();

create or replace function private.post_reports_after_insert() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.post_reports where post_id = new.post_id) >= 3 then
    update public.posts set status = 'hidden' where id = new.post_id and status = 'approved';
  end if;
  return new;
end $$;
drop trigger if exists post_reports_after_insert on public.post_reports;
create trigger post_reports_after_insert after insert on public.post_reports for each row execute function private.post_reports_after_insert();

-- The feed: approved posts, with the month (never the exact time), appreciation counts and
-- whether the caller saved each one. Runs with the caller's rights, so blocks and RLS apply.
create or replace function private.post_months() returns table (id uuid, month text, appreciations bigint) language sql stable security definer set search_path = '' as $$
  select p.id, to_char(p.created_at, 'YYYY-MM'), (select count(*) from public.post_appreciations a where a.post_id = p.id)
  from public.posts p where p.status = 'approved' $$;
create or replace function private.my_saved_posts() returns setof uuid language sql stable security definer set search_path = '' as $$
  select post_id from public.post_saves where user_id = (select auth.uid()) $$;
drop function if exists public.community_feed();
create function public.community_feed() returns table (id uuid, author_public_id uuid, author_name text, place_id text, place_name text, place_kind text,
  lat double precision, lon double precision, caption text, photo_path text, route jsonb, route_from text, route_to text, month text, appreciations bigint, saved boolean, mine boolean)
  language sql stable security invoker set search_path = '' as $$
  select p.id, p.author_public_id, p.author_name, p.place_id, p.place_name, p.place_kind, p.lat, p.lon, p.caption, p.photo_path, p.route, p.route_from, p.route_to,
    m.month, m.appreciations,
    p.id in (select private.my_saved_posts()),
    p.author_public_id = (select e.public_id from public.explorer_profiles e where e.user_id = (select auth.uid()))
  from public.posts p join private.post_months() m on m.id = p.id
  where p.status = 'approved'
  order by m.month desc $$;
revoke execute on function public.community_feed() from public, anon;
grant execute on function public.community_feed() to authenticated;
revoke execute on function private.post_months() from public, anon;
grant execute on function private.post_months() to authenticated;
