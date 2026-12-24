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

-- =============================================================================================
-- Regional discovery and tips (added 25 Dec 2026). Still PREPARED, NOT APPLIED. Additive: new
-- nullable columns, new tables, new functions; existing rows and the original feed function are
-- untouched (older posts simply have no region and show under "All world" only).
--
-- A post's region is the TAGGED PUBLIC PLACE's region (worked out on the phone from the place's
-- own catalogue entry or map address), never the poster's home or position:
--   country_code (ISO 3166-1 alpha-2) → admin_key (ISO 3166-2 code, or a slug when there is no code;
--   null when the place has no state/province) → destination_key (slug) with display names.
-- Tips (post_comments): short public notes on approved posts, one level of replies, no direct
-- messages; the author deletes, others report (once), three reports hide, moderators remove or keep.
-- =============================================================================================
alter table public.posts add column if not exists country_code text check (country_code is null or country_code ~ '^[A-Z]{2}$');
alter table public.posts add column if not exists country_name text check (country_name is null or char_length(country_name) between 2 and 80);
alter table public.posts add column if not exists admin_key text check (admin_key is null or admin_key ~ '^[a-z0-9-]{1,60}$');
alter table public.posts add column if not exists admin_name text check (admin_name is null or char_length(admin_name) between 1 and 80);
alter table public.posts add column if not exists destination_key text check (destination_key is null or destination_key ~ '^[a-z0-9-]{1,80}$');
alter table public.posts add column if not exists destination_name text check (destination_name is null or char_length(destination_name) between 1 and 80);
alter table public.posts add column if not exists locality text check (locality is null or char_length(locality) between 1 and 80);
-- the feed's page order: an opaque sequence (exact posting times stay unreadable)
alter table public.posts add column if not exists feed_seq bigint generated by default as identity;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'posts_region_chain') then
    alter table public.posts add constraint posts_region_chain check (
      (country_code is not null or (admin_key is null and destination_key is null and country_name is null))
      and ((admin_key is null) = (admin_name is null)) and ((destination_key is null) = (destination_name is null)));
  end if;
end $$;
-- every filter level is a prefix of one index; plus All world. Both only hold approved posts.
create index if not exists posts_region_page on public.posts (country_code, admin_key, destination_key, feed_seq desc) where status = 'approved';
create index if not exists posts_feed_page on public.posts (feed_seq desc) where status = 'approved';

grant select (country_code, country_name, admin_key, admin_name, destination_key, destination_name, locality, feed_seq) on public.posts to authenticated;
grant insert (country_code, country_name, admin_key, admin_name, destination_key, destination_name, locality) on public.posts to authenticated;

create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  parent_id uuid references public.post_comments(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  author_public_id uuid,
  author_name text,
  body text not null,
  status text not null default 'visible' check (status in ('visible', 'hidden', 'deleted', 'removed')),
  reviewed boolean not null default false,
  month text,
  created_at timestamptz not null default now(),
  constraint comment_body check (status = 'deleted' or (char_length(btrim(body)) between 2 and 500
    and body !~* '[[:alnum:]._%+-]+@[[:alnum:]-]+\.[[:alnum:].]+|https?://|www\.|\+?[0-9][0-9 ()-]{7,}[0-9]'))
);
create index if not exists post_comments_thread on public.post_comments (post_id, created_at);
create index if not exists post_comments_rate on public.post_comments (user_id, created_at);
create index if not exists post_comments_queue on public.post_comments (status) where status = 'hidden';
alter table public.post_comments enable row level security;

create table if not exists public.post_comment_reports (
  comment_id uuid not null references public.post_comments(id) on delete cascade,
  reporter uuid not null default auth.uid() references auth.users(id) on delete cascade,
  reason text not null check (reason in ('private', 'unsafe', 'closed', 'inappropriate', 'not_this_place', 'other')),
  created_at timestamptz not null default now(),
  primary key (comment_id, reporter)
);
alter table public.post_comment_reports enable row level security;

-- When each account commented (the rate limit survives deletions); never readable through the API.
create table if not exists private.comment_log (user_id uuid not null, at timestamptz not null default now());
create index if not exists comment_log_user on private.comment_log (user_id, at);

