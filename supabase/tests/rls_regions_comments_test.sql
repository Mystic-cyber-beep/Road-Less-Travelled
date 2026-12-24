-- Two-account tests for the regional feed and tips added to migrations/20261225_community_posts.sql:
-- explorer A posts in South Australia, Bali and with no region; the moderator approves; explorer B
-- filters by country/region/destination and pages; B and A add tips and replies; reports, blocks,
-- deletes, rate limits and moderator removal; nothing readable without signing in.
\set ON_ERROR_STOP on
reset role;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'ra@example.com'), ('00000000-0000-0000-0000-0000000000c2', 'rb@example.com'),
  ('00000000-0000-0000-0000-0000000000c3', 'rc@example.com'), ('00000000-0000-0000-0000-0000000000c4', 'rd@example.com'),
  ('00000000-0000-0000-0000-0000000000c5', 're@example.com'), ('00000000-0000-0000-0000-0000000000aa', 'mod@example.com')
  on conflict do nothing;
insert into private.moderators values ('00000000-0000-0000-0000-0000000000aa') on conflict do nothing;
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); end $$;
create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin if not ok then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
set role authenticated;

-- Explorer A posts in three places
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
insert into explorer_profiles (display_name) values ('Region Tester A');
insert into posts (place_id, place_name, place_kind, lat, lon, caption, photo_path, consent_public, country_code, country_name, admin_key, admin_name, destination_key, destination_name, locality)
  values ('curated:second-valley', 'Second Valley', 'beach', -35.51, 138.22, 'The cove and jetty on a calm morning.', 'posts/00000000-0000-0000-0000-0000000000c1.jpg', true,
          'AU', 'Australia', 'au-sa', 'South Australia', 'fleurieu-peninsula', 'Fleurieu Peninsula', 'Second Valley');
insert into posts (place_id, place_name, place_kind, lat, lon, caption, photo_path, consent_public, country_code, country_name, admin_key, admin_name, destination_key, destination_name, locality)
  values ('osm:r9732447', 'Mandala Wisata Wenara Wana', 'reserve', -8.51877, 115.25811, 'Shady paths and mossy temple statues.', 'posts/00000000-0000-0000-0000-0000000000c2.jpg', true,
          'ID', 'Indonesia', 'id-ba', 'Bali', 'ubud-and-the-north', 'Ubud & the north', 'Ubud');
insert into posts (place_id, place_name, place_kind, lat, lon, caption, photo_path, consent_public)
  values ('osm:n9', 'Semaphore Jetty', 'beach', -34.84, 138.48, 'An older post saved before regions existed.', 'posts/00000000-0000-0000-0000-0000000000c3.jpg', true);
do $$ begin
  insert into posts (place_id, place_name, place_kind, lat, lon, caption, photo_path, consent_public, admin_key, admin_name)
    values ('osm:n8', 'Somewhere', 'beach', -35, 138, 'A region with no country at all.', 'posts/00000000-0000-0000-0000-0000000000c4.jpg', true, 'au-sa', 'South Australia');
  raise exception 'FAILED: a region without its country';
exception when check_violation then raise notice 'ok: a region always sits under a country'; end $$;
do $$ begin
  insert into posts (place_id, place_name, place_kind, lat, lon, caption, photo_path, consent_public, country_code)
    values ('osm:n8', 'Somewhere', 'beach', -35, 138, 'A country code that is not ISO.', 'posts/00000000-0000-0000-0000-0000000000c4.jpg', true, 'Australia');
  raise exception 'FAILED: a free-text country';
exception when check_violation then raise notice 'ok: countries are stored as ISO codes'; end $$;

-- B before approval: nothing; then the moderator approves the three
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2');
select pg_temp.check((select count(*) from community_feed_page()) = 0, 'pending posts are not in anyone else''s regional feed');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000aa');
update posts set status = 'approved', decided_at = now() where place_id in ('curated:second-valley', 'osm:r9732447', 'osm:n9');
-- and one more of A's stays pending (tips must not be possible on it)
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
insert into posts (place_id, place_name, place_kind, lat, lon, caption, photo_path, consent_public, country_code, country_name)
  values ('osm:n7', 'Pending Beach', 'beach', -35.2, 138.4, 'This one is still waiting for review.', 'posts/00000000-0000-0000-0000-0000000000c5.jpg', true, 'AU', 'Australia');

