-- Only for a trial beside the family's data: named people only, two hours at most, no web links, no trail kept. Run after the migration and
-- before anything is switched on. It does not switch sharing on and lets nobody in: the list starts empty, with room for two.
begin;
create table if not exists private.live_allowed (user_id uuid primary key references auth.users(id) on delete cascade,
  adult boolean not null check (adult), at timestamptz not null default now()); -- "adult": Kara knows this person is 18 or over
-- how many may be on the list: two, until Kara says yes to more (the day of that yes is kept), and never over fifteen
create table if not exists private.live_pilot (id boolean primary key default true check (id), people int not null default 2 check (people between 2 and 15), yes_on date, check (people = 2 or yes_on is not null));
insert into private.live_pilot (id) values (true) on conflict do nothing;
alter table private.live_allowed enable row level security; alter table private.live_pilot enable row level security;
revoke all on private.live_allowed, private.live_pilot from public, anon, authenticated;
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
  for s in select id from private.live_sessions where host = p_user and ended_at is null order by id for update loop perform private.live_end_session(s); end loop;
  update private.live_members set status = 'left', status_at = now(), sharing = false, until = null, access = null where user_id = p_user and status not in ('left', 'removed');
  delete from private.live_positions where user_id = p_user;
end $$;
-- ticking "I'm an adult" is not enough here: everything else needs a row in live_adults, so this is the one gate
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
-- One named adult, by the address they sign in with. It must be one account, already confirmed.
create or replace function private.live_allow(p_email text, p_adult boolean) returns text language plpgsql security definer set search_path = '' as $$
declare u uuid; n int;
begin
  if p_adult is not true then raise exception 'STOP: only for somebody known to be 18 or over'; end if;
  select count(*) into n from auth.users x where lower(x.email) = lower(trim(p_email));
  if n <> 1 then raise exception 'STOP: % accounts have that address', n; end if;
  select x.id into u from auth.users x where lower(x.email) = lower(trim(p_email)) and (not to_jsonb(x) ? 'email_confirmed_at' or to_jsonb(x)->>'email_confirmed_at' is not null);
  if u is null then raise exception 'STOP: that account has not confirmed its address'; end if;
  insert into private.live_allowed (user_id, adult) values (u, true) on conflict do nothing;
  return (select count(*) from private.live_allowed) || ' of ' || (select people from private.live_pilot);
end $$;
create or replace function private.live_disallow(p_email text) returns text language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  delete from private.live_allowed a using auth.users x where x.id = a.user_id and lower(x.email) = lower(trim(p_email)); get diagnostics n = row_count;
  if n <> 1 then raise exception 'STOP: nobody on the list has that address'; end if;
  return (select count(*) from private.live_allowed) || ' of ' || (select people from private.live_pilot);
end $$;
-- more people than two: only with the day Kara said yes to it, and only while it is off
create or replace function private.live_people(p_most int, p_yes_on date) returns text language plpgsql security definer set search_path = '' as $$
begin
  if (select enabled from private.live_settings) then raise exception 'STOP: switch it off first'; end if;
  if p_most is null or p_most not between 2 and 15 then raise exception 'STOP: between 2 and 15 people'; end if;
  if p_most > 2 and (p_yes_on is null or p_yes_on > current_date + 1 or p_yes_on < current_date - 30) then raise exception 'STOP: more than two needs its own yes from Kara, and the day it was said'; end if;
  if (select count(*) from private.live_allowed) > p_most then raise exception 'STOP: more people than that are on the list'; end if;
  update private.live_pilot set people = p_most, yes_on = case when p_most > 2 then p_yes_on end;
  return 'room for ' || p_most;
end $$;
create or replace function private.live_on() returns text language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  select count(*) into n from private.live_allowed;
  if n < 2 then raise exception 'STOP: fewer than two people are on the list'; end if;
  if n > (select people from private.live_pilot) then raise exception 'STOP: too many people are on the list'; end if;
  if (select count(*) from pg_catalog.pg_trigger where tgenabled = 'O' and tgname in ('live_list_size', 'live_only_allowed', 'live_not_allowed', 'live_two_hours', 'live_no_web', 'live_no_trail')) <> 6 then raise exception 'STOP: one of the trial''s rules is missing'; end if;
  if exists (select 1 from private.live_sessions where ended_at is null and ends_at > now()) or exists (select 1 from private.live_positions) then raise exception 'STOP: something from before is still there. Switch it off once more first'; end if;
  update private.live_settings set enabled = true;
  return 'on for ' || n || ' named people';
end $$;
-- off: everybody stops being visible at once, and switching it on again brings nothing back
create or replace function private.live_off() returns text language plpgsql security definer set search_path = '' as $$
begin
  update private.live_settings set enabled = false;
  update private.live_sessions set ended_at = coalesce(ended_at, now()), meeting = null, suggestion = null, suggested_by = null where ended_at is null or meeting is not null or suggestion is not null;
  update private.live_members set sharing = false, until = null, access = null where sharing or until is not null or access is not null;
  delete from private.live_positions;
  delete from private.live_invites; delete from private.live_web;
  return 'off';
end $$;
-- counts only: never who, never where
create or replace function private.live_status() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('on', (select enabled from private.live_settings), 'people', (select count(*) from private.live_allowed), 'room', (select people from private.live_pilot),
    'running', (select count(*) from private.live_sessions where ended_at is null and ends_at > now()), 'positions', (select count(*) from private.live_positions),
    'over but not yet deleted', (select count(*) from private.live_positions p join private.live_sessions s on s.id = p.session_id where s.ends_at <= now()), 'reports', (select count(*) from private.live_reports)) $$;
do $$ declare f text; begin
  for f in select unnest(array['only_allowed()', 'not_allowed()', 'two_hours()', 'no_web()', 'no_trail()', 'list_size()', 'out(uuid)', 'allow(text, boolean)', 'disallow(text)', 'people(int, date)', 'on()', 'off()', 'status()']) loop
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