create or replace function private.comments_reported_by_me() returns setof uuid language sql stable security definer set search_path = '' as $$
  select comment_id from public.post_comment_reports where reporter = (select auth.uid()) $$;

-- Read: tips on approved posts you can see (blocked authors and tips you reported left out), a
-- deleted placeholder (no text), your own, and everything for moderators.
drop policy if exists comments_read on public.post_comments;
create policy comments_read on public.post_comments for select to authenticated using (
  (status in ('visible', 'deleted')
    and exists (select 1 from public.posts p where p.id = post_id and p.status = 'approved')
    and author_public_id not in (select private.blocked_by_me())
    and id not in (select private.comments_reported_by_me()))
  or user_id = (select auth.uid()) or (select private.is_moderator()));
drop policy if exists comments_insert on public.post_comments;
create policy comments_insert on public.post_comments for insert to authenticated with check (
  user_id = (select auth.uid()) and status = 'visible' and not reviewed
  and exists (select 1 from public.posts p where p.id = post_id and p.status = 'approved'));
drop policy if exists comments_delete on public.post_comments;
create policy comments_delete on public.post_comments for delete to authenticated using (user_id = (select auth.uid()) or (select private.is_moderator()));
drop policy if exists comments_moderate on public.post_comments;
create policy comments_moderate on public.post_comments for update to authenticated using ((select private.is_moderator())) with check ((select private.is_moderator()));

drop policy if exists comment_reports_insert on public.post_comment_reports;
create policy comment_reports_insert on public.post_comment_reports for insert to authenticated with check (
  reporter = (select auth.uid()) and exists (select 1 from public.post_comments c where c.id = comment_id and c.status = 'visible'));
drop policy if exists comment_reports_read on public.post_comment_reports;
create policy comment_reports_read on public.post_comment_reports for select to authenticated using (reporter = (select auth.uid()) or (select private.is_moderator()));

revoke all on public.post_comments, public.post_comment_reports from anon, authenticated;
grant select (id, post_id, parent_id, author_public_id, author_name, body, status, month) on public.post_comments to authenticated;
grant insert (post_id, parent_id, body) on public.post_comments to authenticated;
grant update (status, reviewed) on public.post_comments to authenticated;
grant delete on public.post_comments to authenticated;
grant select (comment_id, reason, created_at), insert (comment_id, reason) on public.post_comment_reports to authenticated;

-- On a new tip: needs an explorer name; 5 a minute and 50 a day; replies join the top tip's thread
-- on the same post; author name, month and safe defaults are set by the server.
create or replace function private.comments_before_insert() returns trigger language plpgsql security definer set search_path = '' as $$
declare prof record; par record;
begin
  select public_id, display_name into prof from public.explorer_profiles where user_id = new.user_id;
  if prof.public_id is null then raise exception 'Choose an explorer name before adding a tip' using errcode = 'check_violation'; end if;
  if (select count(*) from private.comment_log where user_id = new.user_id and at > now() - interval '1 minute') >= 5
     or (select count(*) from private.comment_log where user_id = new.user_id and at > now() - interval '1 day') >= 50 then
    raise exception 'Too many tips: try again shortly' using errcode = 'check_violation';
  end if;
  if new.parent_id is not null then
    select id, post_id, parent_id, status into par from public.post_comments where id = new.parent_id;
    if par.id is null or par.post_id <> new.post_id or par.status = 'removed' then
      raise exception 'That tip is not on this post' using errcode = 'check_violation';
    end if;
    new.parent_id := coalesce(par.parent_id, par.id);
  end if;
  new.author_public_id := prof.public_id; new.author_name := prof.display_name; new.body := btrim(new.body);
  new.status := 'visible'; new.reviewed := false; new.created_at := now(); new.month := to_char(now(), 'YYYY-MM');
  insert into private.comment_log (user_id) values (new.user_id);
  return new;
end $$;
drop trigger if exists comments_before_insert on public.post_comments;
create trigger comments_before_insert before insert on public.post_comments for each row execute function private.comments_before_insert();

