-- Live sharing: Share my journey, Meet Up and Convoy (28 Dec 2026).
-- PREPARED ONLY: not applied to the live server. Applying it needs the owner's approval, and even then
-- everything stays off until private.live_settings.enabled is set to true.
--
-- Additive and safe to run twice. It adds new tables only; no existing table or row is changed.
--
-- How privacy is enforced here, on the server, whatever an app does:
--  * no table can be read or written directly by anyone; only the functions below touch them;
--  * a position is returned only to a joined member of the same session, only while its owner is
--    sharing, and only until the owner's own end time;
--  * one row per person holds the latest position and is overwritten: there is no history. It is
--    deleted when they stop, leave, finish or run out of time;
--  * nobody can switch on, extend or restart somebody else's sharing;
--  * a share belongs to the phone it was started or joined on: another device signed in to the same account
--    neither sees it nor sends for it (it can only end it);
--  * who may call is looked up at every call and held until that call is done, so taking somebody off the
--    list, or switching off, can't cross with something their phone is in the middle of;
--  * links hold a random 80-bit code, stored only as a hash, that expires, can be cancelled and
--    (except for a convoy, where the host lets each person in) works once.

create schema if not exists private;
grant usage on schema private to authenticated;
-- signed-out visitors may not enter `private` at all. The two functions the web view needs live alone in
-- their own schema (also not exposed by the app's API), so that rule stays exactly as it was.
create schema if not exists live_door;
revoke all on schema live_door from public;
grant usage on schema live_door to anon, authenticated;

create table if not exists private.live_settings (id boolean primary key default true check (id), enabled boolean not null default false,
  on_until timestamptz,                        -- off by itself from then on, without anybody having to press anything
  named_only boolean not null default false,   -- only for the people in live_allowed
  mark text,                                   -- only for the version of the app that says this
  forget interval);                            -- a position with no news for this long isn't shown any more, and goes
insert into private.live_settings (id) values (true) on conflict do nothing;

-- people who said they are 18 or over (live sharing is for adults until a review of younger accounts)
create table if not exists private.live_adults (user_id uuid primary key references auth.users(id) on delete cascade, at timestamptz not null default now());

-- the people a trial is for, when it is for named people only. "adult": the owner knows this person is 18 or over
create table if not exists private.live_allowed (user_id uuid primary key references auth.users(id) on delete cascade,
  adult boolean not null check (adult), at timestamptz not null default now());

create table if not exists private.live_sessions (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('share', 'meet', 'convoy')),
  host uuid not null references auth.users(id) on delete cascade,
  title text check (char_length(title) between 1 and 60),
  created_at timestamptz not null default now(),
  ends_at timestamptz not null,
  max_ends_at timestamptz not null,
  until_finish boolean not null default false,
  ended_at timestamptz,
  meeting jsonb,
  -- Meet Up only. pickup: one of them is on foot. mutual: people who don't know each other see only the
  -- meeting place until both have chosen to share. suggestion: another spot, waiting for the other's yes
  pickup text check (pickup in ('host_rides', 'host_drives')),
  mutual boolean not null default false,
  agreed boolean not null default false,
  suggestion jsonb,
  suggested_by uuid references auth.users(id) on delete set null,
  check (ends_at <= max_ends_at and max_ends_at <= created_at + interval '12 hours 1 minute')
);
create index if not exists live_sessions_ends on private.live_sessions (ends_at);
create index if not exists live_sessions_host on private.live_sessions (host);

create table if not exists private.live_members (
  session_id uuid not null references private.live_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  color text not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  marker text not null default 'dot' check (marker ~ '^[a-z0-9]{1,12}$'),
  status text not null check (status in ('asked', 'in', 'arrived', 'finished', 'left', 'removed')),
  status_at timestamptz not null default now(),
  sharing boolean not null default false,
  until timestamptz,
  access jsonb,
  device bytea not null, -- the phone this was started or joined on: a hash of a random value only that phone has
  primary key (session_id, user_id)
);
create index if not exists live_members_user on private.live_members (user_id);

create table if not exists private.live_positions (
  session_id uuid not null, user_id uuid not null,
  lat double precision not null check (lat between -90 and 90),
  lon double precision not null check (lon between -180 and 180),
  acc real, heading real, moving boolean not null default false,
  at timestamptz not null, trail jsonb,
  low boolean not null default false, -- "my battery is low", only if the person chose to say so; never a percentage
  primary key (session_id, user_id),
  foreign key (session_id, user_id) references private.live_members (session_id, user_id) on delete cascade
);

create table if not exists private.live_invites (
  code_hash bytea primary key,
  session_id uuid not null references private.live_sessions(id) on delete cascade,
  expires_at timestamptz not null,
  uses_left integer not null check (uses_left >= 0)
);
create index if not exists live_invites_session on private.live_invites (session_id);

-- a read-only web view for one person without the app: link + a number the sender tells them
create table if not exists private.live_web (
  code_hash bytea primary key,
  session_id uuid not null references private.live_sessions(id) on delete cascade,
  pin_hash bytea not null,
  tries_left integer not null default 5,
  viewer_hash bytea unique,
  opened_at timestamptz
);
create index if not exists live_web_session on private.live_web (session_id);

