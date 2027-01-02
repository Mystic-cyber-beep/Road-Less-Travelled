-- Only for a trial beside the family's data: named people only, two hours at most, no web links, no trail kept. Run after the migration and
-- before anything is switched on. It does not switch sharing on and lets nobody in: the list starts empty, with room for two.
begin;
-- named people only, this version of the app only (LIVE_MARK in src/config/release.ts), and a position nobody has heard from for 5 minutes goes
update private.live_settings set named_only = true, mark = 'trial-2', forget = interval '5 minutes';
-- how many may be on the list: two, until Kara says yes to more (the day of that yes is kept), and never over fifteen
create table if not exists private.live_pilot (id boolean primary key default true check (id), people int not null default 2 check (people between 2 and 15), yes_on date, check (people = 2 or yes_on is not null),
  tested_on date,        -- the last day it was on for the first two
  off_at timestamptz);   -- when the off switch was last pressed
insert into private.live_pilot (id) values (true) on conflict do nothing;
alter table private.live_pilot enable row level security;
revoke all on private.live_pilot from public, anon, authenticated;
create or replace function private.live_list_size() returns trigger language plpgsql security definer set search_path = '' as $$
declare most int;
begin
  select people into most from private.live_pilot for update; -- one at a time, so two can't both take the last place
  if not exists (select 1 from private.live_allowed where user_id = new.user_id) and (select count(*) from private.live_allowed) >= most then raise exception 'live_list_full'; end if;
  return new;
end $$;
-- ending everything a person is in: nobody can see them from that moment, and nothing of it is kept
create or replace function private.live_out(p_user uuid) returns void language plpgsql security definer set search_path = '' as $$
declare s uuid;
begin
  for s in select id from private.live_sessions where host = p_user order by id for update loop perform private.live_end_session(s); delete from private.live_sessions where id = s; end loop;
  delete from private.live_members where user_id = p_user; -- their position goes with it
end $$;
-- ticking "I'm an adult" is not enough here. (live_me looks at the list at every call as well.)
create or replace function private.live_only_allowed() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.live_allowed a where a.user_id = new.user_id) then raise exception 'live_adults_only'; end if;
  return new;
end $$;
create or replace function private.live_not_allowed() returns trigger language plpgsql security definer set search_path = '' as $$
begin delete from private.live_adults where user_id = old.user_id; perform private.live_out(old.user_id); return old; end $$;
create or replace function private.live_two_hours() returns trigger language plpgsql set search_path = '' as $$
begin
  new.max_ends_at := least(new.max_ends_at, new.created_at + interval '2 hours');
  new.ends_at := least(new.ends_at, new.max_ends_at);
  return new;
end $$;
-- the app may offer a web link or a trail; in the trial the server refuses the one and never stores the other
create or replace function private.live_no_web() returns trigger language plpgsql set search_path = '' as $$ begin raise exception 'live_off'; end $$;
create or replace function private.live_no_trail() returns trigger language plpgsql set search_path = '' as $$ begin new.trail := null; return new; end $$;

-- What the lead runs (pilot.py). No app can call any of these.
-- the day where Kara is: a test in the morning is not "yesterday" because the server counts in another time zone
create or replace function private.live_today() returns date language sql stable set search_path = '' as $$ select (now() at time zone 'Australia/Adelaide')::date $$;
-- Who is this address? Enough to be sure it is the right person, for whoever is asked to say so (pilot.py allow).
create or replace function private.live_look(p_email text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb; n int;
begin
  select count(*) into n from auth.users x where lower(x.email) = lower(trim(p_email));
  if n <> 1 then raise exception 'STOP: % accounts have that address', n; end if;
  select jsonb_build_object('id', x.id, 'name', (select p.display_name from public.profiles p where p.id = x.id), 'since', left(to_jsonb(x)->>'created_at', 7), 'trips', (select count(*) from public.journeys j where j.user_id = x.id), 'listed', exists (select 1 from private.live_allowed a where a.user_id = x.id))
    into r from auth.users x where lower(x.email) = lower(trim(p_email)) and (not to_jsonb(x) ? 'email_confirmed_at' or to_jsonb(x)->>'email_confirmed_at' is not null);
  if r is null then raise exception 'STOP: that account has not confirmed its address'; end if;
  return r;
end $$;
-- One named adult. `p_user` is the very account that was shown and said yes to.
create or replace function private.live_allow(p_email text, p_adult boolean, p_user uuid) returns text language plpgsql security definer set search_path = '' as $$
begin
  if (select enabled from private.live_settings) then raise exception 'STOP: switch it off first'; end if;
  if p_adult is not true then raise exception 'STOP: only for somebody known to be 18 or over'; end if;
  if p_user is null or (private.live_look(p_email)->>'id')::uuid is distinct from p_user then raise exception 'STOP: that is not the account that was shown'; end if;
  insert into private.live_allowed (user_id, adult) values (p_user, true) on conflict do nothing;
  return (select count(*) from private.live_allowed) || ' of ' || (select people from private.live_pilot);
end $$;
create or replace function private.live_disallow(p_email text) returns text language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  perform private.live_gate();
  delete from private.live_allowed a using auth.users x where x.id = a.user_id and lower(x.email) = lower(trim(p_email)); get diagnostics n = row_count;
  if n <> 1 then raise exception 'STOP: nobody on the list has that address'; end if;
  return (select count(*) from private.live_allowed) || ' of ' || (select people from private.live_pilot);
end $$;
-- more people than two: only with the day Kara said yes to it, a later day than the test of two, and only while it is off
create or replace function private.live_people(p_most int, p_yes_on date) returns text language plpgsql security definer set search_path = '' as $$
begin
  if (select enabled from private.live_settings) then raise exception 'STOP: switch it off first'; end if;
  if p_most is null or p_most not between 2 and 15 then raise exception 'STOP: between 2 and 15 people'; end if;
  if p_most > 2 and (p_yes_on is null or p_yes_on > private.live_today() or p_yes_on < private.live_today() - 30) then raise exception 'STOP: more than two needs its own yes from Kara, and the day it was said'; end if;
  if p_most > 2 and not coalesce(p_yes_on > (select tested_on from private.live_pilot), false) then raise exception 'STOP: that yes has to be from a later day than the test of two'; end if;
  if (select count(*) from private.live_allowed) > p_most then raise exception 'STOP: more people than that are on the list'; end if;
  update private.live_pilot set people = p_most, yes_on = case when p_most > 2 then p_yes_on end;
  return 'room for ' || p_most;
end $$;
-- One sign-in each, and at least an hour old: a pass given before everybody was signed out can last that long.
create or replace function private.live_signins() returns text language plpgsql stable security definer set search_path = '' as $$
declare bad int; n int;
begin
  if to_regclass('auth.sessions') is null then raise exception 'STOP: the sign-ins can''t be seen from here'; end if;
  execute 'select count(*) filter (where c <> 1 or young), count(*) from (select a.user_id, count(x.user_id) c, coalesce(bool_or(x.created_at > now() - interval ''61 minutes''), false) young
    from private.live_allowed a left join auth.sessions x on x.user_id = a.user_id group by 1) z' into bad, n;
  if bad > 0 then raise exception 'STOP: % of the people named has not exactly one sign-in, more than an hour old', bad; end if;
  return n || ' people, one sign-in each';
