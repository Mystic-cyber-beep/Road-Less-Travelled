-- Takes live sharing out again and touches nothing else: only its own tables, its own functions (live_…) and
-- its own schema. NOT the `private` schema itself, which the family's own rules use, and no person or journey.
-- In two goes: first it is off and nobody can call it any more, then it is taken out. Safe to run again after either.
begin;
do $$ declare f text; begin
  if to_regclass('private.live_settings') is null then raise exception 'STOP: live sharing is not here'; end if;
  perform private.live_gate(); update private.live_settings set enabled = false, on_until = null;
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private', 'live_door') and p.proname like 'live\_%' loop execute 'revoke execute on function ' || f || ' from public, anon, authenticated'; end loop;
end $$;
commit;
begin;
do $$ begin perform pg_sleep(0.5); end $$; -- calls that were under way are done by now
do $$ declare f text; begin
  if to_regclass('private.live_settings') is null then raise exception 'STOP: live sharing is not here'; end if;
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'live_door') and p.proname like 'live\_%' loop execute 'drop function ' || f; end loop;
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and p.proname like 'live\_%' loop execute 'drop function ' || f || ' cascade'; end loop;
end $$;
drop table if exists private.live_pilot;
drop table private.live_reports, private.live_blocks, private.live_web, private.live_invites, private.live_positions, private.live_members, private.live_sessions, private.live_adults, private.live_allowed, private.live_settings;
drop schema live_door; -- no cascade: stops if anything else is in it
commit;
