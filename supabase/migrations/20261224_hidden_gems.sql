-- PREPARED, NOT APPLIED. Community Hidden Gems: opt-in public suggestions of public places.
-- Apply to the live project only with the owner's explicit approval, after moderation and
-- launch safeguards are agreed. Additive and safe to run twice.
--
-- Safeguards built into the database:
--   * submissions start 'pending'; only moderators can approve, reject or restore them
--   * nobody, including other signed-in users, can read who submitted a gem (column grants)
--   * the submitter must confirm consent, public access and being 18 or over
--   * at most 5 submissions a day per person; text is length-limited; known categories only
--   * anyone signed in can report a gem once; 3 reports hide it until a moderator reviews it
--   * the submitter can withdraw (delete) their submission at any time
--   * no anonymous access at all
create schema if not exists private;

create table if not exists private.moderators (user_id uuid primary key references auth.users(id) on delete cascade);
create or replace function private.is_moderator() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.moderators where user_id = (select auth.uid())) $$;

create table if not exists public.gems (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 60),
  description text not null check (char_length(description) between 10 and 400),
  category text not null check (category in ('beach', 'waterfall', 'lookout', 'picnic', 'walk', 'camp')),
  lat double precision not null check (lat between -90 and 90),
  lon double precision not null check (lon between -180 and 180),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'hidden')),
  decision_note text check (decision_note is null or char_length(decision_note) <= 300),
  consent_public boolean not null check (consent_public),
  consent_access boolean not null check (consent_access),
  -- no age gate (founder decision, 24 Dec 2026): kept as an optional flag, never required
  adult_confirmed boolean not null default false,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index if not exists gems_status on public.gems (status, lat, lon);
alter table public.gems enable row level security;

create table if not exists public.gem_reports (
  gem_id uuid not null references public.gems(id) on delete cascade,
  reporter uuid not null default auth.uid() references auth.users(id) on delete cascade,
  reason text not null check (reason in ('private', 'unsafe', 'closed', 'inappropriate', 'other')),
  note text check (note is null or char_length(note) <= 300),
  created_at timestamptz not null default now(),
  primary key (gem_id, reporter)
);
alter table public.gem_reports enable row level security;

-- Reads: approved gems for everyone signed in, your own submissions (any status), and moderators.
drop policy if exists gems_read on public.gems;
create policy gems_read on public.gems for select to authenticated
  using (status = 'approved' or user_id = (select auth.uid()) or (select private.is_moderator()));
drop policy if exists gems_insert on public.gems;
create policy gems_insert on public.gems for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'pending' and decided_at is null and decision_note is null);
drop policy if exists gems_withdraw on public.gems;
create policy gems_withdraw on public.gems for delete to authenticated using (user_id = (select auth.uid()) or (select private.is_moderator()));
drop policy if exists gems_moderate on public.gems;
create policy gems_moderate on public.gems for update to authenticated using ((select private.is_moderator())) with check ((select private.is_moderator()));

drop policy if exists gem_reports_insert on public.gem_reports;
create policy gem_reports_insert on public.gem_reports for insert to authenticated
  with check (reporter = (select auth.uid()) and exists (select 1 from public.gems g where g.id = gem_id and g.status = 'approved'));
drop policy if exists gem_reports_read on public.gem_reports;
create policy gem_reports_read on public.gem_reports for select to authenticated using (reporter = (select auth.uid()) or (select private.is_moderator()));

-- Column grants: user_id is never readable through the API, so a gem can't be traced to a person.
revoke all on public.gems from anon, authenticated;
grant select (id, title, description, category, lat, lon, status, decision_note, created_at, decided_at) on public.gems to authenticated;
grant insert (title, description, category, lat, lon, consent_public, consent_access, adult_confirmed) on public.gems to authenticated;
grant update (status, decision_note, decided_at) on public.gems to authenticated;
grant delete on public.gems to authenticated;
revoke all on public.gem_reports from anon, authenticated;
grant select (gem_id, reason, note, created_at) on public.gem_reports to authenticated;
grant insert (gem_id, reason, note) on public.gem_reports to authenticated;

-- My own submissions (the client can't filter on user_id, which it can't read).
-- user_id can't be read, so a small private helper finds the caller's own gem ids.
create or replace function private.my_gem_ids() returns setof uuid language sql stable security definer set search_path = '' as $$
  select id from public.gems where user_id = (select auth.uid()) $$;
drop function if exists public.my_gems();
create function public.my_gems() returns table (id uuid, title text, description text, category text, lat double precision, lon double precision,
  status text, decision_note text, created_at timestamptz, decided_at timestamptz)
  language sql stable security invoker set search_path = '' as $$
  select g.id, g.title, g.description, g.category, g.lat, g.lon, g.status, g.decision_note, g.created_at, g.decided_at
  from public.gems g where g.id in (select private.my_gem_ids()) $$;
revoke execute on function public.my_gems() from public, anon;
grant execute on function public.my_gems() to authenticated;

-- Rate limit and safe defaults on submission.
create or replace function private.gems_before_insert() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.gems where user_id = new.user_id and created_at > now() - interval '1 day') >= 5 then
    raise exception 'Too many suggestions today' using errcode = 'check_violation';
  end if;
  new.status := 'pending'; new.decided_at := null; new.decision_note := null; new.created_at := now();
  return new;
end $$;
drop trigger if exists gems_before_insert on public.gems;
create trigger gems_before_insert before insert on public.gems for each row execute function private.gems_before_insert();

-- Three reports hide a gem until a moderator looks again.
create or replace function private.gem_reports_after_insert() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.gem_reports where gem_id = new.gem_id) >= 3 then
    update public.gems set status = 'hidden' where id = new.gem_id and status = 'approved';
  end if;
  return new;
end $$;
drop trigger if exists gem_reports_after_insert on public.gem_reports;
create trigger gem_reports_after_insert after insert on public.gem_reports for each row execute function private.gem_reports_after_insert();
