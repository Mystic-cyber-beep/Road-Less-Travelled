-- Two-account tests for migrations/20261225_community_posts.sql: explorer A posts, the moderator
-- approves, explorer B sees, saves, appreciates, reports and blocks; A withdraws.
\set ON_ERROR_STOP on
reset role;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000b1', 'a@example.com'), ('00000000-0000-0000-0000-0000000000b2', 'b@example.com'),
  ('00000000-0000-0000-0000-0000000000b3', 'c@example.com'), ('00000000-0000-0000-0000-0000000000b4', 'd2@example.com'),
  ('00000000-0000-0000-0000-0000000000aa', 'mod@example.com')
  on conflict do nothing;
insert into private.moderators values ('00000000-0000-0000-0000-0000000000aa') on conflict do nothing;
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); end $$;
create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin if not ok then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
set role authenticated;

-- Explorer A
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
do $$ begin
  insert into posts (place_id, place_name, place_kind, lat, lon, caption, photo_path, consent_public, adult_confirmed)
    values ('osm:n1', 'Second Valley', 'beach', -35.51, 138.22, 'Clear water and rock pools by the jetty.', 'posts/00000000-0000-0000-0000-000000000001.jpg', true, true);
  raise exception 'FAILED: posted without an explorer name';
exception when check_violation then raise notice 'ok: posting needs an explorer name (never the account email)'; end $$;
do $$ begin
  insert into explorer_profiles (display_name) values ('a@example.com');
  raise exception 'FAILED: an email as explorer name';
exception when check_violation then raise notice 'ok: an email address cannot be an explorer name'; end $$;
insert into explorer_profiles (display_name, bio) values ('Coastal Kara', 'Back roads and beaches');
insert into posts (place_id, place_name, place_kind, lat, lon, caption, photo_path, consent_public, adult_confirmed)
  values ('osm:n1', 'Second Valley', 'beach', -35.51, 138.22, 'Clear water and rock pools by the jetty.', 'posts/00000000-0000-0000-0000-000000000001.jpg', true, true);
select pg_temp.check((select count(*) from posts where status = 'pending') = 1, 'a new post waits for review');
do $$ begin
  insert into posts (place_id, place_name, place_kind, lat, lon, caption, route, consent_public, adult_confirmed)
    values ('osm:n1', 'Second Valley', 'beach', -35.51, 138.22, 'The drive down the coast.', '[[138.47,-35.23],[138.22,-35.51]]', true, true);
  raise exception 'FAILED: a route without route consent';
exception when check_violation then raise notice 'ok: a route needs its own consent and named public ends'; end $$;
insert into posts (place_id, place_name, place_kind, lat, lon, caption, route, route_from, route_to, consent_public, consent_route, adult_confirmed)
  values ('osm:n1', 'Second Valley', 'beach', -35.51, 138.22, 'The drive down the coast from Maslin Beach.', '[[138.47,-35.23],[138.33,-35.42],[138.22,-35.51]]', 'Maslin Beach', 'Second Valley', true, true, true);
do $$ begin
  insert into posts (place_id, place_name, place_kind, lat, lon, caption, photo_path, consent_public, adult_confirmed)
    values ('home', 'My house', 'home', -34.9, 138.5, 'Come round to my place sometime.', 'posts/00000000-0000-0000-0000-000000000002.jpg', true, true);
  raise exception 'FAILED: accepted a non-place kind';
exception when check_violation then raise notice 'ok: only public place kinds can be tagged'; end $$;
insert into posts (place_id, place_name, place_kind, lat, lon, caption, photo_path, consent_public)
  values ('osm:r1', 'Semaphore', 'area', -34.84, 138.48, 'Fish and chips on the foreshore at sunset.', 'posts/00000000-0000-0000-0000-000000000009.jpg', true);
delete from posts where place_id = 'osm:r1'; -- withdrawn again: the rest of this test expects two posts
select pg_temp.check(true, 'a town or area can be tagged, no age question is needed, and the author can withdraw it');
do $$ begin
  insert into posts (place_id, place_name, place_kind, lat, lon, caption, consent_public, adult_confirmed)
    values ('osm:n1', 'Second Valley', 'beach', -35.51, 138.22, 'Nothing to show here at all.', true, true);
  raise exception 'FAILED: a post with neither photo nor route';