create table if not exists private.live_blocks (blocker uuid not null references auth.users(id) on delete cascade, blocked uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default now(), primary key (blocker, blocked));
-- never a location: who, about whom, what kind of session and why
create table if not exists private.live_reports (id uuid primary key default gen_random_uuid(), reporter uuid references auth.users(id) on delete set null,
  reported uuid not null references auth.users(id) on delete cascade, kind text not null, reason text not null check (reason in ('unwanted', 'harassment', 'unsafe', 'other')), at timestamptz not null default now());

do $$ declare t text; begin
  foreach t in array array['live_settings', 'live_allowed', 'live_adults', 'live_sessions', 'live_members', 'live_positions', 'live_invites', 'live_web', 'live_blocks', 'live_reports'] loop
    execute format('alter table private.%I enable row level security', t);
    execute format('revoke all on private.%I from public, anon, authenticated', t);
  end loop;
end $$;

-- ───────────────────────── helpers
create or replace function private.live_ms(t timestamptz) returns bigint language sql immutable set search_path = '' as $$ select floor(extract(epoch from t) * 1000)::bigint $$;
create or replace function private.live_hash(s text) returns bytea language sql immutable set search_path = '' as $$ select sha256(convert_to(s, 'UTF8')) $$;
-- 16 characters from 32 unmistakable ones: 80 random bits (uuids come from the database's secure generator)
create or replace function private.live_code() returns text language plpgsql volatile set search_path = '' as $$
declare b bytea := uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()); r text := ''; i int;
begin
  -- bytes 6 and 8 of a uuid hold its version marks, so they are left out
  foreach i in array array[0,1,2,3,4,5,9,10, 16,17,18,19,20,21,25,26] loop
    r := r || substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', get_byte(b, i) % 32 + 1, 1);
  end loop;
  return r;
end $$;

create or replace function private.live_header(n text) returns text language sql stable set search_path = '' as $$
  select nullif(current_setting('request.headers', true), '')::jsonb->>n $$;
create or replace function private.live_is_on() returns boolean language sql stable security definer set search_path = '' as $$
  select enabled and (on_until is null or on_until > clock_timestamp()) from private.live_settings $$;
