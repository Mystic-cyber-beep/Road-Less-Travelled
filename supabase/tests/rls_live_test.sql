-- Live sharing: who can see what, checked as real signed-in roles (made-up people and places).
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
create or replace function pg_temp.at(la numeric, mv boolean default true) returns jsonb language sql as $$ select jsonb_build_object('lat', la, 'lon', 138.6, 'acc', 8, 'heading', 90, 'moving', mv, 'at', floor(extract(epoch from now()) * 1000)) $$;
create or replace function pg_temp.pos(who int) returns jsonb language sql as $$ select m->'pos' from jsonb_array_elements(public.live_read()->'sessions') s, jsonb_array_elements(s->'members') m where m->>'id' = 'a0000000-0000-4000-8000-00000000000' || who limit 1 $$;

select pg_temp.ok(not (select enabled from private.live_settings), 'live sharing is off when first installed');
select pg_temp.act(1); set role authenticated;
select pg_temp.ok(pg_temp.fails('select public.live_adult()', 'live_off') and pg_temp.fails($q$select public.live_create('{"kind":"share"}')$q$, 'live_off'), 'nothing works while it is off');
reset role; update private.live_settings set enabled = true; set role authenticated;
select public.live_adult();

select pg_temp.act(4);
select pg_temp.ok(pg_temp.fails($q$select public.live_read()$q$, 'live_adults_only'), 'only for people who said they are 18 or over');
select public.live_adult(); select pg_temp.act(3); select public.live_adult(); select pg_temp.act(2); select public.live_adult();
do $$ declare t text; begin foreach t in array array['live_allowed','live_sessions','live_members','live_positions','live_invites','live_web','live_blocks','live_reports','live_adults','live_settings'] loop
  perform pg_temp.ok(pg_temp.fails('select * from private.' || t, 'permission denied'), 'no direct access to ' || t); end loop; end $$;
select pg_temp.ok(pg_temp.fails($q$select private.live_end_session(gen_random_uuid())$q$, 'permission denied'), 'internal helpers cannot be called');

