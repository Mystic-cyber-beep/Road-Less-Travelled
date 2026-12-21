-- Privacy tests for schema.sql. Run after stubs.sql + schema.sql. Any failure raises.
\set ON_ERROR_STOP on
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'kara@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'savannah@example.com'),
  ('00000000-0000-0000-0000-00000000000c', 'dakota@example.com'),
  ('00000000-0000-0000-0000-00000000000d', 'stranger@example.com');

create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); end $$;
create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin if not ok then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;

set role authenticated;

-- each person creates their profile and records a road piece
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into profiles (id, display_name, color) values (auth.uid(), 'Kara', '#FF5A5F');
insert into explored_pieces (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at) values (auth.uid(), '1-2-0', 9, 0, 138.6, -34.9, 138.601, -34.9, 50, now(), now());
insert into journeys (id, user_id, started_at) values (gen_random_uuid(), auth.uid(), now());
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into profiles (id, display_name, color) values (auth.uid(), 'Savannah', '#3A86FF');
insert into explored_pieces (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at) values (auth.uid(), '1-2-0', 9, 0, 138.6, -34.9, 138.601, -34.9, 50, now(), now());
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
insert into profiles (id, display_name, color, share_history) values (auth.uid(), 'Dakota', '#8338EC', false);
insert into explored_pieces (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at) values (auth.uid(), '3-4-0', 9, 1, 138.6, -34.9, 138.601, -34.9, 50, now(), now());
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
insert into profiles (id, display_name) values (auth.uid(), 'Stranger');
insert into explored_pieces (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at) values (auth.uid(), '5-6-0', 9, 1, 138.6, -34.9, 138.601, -34.9, 50, now(), now());

-- before any family exists, nobody sees anyone else
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select count(*) from explored_pieces) = 1, 'no family: Kara sees only her own roads');
select pg_temp.check((select count(*) from profiles) = 1, 'no family: Kara sees only her own profile');

-- cannot write someone else's data
do $$ begin
  insert into explored_pieces (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at)
  values ('00000000-0000-0000-0000-00000000000b', 'x', 1, 0, 0, 0, 0, 0, 1, now(), now());
  raise exception 'FAILED: wrote another user''s roads';
exception when insufficient_privilege or check_violation then raise notice 'ok: cannot write another user''s roads';
  when others then if sqlerrm like 'new row violates%' then raise notice 'ok: cannot write another user''s roads'; else raise; end if;
end $$;

-- Kara creates the family; can't insert membership directly for others
create temp table fam as select * from create_family('Our family');
select pg_temp.check((select count(*) from family_members) = 1, 'Kara is owner member');
do $$ begin
  insert into family_members (family_id, user_id) select id, '00000000-0000-0000-0000-00000000000d' from fam;
  raise exception 'FAILED: inserted a member directly';
exception when others then if sqlerrm like 'FAILED%' then raise; end if; raise notice 'ok: members can only join via invite code (%)', sqlerrm;
end $$;

-- wrong invite code is rejected
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin perform join_family('WRONG123'); raise exception 'FAILED: joined with a bad code';
exception when others then if sqlerrm like 'FAILED%' then raise; end if; raise notice 'ok: bad invite code rejected'; end $$;

-- Savannah and Dakota join with the real code (stranger does not)
select join_family((select invite_code from fam));
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select join_family((select invite_code from fam));

-- Kara sees Savannah's roads (sharing) but not Dakota's (not sharing) or the stranger's
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select count(*) from explored_pieces where user_id = '00000000-0000-0000-0000-00000000000b') = 1, 'Kara sees Savannah''s shared roads');
select pg_temp.check((select count(*) from explored_pieces where user_id = '00000000-0000-0000-0000-00000000000c') = 0, 'Kara cannot see Dakota''s roads while Dakota isn''t sharing');
select pg_temp.check((select count(*) from explored_pieces where user_id = '00000000-0000-0000-0000-00000000000d') = 0, 'Kara cannot see a non-member''s roads');
select pg_temp.check((select count(*) from profiles) = 3, 'Kara sees the three family profiles');
select pg_temp.check((select count(*) from journeys) = 1, 'journeys: Kara sees only her own');

