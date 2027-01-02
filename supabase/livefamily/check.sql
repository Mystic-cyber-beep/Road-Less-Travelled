-- Every promise of the trial, tried with made-up people, on whichever server it is run on. It ALWAYS ends in an error, on purpose:
-- that is what makes the server throw away the made-up people and everything they did, so nothing of this is ever kept or seen.
-- The answer must say "PASSED". Anything else: STOP. Run as one piece (pilot.py check), only while sharing is off.
do $$ begin
  if (select enabled from private.live_settings) then raise exception 'STOP: sharing is on. Checks are only for when it is off'; end if;
  perform set_config('live.n', '0', true);
end $$;
create function pg_temp.ok(b boolean, what text) returns void language plpgsql as $$ begin
  if b is not true then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; perform set_config('live.n', (current_setting('live.n')::int + 1)::text, true); end $$;
create function pg_temp.phone(n int, mark text default 'trial-2', phone text default null) returns void language plpgsql as $$ begin
  perform set_config('request.headers', json_strip_nulls(json_build_object('x-rlt-live', mark, 'x-rlt-device', repeat(coalesce(phone, 'phone-' || n) || '-', 5)))::text, true); end $$;
create function pg_temp.act(n int) returns void language plpgsql as $$ declare u text := case when n > 0 then 'c0000000-0000-4000-8000-00000000000' || n else '' end; begin
  perform set_config('request.jwt.claim.sub', u, true); perform set_config('request.jwt.claims', case when n > 0 then json_build_object('sub', u, 'role', 'authenticated')::text else '{}' end, true); perform pg_temp.phone(n); end $$;
create function pg_temp.name(n text) returns text language sql as $$ select private.live_allow(n, true, (private.live_look(n)->>'id')::uuid) $$;
create function pg_temp.fails(s text, want text) returns boolean language plpgsql as $$ begin execute s; return false; exception when others then return sqlerrm like want || '%'; end $$;
create function pg_temp.at(la numeric, ago interval default '0') returns jsonb language sql volatile as $$ select jsonb_build_object('lat', la, 'lon', 138.6, 'acc', 8, 'at', extract(epoch from now() - ago) * 1000, 'trail', '[[138.61111,-34.91111],[138.6,-34.9]]'::jsonb) $$;
create function pg_temp.me(n text) returns jsonb language sql as $$ select jsonb_build_object('name', n, 'color', '#3A86FF') $$;
create temp table v (id uuid, code text); grant all on v to authenticated;

-- the list: two named adults, and nobody else
delete from private.live_allowed; update private.live_pilot set people = 2, yes_on = null, tested_on = null, off_at = null;
insert into auth.users (id, email) select ('c0000000-0000-4000-8000-00000000000' || i)::uuid, 'pilot-check-' || i || '@example.com' from generate_series(1, 4) i;
do $$ begin if exists (select 1 from information_schema.columns where table_schema = 'auth' and table_name = 'users' and column_name = 'email_confirmed_at') then
  update auth.users set email_confirmed_at = now() where email like 'pilot-check-_@example.com'; end if; end $$;
select pg_temp.ok(pg_temp.fails('select private.live_allow(''pilot-check-1@example.com'', false, ''c0000000-0000-4000-8000-000000000001'')', 'STOP'), 'nobody goes on the list without being known to be an adult');
select pg_temp.ok(pg_temp.fails('select pg_temp.name(''pilot-check-nobody@example.com'')', 'STOP'), 'an address with no account is refused');
select pg_temp.ok(pg_temp.fails('select private.live_allow(''pilot-check-1@example.com'', true, ''c0000000-0000-4000-8000-000000000002'')', 'STOP') and pg_temp.fails('select private.live_allow(''pilot-check-1@example.com'', true, null)', 'STOP'), 'and so is one that isn’t the account that was shown');
select pg_temp.ok(pg_temp.fails('select private.live_on()', 'STOP'), 'it can’t be switched on with nobody named');
select pg_temp.name('pilot-check-1@example.com'), pg_temp.name('Pilot-Check-2@example.com'), pg_temp.name('pilot-check-2@example.com');
select pg_temp.ok((select count(*) from private.live_allowed) = 2 and pg_temp.fails('select pg_temp.name(''pilot-check-3@example.com'')', 'live_list_full'), 'two named, and a third is refused');
select pg_temp.ok(pg_temp.fails('select private.live_people(15, null)', 'STOP') and pg_temp.fails('select private.live_people(16, private.live_today())', 'STOP'), 'more people needs the day of Kara’s yes, and never over fifteen');
select pg_temp.ok(pg_temp.fails('select private.live_people(3, private.live_today())', 'STOP'), 'and not before the two have tried it');