-- one-way: share my journey
select pg_temp.act(1);
insert into v select 's1', r->>'id' from public.live_create(('{"kind":"share","minutes":600,"until_finish":true,' || substr(pg_temp.me(1), 2))::jsonb) r;
insert into v select 'c1', public.live_invite(pg_temp.g('s1')::uuid);
select public.live_post(pg_temp.at(-34.9));
select pg_temp.act(2);
select pg_temp.ok(jsonb_array_length(public.live_read()->'sessions') = 0, 'nobody sees a journey they were not invited to');
select pg_temp.ok(public.live_peek(pg_temp.g('c1'))->>'from' = 'Ana' and not (public.live_peek(pg_temp.g('c1')) ? 'lat') and public.live_peek(pg_temp.g('c1'))::text not like '%34.9%', 'an invitation says who from, never where');
select pg_temp.ok(pg_temp.fails($q$select public.live_join('AAAAAAAAAAAAAAAA', pg_temp.me(2)::jsonb)$q$, 'live_link'), 'a made-up link opens nothing');
select public.live_join(pg_temp.g('c1'), pg_temp.me(2)::jsonb);
select pg_temp.ok((pg_temp.pos(1)->>'lat')::numeric = -34.9, 'the invited person sees the latest position');
select pg_temp.ok(pg_temp.fails($q$select public.live_sharing(pg_temp.g('s1')::uuid, true)$q$, 'live_not_yours'), 'watching a journey never shares the watcher');
select pg_temp.act(3);
select pg_temp.ok(pg_temp.fails($q$select public.live_join(pg_temp.g('c1'), pg_temp.me(3)::jsonb)$q$, 'live_link'), 'a used link does not work for the next person (no forwarding)');
select pg_temp.act(1); insert into v select 'c1b', public.live_invite(pg_temp.g('s1')::uuid); insert into v select 'c1c', public.live_invite(pg_temp.g('s1')::uuid);
select pg_temp.act(3);
select pg_temp.ok(pg_temp.fails($q$select public.live_join(pg_temp.g('c1b'), pg_temp.me(3)::jsonb)$q$, 'live_link'), 'a new link cancels the old one');
select public.live_join(pg_temp.g('c1c'), pg_temp.me(3)::jsonb);
select pg_temp.ok(public.live_read()::text not like '%Ben%', 'two people watching a journey do not see each other');
select pg_temp.act(1);
select public.live_admit(pg_temp.g('s1')::uuid, 'a0000000-0000-4000-8000-000000000003', false);
select pg_temp.act(3); select pg_temp.ok(jsonb_array_length(public.live_read()->'sessions') = 0, 'someone removed sees nothing at once');
select pg_temp.act(1); select public.live_post(pg_temp.at(-34.8));
reset role; select pg_temp.ok((select count(*) from private.live_positions where session_id = pg_temp.g('s1')::uuid) = 1, 'only the latest position is kept, no history'); set role authenticated;
-- the same account on another phone: it sees nothing of this one's, sends nothing for it, and can only end it
create or replace function pg_temp.other(n int) returns void language plpgsql as $$ begin perform set_config('request.headers', json_build_object('x-rlt-device', repeat('another-phone-', 3))::text, false); end $$;
select pg_temp.other(1);
select pg_temp.ok(jsonb_array_length(public.live_read()->'sessions') = 0 and public.live_post(pg_temp.at(-33.1)) = '[]'::jsonb, 'another phone with the same account sees nothing of it and sends nothing for it');
select pg_temp.ok(pg_temp.fails($q$select public.live_invite(pg_temp.g('s1')::uuid)$q$, 'live_ended') and pg_temp.fails($q$select public.live_place(pg_temp.g('s1')::uuid, 'access', '{"lat":1,"lon":1}')$q$, 'live_ended') and pg_temp.fails($q$select public.live_sharing(pg_temp.g('s1')::uuid, true)$q$, 'live_ended'), 'and can neither invite, add a place nor switch sharing on');
select public.live_finish(); select public.live_hide();
select pg_temp.act(2); select pg_temp.ok((pg_temp.pos(1)->>'lat')::numeric = -34.8, 'and what it finishes is its own, not this');
select pg_temp.other(2); select pg_temp.ok(pg_temp.fails($q$select public.live_join(pg_temp.g('c1'), pg_temp.me(2)::jsonb)$q$, 'live_link') and jsonb_array_length(public.live_read()->'sessions') = 0, 'nor can it look on with the same invitation');
select set_config('request.headers', '{}', false); select pg_temp.ok(pg_temp.fails('select public.live_read()', 'live_device'), 'an app that doesn''t say which phone it is gets nothing');
-- somewhere private: gone at once, and sharing goes on
select pg_temp.act(1); select public.live_hide();
select pg_temp.act(2); select pg_temp.ok(pg_temp.pos(1) = 'null'::jsonb and public.live_read()::text like '%"sharing": true%', 'in a hidden area the last position goes from everybody''s map');
select pg_temp.act(1); select public.live_post(pg_temp.at(-34.8)); select pg_temp.act(2); select pg_temp.ok((pg_temp.pos(1)->>'lat')::numeric = -34.8, 'and comes back with the next one'); select pg_temp.act(1);
select public.live_finish();
select pg_temp.act(2); select pg_temp.ok(jsonb_array_length(public.live_read()->'sessions') = 0, 'finishing the drive ends the shared journey');
reset role; select pg_temp.ok((select count(*) from private.live_positions) = 0, 'and its position is deleted, not hidden'); set role authenticated;