-- Explorer B filters and pages
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2');
select pg_temp.check((select count(*) from community_feed_page()) = 3, 'All world shows every approved post, including ones with no region');
select pg_temp.check((select count(*) from community_feed_page('AU')) = 1, 'Australia shows only Australian posts (not the pending one or the unknown-region one)');
select pg_temp.check((select count(*) from community_feed_page('AU', 'au-sa', 'fleurieu-peninsula')) = 1, 'a destination filter finds its post');
select pg_temp.check((select destination_name from community_feed_page('ID', 'id-ba')) = 'Ubud & the north', 'Bali''s post comes with its region names');
select pg_temp.check((select count(*) from community_feed_page('HR')) = 0, 'a country with no posts is honestly empty');
select pg_temp.check((select count(*) from community_feed_page(p_limit => 2)) = 2, 'pages are limited');
select pg_temp.check((select count(*) from community_feed_page(p_before => (select min(feed_seq) from community_feed_page(p_limit => 2)))) = 1, 'the next page continues after the last one');
select pg_temp.check((select count(*) from community_feed_page(p_limit => 500)) = 3, 'a page is never more than 50');

-- Tips
insert into explorer_profiles (display_name) values ('Region Tester B');
insert into post_comments (post_id, body) select id, 'Go early, the small car park fills fast.' from posts where place_id = 'curated:second-valley';
select pg_temp.check((select author_name from post_comments limit 1) = 'Region Tester B', 'a tip shows the explorer name');
select pg_temp.check((select month from post_comments limit 1) ~ '^\d{4}-\d{2}$', 'a tip shows the month only');
do $$ begin
  perform user_id from post_comments;
  raise exception 'FAILED: tip account readable';
exception when insufficient_privilege then raise notice 'ok: nobody can read which account wrote a tip'; end $$;
do $$ begin
  perform created_at from post_comments;
  raise exception 'FAILED: tip time readable';
exception when insufficient_privilege then raise notice 'ok: exact tip times are not readable'; end $$;
do $$ begin
  insert into post_comments (post_id, body) select id, 'Message me on me@example.com' from posts where place_id = 'curated:second-valley';
  raise exception 'FAILED: contact details in a tip';
exception when check_violation then raise notice 'ok: tips cannot carry emails, phone numbers or links'; end $$;
do $$ begin
  insert into post_comments (post_id, body) select id, repeat('a', 501) from posts where place_id = 'curated:second-valley';
  raise exception 'FAILED: an over-long tip';
exception when check_violation then raise notice 'ok: tips are at most 500 characters'; end $$;
reset role;
select pg_temp.check((select count(*) from posts where place_id = 'osm:n7' and status = 'pending') = 1, '(setup) A''s fourth post is pending');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
do $$ begin
  insert into post_comments (post_id, body) select id, 'A tip on my own pending post.' from posts where place_id = 'osm:n7';
  raise exception 'FAILED: a tip on a pending post';
exception when insufficient_privilege then raise notice 'ok: no tips on posts that are not approved'; end $$;

-- A replies; a reply to a reply joins the same thread
insert into explorer_profiles (display_name) values ('Region Tester A') on conflict do nothing;
insert into post_comments (post_id, parent_id, body) select post_id, id, 'Thanks, good to know.' from post_comments where body like 'Go early%';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2');
insert into post_comments (post_id, parent_id, body) select post_id, id, 'And bring reef shoes for the rocks.' from post_comments where body like 'Thanks%';
select pg_temp.check((select parent_id from post_comments where body like 'And bring%') = (select id from post_comments where body like 'Go early%'), 'replies are one level deep (a reply to a reply joins the thread)');
select pg_temp.check((select tips from community_feed_page('AU')) = 3, 'the feed counts visible tips');

-- Rate limit: B has written 2 tips; three more are fine, the sixth within a minute is refused
insert into post_comments (post_id, body) select id, 'Tip three.' from posts where place_id = 'osm:r9732447';
insert into post_comments (post_id, body) select id, 'Tip four.' from posts where place_id = 'osm:r9732447';
insert into post_comments (post_id, body) select id, 'Tip five.' from posts where place_id = 'osm:r9732447';
do $$ begin
  insert into post_comments (post_id, body) select id, 'Tip six, too fast.' from posts where place_id = 'osm:r9732447';
  raise exception 'FAILED: no rate limit';
exception when check_violation then raise notice 'ok: at most 5 tips a minute per account'; end $$;
-- deleting doesn't reset the limit
delete from post_comments where body = 'Tip five.';
do $$ begin
  insert into post_comments (post_id, body) select id, 'Sneaky extra tip.' from posts where place_id = 'osm:r9732447';
  raise exception 'FAILED: delete reset the rate limit';
exception when check_violation then raise notice 'ok: deleting a tip does not reset the limit'; end $$;
select pg_temp.check((select count(*) from post_comments where body = 'Tip five.') = 0, 'the author can delete their own tip');

