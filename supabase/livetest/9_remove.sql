-- After the test. Deleting the whole test project in Supabase is simpler and removes more; this is for
-- keeping the empty project for another day. It refuses to run anywhere that has other tables.
do $$ begin
  if to_regclass('private.live_sessions') is null or not exists (select 1 from pg_trigger where tgname = 'livetest_short' and tgrelid = to_regclass('private.live_sessions')) then
    raise exception 'STOP: this is not the live test server'; end if;
  if exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p')) then
    raise exception 'STOP: there are other tables here. Nothing was removed'; end if;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then execute $c$select cron.unschedule('livetest-purge')$c$; end if;
end $$;
do $$ declare f text; begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'live\_%' loop execute 'drop function ' || f; end loop;
end $$;
drop schema live_door cascade;
drop schema private cascade;
delete from auth.users;