-- meet up: each decides for themselves
select pg_temp.act(1);
insert into v select 's2', r->>'id' from public.live_create(('{"kind":"meet","minutes":60,"sharing":true,"meeting":{"lat":-34.95,"lon":138.61,"name":"Test Park"},' || substr(pg_temp.me(1), 2))::jsonb) r;
insert into v select 'c2', public.live_invite(pg_temp.g('s2')::uuid); select public.live_post(pg_temp.at(-34.7));
select pg_temp.act(2); select public.live_join(pg_temp.g('c2'), pg_temp.me(2)::jsonb); select public.live_post(pg_temp.at(-34.6));
select pg_temp.ok((pg_temp.pos(1)->>'lat')::numeric = -34.7, 'one-way still works before the other person decides');
select pg_temp.act(1); select pg_temp.ok(pg_temp.pos(2) = 'null'::jsonb, 'joining shares nothing by itself');
select pg_temp.act(2); select public.live_sharing(pg_temp.g('s2')::uuid, true, 30); select public.live_post(pg_temp.at(-34.6));
select pg_temp.act(1); select pg_temp.ok((pg_temp.pos(2)->>'lat')::numeric = -34.6, 'then both see each other');
select pg_temp.ok(pg_temp.fails($q$select public.live_place(pg_temp.g('s1')::uuid, 'meeting', '{"lat":1,"lon":1}')$q$, 'live_ended'), 'an ended session cannot be changed');
select public.live_extend(pg_temp.g('s2')::uuid, 60);
reset role; select pg_temp.ok((select until < now() + interval '31 minutes' from private.live_members where session_id = pg_temp.g('s2')::uuid and user_id::text like '%2'), 'the host staying longer does not extend anyone else');
update private.live_members set until = now() - interval '1 second' where session_id = pg_temp.g('s2')::uuid and user_id::text like '%2'; set role authenticated;
select pg_temp.ok(pg_temp.pos(2) = 'null'::jsonb, 'a position is not returned after its owner''s time is up');
select pg_temp.act(2); select pg_temp.ok(public.live_post(pg_temp.at(-34.5)) = '[]'::jsonb, 'and the phone is told to stop sending');
reset role; select pg_temp.ok((select count(*) from private.live_positions where user_id::text like '%2') = 0, 'and it is deleted'); set role authenticated;
select pg_temp.act(1); select public.live_arrive(pg_temp.g('s2')::uuid);
reset role; select pg_temp.ok((select ends_at > now() + interval '30 minutes' from private.live_sessions where id = pg_temp.g('s2')::uuid), 'the meeting place stays while the other person is still coming, even with their sharing timed out'); set role authenticated;
select pg_temp.act(2); select pg_temp.ok(public.live_read()::text like '%arrived%' and public.live_read()::text not like '%34.7%', 'arrived is shown without the position');
select public.live_arrive(pg_temp.g('s2')::uuid);
reset role; select pg_temp.ok((select ends_at < now() + interval '11 minutes' from private.live_sessions where id = pg_temp.g('s2')::uuid), 'once both have arrived it winds up by itself'); set role authenticated;
select pg_temp.act(1); select public.live_leave(pg_temp.g('s2')::uuid);

-- where somebody is parked goes by the same rule as where they are, however their sharing ends
create or replace function pg_temp.spot(k text) returns void language plpgsql as $$ begin
  delete from v where v.k in ('sp', 'cp'); perform pg_temp.act(1);
  insert into v select 'sp', r->>'id' from public.live_create(('{"kind":"' || k || '","minutes":60,"sharing":true,"meeting":{"lat":-34.95,"lon":138.61},' || substr(pg_temp.me(1), 2))::jsonb) r;
  insert into v select 'cp', public.live_invite(pg_temp.g('sp')::uuid); perform pg_temp.act(2); perform public.live_join(pg_temp.g('cp'), pg_temp.me(2)::jsonb); perform pg_temp.act(1); perform public.live_admit(pg_temp.g('sp')::uuid, 'a0000000-0000-4000-8000-000000000002', true);
  perform public.live_post(pg_temp.at(-34.7)); perform public.live_place(pg_temp.g('sp')::uuid, 'access', '{"lat":-34.71717,"lon":138.6}'); perform pg_temp.act(2);
  if public.live_read()::text not like '%34.71717%' then raise exception 'FAILED: they never saw it, so this proves nothing'; end if; perform pg_temp.act(1); end $$;
