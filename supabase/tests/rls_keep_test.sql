-- Privacy and limits of migrations/20270102_kept_online.sql: two people, one of them family, and somebody not signed in.
\set ON_ERROR_STOP on
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000e0a1', 'e-a@example.com'), ('00000000-0000-0000-0000-00000000e0b1', 'e-b@example.com');
create or replace function pg_temp.me(u text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', u, false); end $$;
create or replace function pg_temp.ok(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.no(q text, what text) returns void language plpgsql as $$
begin begin execute q; exception when others then raise notice 'ok: % (%)', what, sqlerrm; return; end; raise exception 'FAILED: %', what; end $$;

-- closed, as it arrives
select pg_temp.me('00000000-0000-0000-0000-00000000e0a1'); set role authenticated;
select pg_temp.ok((kept_state() ->> 'open') = 'false', 'it arrives closed');
select pg_temp.no($$insert into kept_things (user_id, kind, id, data) values (auth.uid(), 'pin', 'p0', '{}')$$, 'closed: nothing goes in');
select pg_temp.no($$insert into storage.objects (bucket_id, name) values ('kept', auth.uid() || '/a.jpg')$$, 'closed: no photo either');
reset role; update private.kept_settings set open = true;
insert into public.profiles (id, display_name) values ('00000000-0000-0000-0000-00000000e0a1', 'One'), ('00000000-0000-0000-0000-00000000e0b1', 'Two') on conflict do nothing;

set role authenticated;
create temp table fam as select * from create_family('Made-up family');
insert into journeys (id, user_id, started_at) values ('00000000-0000-0000-0000-0000000000e1', auth.uid(), now());
insert into kept_things (user_id, kind, id, data, rev, size) values (auth.uid(), 'trip', '00000000-0000-0000-0000-0000000000e1', '{"note":"mine"}', 99, 1), (auth.uid(), 'pin', 'p1', '{"note":"pin"}', 1, 0);
select pg_temp.ok((select rev = 1 and size > 10 from kept_things where kind = 'trip'), 'the server counts, whatever the phone says');
insert into storage.objects (bucket_id, name, metadata) values ('kept', auth.uid() || '/a.jpg', '{"size":5}');
select pg_temp.ok((select count(*) from kept_things) = 2, 'their own are there');
select pg_temp.no($$insert into storage.objects (bucket_id, name) values ('kept', '00000000-0000-0000-0000-00000000e0b1/x.jpg')$$, 'no photo into somebody else''s folder');
select pg_temp.no($$insert into kept_things (user_id, kind, id, data) values ('00000000-0000-0000-0000-00000000e0b1', 'pin', 'x', '{}')$$, 'nothing among somebody else''s');
select pg_temp.no($$update kept_things set user_id = '00000000-0000-0000-0000-00000000e0b1'$$, 'nor handed to them');
select pg_temp.no($$select * from private.kept_settings$$, 'the limits can''t be read');
select pg_temp.no($$update private.kept_people set bytes = 0$$, 'nor what was counted changed');

-- the other one, in the same family
create temp table code as select invite_code from families limit 1; grant select on code to authenticated;
select pg_temp.me('00000000-0000-0000-0000-00000000e0b1');
select join_family((select invite_code from code));
select pg_temp.ok((select count(*) from kept_things) = 0, 'family sees none of it');
select pg_temp.ok((select count(*) from storage.objects where bucket_id = 'kept') = 0, 'nor a photo');
update kept_things set data = null; delete from kept_things; delete from storage.objects where bucket_id = 'kept';
select pg_temp.ok((kept_state() ->> 'photos')::int = 0, 'nor how many there are');
reset role;
select pg_temp.ok((select count(*) from public.kept_things where data is not null) = 2 and (select count(*) from storage.objects where bucket_id = 'kept') = 1, 'nor can they change or delete anything');

-- not signed in
select pg_temp.me(''); set role anon;
select pg_temp.no('select * from kept_things', 'a stranger can''t ask');
select pg_temp.no('select kept_state()', 'nor how it is');
select pg_temp.no($$select 1 / (select count(*) from storage.objects where bucket_id = 'kept')$$, 'nor see a photo');
reset role;

-- a drive deleted by any version: its note goes, and only that
select pg_temp.me('00000000-0000-0000-0000-00000000e0a1'); set role authenticated;
delete from journeys where id = '00000000-0000-0000-0000-0000000000e1';
select pg_temp.ok((select data is null and rev = 2 and size = 0 from kept_things where kind = 'trip') and (select data is not null from kept_things where kind = 'pin'), 'a deleted drive takes its note with it');

-- limits
reset role; update private.kept_settings set things_each = 3, photos_each = 2; set role authenticated;
insert into kept_things (user_id, kind, id, data) values (auth.uid(), 'pin', 'p2', '{}');
select pg_temp.no($$insert into kept_things (user_id, kind, id, data) values (auth.uid(), 'pin', 'p3', '{}')$$, 'one person can''t fill it with things');
insert into storage.objects (bucket_id, name) values ('kept', auth.uid() || '/b.jpg');
select pg_temp.no($$insert into storage.objects (bucket_id, name) values ('kept', auth.uid() || '/c.jpg')$$, 'nor with photos');
reset role; update private.kept_settings set photos_each = 200, photo_bytes_all = 900; insert into storage.objects (bucket_id, name, metadata) values ('photos', 'x/y/z.jpg', '{"size":1000}'); set role authenticated;
select pg_temp.no($$insert into storage.objects (bucket_id, name) values ('kept', auth.uid() || '/c.jpg')$$, 'nor everybody, with the photos of places');
reset role; update private.kept_settings set photo_bytes_all = 800000000; delete from storage.objects where name = 'x/y/z.jpg';
update private.kept_settings set things_each = 1000, bytes_each = 200; set role authenticated;
select pg_temp.no($$update kept_things set data = jsonb_build_object('note', repeat('x', 500)) where id = 'p1'$$, 'nor with long texts');
update kept_things set data = '{}' where id = 'p1';
reset role; update private.kept_settings set bytes_each = 10000000, bytes_all = 300; set role authenticated;
select pg_temp.no($$update kept_things set data = jsonb_build_object('note', repeat('x', 500)) where id = 'p1'$$, 'nor everybody together');
reset role; update private.kept_settings set bytes_all = 120000000; set role authenticated;
select pg_temp.no($$update kept_things set data = jsonb_build_object('note', repeat('x', 700000)) where id = 'p1'$$, 'one thing can''t be huge');
reset role;
select pg_temp.ok((select p.things = (select count(*) from public.kept_things k where k.user_id = p.user_id) and p.bytes = (select sum(size) from public.kept_things k where k.user_id = p.user_id) from private.kept_people p), 'the count is right after all that');

-- closed again: nothing new, what is there can be read and deleted
update private.kept_settings set open = false; set role authenticated;
select pg_temp.no($$update kept_things set data = '{"note":"new"}' where id = 'p1'$$, 'closed: nothing changes');
update kept_things set data = null where id = 'p1';
select pg_temp.ok((select count(*) from kept_things) = 3 and (select data is null from kept_things where id = 'p1'), 'closed: still read, and still deleted');

-- the account deleted, by a version that knows nothing of this
insert into journeys (id, user_id, started_at) values ('00000000-0000-0000-0000-0000000000e2', auth.uid(), now());
select delete_my_account();
reset role;
select pg_temp.ok((select count(*) from public.kept_things) = 0 and (select count(*) from private.kept_people) = 0 and (select count(*) from storage.objects where bucket_id = 'kept') = 0, 'an account deleted takes all of it along');
update private.kept_settings set photos_each = 200, things_each = 30000;
do $$ begin raise notice 'KEPT ONLINE TESTS PASSED'; end $$;