-- Only moderators change a tip's status
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
update post_comments set status = 'removed' where body like 'Go early%';
select pg_temp.check((select status from post_comments where body like 'Go early%') = 'visible', 'members cannot remove other people''s tips');
do $$ begin
  delete from post_comments where body like 'Go early%';
  if (select count(*) from post_comments where body like 'Go early%') = 1 then raise notice 'ok: members cannot delete other people''s tips'; else raise exception 'FAILED: deleted someone else''s tip'; end if;
end $$;

-- Reports: hidden for the reporter at once, queued for the moderator; can't report your own
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2');
do $$ begin
  insert into post_comment_reports (comment_id, reason) select id, 'other' from post_comments where body like 'Go early%';
  raise exception 'FAILED: reported own tip';
exception when check_violation then raise notice 'ok: you delete your own tip, you cannot report it'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c3');
select set_config('rlt.tip3', (select id::text from post_comments where body = 'Tip three.'), false);
insert into post_comment_reports (comment_id, reason) select id, 'unsafe' from post_comments where body = 'Tip three.';
do $$ begin
  insert into post_comment_reports (comment_id, reason) values (current_setting('rlt.tip3')::uuid, 'unsafe');
  raise exception 'FAILED: reported twice';
exception when unique_violation or insufficient_privilege then raise notice 'ok: one report per person per tip'; end $$;
select pg_temp.check((select count(*) from post_comments where body = 'Tip three.') = 0, 'a reported tip disappears for the reporter');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check((select count(*) from post_comments where body = 'Tip three.') = 1, 'one report does not hide it for others');
select pg_temp.check((select count(*) from post_comment_reports) = 0, 'reports are private');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c4');
insert into post_comment_reports (comment_id, reason) select id, 'inappropriate' from post_comments where body = 'Tip three.';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c5');
insert into post_comment_reports (comment_id, reason) select id, 'unsafe' from post_comments where body = 'Tip three.';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check((select count(*) from post_comments where body = 'Tip three.') = 0, 'three reports hide a tip for everyone until a moderator looks');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000aa');
select pg_temp.check((select count(*) from post_comment_reports r join post_comments c on c.id = r.comment_id where c.body = 'Tip three.') = 3, 'the moderator sees the reports');
update post_comments set status = 'removed' where body = 'Tip three.';
update post_comments set reviewed = true, status = 'visible' where body = 'Tip four.';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check((select count(*) from post_comments where body = 'Tip three.') = 0, 'a removed tip is gone for everyone');
select pg_temp.check((select count(*) from post_comments where body = 'Tip four.') = 1, 'a tip the moderator kept stays');

-- Blocking an explorer hides their tips too
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
insert into author_blocks (blocked_public_id) select distinct author_public_id from post_comments where author_name = 'Region Tester B';
select pg_temp.check((select count(*) from post_comments where author_name = 'Region Tester B') = 0, 'tips by a blocked explorer are hidden');
select pg_temp.check((select count(*) from post_comments where author_name = 'Region Tester A') = 1, 'your own tips are still there');
delete from author_blocks;

-- A deletes the tip B replied to: a placeholder keeps B's reply readable; a lonely tip just goes
insert into post_comments (post_id, body) select id, 'Low tide is best for the rock pools.' from posts where place_id = 'curated:second-valley';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c4');
insert into explorer_profiles (display_name) values ('Region Tester D');
insert into post_comments (post_id, parent_id, body) select post_id, id, 'Agreed!' from post_comments where body like 'Low tide%';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
delete from post_comments where body like 'Low tide%';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check((select count(*) from post_comments where status = 'deleted' and body = '') = 1, 'a deleted tip with replies leaves an empty placeholder');
select pg_temp.check((select count(*) from post_comments where body = 'Agreed!') = 1, 'replies to a deleted tip stay readable');

-- Withdrawing the post removes its tips
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
delete from posts where place_id = 'curated:second-valley';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000aa');
select pg_temp.check((select count(*) from post_comments c where not exists (select 1 from posts p where p.id = c.post_id)) = 0, 'a withdrawn post takes its tips with it');

reset role;
select pg_temp.check(not has_table_privilege('anon', 'public.post_comments', 'select'), 'no anonymous access to tips');
select pg_temp.check(not has_function_privilege('anon', 'public.community_feed_page(text, text, text, bigint, integer)', 'execute'), 'no anonymous regional feed');
select pg_temp.check(not has_table_privilege('authenticated', 'private.comment_log', 'select'), 'the rate-limit log is not readable');
\echo ALL REGIONAL FEED AND TIP TESTS PASSED
