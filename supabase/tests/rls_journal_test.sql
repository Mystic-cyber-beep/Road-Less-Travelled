-- Privacy tests for migrations/20261223_journal_privacy.sql (run after stubs, schema and the migration).
\set ON_ERROR_STOP on
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a@example.com'),
  ('00000000-0000-0000-0000-0000000000b1', 'b@example.com'),
  ('00000000-0000-0000-0000-0000000000c1', 'c@example.com');
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); end $$;
create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin if not ok then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
set role authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
insert into profiles (id, display_name) values (auth.uid(), 'Parent');
insert into explored_pieces (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at, private) values
  (auth.uid(), 'home-road', 1, 0, 138.6, -34.9, 138.601, -34.9, 50, now(), now(), false),
  (auth.uid(), 'client-road', 2, 0, 138.7, -34.9, 138.701, -34.9, 50, now(), now(), true);
insert into journeys (id, user_id, started_at, purpose, note, activity) values
  (gen_random_uuid(), auth.uid(), now(), 'work', 'Client visit, 12 Example St', 'drive');
create temp table fam as select * from create_family('Family');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
insert into profiles (id, display_name) values (auth.uid(), 'Teen');
select join_family((select invite_code from fam));
select pg_temp.check((select count(*) from explored_pieces where user_id = '00000000-0000-0000-0000-0000000000a1') = 1, 'family sees the shared road only');
select pg_temp.check(not exists (select 1 from explored_pieces where piece_id = 'client-road'), 'family cannot see a work-only road');
select pg_temp.check((select count(*) from journeys) = 0, 'family cannot see work journeys, their notes or stops');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
insert into profiles (id, display_name) values (auth.uid(), 'Stranger');
select pg_temp.check((select count(*) from explored_pieces) = 0, 'a stranger sees no roads at all');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check((select count(*) from explored_pieces) = 2, 'the owner still sees (and can restore) private roads');
select pg_temp.check((select purpose from journeys limit 1) = 'work', 'the owner keeps the purpose');
do $$ begin
  update journeys set purpose = 'holiday';
  raise exception 'FAILED: accepted an unknown purpose';
exception when check_violation then raise notice 'ok: unknown purposes are rejected'; end $$;
\echo ALL JOURNAL PRIVACY TESTS PASSED