-- is it on, for this person, in this version of the app? One answer, so nobody can tell which of them it was.
create or replace function private.live_may(p_uid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select private.live_is_on() and (s.mark is null or s.mark is not distinct from private.live_header('x-rlt-live'))
    and (not s.named_only or exists (select 1 from private.live_allowed a where a.user_id = p_uid)) from private.live_settings s $$;
-- which phone is asking
create or replace function private.live_device() returns bytea language plpgsql stable set search_path = '' as $$
declare d text := private.live_header('x-rlt-device');
begin
  if d is null or char_length(d) not between 32 and 200 then raise exception 'live_device'; end if;
  return private.live_hash(d);
end $$;
create or replace function private.live_who() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'live_signed_out'; end if;
  if not private.live_may(uid) then raise exception 'live_off'; end if;
  perform private.live_device();
  return uid;
end $$;
-- for reading
create or replace function private.live_me() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := private.live_who();
begin
  if not exists (select 1 from private.live_adults a where a.user_id = uid) then raise exception 'live_adults_only'; end if;
  return uid;
end $$;
-- for changing anything: the same, and it stays true until this call is done. Whoever takes this person off the list, or
-- switches everything off, waits for it and then sees all it did. They ask for live_settings as a whole first (live_gate):
-- calls that come later queue behind them, so they wait only for the calls already under way, however many more keep coming.
create or replace function private.live_gate() returns void language plpgsql volatile security definer set search_path = '' as $$
begin lock table private.live_settings in exclusive mode; end $$; -- (reading the settings isn't held up, and never holds this up)
create or replace function private.live_hold(p_uid uuid) returns void language plpgsql volatile security definer set search_path = '' as $$
declare named boolean;
begin
  select named_only into named from private.live_settings where enabled and (on_until is null or on_until > clock_timestamp()) for share;
  if not found then raise exception 'live_off'; end if;
  if named then
    perform 1 from private.live_allowed where user_id = p_uid for share;
    if not found then raise exception 'live_off'; end if;
  end if;
end $$;
create or replace function private.live_me_now() returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare uid uuid := private.live_who();
begin
  perform private.live_hold(uid);
  perform 1 from private.live_adults where user_id = uid for share;
  if not found then raise exception 'live_adults_only'; end if;
  return uid;
end $$;

-- a place someone chose (never their position): checked and trimmed
create or replace function private.live_pin(p jsonb) returns jsonb language plpgsql stable set search_path = '' as $$
declare la double precision; lo double precision;
begin
  if p is null or jsonb_typeof(p) <> 'object' then return null; end if;
  la := (p->>'lat')::double precision; lo := (p->>'lon')::double precision;
  if la is null or lo is null or la not between -90 and 90 or lo not between -180 and 180 then raise exception 'live_bad_place'; end if;
  return jsonb_build_object('lat', round(la::numeric, 6), 'lon', round(lo::numeric, 6), 'name', nullif(left(trim(p->>'name'), 80), ''),
    'note', nullif(left(trim(p->>'note'), 140), ''), 'at', private.live_ms(now()));
end $$;

create or replace function private.live_blocked(a uuid, b uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.live_blocks where (blocker = a and blocked = b) or (blocker = b and blocked = a)) $$;

-- positions whose time is up are deleted, and finished sessions forgotten a day later. Also meant to
-- be run every few minutes by the database's own scheduler, so nothing waits for somebody to call.
create or replace function private.live_purge() returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from private.live_positions p where (p.session_id, p.user_id) in (
    select q.session_id, q.user_id from private.live_positions q
      join private.live_members m on m.session_id = q.session_id and m.user_id = q.user_id
      join private.live_sessions s on s.id = q.session_id
    where s.ended_at is not null or s.ends_at <= now() or not m.sharing or m.until <= now() or q.at <= now() - (select forget from private.live_settings)
    limit 200 for update of q skip locked);
  -- where somebody is parked goes by the same rule as where they are
  update private.live_members set sharing = sharing and until > now(), until = case when until > now() then until end, access = null where (session_id, user_id) in (
    select m.session_id, m.user_id from private.live_members m join private.live_sessions s on s.id = m.session_id
    where (m.access is not null or m.sharing) and (s.ended_at is not null or s.ends_at <= now() or not m.sharing or m.until is null or m.until <= now()
      or (m.access is not null and not exists (select 1 from private.live_positions q where q.session_id = m.session_id and q.user_id = m.user_id) and (select forget from private.live_settings) is not null))
    limit 200 for update of m skip locked);
  delete from private.live_sessions where id in (
    select id from private.live_sessions where coalesce(ended_at, ends_at) < now() - interval '1 day' limit 50 for update skip locked);
end $$;

-- everything about everybody goes: who shared with whom, when, and where. What stays is the list of who may use it, and who blocked or reported whom.
create or replace function private.live_clear() returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.live_gate();
  update private.live_settings set enabled = false, on_until = null;
  perform 1 from private.live_sessions order by id for update;
  delete from private.live_sessions; -- with its members, positions, invitations and web links
  delete from private.live_adults;
end $$;
-- its time is up: the first phone to call, for whatever reason, clears everything away
create or replace function private.live_time_up() returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.live_settings where enabled and on_until <= clock_timestamp()) then return false; end if;
  perform private.live_gate();
  update private.live_settings set enabled = false where enabled and on_until <= clock_timestamp(); -- (not if it was switched on again while this waited)
  if not found then return true; end if;
  perform private.live_clear(); return true;
end $$;

-- (Everywhere below sharing is switched off before the position is deleted: a position being sent at
-- that very moment then waits, finds sharing off, and is not stored.)

-- the caller's membership of a session that is still running (locked, so two calls can't cross)
create or replace function private.live_open(p_session uuid, p_uid uuid, out s private.live_sessions, out m private.live_members) language plpgsql security definer set search_path = '' as $$
begin
  select * into s from private.live_sessions x where x.id = p_session and x.ended_at is null and x.ends_at > now() for update;
  if s.id is null then raise exception 'live_ended'; end if;
  select * into m from private.live_members x where x.session_id = p_session and x.user_id = p_uid and x.status not in ('left', 'removed') and x.device = private.live_device();
  if m.user_id is null then raise exception 'live_ended'; end if;
end $$;

create or replace function private.live_new_invite(p_session uuid, p_kind text, p_ends timestamptz) returns text language plpgsql security definer set search_path = '' as $$
declare c text := private.live_code();
begin
  delete from private.live_invites where session_id = p_session; -- a new link cancels the old one
  insert into private.live_invites values (private.live_hash(c), p_session, least(p_ends, now() + interval '4 hours'), case when p_kind = 'convoy' then 30 else 1 end);
  return c;
end $$;

-- ───────────────────────── what the app calls
create or replace function private.live_adult() returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.live_hold(private.live_who());
  insert into private.live_adults (user_id) values ((select auth.uid())) on conflict do nothing;
end $$;