end $$;
-- on, for three hours: after that it is off by itself
create or replace function private.live_on() returns text language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  select count(*) into n from private.live_allowed;
  if n < 2 then raise exception 'STOP: fewer than two people are on the list'; end if;
  if n > (select people from private.live_pilot) then raise exception 'STOP: too many people are on the list'; end if;
  if (select count(*) from pg_catalog.pg_trigger where tgenabled = 'O' and tgname in ('live_list_size', 'live_only_allowed', 'live_not_allowed', 'live_two_hours', 'live_no_web', 'live_no_trail')) <> 6
    or not (select named_only and mark is not null and forget is not null from private.live_settings) then raise exception 'STOP: one of the trial''s rules is missing'; end if;
  if exists (select 1 from private.live_adults x where not exists (select 1 from private.live_allowed a where a.user_id = x.user_id)) then raise exception 'STOP: somebody who is not on the list is let in'; end if;
  if not coalesce((select off_at from private.live_pilot) > now() - interval '1 hour', false) then raise exception 'STOP: try the off switch first'; end if;
  if exists (select 1 from private.live_sessions) or exists (select 1 from private.live_positions) then raise exception 'STOP: something from before is still there. Switch it off once more first'; end if;
  update private.live_settings set enabled = true, on_until = now() + interval '3 hours';
  update private.live_pilot set tested_on = private.live_today() where people = 2;
  return 'on for ' || n || ' named people';
end $$;
-- off: everybody stops being visible, and who shared with whom, and when, goes too
create or replace function private.live_off() returns text language plpgsql security definer set search_path = '' as $$
begin
  perform private.live_clear();
  update private.live_pilot set off_at = now();
  return 'off';
end $$;
-- counts only: never who, never where
create or replace function private.live_status() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('on', private.live_is_on(), 'minutes left', (select greatest(0, ceil(extract(epoch from on_until - now()) / 60)) from private.live_settings where enabled), 'people', (select count(*) from private.live_allowed), 'room', (select people from private.live_pilot),
    'running', (select count(*) from private.live_sessions where ended_at is null and ends_at > now()), 'kept', (select count(*) from private.live_sessions) + (select count(*) from private.live_members) + (select count(*) from private.live_adults), 'positions', (select count(*) from private.live_positions),
    'over but not yet deleted', (select count(*) from private.live_positions p join private.live_sessions s on s.id = p.session_id where s.ends_at <= now()), 'reports', (select count(*) from private.live_reports)) $$;
do $$ declare f text; begin
  for f in select unnest(array['only_allowed()', 'not_allowed()', 'two_hours()', 'no_web()', 'no_trail()', 'list_size()', 'out(uuid)', 'today()', 'look(text)', 'signins()', 'allow(text, boolean, uuid)', 'disallow(text)', 'people(int, date)', 'on()', 'off()', 'status()']) loop
    execute 'revoke execute on function private.live_' || f || ' from public, anon, authenticated'; end loop;
end $$;
drop trigger if exists live_list_size on private.live_allowed;
create trigger live_list_size before insert on private.live_allowed for each row execute function private.live_list_size();
drop trigger if exists live_only_allowed on private.live_adults;
create trigger live_only_allowed before insert or update on private.live_adults for each row execute function private.live_only_allowed();
drop trigger if exists live_not_allowed on private.live_allowed;
create trigger live_not_allowed after delete on private.live_allowed for each row execute function private.live_not_allowed();
drop trigger if exists live_two_hours on private.live_sessions;
create trigger live_two_hours before insert or update of ends_at, max_ends_at on private.live_sessions for each row execute function private.live_two_hours();
drop trigger if exists live_no_web on private.live_web;
create trigger live_no_web before insert or update on private.live_web for each row execute function private.live_no_web();
drop trigger if exists live_no_trail on private.live_positions;
create trigger live_no_trail before insert or update on private.live_positions for each row execute function private.live_no_trail();
delete from private.live_adults where user_id not in (select user_id from private.live_allowed);
commit;
