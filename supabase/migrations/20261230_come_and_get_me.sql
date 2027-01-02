-- Come and get me (30 Dec 2026): how exact a sent spot is, and one small photo of what is around the person.
-- PREPARED ONLY: not applied to the live server. Applying it needs the owner's approval, and live sharing
-- itself still stays off until private.live_settings.enabled is true.
--
-- Additive and safe to run twice; it goes on top of 20261228_live_sharing.sql. No table or row that exists
-- is changed. Three functions are replaced by the same ones with a little added: a pin may carry how far out
-- it may be, how old it was and "battery low"; and the tidy-up also clears photos.
--
-- The photo follows the rules positions already have: only the two people in the session, only while its owner is sharing,
-- gone the moment they stop, leave, are picked up or are blocked. It is never a file with an address: there is no link to it.

create or replace function private.live_pin(p jsonb) returns jsonb language plpgsql stable set search_path = '' as $$
declare la double precision; lo double precision; r jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' then return null; end if;
  la := (p->>'lat')::double precision; lo := (p->>'lon')::double precision;
  if la is null or lo is null or la not between -90 and 90 or lo not between -180 and 180 then raise exception 'live_bad_place'; end if;
  r := jsonb_build_object('lat', round(la::numeric, 6), 'lon', round(lo::numeric, 6), 'name', nullif(left(trim(p->>'name'), 80), ''),
    'note', nullif(left(trim(p->>'note'), 140), ''), 'at', private.live_ms(now()));
  if jsonb_typeof(p->'acc') = 'number' then r := r || jsonb_build_object('acc', greatest(1, least(5000, round((p->>'acc')::numeric)))); end if;
  if jsonb_typeof(p->'age') = 'number' then r := r || jsonb_build_object('age', greatest(0, least(86400, round((p->>'age')::numeric)))); end if;
  if p->'low' = 'true'::jsonb then r := r || '{"low": true}'; end if;
  return r;
end $$;

create table if not exists private.live_spot_photos (
  session_id uuid not null, user_id uuid not null,
  jpeg text not null check (char_length(jpeg) between 100 and 200000 and jpeg ~ '^/9j/[A-Za-z0-9+/]+=*$'), -- a JPEG as text, about 150 KB at most
  at timestamptz not null default now(),
  primary key (session_id, user_id),
  foreign key (session_id, user_id) references private.live_members (session_id, user_id) on delete cascade
);
alter table private.live_spot_photos enable row level security;
revoke all on private.live_spot_photos from public, anon, authenticated;

-- one rule for every way sharing can stop (stopped, left, picked up, ended, removed, blocked): the photo goes with it
create or replace function private.live_photo_goes() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not new.sharing then delete from private.live_spot_photos where session_id = new.session_id and user_id = new.user_id; end if;
  return null;
end $$;
drop trigger if exists live_photo_goes on private.live_members;
create trigger live_photo_goes after update of sharing on private.live_members for each row execute function private.live_photo_goes();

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
  delete from private.live_spot_photos p where (p.session_id, p.user_id) in (
    select q.session_id, q.user_id from private.live_spot_photos q
      join private.live_members m on m.session_id = q.session_id and m.user_id = q.user_id
      join private.live_sessions s on s.id = q.session_id
    where s.ended_at is not null or s.ends_at <= now() or not m.sharing or m.until <= now()
    limit 50 for update of q skip locked);
  delete from private.live_sessions where id in (
    select id from private.live_sessions where coalesce(ended_at, ends_at) < now() - interval '1 day' limit 50 for update skip locked);
end $$;

-- your own photo: one, replaced each time; null takes it away
create or replace function private.live_spot_photo(p_session uuid, p_jpeg text) returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.live_me_now(); o record;
begin
  select * into o from private.live_open(p_session, uid);
  if p_jpeg is null then delete from private.live_spot_photos where session_id = p_session and user_id = uid; return; end if;
  if (o.s).kind <> 'meet' or (o.m).status <> 'in' or not (o.m).sharing or (o.m).until <= now() then raise exception 'live_not_yours'; end if;
  insert into private.live_spot_photos (session_id, user_id, jpeg) values (p_session, uid, p_jpeg)
    on conflict (session_id, user_id) do update set jpeg = excluded.jpeg, at = now();
end $$;

-- the other person's, with the same rules as where they are
create or replace function private.live_spot_photo_read(p_session uuid) returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.live_me_now(); o record;
begin
  select * into o from private.live_open(p_session, uid);
  return (select p.jpeg from private.live_spot_photos p join private.live_members m on m.session_id = p.session_id and m.user_id = p.user_id
    where p.session_id = p_session and p.user_id <> uid and m.sharing and m.until > now() and (o.m).status not in ('asked', 'left', 'removed')
      and not private.live_blocked(uid, m.user_id) and (not (o.s).mutual or ((o.m).sharing and (o.m).until > now())) limit 1);
end $$;

create or replace function public.live_spot_photo(p_session uuid, p_jpeg text) returns void language sql security invoker set search_path = '' as $$ select private.live_spot_photo(p_session, p_jpeg) $$;
create or replace function public.live_spot_photo_read(p_session uuid) returns text language sql security invoker set search_path = '' as $$ select private.live_spot_photo_read(p_session) $$;
revoke execute on function private.live_photo_goes(), private.live_spot_photo(uuid, text), private.live_spot_photo_read(uuid), public.live_spot_photo(uuid, text), public.live_spot_photo_read(uuid) from public, anon, authenticated;
grant execute on function private.live_spot_photo(uuid, text), private.live_spot_photo_read(uuid), public.live_spot_photo(uuid, text), public.live_spot_photo_read(uuid) to authenticated;