create or replace function pg_temp.unseen() returns boolean language plpgsql as $$ begin perform pg_temp.act(2); return public.live_read()::text not like '%34.71717%'; end $$;
create or replace function pg_temp.end_it() returns void language plpgsql as $$ begin perform pg_temp.act(2); perform public.live_leave(pg_temp.g('sp')::uuid, true); perform pg_temp.act(1); perform public.live_leave(pg_temp.g('sp')::uuid, true); end $$;
grant execute on all functions in schema pg_temp to authenticated;
select pg_temp.spot('convoy'); select public.live_finish(); select pg_temp.ok(pg_temp.unseen(), 'finished: where they are parked goes too'); select pg_temp.end_it();
select pg_temp.spot('meet'); select public.live_arrive(pg_temp.g('sp')::uuid); select pg_temp.ok(pg_temp.unseen(), 'arrived: where they are parked goes too'); select pg_temp.end_it();
select pg_temp.spot('meet'); select public.live_sharing(pg_temp.g('sp')::uuid, false); select pg_temp.ok(pg_temp.unseen(), 'stopped: where they are parked goes too'); select pg_temp.end_it();
select pg_temp.spot('convoy'); select public.live_leave(pg_temp.g('sp')::uuid); select pg_temp.ok(pg_temp.unseen(), 'left: where they are parked goes too'); select pg_temp.end_it();
select pg_temp.spot('meet'); select public.live_hide(); select pg_temp.ok(pg_temp.unseen(), 'somewhere private: where they are parked goes too'); select pg_temp.end_it();
select pg_temp.spot('meet'); reset role; update private.live_members set until = now() - interval '1 second' where session_id = pg_temp.g('sp')::uuid and user_id::text like '%1'; set role authenticated;
select pg_temp.ok(pg_temp.unseen(), 'their time is up: where they are parked goes at that moment');
reset role; select private.live_purge(); select pg_temp.ok((select access is null and not sharing and until is null from private.live_members where session_id = pg_temp.g('sp')::uuid and user_id::text like '%1'), 'and the clean-up deletes it');
set role authenticated; select pg_temp.act(1); select public.live_sharing(pg_temp.g('sp')::uuid, true); select pg_temp.ok(pg_temp.unseen(), 'and sharing again brings nothing old back'); select pg_temp.end_it();

-- convoy: a request, not a door
insert into v select 's3', r->>'id' from public.live_create(('{"kind":"convoy","minutes":120,"sharing":true,"title":"Hills run",' || substr(pg_temp.me(1), 2))::jsonb) r;
insert into v select 'c3', public.live_invite(pg_temp.g('s3')::uuid); select public.live_post(pg_temp.at(-34.4));
select pg_temp.act(2); select public.live_join(pg_temp.g('c3'), pg_temp.me(2)::jsonb);
select pg_temp.ok(public.live_read()::text not like '%34.4%' and pg_temp.pos(1) = 'null'::jsonb, 'someone waiting to be let in sees no locations');
select pg_temp.ok(pg_temp.fails($q$select public.live_admit(pg_temp.g('s3')::uuid, 'a0000000-0000-4000-8000-000000000002', true)$q$, 'live_not_yours'), 'and cannot let themselves in');
select pg_temp.act(3); select public.live_join(pg_temp.g('c3'), pg_temp.me(3)::jsonb);
select pg_temp.ok(public.live_read()::text not like '%Ben%', 'or see who else is waiting');
select pg_temp.act(1); select public.live_admit(pg_temp.g('s3')::uuid, 'a0000000-0000-4000-8000-000000000002', true); select public.live_admit(pg_temp.g('s3')::uuid, 'a0000000-0000-4000-8000-000000000003', true);
select pg_temp.act(2); select public.live_sharing(pg_temp.g('s3')::uuid, true); select public.live_post(pg_temp.at(-34.3));
select pg_temp.act(3); select pg_temp.ok((pg_temp.pos(1)->>'lat')::numeric = -34.4 and (pg_temp.pos(2)->>'lat')::numeric = -34.3, 'everyone let in sees everyone sharing');
select pg_temp.act(2); select public.live_sharing(pg_temp.g('s3')::uuid, false);
select pg_temp.act(3); select pg_temp.ok(pg_temp.pos(2) = 'null'::jsonb and (pg_temp.pos(1)->>'lat')::numeric = -34.4, 'one person stopping mid-trip leaves the rest running');
select pg_temp.act(4); select pg_temp.ok(jsonb_array_length(public.live_read()->'sessions') = 0 and public.live_post(pg_temp.at(1)) = '[]'::jsonb, 'an outsider sees nothing and can post nowhere');
select pg_temp.ok(pg_temp.fails($q$select public.live_block('a0000000-0000-4000-8000-000000000001')$q$, 'live_not_yours'), 'only people you share with can be blocked or reported');
select pg_temp.act(3); select public.live_block('a0000000-0000-4000-8000-000000000001', 'unwanted');
select pg_temp.ok(jsonb_array_length(public.live_read()->'sessions') = 0 and pg_temp.fails($q$select public.live_join(pg_temp.g('c3'), pg_temp.me(3)::jsonb)$q$, 'live_link'), 'blocking takes you out, and their links stop working for you');
select pg_temp.act(1); select public.live_leave(pg_temp.g('s3')::uuid);
select pg_temp.act(2); select pg_temp.ok(jsonb_array_length(public.live_read()->'sessions') = 1, 'a convoy carries on when its host leaves');
select public.live_leave(pg_temp.g('s3')::uuid);
reset role; select pg_temp.ok((select ended_at is not null from private.live_sessions where id = pg_temp.g('s3')::uuid), 'and ends when the last person leaves'); set role authenticated;

