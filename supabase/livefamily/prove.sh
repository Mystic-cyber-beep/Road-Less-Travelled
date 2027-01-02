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
rows > "$T/rows1"; count() { q -At -c "select count(*) from $1"; }
promises() { { q -1 -f check.sql 2>&1 || true; } | grep -oE '(ok|FAILED|PASSED|STOP): .*|ERROR.*' | tee "$T/trial"; grep -q 'PASSED: ' "$T/trial" && ! grep -qE 'FAILED|STOP|ERROR:  [^P]' "$T/trial" || no 'the promises of the trial'; } # (it ends in an error on purpose: see check.sql)
promises
rows | diff "$T/rows1" - && [ "$(count private.live_allowed)$(count private.live_sessions)$(q -At -c 'select people from private.live_pilot')" = 002 ] || no 'the checks left something behind'
echo 'ok: and the checks left nothing behind'
# the off switch with two phones in the middle of sending: neither position may land after it
q -c "insert into auth.users (id, email) select ('d0000000-0000-4000-8000-00000000000' || i)::uuid, 'busy' || i || '@example.com' from generate_series(1, 2) i" -c "insert into private.live_allowed (user_id, adult) select ('d0000000-0000-4000-8000-00000000000' || i)::uuid, true from generate_series(1, 2) i" -c "select private.live_off()" -c "select private.live_on()" > /dev/null
who() { echo "select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-00000000000$1', false), set_config('request.headers', '{\"x-rlt-live\":\"trial-2\",\"x-rlt-device\":\"$(printf "phone$1%.0s" $(seq 8))\"}', false);"; }
for i in 1 2; do q -c "$(who $i)" -c "set role authenticated" -c "select public.live_adult()" -c "select public.live_create('{\"kind\":\"share\",\"minutes\":60,\"name\":\"Busy\",\"color\":\"#3A86FF\"}')" > /dev/null; done
if q -1 -f check.sql > "$T/out" 2>&1 || ! grep -q 'STOP: sharing is on' "$T/out"; then no 'the checks ran while it was on'; fi
for i in 1 2; do echo "$(who $i) set role authenticated;" > "$T/busy$i"
  for n in $(seq 5000); do echo "select public.live_post(jsonb_build_object('lat', -34.9, 'lon', 138.6, 'at', extract(epoch from clock_timestamp()) * 1000));"; done >> "$T/busy$i"; psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f "$T/busy$i" > /dev/null 2> "$T/said$i" || true & done
sleep 0.4; [ "$(count private.live_positions)" = 2 ] || no 'nobody was sending, so this proves nothing'
q -f off.sql > /dev/null; [ "$(count private.live_positions)" = 0 ] || no 'a position landed after the off switch'; wait
grep -q live_off "$T/said1" && grep -q live_off "$T/said2" || no 'they had finished sending before the off switch'
[ "$(q -At -c 'select enabled from private.live_settings')" = f ] && [ "$(q -At -c 'select count(*) from private.live_positions')" = 0 ] || no 'the off switch'
echo 'ok: the off switch works, even with two phones in the middle of sending'
bash together.sh; TIMES=2 bash flood.sh
q -c "delete from auth.users where id::text like 'd0000000%'"
q -f remove.sql 2> /dev/null
rows | diff "$T/rows0" - || no 'a row changed when it was taken out'
shape | diff "$T/shape0" - || no 'something was left behind or lost'
echo 'ok: taken out, and the database is identical to the start'
if q -f remove.sql > /dev/null 2>&1; then no 'ran where there is nothing to remove'; fi
echo 'PASSED: beside the family data, on made-up data'
