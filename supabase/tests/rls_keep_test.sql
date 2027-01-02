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

-- work roads: gone with the last drive that has them, whoever deletes it; another drive's stay
insert into journeys (id, user_id, started_at, pieces) values ('00000000-0000-0000-0000-0000000000e3', auth.uid(), now(), 'w1,w2'), ('00000000-0000-0000-0000-0000000000e4', auth.uid(), now(), 'w1');
insert into kept_things (user_id, kind, id, data) values (auth.uid(), 'road', '1:1', '{"w1":"x","w2":"y"}'), (auth.uid(), 'road', '2:2', '{"w2":"y"}');
delete from journeys where id = '00000000-0000-0000-0000-0000000000e3';
select pg_temp.ok((select jsonb_agg(data) = '[{"w1":"x"}]' from kept_things where kind = 'road'), 'a work drive deleted takes its roads, and leaves another''s');
-- only over what was read
insert into kept_things (user_id, kind, id, data, rev) values (auth.uid(), 'road', '1:1', '{"w1":"old"}', 1) on conflict (user_id, kind, id) do update set data = excluded.data, rev = excluded.rev;
select pg_temp.ok((select data ->> 'w1' = 'x' from kept_things where kind = 'road'), 'another phone wrote since: not written over');
insert into kept_things (user_id, kind, id, data, rev) values (auth.uid(), 'road', '1:1', '{"w1":"new"}', 2) on conflict (user_id, kind, id) do update set data = excluded.data, rev = excluded.rev;
select pg_temp.ok((select data ->> 'w1' = 'new' and rev = 3 from kept_things where kind = 'road'), 'as it was read: written');
delete from journeys where id = '00000000-0000-0000-0000-0000000000e4';
select pg_temp.ok((select count(*) = 0 from kept_things where kind = 'road'), 'with the last one nothing of them is left');
select pg_temp.no($$insert into kept_things (user_id, kind, id) values (auth.uid(), 'pin', 'none')$$, 'nothing goes in as deleted');
select pg_temp.ok(kept_state() ->> 'trimmed' is not null, 'and a phone can tell that it was');
select pg_temp.no($$insert into kept_things (user_id, kind, id, data) values (auth.uid(), 'trip', '00000000-0000-0000-0000-0000000000e4', '{"note":"late"}')$$, 'nothing is written on a drive that was deleted');
-- photos nothing shows, and shown ones that aren't there
reset role; insert into storage.objects (bucket_id, name, created_at) select 'kept', '00000000-0000-0000-0000-00000000e0a1/' || f, now() - interval '2 days' from unnest('{shown.jpg,stray.jpg}'::text[]) f; set role authenticated;
insert into kept_things (user_id, kind, id, data) values (auth.uid(), 'cover', 'p1', '{"f":"shown.jpg"}');
select pg_temp.ok(kept_photos('{}') -> 'unshown' = '["stray.jpg"]' and kept_photos('{a.jpg}') -> 'unshown' @> '["a.jpg"]' and not kept_photos('{shown.jpg}') -> 'unshown' @> '["shown.jpg"]', 'a photo nothing shows is named, one of today isn''t');
insert into kept_things (user_id, kind, id, data) values (auth.uid(), 'cover', 'p2', '{"f":"never.jpg"}'); select pg_temp.ok(kept_photos('{}') -> 'shown' = '{"never.jpg": false, "shown.jpg": false}', 'one that is shown and isn''t there is asked for'); delete from kept_things where kind = 'cover' and id = 'p2';
select pg_temp.me('00000000-0000-0000-0000-00000000e0b1'); select pg_temp.ok(kept_roads() = '{"missing": [], "hidden": []}' and kept_ordinary(array['w1', 'w2', 'o1'], '{}') = '[]', 'which roads is only for its owner'); select pg_temp.ok(kept_photos('{a.jpg}') = '{"unshown": [], "shown": {}}', 'and only to its owner'); select pg_temp.me('00000000-0000-0000-0000-00000000e0a1');
delete from storage.objects where name like '%/stray.jpg' or name like '%/shown.jpg'; delete from kept_things where kind = 'cover';

-- limits
reset role; update private.kept_settings set things_each = 2, roads_each = 1, photos_each = 2; set role authenticated;
insert into kept_things (user_id, kind, id, data) values (auth.uid(), 'pin', 'p2', '{}');
select pg_temp.no($$insert into kept_things (user_id, kind, id, data) values (auth.uid(), 'pin', 'p3', '{}')$$, 'one person can''t fill it with things');
insert into kept_things (user_id, kind, id, data) values (auth.uid(), 'road', '1:1', '{"w":"x"}');
select pg_temp.no($$insert into kept_things (user_id, kind, id, data) values (auth.uid(), 'road', '1:2', '{"w":"x"}')$$, 'roads have a limit of their own');
update kept_things set data = '{"note":"longer"}' where id = 'p2'; update kept_things set data = null where id = 'p2';
insert into kept_things (user_id, kind, id, data) values (auth.uid(), 'pin', 'p4', '{}');
select pg_temp.no($$update kept_things set data = '{}' where id = 'p2'$$, 'back again counts');
select pg_temp.ok((select count(*) from kept_things where data is not null) = 3, 'full: what is there can still be changed, and what is deleted makes room');
delete from kept_things where kind = 'road' or id in ('p2', 'p4'); insert into kept_things (user_id, kind, id, data) values (auth.uid(), 'pin', 'p2', '{}');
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
select pg_temp.ok((select p.things = (select count(*) from public.kept_things k where k.user_id = p.user_id and data is not null) and p.gone = (select count(*) from public.kept_things k where k.user_id = p.user_id and data is null) and p.bytes = (select sum(size) from public.kept_things k where k.user_id = p.user_id) from private.kept_people p), 'the count is right after all that');