-- a pick-up between people who don't know each other: the place only, until both choose to share
select pg_temp.act(1);
insert into v select 's5', r->>'id' from public.live_create(('{"kind":"meet","minutes":600,"mutual":true,"pickup":"host_rides","sharing":true,"meeting":{"lat":-34.95,"lon":138.61,"name":"Test Kiosk"},' || substr(pg_temp.me(1), 2))::jsonb) r;
insert into v select 'c5', public.live_invite(pg_temp.g('s5')::uuid); select public.live_post(pg_temp.at(-34.31) || '{"low":true}');
select public.live_place(pg_temp.g('s5')::uuid, 'access', '{"lat":-34.31,"lon":138.6,"note":"side gate"}');
create or replace function pg_temp.s5() returns jsonb language sql as $$ select s from jsonb_array_elements(public.live_read()->'sessions') s where s->>'id' = pg_temp.g('s5') $$;
select pg_temp.ok((pg_temp.s5()->>'max_ends_at')::bigint - (public.live_read()->>'now')::bigint <= 120 * 60000 + 1000, 'between strangers it lasts two hours at most');
select pg_temp.act(2);
select pg_temp.ok(public.live_peek(pg_temp.g('c5'))->>'pickup' = 'host_rides' and public.live_peek(pg_temp.g('c5'))::text not like '%34.%', 'a pick-up invitation says so, and not where');
select public.live_join(pg_temp.g('c5'), pg_temp.me(2)::jsonb);
select pg_temp.ok(pg_temp.s5()->'meeting'->>'name' = 'Test Kiosk' and pg_temp.s5()::text not like '%34.31%', 'one person sharing is not enough: the other sees only the meeting place');
select public.live_sharing(pg_temp.g('s5')::uuid, true, null, 'walkhat'); select public.live_post(pg_temp.at(-34.41));
select pg_temp.ok((pg_temp.pos(1)->>'lat')::numeric = -34.31 and (pg_temp.pos(1)->>'low')::boolean, 'once both share, both see, and a low battery is said without a number');
select pg_temp.act(1); select pg_temp.ok((pg_temp.pos(2)->>'lat')::numeric = -34.41 and pg_temp.s5()::text like '%walkhat%', 'with the marker for how they travel');
select public.live_sharing(pg_temp.g('s5')::uuid, false);
select pg_temp.ok(pg_temp.pos(2) = 'null'::jsonb, 'switching your own off hides theirs from you too');
select pg_temp.act(2);
select pg_temp.ok(pg_temp.fails($q$select public.live_place(pg_temp.g('s5')::uuid, 'agree', '{"at":1}')$q$, 'live_changed'), 'a yes must name the place that was on the screen');
select public.live_place(pg_temp.g('s5')::uuid, 'meeting', '{"lat":-34.96,"lon":138.62,"name":"Test Library","note":"main entrance"}');
select pg_temp.ok(pg_temp.s5()->'meeting'->>'name' = 'Test Kiosk' and (pg_temp.s5()->'suggestion'->>'mine')::boolean, 'a suggestion changes nothing by itself');
select pg_temp.ok(pg_temp.fails($q$select public.live_place(pg_temp.g('s5')::uuid, 'agree', pg_temp.s5()->'suggestion')$q$, 'live_changed'), 'and you cannot say yes to your own');
select pg_temp.act(3); select pg_temp.ok(pg_temp.fails($q$select public.live_place(pg_temp.g('s5')::uuid, 'agree', '{}')$q$, 'live_ended') and pg_temp.fails($q$select public.live_done(pg_temp.g('s5')::uuid)$q$, 'live_ended'), 'outsiders can neither agree nor end it');
select pg_temp.act(1); select public.live_place(pg_temp.g('s5')::uuid, 'agree', pg_temp.s5()->'suggestion');
select pg_temp.ok(pg_temp.s5()->'meeting'->>'name' = 'Test Library' and (pg_temp.s5()->>'agreed')::boolean and pg_temp.s5()->'suggestion' = 'null'::jsonb, 'the other person''s yes changes it for both');
select public.live_arrive(pg_temp.g('s5')::uuid);
select pg_temp.ok((pg_temp.s5()->>'ends_at')::bigint - (public.live_read()->>'now')::bigint > 60 * 60000, 'someone can say they are there without sharing, and it stays while the other is on the way');
select pg_temp.act(2); select public.live_done(pg_temp.g('s5')::uuid);
select pg_temp.act(1); select pg_temp.ok(pg_temp.s5() is null, 'picked up: over for both');
reset role; select pg_temp.ok((select count(*) from private.live_positions) = 0 and (select meeting is null and suggestion is null from private.live_sessions where id = pg_temp.g('s5')::uuid), 'and the positions and places are gone'); set role authenticated;