-- still off: nothing works, even for them
set local role authenticated; select pg_temp.act(1);
select pg_temp.ok(pg_temp.fails('select public.live_adult()', 'live_off') and pg_temp.fails('select public.live_create(''{"kind":"share","minutes":60,"name":"One","color":"#3A86FF"}'')', 'live_off'), 'while it is off a named person can do nothing');
reset role;
select pg_temp.ok(pg_temp.fails('select private.live_on()', 'STOP: try the off'), 'it can’t be switched on before the off switch has been tried');
select private.live_off();
alter table private.live_adults disable trigger live_only_allowed; insert into private.live_adults (user_id) values ('c0000000-0000-4000-8000-000000000003'); alter table private.live_adults enable trigger live_only_allowed;
select pg_temp.ok(pg_temp.fails('select private.live_on()', 'STOP: somebody who is not'), 'nor while somebody is let in who isn’t on the list'); delete from private.live_adults;
select pg_temp.ok(private.live_on() = 'on for 2 named people', 'switched on for the two');
select pg_temp.ok((select on_until between now() + interval '179 minutes' and now() + interval '181 minutes' from private.live_settings), 'for three hours, and then it is off by itself');
-- only the version of the app made for it
set local role authenticated; select pg_temp.phone(1, null);
select pg_temp.ok(not (public.live_ready()->>'enabled')::boolean and pg_temp.fails('select public.live_adult()', 'live_off') and pg_temp.fails('select public.live_read()', 'live_off') and pg_temp.fails('select public.live_create(''{"kind":"share","minutes":60,"name":"One","color":"#3A86FF"}'')', 'live_off') and pg_temp.fails('select public.live_post(pg_temp.at(-34.9))', 'live_off'), 'any other version of the app is told it is off, whoever is signed in');
select pg_temp.phone(1); select pg_temp.ok((public.live_ready()->>'enabled')::boolean, 'and the right one that it is on'); reset role;
set local role authenticated;
select public.live_adult();
insert into v select (r->>'id')::uuid, r->>'code' from public.live_create('{"kind":"share","minutes":720,"name":"One","color":"#3A86FF"}') r;
select public.live_post(pg_temp.at(-34.9));
select pg_temp.ok(public.live_read()::text not like '%138.61111%', 'a trail is sent, and none is kept');
select pg_temp.ok((public.live_read()->'sessions'->0->>'max_ends_at')::bigint - (public.live_read()->>'now')::bigint <= 7200000, 'twelve hours asked for, two hours given');
select pg_temp.ok(pg_temp.fails(format('select public.live_web_invite(%L)', (select id from v)), 'live_off'), 'no web link can be made');

-- an outsider: has an account, even has the link
select pg_temp.act(3);
select pg_temp.ok(pg_temp.fails('select public.live_adult()', 'live_off') and pg_temp.fails('select public.live_join((select code from v), pg_temp.me(''Three''))', 'live_off') and pg_temp.fails('select public.live_read()', 'live_off') and not (public.live_ready()->>'enabled')::boolean, 'somebody not named is refused, even with the link, and is told only that it is off');
select pg_temp.ok(pg_temp.fails('insert into private.live_allowed values (auth.uid(), true)', 'permission denied') and pg_temp.fails('select private.live_allow(''pilot-check-3@example.com'', true, auth.uid())', 'permission denied') and pg_temp.fails('select private.live_on()', 'permission denied') and pg_temp.fails('select * from private.live_positions', 'permission denied'), 'and can’t add themselves, switch anything, or read a table');
set local role anon; select pg_temp.act(0);
select pg_temp.ok(pg_temp.fails('select public.live_read()', 'permission denied'), 'somebody signed out gets nothing');