-- Savannah cannot see Kara's journeys
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) from journeys) = 0, 'journeys stay private within the family');

-- Dakota turns sharing on -> visible
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
update profiles set share_history = true where id = auth.uid();
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select count(*) from explored_pieces where user_id = '00000000-0000-0000-0000-00000000000c') = 1, 'Dakota''s roads appear once she shares');

-- stranger sees nothing of the family
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
select pg_temp.check((select count(*) from explored_pieces) = 1, 'stranger sees only their own roads');
select pg_temp.check((select count(*) from families) = 0, 'stranger cannot see the family or its invite code');

-- only the owner can remove members / regenerate the code
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin perform regenerate_invite(); raise exception 'FAILED: member regenerated invite';
exception when others then if sqlerrm like 'FAILED%' then raise; end if; raise notice 'ok: only owner regenerates invite'; end $$;

-- photos: own folder only; family can read shared photos
insert into discoveries (id, user_id, title, category, lat, lon, visited_at, shared) values
  ('11111111-1111-1111-1111-111111111111', auth.uid(), 'Beach', 'beach', -35, 138.5, now(), true),
  ('22222222-2222-2222-2222-222222222222', auth.uid(), 'Secret', 'gem', -35, 138.5, now(), false);
insert into storage.objects (bucket_id, name) values
  ('photos', '00000000-0000-0000-0000-00000000000b/11111111-1111-1111-1111-111111111111/p.jpg'),
  ('photos', '00000000-0000-0000-0000-00000000000b/22222222-2222-2222-2222-222222222222/p.jpg');
do $$ begin
  insert into storage.objects (bucket_id, name) values ('photos', '00000000-0000-0000-0000-00000000000a/d1/p.jpg');
  raise exception 'FAILED: uploaded into someone else''s folder';
exception when others then if sqlerrm like 'FAILED%' then raise; end if; raise notice 'ok: photos only uploadable to your own folder'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select count(*) from storage.objects) = 1, 'Kara can view photos of Savannah''s shared discovery only');
select pg_temp.check((select count(*) from discoveries) = 1, 'Kara sees Savannah''s shared discovery but not the private one');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
select pg_temp.check((select count(*) from storage.objects) = 0, 'stranger cannot view family photos');

-- leaving the family hides data again
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
delete from family_members where user_id = auth.uid();
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select count(*) from explored_pieces where user_id = '00000000-0000-0000-0000-00000000000c') = 0, 'after leaving, Dakota''s roads are hidden');

-- account deletion removes everything of that user
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select delete_my_account();
reset role;
select pg_temp.check((select count(*) from explored_pieces where user_id = '00000000-0000-0000-0000-00000000000b') = 0, 'deleted account: roads gone');
select pg_temp.check((select count(*) from profiles where id = '00000000-0000-0000-0000-00000000000b') = 0, 'deleted account: profile gone');
select pg_temp.check((select count(*) from storage.objects where name like '00000000-0000-0000-0000-00000000000b/%') = 0, 'deleted account: photos gone');
select pg_temp.check((select count(*) from family_members where user_id = '00000000-0000-0000-0000-00000000000b') = 0, 'deleted account: family membership gone');
select pg_temp.check((select count(*) from families where created_by::text like '00000000-0000-0000-0000-00000000000%') = 1, 'family remains for the others');
-- no table-level powers beyond what the app uses; signed-out visitors can't call family functions
select pg_temp.check(not exists (
  select 1 from information_schema.role_table_grants
  where table_schema = 'public' and grantee in ('anon', 'authenticated') and privilege_type in ('TRUNCATE', 'REFERENCES', 'TRIGGER')
), 'app users cannot truncate or alter tables');
select pg_temp.check(not has_function_privilege('anon', 'public.create_family(text)', 'execute')
  and not has_function_privilege('anon', 'public.join_family(text)', 'execute')
  and not has_function_privilege('anon', 'public.delete_my_account()', 'execute'), 'signed-out visitors cannot use family or account functions');
select pg_temp.check(not has_schema_privilege('anon', 'private', 'usage')
  and not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.prosecdef), 'elevated-rights functions are not reachable through the app API');
\echo ALL PRIVACY TESTS PASSED
