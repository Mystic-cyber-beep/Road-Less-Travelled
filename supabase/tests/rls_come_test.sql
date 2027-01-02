-- Come and get me (20261230): the spot says how exact it is; one photo, for two people, gone when sharing stops. Made-up people.
\set QUIET on
set client_min_messages = notice;
insert into auth.users (id, email) values ('a0000000-0000-4000-8000-000000000001', 'live-a@example.com'), ('a0000000-0000-4000-8000-000000000002', 'live-b@example.com'),
  ('a0000000-0000-4000-8000-000000000003', 'live-c@example.com'), ('a0000000-0000-4000-8000-000000000004', 'live-d@example.com') on conflict do nothing;
create or replace function pg_temp.act(n int) returns void language plpgsql as $$ begin perform set_config('request.headers', json_build_object('x-rlt-device', repeat('phone-' || n || '-', 5))::text, false); perform set_config('request.jwt.claim.sub', case when n = 0 then '' else 'a0000000-0000-4000-8000-00000000000' || n end, false); end $$;
create or replace function pg_temp.fails(q text, want text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return sqlerrm like want || '%'; end $$;
create or replace function pg_temp.ok(b boolean, what text) returns void language plpgsql as $$ begin if b then raise notice 'ok: %', what; else raise exception 'FAILED: %', what; end if; end $$;
create temp table v (k text primary key, x text); grant all on v to authenticated, anon;
create or replace function pg_temp.g(n text) returns text language sql as $$ select x from v where k = n $$;
create or replace function pg_temp.me(n int) returns text language sql as $$ select '{"name":"' || (array['Ana','Ben','Cy','Dee'])[n] || '","color":"#3A86FF","marker":"car"}' $$;

update private.live_settings set enabled = true; set role authenticated;
do $$ begin for n in 1..4 loop perform pg_temp.act(n); perform public.live_adult(); end loop; end $$;
select pg_temp.act(1);
insert into v select 's6', r->>'id' from public.live_create(('{"kind":"meet","title":"Come and get me","minutes":60,"pickup":"host_rides","sharing":true,' || substr(pg_temp.me(1), 2))::jsonb) r;
insert into v select 'c6', public.live_invite(pg_temp.g('s6')::uuid);
select public.live_place(pg_temp.g('s6')::uuid, 'access', '{"lat":-34.92866,"lon":138.59986,"note":"by the fountain","acc":8.4,"age":12,"low":true,"other":"x"}');
create or replace function pg_temp.a6() returns jsonb language sql as $$ select m->'access' from jsonb_array_elements(public.live_read()->'sessions') s, jsonb_array_elements(s->'members') m where s->>'id' = pg_temp.g('s6') and (m->>'host')::boolean $$;
select pg_temp.ok((pg_temp.a6()->>'acc')::int = 8 and (pg_temp.a6()->>'age')::int = 12 and (pg_temp.a6()->>'low')::boolean and not pg_temp.a6() ? 'other', 'a spot says how exact and how old it is, and nothing else gets in');
select public.live_spot_photo(pg_temp.g('s6')::uuid, '/9j/' || repeat('A', 200));
select pg_temp.ok(pg_temp.fails($q$select public.live_spot_photo(pg_temp.g('s6')::uuid, repeat('<b>x</b>', 40))$q$, '%check%') and pg_temp.fails($q$select public.live_spot_photo(pg_temp.g('s6')::uuid, '/9j/' || repeat('A', 200001))$q$, '%check%'), 'only a small JPEG is taken');
select pg_temp.ok(pg_temp.fails('select * from private.live_spot_photos', 'permission denied'), 'no direct access to photos');
select pg_temp.act(4); select pg_temp.ok(pg_temp.fails($q$select public.live_spot_photo_read(pg_temp.g('s6')::uuid)$q$, 'live_ended'), 'an outsider cannot open the photo');
select pg_temp.act(2); select public.live_join(pg_temp.g('c6'), pg_temp.me(2)::jsonb);
select pg_temp.ok(public.live_spot_photo_read(pg_temp.g('s6')::uuid) like '/9j/%', 'the person coming can');
select pg_temp.ok(pg_temp.fails($q$select public.live_spot_photo(pg_temp.g('s6')::uuid, '/9j/' || repeat('A', 200))$q$, 'live_not_yours'), 'and cannot add one without sharing');
select pg_temp.act(1); select public.live_sharing(pg_temp.g('s6')::uuid, false);
reset role; select pg_temp.ok((select count(*) from private.live_spot_photos) = 0, 'switching sharing off deletes the photo'); set role authenticated;
select public.live_sharing(pg_temp.g('s6')::uuid, true); select public.live_spot_photo(pg_temp.g('s6')::uuid, '/9j/' || repeat('A', 200));
select pg_temp.act(2); select public.live_done(pg_temp.g('s6')::uuid);
reset role; select pg_temp.ok((select count(*) from private.live_spot_photos) = 0, 'and so does being picked up'); set role authenticated;
reset role;
delete from auth.users where id::text like 'a0000000-0000-4000-8000%';
update private.live_settings set enabled = false;
do $$ begin raise notice 'PASSED: come and get me'; end $$;
