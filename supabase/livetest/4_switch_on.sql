-- Live-sharing TEST server, step 4: test-only limits, then switch sharing on. Never for the live server.

-- nothing here can run longer than two hours, whatever length is chosen in the app
create or replace function private.livetest_short() returns trigger language plpgsql set search_path = '' as $$
begin
  new.max_ends_at := least(new.max_ends_at, new.created_at + interval '2 hours');
  new.ends_at := least(new.ends_at, new.max_ends_at);
  return new;
end $$;
revoke execute on function private.livetest_short() from public, anon, authenticated;
drop trigger if exists livetest_short on private.live_sessions;
create trigger livetest_short before insert or update of ends_at, max_ends_at on private.live_sessions for each row execute function private.livetest_short();

-- expired positions are deleted every minute even if every phone has gone quiet
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    execute 'create extension if not exists pg_cron';
    execute $c$select cron.schedule('livetest-purge', '* * * * *', 'select private.live_purge()')$c$;
  else raise notice 'no scheduler here: an expired position is hidden at once, and deleted at the next call from any phone'; end if;
end $$;

update private.live_settings set enabled = true;
