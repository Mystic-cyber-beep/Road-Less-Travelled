#!/usr/bin/env bash
# Off, drop, remove and Stop have to get through however busy one phone keeps the server. On a throwaway LOCAL database:
# 8, 15 and 20 connections of one listed account make calls back to back, never pausing, whatever they are answered.
#   flood.sh [migration.sql] [trial.sql] [remove.sql]     (other files: to show that an older version fails it.)   TIMES=5: how often each
set -euo pipefail
cd "$(dirname "$0")"
case "${PGHOST:-/}" in /*|localhost|127.0.0.1) ;; *) echo "local PostgreSQL only"; exit 1;; esac
M=${1:-../migrations/20261228_live_sharing.sql}; L=${2:-trial.sql}; R=${3:-remove.sql}; MOST=10 # seconds: longer than that, and it has failed
DB=rlt_flood_$$; T=$(mktemp -d); F=; createdb "$DB"; trap '[ -z "$F" ] || kill $F 2> /dev/null || true; wait 2> /dev/null || true; dropdb --if-exists --force "$DB"; rm -rf "$T"' EXIT
q() { psql -X -q -At -v ON_ERROR_STOP=1 -d "$DB" "$@"; }
BAD=
add() { { q -f "$M"; q -f "$L"; } > /dev/null 2>&1; }
{ q -f ../tests/stubs.sql; q -f ../schema.sql; } > /dev/null 2>&1; add
id() { echo "d0000000-0000-4000-8000-00000000000$1"; }
as() { echo "select set_config('request.jwt.claim.sub', '$(id "$1")', false), set_config('request.headers', '{\"x-rlt-live\":\"trial-2\",\"x-rlt-device\":\"$(printf "phone$1%.0s" $(seq 8))\"}', false); set role authenticated;"; }
q -c "insert into auth.users (id, email) select ('d0000000-0000-4000-8000-00000000000' || i)::uuid, 'busy' || i || '@example.com' from generate_series(1, 2) i" > /dev/null
phone() { { as "$1"; echo "$2;"; } | q 2> /dev/null | tail -1; }
# 1 has a meet-up with 2, both sharing; 2 is the busy one. One call each, and everything that can be called in a hurry
ready() { q -c "insert into private.live_allowed (user_id, adult) select id, true from auth.users where email like 'busy%' on conflict do nothing" -c "select private.live_off()" -c "select private.live_on()" > /dev/null
  for i in 1 2; do phone $i 'select public.live_adult()' > /dev/null; done
  code=$(phone 1 "select public.live_create('{\"kind\":\"meet\",\"minutes\":60,\"sharing\":true,\"name\":\"One\",\"color\":\"#3A86FF\"}')->>'code'")
  MEET=$(phone 2 "select public.live_join('$code', '{\"name\":\"Busy\",\"color\":\"#3A86FF\"}')"); phone 2 "select public.live_sharing('$MEET', true)" > /dev/null
  phone 1 "$POST" > /dev/null; [ "$(q -c 'select count(*) from private.live_positions')" = 1 ] || { echo 'FAILED: not set up'; exit 1; }; }
POST="select public.live_post(jsonb_build_object('lat', -34.9, 'lon', 138.6, 'at', extract(epoch from clock_timestamp()) * 1000))"
call() { echo "do \$\$ begin perform $1; exception when others then null; end \$\$;"; } # refused, or not there any more: on with the next
for n in post adult read create hide; do case $n in
  post) c="${POST#select }";; create) c="public.live_create('{\"kind\":\"share\",\"minutes\":5,\"name\":\"Busy\",\"color\":\"#3A86FF\"}')";; *) c="public.live_$n()";; esac; call "$c" > "$T/$n"; done
flood() { PGOPTIONS="-c request.jwt.claim.sub=$(id 2) -c request.headers={\"x-rlt-live\":\"trial-2\",\"x-rlt-device\":\"$(printf 'phone2%.0s' $(seq 8))\"} -c role=authenticated" \
    pgbench -n -c "$1" -j 2 -T 60 -f "$T/post@12" -f "$T/adult@4" -f "$T/read@2" -f "$T/create@1" -f "$T/hide@1" "$DB" > "$T/out" 2>&1 & F=$!
  sleep 0.7; for _ in $(seq 40); do [ "$(q -c "select count(*) from private.live_positions where user_id = '$(id 2)'")" = 0 ] || return 0; sleep 0.05; done # (it also hides now and then)
  cat "$T/out"; echo 'FAILED: nobody was busy, so this proves nothing'; exit 1; }
calm() { kill -0 $F 2> /dev/null || { cat "$T/out"; echo 'FAILED: they were no longer busy'; exit 1; }; kill $F; wait $F 2> /dev/null || true; F=
  for _ in $(seq 100); do [ "$(q -c "select count(*) from pg_stat_activity where datname = '$DB' and application_name = 'pgbench'")" = 0 ] && return; sleep 0.05; done; }
none() { [ "$(q -c "$1")" = 0 ] || { echo "FAILED: $2"; BAD=1; }; }
try() { # name, connections, command
  local was=$EPOCHREALTIME; if ! timeout -k 1 $MOST bash -c "$3" > "$T/said" 2>&1; then GOT=; grep -m1 ERROR "$T/said" || true; else GOT=1; fi
  took=$(( (${EPOCHREALTIME/./} - ${was/./}) / 1000 )); [ -n "$GOT" ] && in=$((in + 1)); [ $took -le $slow ] || slow=$took; }
P="psql -X -q -v ON_ERROR_STOP=1 -d $DB"
for what in Stop off drop remove; do for n in 8 15 20; do in=0 slow=0
  for _ in $(seq "${TIMES:-5}"); do ready; flood $n
    case $what in
      Stop) { as 1; echo "select public.live_leave('$MEET', true);"; } > "$T/stop"; try Stop $n "$P -f $T/stop";;
      off) try off $n "$P -f off.sql";;
      drop) try drop $n "$P -c \"select private.live_disallow('busy2@example.com')\"";;
      remove) try remove $n "$P -f $R";;
    esac
    [ -z "$GOT" ] || case $what in
      Stop) none "select count(*) from private.live_positions where session_id = '$MEET'" 'stopped, and still there';;
      off) none 'select (select count(*) from private.live_positions) + (select count(*) from private.live_sessions)' 'off, and something is still there';;
      drop) none "select count(*) from private.live_positions where user_id = '$(id 2)'" 'taken off the list, and still there'; [ "$(q -c "select count(*) from private.live_positions where user_id = '$(id 1)'")" = 1 ] || { echo 'FAILED: the other one was ended too'; BAD=1; };;
      remove) none "select count(*) from pg_class where relname like 'live\\_%'" 'taken out, and something is still there';;
    esac
    calm; [ "$what" != remove ] || [ -z "$GOT" ] || add
  done
  echo "$([ $in = "${TIMES:-5}" ] && echo ok || echo FAILED): $what, with $n connections of one account calling back to back: $in of ${TIMES:-5} got through, the slowest in $slow ms"; [ $in = "${TIMES:-5}" ] || BAD=1
done; done
[ -z "$BAD" ] || exit 1
echo 'PASSED: off, drop, remove and Stop get through'