-- old positions are never passed off as new
set local role authenticated; select pg_temp.act(2); select public.live_adult();
select public.live_join((select code from v), pg_temp.me('Two'));
select pg_temp.ok((public.live_read()->'sessions'->0->'members'->0->'pos'->>'lat')::numeric = -34.9, 'the other named person sees where they are');
select pg_temp.act(1); select public.live_post(pg_temp.at(-34.8, '20 minutes'));
select pg_temp.act(2); select pg_temp.ok(public.live_read()::text not like '%34.8%', 'a position twenty minutes old is not taken');
reset role; update private.live_positions set at = now() - interval '4 minutes'; set local role authenticated;
select pg_temp.ok((public.live_read()->>'now')::bigint - (public.live_read()->'sessions'->0->'members'->0->'pos'->>'at')::bigint between 239000 and 241000, 'after four minutes without news it says it is four minutes old');
reset role; update private.live_positions set at = now() - interval '5 minutes 1 second'; update private.live_members set access = '{"lat":-34.90909,"lon":138.6}' where user_id = 'c0000000-0000-4000-8000-000000000001'; set local role authenticated;
select pg_temp.ok(public.live_read()->'sessions'->0->'members'->0->'pos' = 'null'::jsonb and public.live_read()::text not like '%34.90909%', 'after five minutes without news it isn’t shown at all, nor where they parked');
reset role; select private.live_purge(); select pg_temp.ok((select count(*) from private.live_positions) = 0 and not exists (select 1 from private.live_members where access is not null), 'and it is deleted');
-- the same account on another phone
set local role authenticated; select pg_temp.act(1); select public.live_post(pg_temp.at(-34.9)); select pg_temp.phone(1, 'trial-2', 'another phone');
select pg_temp.ok(jsonb_array_length(public.live_read()->'sessions') = 0 and public.live_post(pg_temp.at(-33.3)) = '[]'::jsonb, 'the same account on another phone sees nothing of it, and sends nothing for it');
select pg_temp.act(2); select pg_temp.ok((public.live_read()->'sessions'->0->'members'->0->'pos'->>'lat')::numeric = -34.9, 'and it is still the first phone they see');
select pg_temp.act(1); select public.live_hide(); select pg_temp.act(2); select pg_temp.ok(public.live_read()::text not like '%34.9%', 'the phone can’t tell if it is somewhere private: their last position goes at once');
select pg_temp.act(1); select public.live_post(pg_temp.at(-34.9));

-- time is up
reset role; update private.live_sessions set created_at = now() - interval '3 hours', ends_at = now() - interval '1 second', max_ends_at = now() - interval '1 second' where id = (select id from v);
set local role authenticated; select pg_temp.ok(public.live_read()::text not like '%34.9%' and jsonb_array_length(public.live_read()->'sessions') = 0, 'time is up: hidden at once');
reset role; select private.live_purge(); select pg_temp.ok(not exists (select 1 from private.live_positions where session_id = (select id from v)), 'and the clean-up deletes it');

-- stop, and leave
create function pg_temp.both() returns void language plpgsql as $$ declare r jsonb; begin -- a convoy with both of them in it, sharing
  delete from v; perform pg_temp.act(1); r := public.live_create('{"kind":"convoy","minutes":60,"name":"One","color":"#3A86FF","sharing":true}'); insert into v values ((r->>'id')::uuid, r->>'code');
  perform pg_temp.act(2); perform public.live_join(r->>'code', pg_temp.me('Two')); perform pg_temp.act(1); perform public.live_admit((r->>'id')::uuid, 'c0000000-0000-4000-8000-000000000002', true);
  perform pg_temp.act(2); perform public.live_sharing((r->>'id')::uuid, true); perform public.live_post(pg_temp.at(-34.2)); perform pg_temp.act(1); perform public.live_post(pg_temp.at(-34.1)); end $$;
set local role authenticated; select pg_temp.both();
select pg_temp.ok(public.live_read()::text like '%34.2%', 'in a convoy each sees the other');
select public.live_sharing((select id from v), false); select pg_temp.act(2);
select pg_temp.ok(public.live_read()::text not like '%34.1%' and public.live_read()::text like '%34.2%', 'one presses Stop: gone at once, and the other carries on');
select public.live_leave((select id from v)); select pg_temp.act(1); select pg_temp.ok(public.live_read()::text not like '%34.2%', 'the other leaves: gone too');
reset role; select pg_temp.ok((select count(*) from private.live_positions) = 0, 'and neither position is kept');

