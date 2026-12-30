-- Live-sharing TEST server, step 1: refuse anything but a brand-new, empty project.
-- Run by order.sh, in one transaction with the steps after it: if this stops, nothing is changed.
do $$ begin
  if (select count(*) from auth.users) > 0 then
    raise exception 'STOP: this project already has people in it. The live test needs its own empty project.'; end if;
  if exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('public', 'private', 'live_door') and c.relkind in ('r', 'v', 'm', 'p')) then
    raise exception 'STOP: this project already has tables. The live test needs its own empty project.'; end if;
end $$;
