-- Privacy and safety tests for migrations/20261224_hidden_gems.sql (run after the journal test).
\set ON_ERROR_STOP on
reset role;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000d1', 'd@example.com'), ('00000000-0000-0000-0000-0000000000e1', 'e@example.com'),
  ('00000000-0000-0000-0000-0000000000f1', 'f@example.com'), ('00000000-0000-0000-0000-0000000000aa', 'mod@example.com')
  on conflict do nothing;
insert into private.moderators values ('00000000-0000-0000-0000-0000000000aa') on conflict do nothing;
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); end $$;
create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin if not ok then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
set role authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
insert into gems (title, description, category, lat, lon, consent_public, consent_access, adult_confirmed)
  values ('Secret Falls', 'A short walk to a pretty seasonal waterfall.', 'waterfall', -34.9, 138.7, true, true, true);
select pg_temp.check((select status from my_gems() limit 1) = 'pending', 'a new suggestion waits for review');
insert into gems (title, description, category, lat, lon, consent_public, consent_access)
  values ('No age asked', 'Submitted without any age question at all.', 'beach', -34.9, 138.5, true, true);
select pg_temp.check((select count(*) from my_gems() where title = 'No age asked') = 1, 'no age gate: a suggestion is accepted without an age question');
delete from gems where title = 'No age asked'; -- the rest of this test expects one suggestion
do $$ begin
  insert into gems (title, description, category, lat, lon, consent_public, consent_access, adult_confirmed)
    values ('My house', 'Come and visit me at home sometime.', 'home', -34.9, 138.5, true, true, true);
  raise exception 'FAILED: accepted an unknown category';
exception when check_violation then raise notice 'ok: only public place categories are accepted'; end $$;
do $$ begin
  insert into gems (title, description, category, lat, lon, consent_public, consent_access, adult_confirmed, status)
    values ('Sneaky', 'Trying to approve my own suggestion.', 'beach', -34.9, 138.5, true, true, true, 'approved');
  raise exception 'FAILED: a submitter set the status';
exception when insufficient_privilege then raise notice 'ok: submitters cannot approve their own suggestion'; end $$;
update gems set status = 'approved';
select pg_temp.check((select status from my_gems() limit 1) = 'pending', 'submitters cannot change the status');
do $$ begin
  perform user_id from gems;
  raise exception 'FAILED: user_id readable';
exception when insufficient_privilege then raise notice 'ok: nobody can read who submitted a gem'; end $$;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select pg_temp.check((select count(*) from gems) = 0, 'pending suggestions are not visible to others');
do $$ begin
  insert into private.moderators values ('00000000-0000-0000-0000-0000000000e1');
  raise exception 'FAILED: a user made themselves a moderator';
exception when insufficient_privilege then raise notice 'ok: users cannot make themselves moderators'; end $$;
do $$ begin
  insert into gem_reports (gem_id, reason) select id from gems limit 1;
exception when others then null; end $$;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000aa');
select pg_temp.check((select count(*) from gems) = 1, 'moderators see the queue');
update gems set status = 'approved', decided_at = now();

select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select pg_temp.check((select count(*) from gems where status = 'approved') = 1, 'approved gems are visible to signed-in users');
insert into gem_reports (gem_id, reason) select id, 'private' from gems;
do $$ begin
  insert into gem_reports (gem_id, reason) select id, 'unsafe' from gems;
  raise exception 'FAILED: reported twice';
exception when unique_violation then raise notice 'ok: one report per person'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f1');
insert into gem_reports (gem_id, reason) select id, 'closed' from gems;
select pg_temp.check((select count(*) from gem_reports) = 1, 'reporters only see their own reports');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
insert into gem_reports (gem_id, reason) select id, 'unsafe' from gems;
select pg_temp.check((select count(*) from gems) = 0, 'three reports hide a gem');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select pg_temp.check((select status from my_gems() limit 1) = 'hidden', 'the submitter can see it was hidden');
delete from gems;
select pg_temp.check((select count(*) from my_gems()) = 0, 'the submitter can withdraw a suggestion');

reset role;
select pg_temp.check(not has_table_privilege('anon', 'public.gems', 'select'), 'no anonymous access to gems');
\echo ALL HIDDEN GEMS TESTS PASSED