-- taken off the list in the middle of it
set local role authenticated; select public.live_leave((select id from v), true); select pg_temp.both(); reset role;
select private.live_disallow('pilot-check-2@example.com');
set local role authenticated; select pg_temp.act(1); select pg_temp.ok(public.live_read()::text not like '%34.2%', 'taken off the list: nobody sees them from that moment');
select pg_temp.act(2); select pg_temp.ok(pg_temp.fails('select public.live_read()', 'live_off') and pg_temp.fails('select public.live_post(pg_temp.at(-34.3))', 'live_off') and pg_temp.fails('select public.live_adult()', 'live_off'), 'and they see nothing, send nothing and can’t come back');

-- off, and on again
reset role; select pg_temp.ok(not exists (select 1 from private.live_members where user_id = 'c0000000-0000-4000-8000-000000000002'), 'and nothing of them is kept');
select private.live_off(); select pg_temp.name('pilot-check-2@example.com'); select private.live_on(); set local role authenticated;
select pg_temp.act(2); select public.live_adult(); select pg_temp.act(1); select public.live_adult(); select pg_temp.both(); reset role;
select private.live_off();
select pg_temp.ok((select count(*) from private.live_positions) = 0 and (select count(*) from private.live_invites) = 0 and (select count(*) from private.live_sessions) + (select count(*) from private.live_members) + (select count(*) from private.live_adults) = 0, 'off: every position, invitation, name and time goes');
set local role authenticated; select pg_temp.act(1); select pg_temp.ok(pg_temp.fails('select public.live_read()', 'live_off'), 'and every phone is told it is off');
reset role; select private.live_on(); set local role authenticated; select public.live_adult(); select pg_temp.ok(jsonb_array_length(public.live_read()->'sessions') = 0, 'on again: nothing from before comes back');
-- nobody presses off
select pg_temp.act(2); select public.live_adult(); select pg_temp.both(); reset role; update private.live_settings set on_until = now() - interval '1 second'; set local role authenticated; select pg_temp.act(1);
select pg_temp.ok(pg_temp.fails('select public.live_read()', 'live_off') and not (public.live_ready()->>'enabled')::boolean, 'three hours are up: off, without anybody pressing it');
reset role; select pg_temp.ok((select count(*) from private.live_positions) + (select count(*) from private.live_members) + (select count(*) from private.live_sessions) + (select count(*) from private.live_adults) = 0, 'and the first phone to ask cleared all of it away');

-- with Kara's second yes: fifteen named adults, not sixteen
select private.live_off();
select pg_temp.ok(pg_temp.fails('select private.live_people(15, private.live_today())', 'STOP: that yes has to be'), 'a yes from the day of the test itself is not a yes for more');
update private.live_pilot set tested_on = private.live_today() - 1; select private.live_people(15, private.live_today());
insert into auth.users (id, email) select ('c0000000-0000-4000-8000-0000000001' || lpad(i::text, 2, '0'))::uuid, 'pilot-more-' || i || '@example.com' from generate_series(1, 14) i;
insert into private.live_allowed (user_id, adult) select id, true from auth.users where email like 'pilot-more-%@example.com' order by email limit 13;
select pg_temp.ok((select count(*) from private.live_allowed) = 15 and pg_temp.fails('select pg_temp.name(''pilot-check-3@example.com'')', 'live_list_full'), 'with a yes for more: fifteen named, and a sixteenth is refused');
select pg_temp.ok(pg_temp.fails('select private.live_people(2, null)', 'STOP'), 'and the list can’t be made smaller than the people on it');
select private.live_on(); set local role authenticated; select pg_temp.act(3);
select pg_temp.ok(pg_temp.fails('select public.live_adult()', 'live_off'), 'with fifteen named, everybody else is still refused');
select pg_temp.act(1); select public.live_adult(); insert into v select (r->>'id')::uuid, r->>'code' from public.live_create('{"kind":"convoy","minutes":600,"name":"One","color":"#3A86FF"}') r;
select pg_temp.ok((public.live_read()->'sessions'->0->>'max_ends_at')::bigint - (public.live_read()->>'now')::bigint <= 7200000, 'and it is still two hours at most');
reset role; delete from auth.users where id = 'c0000000-0000-4000-8000-000000000001';
select pg_temp.ok((select count(*) from private.live_allowed) = 14 and not exists (select 1 from private.live_members where user_id = 'c0000000-0000-4000-8000-000000000001'), 'an account that is deleted leaves the list and everything else');
do $$ begin raise exception 'PASSED: % checks. Everything made up for them has been thrown away', current_setting('live.n'); end $$;