-- the web view for one person without the app
select pg_temp.act(1);
insert into v select 's4', r->>'id' from public.live_create(('{"kind":"share","minutes":30,' || substr(pg_temp.me(1), 2))::jsonb) r;
insert into v select k, w->>k from (select public.live_web_invite(pg_temp.g('s4')::uuid) w) q, unnest(array['code','pin']) k; select public.live_post(pg_temp.at(-34.2));
select pg_temp.act(0); set role anon;
select pg_temp.ok(public.live_web_open(pg_temp.g('code'), 'x') is null, 'the web link needs the number too');
insert into v select 'view', public.live_web_open(pg_temp.g('code'), pg_temp.g('pin'));
select pg_temp.ok((public.live_web_read(pg_temp.g('view'))->'pos'->>'lat')::numeric = -34.2, 'then one browser can watch');
select pg_temp.ok(public.live_web_open(pg_temp.g('code'), pg_temp.g('pin')) is null, 'and a forwarded link does not open on a second one');
select pg_temp.ok(public.live_web_read('nonsense') is null and pg_temp.fails($q$select public.live_read()$q$, 'permission denied') and pg_temp.fails($q$select public.live_create('{}')$q$, 'permission denied'), 'signed-out visitors can do nothing else');
set role authenticated; select pg_temp.act(1); insert into v select k || '2', w->>k from (select public.live_web_invite(pg_temp.g('s4')::uuid) w) q, unnest(array['code','pin']) k;
set role anon; select pg_temp.act(0); select pg_temp.ok(public.live_web_read(pg_temp.g('view')) is null, 'a new web link closes the old view');
select public.live_web_open(pg_temp.g('code2'), 'x') from generate_series(1, 5);
select pg_temp.ok(public.live_web_open(pg_temp.g('code2'), pg_temp.g('pin2')) is null, 'five wrong numbers cancel the link');
set role authenticated; select pg_temp.act(1); select public.live_leave(pg_temp.g('s4')::uuid);
reset role;
select pg_temp.ok((select count(*) from private.live_positions) = 0, 'nothing is left behind');
delete from auth.users where id::text like 'a0000000-0000-4000-8000%';
select pg_temp.ok((select count(*) from private.live_members) = 0 and (select count(*) from private.live_sessions) = 0, 'deleting an account removes its live sharing records');
update private.live_settings set enabled = false;
do $$ begin raise notice 'PASSED: live sharing'; end $$;
