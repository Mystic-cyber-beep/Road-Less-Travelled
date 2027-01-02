#!/usr/bin/env bash
# Proves order.sh on a throwaway database on a LOCAL PostgreSQL (PGHOST, PGPORT, PGUSER). Never a remote one.
set -euo pipefail
cd "$(dirname "$0")"
case "${PGHOST:-/}" in /*|localhost|127.0.0.1) ;; *) echo "local PostgreSQL only"; exit 1;; esac
DB=rlt_livekit_$$; T=$(mktemp -d)
createdb "$DB"; trap 'dropdb --if-exists --force "$DB"; rm -rf "$T"' EXIT
q() { psql -X -q -v ON_ERROR_STOP=1 -d "$DB" "$@"; }
no() { echo "FAILED: $1"; exit 1; }
q -f ../tests/stubs.sql
bash order.sh > "$T/all.sql"

# a project that isn't empty is refused, untouched
q -c "create table public.journeys (id int)"
if q -f "$T/all.sql" > "$T/out" 2>&1; then no 'a project with tables was accepted'; fi
grep -q 'STOP: this project already has tables' "$T/out" && [ "$(q -At -c "select to_regnamespace('private') is null")" = t ] || no 'refusal left something behind'
q -c "drop table public.journeys" -c "insert into auth.users (id, email) values (gen_random_uuid(), 'someone@example.com')"
if q -f "$T/all.sql" > "$T/out" 2>&1; then no 'a project with people was accepted'; fi
grep -q 'already has people' "$T/out" || no 'wrong refusal'
q -c "delete from auth.users"
echo 'ok: a project that is not empty is refused and left untouched'

q -f "$T/all.sql" > "$T/out" 2>&1 || { tail -5 "$T/out"; exit 1; }
grep -oE '(ok|PASSED): .*' "$T/out"
if q -f "$T/all.sql" > /dev/null 2>&1; then no 'ran twice'; fi
echo 'ok: a second run is refused'

# then, as it will be used: sharing on, three adults
q <<'SQL' 2>&1 | grep -oE '(ok|FAILED|PASSED): .*|ERROR.*'
\set QUIET on
set client_min_messages = notice;
create function pg_temp.ok(b boolean, what text) returns void language plpgsql as $$ begin if b then raise notice 'ok: %', what; else raise exception 'FAILED: %', what; end if; end $$;
create function pg_temp.act(n int) returns void language sql as $$ select set_config('request.headers', json_build_object('x-rlt-device', repeat('phone-' || n || '-', 5))::text, false); select set_config('request.jwt.claim.sub', 'b0000000-0000-4000-8000-00000000000' || n, false) $$;
create function pg_temp.fails(s text, want text) returns boolean language plpgsql as $$ begin execute s; return false; exception when others then return sqlerrm like want || '%'; end $$;
insert into auth.users (id, email) select ('b0000000-0000-4000-8000-00000000000' || i)::uuid, 'tester' || i || '@example.com' from generate_series(1, 3) i;
create temp table v (id uuid, code text); grant all on v to authenticated;
set role authenticated;
select public.live_adult() from (select pg_temp.act(1)) x; select public.live_adult() from (select pg_temp.act(2)) x; select public.live_adult() from (select pg_temp.act(3)) x;
select pg_temp.act(1);
insert into v select (r->>'id')::uuid, r->>'code' from public.live_create('{"kind":"share","minutes":720,"name":"Test One","color":"#3A86FF"}') r;
select public.live_post(jsonb_build_object('lat', -34.9, 'lon', 138.6, 'at', extract(epoch from clock_timestamp()) * 1000));
select pg_temp.ok((public.live_read()->'sessions'->0->>'max_ends_at')::bigint - (public.live_read()->>'now')::bigint <= 7200000, 'twelve hours asked for, two hours given');
select pg_temp.act(2);
select public.live_join((select code from v), '{"name":"Test Two","color":"#3A86FF"}');
select pg_temp.ok(public.live_read()::text like '%34.9%', 'the invited person sees the position');
select pg_temp.act(3);
select pg_temp.ok(pg_temp.fails('select public.live_join((select code from v), ''{"name":"Test Three","color":"#3A86FF"}'')', 'live_link') and public.live_read()::text not like '%34.9%', 'a third person is refused the used link and sees nothing');
reset role;
update private.live_sessions set created_at = now() - interval '3 hours', ends_at = now() - interval '1 second', max_ends_at = now() - interval '1 second';
set role authenticated; select pg_temp.act(2);
select pg_temp.ok(public.live_read()::text not like '%34.9%', 'time is up: hidden at once');
reset role; select private.live_purge();
select pg_temp.ok((select count(*) from private.live_positions) = 0, 'time is up: the position is deleted by the clean-up');
do $$ begin raise notice 'PASSED: in use'; end $$;
SQL
q -f 9_remove.sql 2> /dev/null
[ "$(q -At -c "select to_regnamespace('private') is null and to_regnamespace('live_door') is null and (select count(*) from auth.users) = 0 and not exists (select 1 from pg_proc where proname like 'live\_%')")" = t ] || no 'removal left something'
echo 'ok: removal leaves nothing'
q -c "create schema private"; if q -f 9_remove.sql > /dev/null 2>&1; then no 'removal ran somewhere else'; fi
echo 'ok: removal refuses to run anywhere else'
echo 'PASSED: live test kit'