create or replace function private.live_create(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.live_me_now(); k text := p->>'kind'; mins int; most int; s private.live_sessions; code text;
begin
  perform private.live_purge();
  most := case k when 'meet' then 360 when 'share' then 720 when 'convoy' then 720 end;
  if most is null then raise exception 'live_bad_kind'; end if;
  if k = 'meet' and coalesce((p->>'mutual')::boolean, false) then most := 120; end if; -- kept short between people who don't know each other
  mins := greatest(5, least(most, coalesce((p->>'minutes')::int, 60)));
  perform pg_advisory_xact_lock(hashtextextended('live:' || uid::text, 0)); -- the limit holds even for two taps at once
  if (select count(*) from private.live_sessions where host = uid and ended_at is null and ends_at > now()) >= 3 then raise exception 'live_limit'; end if;
  insert into private.live_sessions (kind, host, title, ends_at, max_ends_at, until_finish, meeting, pickup, mutual)
    values (k, uid, nullif(left(trim(p->>'title'), 60), ''), now() + make_interval(mins => mins), now() + make_interval(mins => most),
      k = 'share' and coalesce((p->>'until_finish')::boolean, false), private.live_pin(p->'meeting'),
      case when k = 'meet' then p->>'pickup' end, k = 'meet' and coalesce((p->>'mutual')::boolean, false))
    returning * into s;
  insert into private.live_members (session_id, user_id, device, name, color, marker, status, sharing, until)
    values (s.id, uid, private.live_device(), left(trim(p->>'name'), 40), p->>'color', coalesce(p->>'marker', 'dot'), 'in', k = 'share' or coalesce((p->>'sharing')::boolean, false), s.ends_at);
  code := private.live_new_invite(s.id, k, s.ends_at);
  return jsonb_build_object('id', s.id, 'code', code);
end $$;

create or replace function private.live_invite(p_session uuid) returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.live_me_now(); o record;
begin
  select * into o from private.live_open(p_session, uid);
  if (o.s).host <> uid then raise exception 'live_not_yours'; end if;
  return private.live_new_invite(p_session, (o.s).kind, (o.s).ends_at);
end $$;

-- what an invitation is, before accepting: who from, what kind, until when. Never a location.
create or replace function private.live_peek(p_code text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := private.live_me(); r jsonb;
begin
  select jsonb_build_object('kind', s.kind, 'pickup', s.pickup, 'from', h.name, 'title', s.title, 'ends_at', private.live_ms(s.ends_at), 'now', private.live_ms(now()),
      'people', (select count(*) from private.live_members m where m.session_id = s.id and m.status in ('in', 'arrived', 'finished')), 'mine', s.host = uid)
    into r from private.live_invites i join private.live_sessions s on s.id = i.session_id join private.live_members h on h.session_id = s.id and h.user_id = s.host
    where i.code_hash = private.live_hash(p_code) and i.expires_at > now() and i.uses_left > 0 and s.ended_at is null and s.ends_at > now() and not private.live_blocked(uid, s.host);
  if r is null then raise exception 'live_link'; end if;
  return r;
end $$;

create or replace function private.live_join(p_code text, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.live_me_now(); i private.live_invites; s private.live_sessions; was text; had bytea; room int;
begin
  select * into i from private.live_invites where code_hash = private.live_hash(p_code) and expires_at > now() for update; -- one at a time: a single-use link is used once
  select * into s from private.live_sessions where id = i.session_id and ended_at is null and ends_at > now() for update;
  -- unknown, used, cancelled, expired, blocked and removed all give the same answer
  if s.id is null or private.live_blocked(uid, s.host) then raise exception 'live_link'; end if;
  select status, device into was, had from private.live_members where session_id = s.id and user_id = uid;
  if was = 'removed' then raise exception 'live_link'; end if;
  if was is not null and was <> 'left' then
    if had <> private.live_device() then raise exception 'live_link'; end if; -- already in it, on another phone
    return s.id;
  end if;
  if i.uses_left < 1 then raise exception 'live_link'; end if;
  room := case s.kind when 'meet' then 2 when 'share' then 6 else 12 end;
  if (select count(*) from private.live_members where session_id = s.id and status not in ('left', 'removed')) >= room then raise exception 'live_full'; end if;
  if (select count(*) from private.live_members m join private.live_sessions x on x.id = m.session_id where m.user_id = uid and m.status not in ('left', 'removed') and x.ended_at is null and x.ends_at > now()) >= 6 then raise exception 'live_limit'; end if;
  insert into private.live_members (session_id, user_id, device, name, color, marker, status)
    values (s.id, uid, private.live_device(), left(trim(p->>'name'), 40), p->>'color', coalesce(p->>'marker', 'dot'), case when s.kind = 'convoy' then 'asked' else 'in' end)
    on conflict (session_id, user_id) do update set device = excluded.device, name = excluded.name, color = excluded.color, marker = excluded.marker, status = excluded.status, status_at = now(), sharing = false, until = null, access = null;
  update private.live_invites set uses_left = uses_left - 1 where code_hash = i.code_hash;
  return s.id;
end $$;

-- the host lets someone in, or takes someone out (their position goes at once; they can't use the link again)
create or replace function private.live_admit(p_session uuid, p_user uuid, p_yes boolean) returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.live_me_now(); o record;
begin
  select * into o from private.live_open(p_session, uid);
  if (o.s).host <> uid or p_user = uid then raise exception 'live_not_yours'; end if;
  if p_yes then
    update private.live_members set status = 'in', status_at = now() where session_id = p_session and user_id = p_user and status = 'asked';
  else
    update private.live_members set status = 'removed', status_at = now(), sharing = false, until = null, access = null where session_id = p_session and user_id = p_user and status <> 'left';
    delete from private.live_positions where session_id = p_session and user_id = p_user;
  end if;
end $$;

-- your own sharing only: there is no way to name anyone else here
create or replace function private.live_sharing(p_session uuid, p_on boolean, p_minutes integer default null, p_marker text default null) returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.live_me_now(); o record;
begin
  select * into o from private.live_open(p_session, uid);
  if not p_on then
    update private.live_members set sharing = false, until = null, access = null where session_id = p_session and user_id = uid;
    delete from private.live_positions where session_id = p_session and user_id = uid;
    return;
  end if;
  if (o.m).status = 'asked' or ((o.s).kind = 'share' and (o.s).host <> uid) then raise exception 'live_not_yours'; end if;
  update private.live_members set sharing = true, status = 'in', status_at = now(), marker = coalesce(p_marker, marker),
      access = null, until = least((o.s).ends_at, now() + make_interval(mins => greatest(5, coalesce(p_minutes, case when (o.s).mutual then 60 else 1440 end)))) where session_id = p_session and user_id = uid;
end $$;

-- one call from the phone updates every session you are sharing with; the answer lists those still running
-- and only for what was started or joined on this phone
create or replace function private.live_post(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid; dev bytea; la double precision := (p->>'lat')::double precision; lo double precision := (p->>'lon')::double precision; t timestamptz; tr jsonb; n jsonb;
begin
  if (select auth.uid()) is not null and private.live_time_up() then return '[]'::jsonb; end if;
  uid := private.live_me_now(); dev := private.live_device();
  t := least(now(), to_timestamp(coalesce((p->>'at')::double precision, 0) / 1000));
  tr := p->'trail';
  if jsonb_typeof(tr) is distinct from 'array' or jsonb_array_length(tr) > 60 or pg_column_size(tr) > 6000 then tr := null; end if;
  if t > now() - interval '10 minutes' then
    insert into private.live_positions (session_id, user_id, lat, lon, acc, heading, moving, at, trail, low)
      select m.session_id, uid, round(la::numeric, 5), round(lo::numeric, 5), (p->>'acc')::real, (p->>'heading')::real, coalesce((p->>'moving')::boolean, false), t, tr, coalesce((p->>'low')::boolean, false)
      from private.live_members m join private.live_sessions s on s.id = m.session_id
      where m.user_id = uid and m.device = dev and m.sharing and m.status = 'in' and m.until > now() and s.ended_at is null and s.ends_at > now()
      for no key update of m -- in turn: whoever ends this sharing then gets a turn too
    on conflict (session_id, user_id) do update set lat = excluded.lat, lon = excluded.lon, acc = excluded.acc, heading = excluded.heading, moving = excluded.moving, at = excluded.at, trail = excluded.trail, low = excluded.low
      where excluded.at >= private.live_positions.at;
    -- parked and walking now: the marker follows, the session doesn't change
    if p->>'marker' ~ '^[a-z0-9]{1,12}$' then
      update private.live_members set marker = p->>'marker' where user_id = uid and device = dev and sharing and status = 'in' and until > now() and marker <> p->>'marker';
    end if;
  end if;
  perform private.live_purge();
  select coalesce(jsonb_agg(m.session_id), '[]'::jsonb) into n from private.live_members m join private.live_sessions s on s.id = m.session_id
    where m.user_id = uid and m.device = dev and m.sharing and m.status = 'in' and m.until > now() and s.ended_at is null and s.ends_at > now();
  return n;
end $$;

-- somewhere private: gone from everybody's map until the next position. Sharing stays on. (Always works: it only ever takes away.)
create or replace function private.live_hide() returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); dev bytea := private.live_device();
begin
  update private.live_members set access = null where user_id = uid and device = dev and access is not null;
  delete from private.live_positions p using private.live_members m where m.session_id = p.session_id and m.user_id = p.user_id and m.user_id = uid and m.device = dev;
end $$;

-- everything the caller may see right now, on this phone
create or replace function private.live_read() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := private.live_me(); dev bytea := private.live_device(); news timestamptz := coalesce(now() - (select forget from private.live_settings), '-infinity');
begin
  return jsonb_build_object('now', private.live_ms(now()), 'sessions', coalesce((
    select jsonb_agg(jsonb_build_object('id', s.id, 'kind', s.kind, 'title', s.title, 'host', s.host = uid, 'ends_at', private.live_ms(s.ends_at), 'max_ends_at', private.live_ms(s.max_ends_at),
      'until_finish', s.until_finish, 'meeting', case when me.status <> 'asked' then s.meeting end,
      'pickup', s.pickup, 'mutual', s.mutual, 'agreed', s.agreed, 'suggestion', s.suggestion || jsonb_build_object('mine', s.suggested_by = uid),
      'members', (select jsonb_agg(jsonb_build_object('id', m.user_id, 'me', m.user_id = uid, 'host', m.user_id = s.host, 'name', m.name, 'color', m.color, 'marker', m.marker, 'status', m.status,
            'status_at', private.live_ms(m.status_at), 'sharing', m.sharing and m.until > now(), 'until', private.live_ms(m.until), 'access', case when me.status <> 'asked' and m.sharing and m.until > now() and (news = '-infinity' or p.at > news)
              and (not s.mutual or m.user_id = uid or (me.sharing and me.until > now())) then m.access end,
            'pos', case when me.status <> 'asked' and m.sharing and m.until > now() and p.at > news
              and (not s.mutual or m.user_id = uid or (me.sharing and me.until > now())) then jsonb_build_object('lat', p.lat, 'lon', p.lon, 'acc', p.acc, 'heading', p.heading,
              'moving', p.moving, 'at', private.live_ms(p.at), 'trail', p.trail, 'low', p.low) end) order by m.user_id <> s.host, m.status_at)
          from private.live_members m left join private.live_positions p on p.session_id = m.session_id and p.user_id = m.user_id
          where m.session_id = s.id and m.status not in ('left', 'removed') and (m.user_id = uid or not private.live_blocked(uid, m.user_id))
            -- someone waiting sees only the host's name; someone watching a journey sees only whose it is
            and (m.user_id = uid or m.user_id = s.host or s.host = uid or (me.status <> 'asked' and s.kind <> 'share' and m.status <> 'asked'))))
      order by s.created_at)
    from private.live_members me join private.live_sessions s on s.id = me.session_id
    where me.user_id = uid and me.device = dev and me.status not in ('left', 'removed') and s.ended_at is null and s.ends_at > now()), '[]'::jsonb));
end $$;

create or replace function private.live_end_session(p_session uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  update private.live_members set sharing = false, until = null, access = null where session_id = p_session;
  delete from private.live_positions where session_id = p_session;
  delete from private.live_invites where session_id = p_session;
  delete from private.live_web where session_id = p_session;
  update private.live_sessions set ended_at = now(), meeting = null, suggestion = null where id = p_session and ended_at is null;
end $$;

-- leave (or, for the person sharing a journey or who set up a meet-up, end it for everyone)
create or replace function private.live_leave(p_session uuid, p_end boolean default false) returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); s private.live_sessions; -- stopping always works, even if live sharing has been switched off
begin
  select * into s from private.live_sessions where id = p_session for update;
  if s.id is null or not exists (select 1 from private.live_members where session_id = p_session and user_id = uid) then return; end if;
  if s.host = uid and (p_end or s.kind <> 'convoy') then perform private.live_end_session(p_session); return; end if;
  update private.live_members set status = 'left', status_at = now(), sharing = false, until = null, access = null where session_id = p_session and user_id = uid and status <> 'removed';
  delete from private.live_positions where session_id = p_session and user_id = uid;
  -- nobody left: over
  if not exists (select 1 from private.live_members where session_id = p_session and status in ('in', 'arrived', 'finished')) then perform private.live_end_session(p_session); end if;
end $$;

-- the drive is finished: a shared journey ends, a convoy sees "finished"; a meet-up keeps the parked spot
-- (finding the parked car is the point of it) until it ends or is stopped
create or replace function private.live_finish() returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); r record; d text := private.live_header('x-rlt-device'); -- the drive that is finished is this phone's
begin
  for r in select s.id, s.kind from private.live_members m join private.live_sessions s on s.id = m.session_id where m.user_id = uid and m.sharing and (d is null or m.device = private.live_hash(d)) and s.ended_at is null order by s.id for update of s loop
    if r.kind = 'share' then perform private.live_end_session(r.id);
    elsif r.kind = 'convoy' then
      update private.live_members set status = 'finished', status_at = now(), sharing = false, until = null, access = null where session_id = r.id and user_id = uid;
      delete from private.live_positions where session_id = r.id and user_id = uid;
    end if;
  end loop;
end $$;

-- at the agreed place; when everyone has arrived, it winds up by itself 10 minutes later
create or replace function private.live_arrive(p_session uuid) returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.live_me_now(); o record;
begin
  select * into o from private.live_open(p_session, uid);
  -- at a meet-up you can say "I'm here" without ever sharing where you are
  if (o.s).meeting is null or (o.m).status <> 'in' or not ((o.m).sharing or (o.s).kind = 'meet') then return; end if;
  update private.live_members set status = 'arrived', status_at = now(), sharing = false, until = null, access = null where session_id = p_session and user_id = uid;
  delete from private.live_positions where session_id = p_session and user_id = uid;
  if (o.s).kind = 'share' then perform private.live_end_session(p_session);
  -- meet up: someone still on their way (even with sharing off or a flat phone) keeps the meeting place; a convoy goes by who is sharing
  elsif not exists (select 1 from private.live_members where session_id = p_session and status = 'in' and ((o.s).kind = 'meet' or (sharing and until > now()))) then
    if (select count(*) from private.live_members where session_id = p_session and status in ('arrived', 'finished')) > 1 or (o.s).kind = 'convoy' then
      update private.live_sessions set ends_at = least(ends_at, now() + interval '10 minutes') where id = p_session; end if;
  end if;
end $$;

-- the host may keep the session open longer; everyone else's sharing still stops when they said it would
create or replace function private.live_extend(p_session uuid, p_minutes integer) returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.live_me_now(); o record; e timestamptz;
begin
  select * into o from private.live_open(p_session, uid);
  if (o.s).host <> uid then raise exception 'live_not_yours'; end if;
  e := least((o.s).max_ends_at, (o.s).ends_at + make_interval(mins => greatest(5, least(120, p_minutes))));
  update private.live_sessions set ends_at = e where id = p_session;
  update private.live_members set until = e where session_id = p_session and user_id = uid and sharing;
end $$;

-- the agreed place (host), or the way in to where you are parked (your own)
create or replace function private.live_place(p_session uuid, p_what text, p_pin jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.live_me_now(); o record;
begin
  select * into o from private.live_open(p_session, uid);
  if (o.m).status = 'asked' then raise exception 'live_not_yours'; end if;
  if p_what = 'meeting' and (o.s).kind = 'meet' and exists (select 1 from private.live_members where session_id = p_session and user_id <> uid and status in ('in', 'arrived')) then
    -- two people: either may suggest another spot, and it changes only when the other one says yes
    update private.live_sessions set suggestion = private.live_pin(p_pin), suggested_by = uid where id = p_session;
  elsif p_what = 'meeting' then
    if (o.s).host <> uid then raise exception 'live_not_yours'; end if;
    update private.live_sessions set meeting = private.live_pin(p_pin), agreed = false where id = p_session;
  elsif p_what = 'agree' then
    -- a yes is to the spot that was on the screen (its time), never to one swapped in meanwhile
    if (o.s).kind <> 'meet' then raise exception 'live_not_yours'; end if;
    if (o.s).suggestion is not null then
      if (o.s).suggested_by = uid or (o.s).suggestion->>'at' is distinct from p_pin->>'at' then raise exception 'live_changed'; end if;
      update private.live_sessions set meeting = suggestion, suggestion = null, suggested_by = null, agreed = true where id = p_session;
      update private.live_members set status = 'in', status_at = now() where session_id = p_session and status = 'arrived'; -- a new place: nobody is there yet
    else
      if (o.s).host = uid or (o.s).meeting is null or (o.s).meeting->>'at' is distinct from p_pin->>'at' then raise exception 'live_changed'; end if;
      update private.live_sessions set agreed = true where id = p_session;
    end if;
  elsif p_what = 'decline' then
    update private.live_sessions set suggestion = null, suggested_by = null where id = p_session and kind = 'meet';
  else
    if p_pin is not null and not (o.m).sharing then raise exception 'live_not_yours'; end if;
    update private.live_members set access = private.live_pin(p_pin) where session_id = p_session and user_id = uid;
  end if;
end $$;

-- "We've met" / "Picked up": either of the two ends it for both, and everything about it goes
create or replace function private.live_done(p_session uuid) returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.live_me_now(); o record;
begin
  select * into o from private.live_open(p_session, uid);
  if (o.s).kind <> 'meet' then raise exception 'live_not_yours'; end if;
  perform private.live_end_session(p_session);
end $$;

-- block someone you share a session with: out of each other's sessions now, and links between you stop working
create or replace function private.live_block(p_user uuid, p_reason text default null) returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); r record;
begin
  if uid is null or p_user = uid then return; end if;
  if not exists (select 1 from private.live_members a join private.live_members b on b.session_id = a.session_id where a.user_id = uid and b.user_id = p_user) then raise exception 'live_not_yours'; end if;
  if p_reason is not null then
    insert into private.live_reports (reporter, reported, kind, reason) select uid, p_user, s.kind, p_reason from private.live_members a join private.live_members b on b.session_id = a.session_id
      join private.live_sessions s on s.id = a.session_id where a.user_id = uid and b.user_id = p_user order by s.created_at desc limit 1;
  end if;
  insert into private.live_blocks (blocker, blocked) values (uid, p_user) on conflict do nothing;
  for r in select s.id, s.host from private.live_sessions s join private.live_members a on a.session_id = s.id and a.user_id = uid join private.live_members b on b.session_id = s.id and b.user_id = p_user
      where s.ended_at is null order by s.id for update of s loop
    if r.host = uid then
      update private.live_members set status = 'removed', status_at = now(), sharing = false, until = null, access = null where session_id = r.id and user_id = p_user;
      delete from private.live_positions where session_id = r.id and user_id = p_user;
    else
      update private.live_members set status = 'left', status_at = now(), sharing = false, until = null, access = null where session_id = r.id and user_id = uid;
      delete from private.live_positions where session_id = r.id and user_id = uid;
    end if;
  end loop;
end $$;

-- ───────────────────────── one person without the app (a shared journey only, read-only)
create or replace function private.live_web_invite(p_session uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.live_me_now(); o record; c text := private.live_code(); n text;
begin
  select * into o from private.live_open(p_session, uid);
  if (o.s).host <> uid or (o.s).kind <> 'share' then raise exception 'live_not_yours'; end if;
  n := lpad((('x' || encode(substr(uuid_send(gen_random_uuid()), 1, 4), 'hex'))::bit(32)::bigint % 1000000)::text, 6, '0');
  delete from private.live_web where session_id = p_session; -- one web viewer: a new link cancels the old
  insert into private.live_web (code_hash, session_id, pin_hash) values (private.live_hash(c), p_session, private.live_hash(c || n));
  return jsonb_build_object('code', c, 'pin', n);
end $$;

-- opens once, on one browser, with the right number; five wrong numbers cancel the link
create or replace function live_door.live_web_open(p_code text, p_pin text) returns text language plpgsql security definer set search_path = '' as $$
declare w private.live_web; v text := private.live_code() || private.live_code();
begin
  if not private.live_is_on() then return null; end if;
  select x.* into w from private.live_web x join private.live_sessions s on s.id = x.session_id
    where x.code_hash = private.live_hash(p_code) and x.viewer_hash is null and x.tries_left > 0 and s.ended_at is null and s.ends_at > now() for update of x;
  if w.code_hash is null then return null; end if;
  if w.pin_hash <> private.live_hash(p_code || coalesce(p_pin, '')) then
    update private.live_web set tries_left = tries_left - 1 where code_hash = w.code_hash; -- (kept: the caller gets null, not an error that would undo it)
    return null;
  end if;
  update private.live_web set viewer_hash = private.live_hash(v), opened_at = now() where code_hash = w.code_hash;
  return v;
end $$;

create or replace function live_door.live_web_read(p_viewer text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('now', private.live_ms(now()), 'ends_at', private.live_ms(s.ends_at), 'name', m.name, 'color', m.color, 'marker', m.marker, 'meeting', s.meeting,
    'pos', case when m.sharing and m.until > now() and p.at is not null then jsonb_build_object('lat', p.lat, 'lon', p.lon, 'acc', p.acc, 'heading', p.heading, 'moving', p.moving, 'at', private.live_ms(p.at), 'trail', p.trail) end)
  from private.live_web w join private.live_sessions s on s.id = w.session_id join private.live_members m on m.session_id = s.id and m.user_id = s.host
    left join private.live_positions p on p.session_id = s.id and p.user_id = s.host
  where w.viewer_hash = private.live_hash(p_viewer) and s.ended_at is null and s.ends_at > now() and private.live_is_on() $$;

-- ───────────────────────── public entry points (thin; the rules are above)
-- says "off" to everybody it isn't for
create or replace function private.live_ready() returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is not null then perform private.live_time_up(); end if;
  return jsonb_build_object('enabled', private.live_may(uid), 'adult', private.live_may(uid) and exists (select 1 from private.live_adults where user_id = uid));
end $$;
create or replace function public.live_ready() returns jsonb language sql volatile security invoker set search_path = '' as $$ select private.live_ready() $$;
create or replace function public.live_adult() returns void language sql security invoker set search_path = '' as $$ select private.live_adult() $$;
create or replace function public.live_create(p jsonb) returns jsonb language sql security invoker set search_path = '' as $$ select private.live_create(p) $$;
create or replace function public.live_invite(p_session uuid) returns text language sql security invoker set search_path = '' as $$ select private.live_invite(p_session) $$;
create or replace function public.live_peek(p_code text) returns jsonb language sql stable security invoker set search_path = '' as $$ select private.live_peek(p_code) $$;
create or replace function public.live_join(p_code text, p jsonb) returns uuid language sql security invoker set search_path = '' as $$ select private.live_join(p_code, p) $$;
create or replace function public.live_admit(p_session uuid, p_user uuid, p_yes boolean) returns void language sql security invoker set search_path = '' as $$ select private.live_admit(p_session, p_user, p_yes) $$;
create or replace function public.live_sharing(p_session uuid, p_on boolean, p_minutes integer default null, p_marker text default null) returns void language sql security invoker set search_path = '' as $$ select private.live_sharing(p_session, p_on, p_minutes, p_marker) $$;
create or replace function public.live_done(p_session uuid) returns void language sql security invoker set search_path = '' as $$ select private.live_done(p_session) $$;
create or replace function public.live_post(p jsonb) returns jsonb language sql security invoker set search_path = '' as $$ select private.live_post(p) $$;
create or replace function public.live_read() returns jsonb language sql stable security invoker set search_path = '' as $$ select private.live_read() $$;
create or replace function public.live_hide() returns void language sql security invoker set search_path = '' as $$ select private.live_hide() $$;
create or replace function public.live_leave(p_session uuid, p_end boolean default false) returns void language sql security invoker set search_path = '' as $$ select private.live_leave(p_session, p_end) $$;
create or replace function public.live_finish() returns void language sql security invoker set search_path = '' as $$ select private.live_finish() $$;
create or replace function public.live_arrive(p_session uuid) returns void language sql security invoker set search_path = '' as $$ select private.live_arrive(p_session) $$;
create or replace function public.live_extend(p_session uuid, p_minutes integer) returns void language sql security invoker set search_path = '' as $$ select private.live_extend(p_session, p_minutes) $$;
create or replace function public.live_place(p_session uuid, p_what text, p_pin jsonb) returns void language sql security invoker set search_path = '' as $$ select private.live_place(p_session, p_what, p_pin) $$;
create or replace function public.live_block(p_user uuid, p_reason text default null) returns void language sql security invoker set search_path = '' as $$ select private.live_block(p_user, p_reason) $$;
create or replace function public.live_web_invite(p_session uuid) returns jsonb language sql security invoker set search_path = '' as $$ select private.live_web_invite(p_session) $$;
create or replace function public.live_web_open(p_code text, p_pin text) returns text language sql security invoker set search_path = '' as $$ select live_door.live_web_open(p_code, p_pin) $$;
create or replace function public.live_web_read(p_viewer text) returns jsonb language sql stable security invoker set search_path = '' as $$ select live_door.live_web_read(p_viewer) $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where p.proname like 'live\_%' and n.nspname in ('public', 'private', 'live_door') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    -- helpers stay closed to everyone; the app's functions open to signed-in people only
    if f.nspname in ('public', 'live_door') or f.proname in ('live_ready', 'live_adult', 'live_create', 'live_invite', 'live_peek', 'live_join', 'live_admit', 'live_sharing', 'live_post', 'live_read', 'live_hide', 'live_leave', 'live_finish', 'live_arrive', 'live_extend', 'live_place', 'live_block', 'live_done', 'live_web_invite') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;
grant execute on function public.live_web_open(text, text), public.live_web_read(text), live_door.live_web_open(text, text), live_door.live_web_read(text) to anon;
