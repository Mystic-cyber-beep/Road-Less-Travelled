-- Live-sharing TEST server, step 5: is it set up as intended? Changes nothing; any problem is an error.
do $$ declare t text; begin
  if not (select enabled from private.live_settings) then raise exception 'FAILED: sharing is not switched on'; end if;
  if exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p')) then
    raise exception 'FAILED: there is a public table. This server must have nowhere to put a journey'; end if;
  for t in select c.oid::regclass::text from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'private' and c.relkind = 'r'
      and (not c.relrowsecurity or has_table_privilege('anon', c.oid, 'select, insert, update, delete') or has_table_privilege('authenticated', c.oid, 'select, insert, update, delete')) loop
    raise exception 'FAILED: % can be reached directly', t; end loop;
  for t in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private', 'live_door')
      and p.proname like 'live%' and p.proname not in ('live_web_open', 'live_web_read') and has_function_privilege('anon', p.oid, 'execute') loop
    raise exception 'FAILED: signed-out visitors can call %', t; end loop;
  if (select count(*) from private.live_positions) + (select count(*) from private.live_sessions) > 0 then raise exception 'FAILED: something was left behind'; end if;
  if (select count(*) from auth.users) > 0 then raise exception 'FAILED: a made-up person was left behind'; end if;
  raise notice 'PASSED: live test server ready';
end $$;