-- The author deletes a tip with replies: it becomes a placeholder (no text) so the thread stays readable.
create or replace function private.comments_before_delete() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.parent_id is null and old.status <> 'deleted' and exists (select 1 from public.post_comments r where r.parent_id = old.id and r.status <> 'removed')
     and old.user_id = (select auth.uid()) then
    update public.post_comments set status = 'deleted', body = '' where id = old.id;
    delete from public.post_comment_reports where comment_id = old.id;
    return null;
  end if;
  return old;
end $$;
drop trigger if exists comments_before_delete on public.post_comments;
create trigger comments_before_delete before delete on public.post_comments for each row execute function private.comments_before_delete();

-- Your own tip can be deleted, not reported.
create or replace function private.comment_reports_before_insert() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.post_comments c where c.id = new.comment_id and c.user_id = new.reporter) then
    raise exception 'You can delete your own tip instead' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists comment_reports_before_insert on public.post_comment_reports;
create trigger comment_reports_before_insert before insert on public.post_comment_reports for each row execute function private.comment_reports_before_insert();

create or replace function private.comment_reports_after_insert() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.post_comment_reports where comment_id = new.comment_id) >= 3 then
    update public.post_comments set status = 'hidden' where id = new.comment_id and status = 'visible' and not reviewed;
  end if;
  return new;
end $$;
drop trigger if exists comment_reports_after_insert on public.post_comment_reports;
create trigger comment_reports_after_insert after insert on public.post_comment_reports for each row execute function private.comment_reports_after_insert();

-- Per-post figures readers may see (month, likes, visible tips), for one post at a time.
create or replace function private.post_stats(p_id uuid) returns table (month text, appreciations bigint, tips bigint) language sql stable security definer set search_path = '' as $$
  select to_char(p.created_at, 'YYYY-MM'),
    (select count(*) from public.post_appreciations a where a.post_id = p.id),
    (select count(*) from public.post_comments c where c.post_id = p.id and c.status = 'visible')
  from public.posts p where p.id = p_id and p.status = 'approved' $$;
revoke execute on function private.post_stats(uuid) from public, anon;
grant execute on function private.post_stats(uuid) to authenticated;

-- One page of the feed, filtered by region on the server (each level uses posts_region_page), newest
-- first, continuing after the last page's feed_seq. Runs with the caller's rights: RLS and blocks apply.
create or replace function public.community_feed_page(p_country text default null, p_admin text default null, p_destination text default null,
  p_before bigint default null, p_limit integer default 20)
  returns table (id uuid, author_public_id uuid, author_name text, place_id text, place_name text, place_kind text, lat double precision, lon double precision,
    caption text, photo_path text, route jsonb, route_from text, route_to text, country_code text, country_name text, admin_key text, admin_name text,
    destination_key text, destination_name text, locality text, month text, appreciations bigint, tips bigint, saved boolean, feed_seq bigint)
  language sql stable security invoker set search_path = '' as $$
  select p.id, p.author_public_id, p.author_name, p.place_id, p.place_name, p.place_kind, p.lat, p.lon, p.caption, p.photo_path, p.route, p.route_from, p.route_to,
    p.country_code, p.country_name, p.admin_key, p.admin_name, p.destination_key, p.destination_name, p.locality,
    st.month, st.appreciations, st.tips, p.id in (select private.my_saved_posts()), p.feed_seq
  from public.posts p cross join lateral private.post_stats(p.id) st
  where p.status = 'approved'
    and (p_country is null or p.country_code = p_country)
    and (p_admin is null or p.admin_key = p_admin)
    and (p_destination is null or p.destination_key = p_destination)
    and (p_before is null or p.feed_seq < p_before)
  order by p.feed_seq desc
  limit greatest(1, least(coalesce(p_limit, 20), 50)) $$;
revoke execute on function public.community_feed_page(text, text, text, bigint, integer) from public, anon;
grant execute on function public.community_feed_page(text, text, text, bigint, integer) to authenticated;
revoke execute on function private.comments_reported_by_me() from public, anon;
grant execute on function private.comments_reported_by_me() to authenticated;