-- closed again: nothing new, what is there can be read and deleted
update private.kept_settings set open = false; set role authenticated;
select pg_temp.no($$update kept_things set data = '{"note":"new"}' where id = 'p1'$$, 'closed: nothing changes');
update kept_things set data = null where id = 'p1';
-- the phone that deletes drives says which were for work; an older version says nothing, and then it isn't known. Nobody does it for somebody else
insert into journeys (id, user_id, started_at) select ('00000000-0000-0000-0000-0000000000f' || n)::uuid, auth.uid(), now() from generate_series(1, 4) n;
reset role; update private.kept_settings set open = true; insert into public.kept_things (user_id, kind, id, data) select user_id, 'trip', id::text, '{"activity":"drive"}' from public.journeys where id::text like '%0000000000f_'; update private.kept_settings set open = false;
select pg_temp.me('00000000-0000-0000-0000-00000000e0b1'); set role authenticated;
select kept_forget(array['00000000-0000-0000-0000-0000000000f1'], array['00000000-0000-0000-0000-0000000000f1'], null);
select pg_temp.me('00000000-0000-0000-0000-00000000e0a1');
select pg_temp.ok((select count(*) from journeys where id::text like '%0000000000f_') = 4, 'somebody else can''t delete them');
select kept_forget(array['00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000f2'], array['00000000-0000-0000-0000-0000000000f1'], null);
delete from journeys where id = '00000000-0000-0000-0000-0000000000f3'; select kept_forget(array['00000000-0000-0000-0000-0000000000f4'], '{}', now() - interval '1 year');
select pg_temp.ok((select string_agg(right(id, 1) || held, ' ' order by id) from kept_things where id like '%0000000000f_' and data is null) = '1true 2false 3true', 'what was for work, or not said, is held, and only what was last written by then goes');
select kept_forget('{}', array['00000000-0000-0000-0000-0000000000f2'], null);
select pg_temp.ok((select held from kept_things where id = '00000000-0000-0000-0000-0000000000f2'), 'said of one that was deleted before');
-- deleted once more, with nothing written on it since: it counts each time, also when an older version does it, and that one is held
create temp table before_ as select id, rev from kept_things where id like '%0000000000f_' and data is null;
insert into journeys (id, user_id, started_at) select id::uuid, auth.uid(), now() from before_;
select kept_forget(array['00000000-0000-0000-0000-0000000000f1'], array['00000000-0000-0000-0000-0000000000f1'], null); delete from journeys where id in (select id::uuid from before_);
select pg_temp.ok((select bool_and(k.rev > b.rev and k.held) and count(*) = 3 from kept_things k join before_ b using (id)), 'each deletion counts for itself');
drop table before_;
delete from journeys where id = '00000000-0000-0000-0000-0000000000f4'; reset role; delete from public.kept_things where id like '%0000000000f_'; set role authenticated;
-- a drive nothing was written on, deleted: remembered by its number alone, also now (it may come back from another phone)
insert into journeys (id, user_id, started_at) values ('00000000-0000-0000-0000-0000000000e9', auth.uid(), now()); delete from journeys where id = '00000000-0000-0000-0000-0000000000e9';
select pg_temp.ok((select data is null and size = 0 from kept_things where kind = 'trip' and id = '00000000-0000-0000-0000-0000000000e9'), 'a deleted drive is remembered, and nothing of it');
select pg_temp.ok((select count(*) from kept_things where data is not null or id = 'p1') = 2 and (select data is null from kept_things where id = 'p1'), 'closed: still read, and still deleted');

-- the account deleted, by a version that knows nothing of this
insert into journeys (id, user_id, started_at) values ('00000000-0000-0000-0000-0000000000e2', auth.uid(), now());
select delete_my_account();
reset role;
select pg_temp.ok((select count(*) from public.kept_things) = 0 and (select count(*) from private.kept_people) = 0 and (select count(*) from storage.objects where bucket_id = 'kept') = 0, 'an account deleted takes all of it along');
update private.kept_settings set photos_each = 200, things_each = 20000, roads_each = 5000;
do $$ begin raise notice 'KEPT ONLINE TESTS PASSED'; end $$;
