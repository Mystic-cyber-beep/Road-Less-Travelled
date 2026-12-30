#!/usr/bin/env bash
# If live sharing were added beside the family's data, would anything else change, and does it all come out again?
# Answered on a throwaway database on a LOCAL PostgreSQL with made-up people. Never a remote one.
# This is evidence for a decision. It applies nothing to the live server, and says nothing about its settings.
set -euo pipefail
cd "$(dirname "$0")"
case "${PGHOST:-/}" in /*|localhost|127.0.0.1) ;; *) echo "local PostgreSQL only"; exit 1;; esac
DB=rlt_beside_$$; T=$(mktemp -d)
createdb "$DB"; trap 'dropdb --if-exists --force "$DB"; rm -rf "$T"' EXIT
q() { psql -X -q -v ON_ERROR_STOP=1 -d "$DB" "$@"; }
no() { echo "FAILED: $1"; exit 1; }
shape() { pg_dump --schema-only "$DB" | grep -vE '^\\(un)?restrict|^--|^$'; }
rows() { for t in $(q -At -c "select c.oid::regclass from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('public', 'private', 'auth', 'storage') and c.relkind = 'r' and c.relname not like 'live\_%' order by 1"); do echo "$t $(q -At -c "select count(*), md5(coalesce(string_agg(x::text, '|' order by x::text), '')) from $t x")"; done; }
q -f ../tests/stubs.sql; q -f ../schema.sql
# made-up families left in place (the privacy test normally undoes its own)
grep -viE '^\s*(rollback|begin)\s*;' ../tests/rls_test.sql > "$T/people.sql"; q -f "$T/people.sql" > "$T/out" 2>&1 || { tail -3 "$T/out"; no 'could not make up people'; }
shape > "$T/shape0"; rows > "$T/rows0"
N=$(awk '{split($2,a,"|"); s+=a[1]} END {print s}' "$T/rows0"); [ "$N" -gt 5 ] || no "only $N made-up rows: proves nothing"
echo "ok: starting with $N made-up rows in $(wc -l < "$T/rows0") tables"

q -f ../migrations/20261228_live_sharing.sql
rows | diff "$T/rows0" - || no 'a row changed when it was added'
shape > "$T/shape1"; [ -z "$(diff "$T/shape0" "$T/shape1" | grep '^<' || true)" ] || { diff "$T/shape0" "$T/shape1" | grep '^<' | head; no 'something that was there is different'; }
echo 'ok: added, and every existing table, rule, function and row is exactly as it was'
[ "$(q -At -c 'select enabled from private.live_settings')" = f ] || no 'it came switched on'
echo 'ok: it arrives switched off'
q -f ../tests/rls_live_test.sql 2>&1 | grep -oE '(FAILED|PASSED): .*|ERROR.*' | tee "$T/live"; grep -q PASSED "$T/live" && ! grep -qE 'FAILED|ERROR' "$T/live" || no 'live privacy checks'
rows | diff "$T/rows0" - || no 'the live checks changed a family row'

q -f trial.sql 2> /dev/null; q -f trial.sql 2> /dev/null   # safe to run twice
q <<'SQL' 2>&1 | grep -oE '(ok|FAILED|PASSED): .*|ERROR.*' | tee "$T/trial"
set client_min_messages = notice;
create function pg_temp.ok(b boolean, what text) returns void language plpgsql as $$ begin if b then raise notice 'ok: %', what; else raise exception 'FAILED: %', what; end if; end $$;
create function pg_temp.act(n int) returns void language sql as $$ select set_config('request.jwt.claim.sub', 'c0000000-0000-4000-8000-00000000000' || n, false) $$;
create function pg_temp.fails(s text, want text) returns boolean language plpgsql as $$ begin execute s; return false; exception when others then return sqlerrm like want || '%'; end $$;
begin;
insert into auth.users (id, email) select ('c0000000-0000-4000-8000-00000000000' || i)::uuid, 'trial' || i || '@example.com' from generate_series(1, 3) i;
insert into private.live_allowed select ('c0000000-0000-4000-8000-00000000000' || i)::uuid from generate_series(1, 2) i;
create temp table v (id uuid, code text); grant all on v to authenticated;
set role authenticated; select pg_temp.act(1);
select public.live_adult();
select pg_temp.ok(pg_temp.fails('select public.live_create(''{"kind":"share","minutes":60,"name":"One","color":"#3A86FF"}'')', 'live_off'), 'a named person can do nothing while it is switched off');
reset role; update private.live_settings set enabled = true; set role authenticated;
insert into v select (r->>'id')::uuid, r->>'code' from public.live_create('{"kind":"share","minutes":720,"name":"One","color":"#3A86FF"}') r;
select public.live_post(jsonb_build_object('lat', -34.9, 'lon', 138.6, 'at', extract(epoch from clock_timestamp()) * 1000, 'trail', '[[138.61111,-34.91111],[138.6,-34.9]]'::jsonb));
select pg_temp.ok(public.live_read()::text not like '%138.61111%', 'a trail is sent, and none is kept');
select pg_temp.ok(pg_temp.fails(format('select public.live_web_invite(%L)', (select id from v)), 'live_off'), 'no web link can be made');
select pg_temp.ok((public.live_read()->'sessions'->0->>'max_ends_at')::bigint - (public.live_read()->>'now')::bigint <= 7200000, 'twelve hours asked for, two hours given');
select pg_temp.act(3);
select pg_temp.ok(pg_temp.fails('select public.live_adult()', 'live_adults_only') and pg_temp.fails('select public.live_join((select code from v), ''{"name":"Three","color":"#3A86FF"}'')', 'live_adults_only') and pg_temp.fails('select public.live_read()', 'live_adults_only'), 'someone in the family who is not named is refused, even with the link');
select pg_temp.ok(pg_temp.fails('insert into private.live_allowed values (auth.uid())', 'permission denied'), 'and cannot add themselves');
select pg_temp.act(2); select public.live_adult();
select public.live_join((select code from v), '{"name":"Two","color":"#3A86FF"}');
select pg_temp.ok(public.live_read()::text like '%34.9%', 'the other named person sees the position');
reset role; delete from private.live_allowed where user_id = 'c0000000-0000-4000-8000-000000000002'; set role authenticated;
select pg_temp.ok(pg_temp.fails('select public.live_read()', 'live_adults_only'), 'taken off the list: sees nothing from that moment');
reset role; rollback;
do $$ begin raise notice 'PASSED: named people only'; end $$;
SQL
grep -q PASSED "$T/trial" && ! grep -qE 'FAILED|ERROR' "$T/trial" || no 'named people only'
q -c "update private.live_settings set enabled = true" -f off.sql
[ "$(q -At -c 'select enabled from private.live_settings')" = f ] && [ "$(q -At -c 'select count(*) from private.live_positions')" = 0 ] || no 'the off switch'
echo 'ok: the off switch works'
q -f remove.sql 2> /dev/null
rows | diff "$T/rows0" - || no 'a row changed when it was taken out'
shape | diff "$T/shape0" - || no 'something was left behind or lost'
echo 'ok: taken out, and the database is identical to the start'
if q -f remove.sql > /dev/null 2>&1; then no 'ran where there is nothing to remove'; fi
echo 'PASSED: beside the family data, on made-up data'