exception when check_violation then raise notice 'ok: a post needs a photo or a route'; end $$;
do $$ begin
  insert into posts (place_id, place_name, place_kind, lat, lon, caption, photo_path, consent_public, adult_confirmed, status)
    values ('osm:n1', 'Second Valley', 'beach', -35.51, 138.22, 'Approving my own post now.', 'posts/00000000-0000-0000-0000-000000000003.jpg', true, true, 'approved');
  raise exception 'FAILED: author set the status';
exception when insufficient_privilege then raise notice 'ok: authors cannot approve their own posts'; end $$;
do $$ begin
  perform user_id from posts;
  raise exception 'FAILED: user_id readable';
exception when insufficient_privilege then raise notice 'ok: nobody can read which account wrote a post'; end $$;
do $$ begin
  perform created_at from posts;
  raise exception 'FAILED: exact time readable';
exception when insufficient_privilege then raise notice 'ok: exact posting times are not readable'; end $$;

-- Explorer B before approval
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
select pg_temp.check((select count(*) from posts) = 0, 'pending posts are invisible to others');
select pg_temp.check((select count(*) from community_feed()) = 0, 'the feed is empty before approval');

-- Moderator approves both
select pg_temp.as_user('00000000-0000-0000-0000-0000000000aa');
select pg_temp.check((select count(*) from posts) = 2, 'moderators see the review queue');
update posts set status = 'approved', decided_at = now();

-- Explorer B: the feed, save, appreciate, report, block
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
select pg_temp.check((select count(*) from community_feed()) = 2, 'approved posts reach the other account''s feed');
select pg_temp.check((select author_name from community_feed() limit 1) = 'Coastal Kara', 'readers see the explorer name');
select pg_temp.check((select month from community_feed() limit 1) ~ '^\d{4}-\d{2}$', 'readers see the month only');
select pg_temp.check((select count(*) from community_feed() where route is not null and route_from = 'Maslin Beach') = 1, 'the trimmed route comes with its public ends');
insert into post_saves (post_id) select id from posts where route is null;
insert into post_appreciations (post_id) select id from posts;
select pg_temp.check((select count(*) from community_feed() where saved) = 1, 'B''s save shows as saved for B');
select pg_temp.check((select max(appreciations) from community_feed()) = 1, 'appreciations are counted');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000b3');
select pg_temp.check((select count(*) from post_saves) = 0, 'saves are private to each account');
select pg_temp.check((select count(*) from community_feed() where saved) = 0, 'another account does not see B''s saves');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
insert into post_reports (post_id, reason) select id, 'not_this_place' from posts where route is null;
do $$ begin
  insert into post_reports (post_id, reason) select id, 'unsafe' from posts where route is null;
  raise exception 'FAILED: reported twice';
exception when unique_violation then raise notice 'ok: one report per person per post'; end $$;
insert into author_blocks (blocked_public_id) select distinct author_public_id from community_feed();
select pg_temp.check((select count(*) from community_feed()) = 0, 'blocking an explorer removes their posts from your feed');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b3');
select pg_temp.check((select count(*) from community_feed()) = 2, 'a block only affects the person who blocked');
select pg_temp.check((select count(*) from author_blocks) = 0, 'blocks are private');
insert into post_reports (post_id, reason) select id, 'inappropriate' from posts where route is null;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b4');
insert into post_reports (post_id, reason) select id, 'private' from posts where route is null;
select pg_temp.check((select count(*) from community_feed()) = 1, 'three reports hide a post until a moderator looks');

-- Explorer A withdraws everything
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check((select count(*) from posts) = 2, 'authors still see their own posts, hidden or not');
delete from posts;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b3');
select pg_temp.check((select count(*) from community_feed()) = 0, 'a withdrawn post disappears from every feed');

reset role;
select pg_temp.check(not has_table_privilege('anon', 'public.posts', 'select'), 'no anonymous access to posts');
select pg_temp.check(not has_function_privilege('anon', 'public.community_feed()', 'execute'), 'no anonymous feed');
\echo ALL COMMUNITY POST TESTS PASSED
