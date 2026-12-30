-- Only for a trial beside the family's data: named people only, two hours at most, no web links, no trail kept. Run after the migration and
-- before anything is switched on. It does not switch sharing on and lets nobody in: the list starts empty.
begin;
create table if not exists private.live_allowed (user_id uuid primary key references auth.users(id) on delete cascade);
alter table private.live_allowed enable row level security;
revoke all on private.live_allowed from public, anon, authenticated;
-- ticking "I'm an adult" is not enough here: everything else needs a row in live_adults, so this is the one gate
create or replace function private.live_only_allowed() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.live_allowed a where a.user_id = new.user_id) then raise exception 'live_adults_only'; end if;
  return new;
end $$;
create or replace function private.live_not_allowed() returns trigger language plpgsql security definer set search_path = '' as $$
begin delete from private.live_adults where user_id = old.user_id; return old; end $$;
create or replace function private.live_two_hours() returns trigger language plpgsql set search_path = '' as $$
begin
  new.max_ends_at := least(new.max_ends_at, new.created_at + interval '2 hours');
  new.ends_at := least(new.ends_at, new.max_ends_at);
  return new;
end $$;
-- the app may offer a web link or a trail; in the trial the server refuses the one and never stores the other
create or replace function private.live_no_web() returns trigger language plpgsql set search_path = '' as $$ begin raise exception 'live_off'; end $$;
create or replace function private.live_no_trail() returns trigger language plpgsql set search_path = '' as $$ begin new.trail := null; return new; end $$;
revoke execute on function private.live_only_allowed(), private.live_not_allowed(), private.live_two_hours(), private.live_no_web(), private.live_no_trail() from public, anon, authenticated;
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
