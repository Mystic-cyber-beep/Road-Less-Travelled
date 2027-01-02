#!/usr/bin/env bash
# What only shows when two things happen at the same moment: real connections, in every order, on a throwaway LOCAL database.
#   together.sh [migration.sql] [trial.sql]     (other files: to show that an older version fails it)
set -euo pipefail
cd "$(dirname "$0")"
case "${PGHOST:-/}" in /*|localhost|127.0.0.1) ;; *) echo "local PostgreSQL only"; exit 1;; esac
M=${1:-../migrations/20261228_live_sharing.sql}; L=${2:-trial.sql}
DB=rlt_together_$$; T=$(mktemp -d); createdb "$DB"; trap 'dropdb --if-exists --force "$DB"; rm -rf "$T"' EXIT
q() { psql -X -q -At -v ON_ERROR_STOP=1 -d "$DB" "$@"; }
no() { echo "FAILED: $1"; BAD=1; }; BAD=
{ q -f ../tests/stubs.sql; q -f ../schema.sql; q -f "$M"; q -f "$L"; } > /dev/null 2>&1
id() { echo "d0000000-0000-4000-8000-00000000000$1"; }
as() { echo "set application_name = 'phone$1'; select set_config('request.jwt.claim.sub', '$(id "$1")', false), set_config('request.headers', '{\"x-rlt-live\":\"trial-2\",\"x-rlt-device\":\"$(printf "phone$1%.0s" $(seq 8))\"}', false); set role authenticated;"; }
q -c "insert into auth.users (id, email) select ('d0000000-0000-4000-8000-00000000000' || i)::uuid, 'busy' || i || '@example.com' from generate_series(1, 3) i" > /dev/null
name() { q -c "insert into private.live_allowed (user_id, adult) values ('$(id "$1")', true) on conflict do nothing"; }
name 1; name 2; q -c "select private.live_off()" -c "select private.live_on()" > /dev/null
for i in 1 2; do q -c "$(as $i)" -c "select public.live_adult()" > /dev/null; done
waiting() { for _ in $(seq 100); do [ "$(q -c "select count(*) from pg_stat_activity where application_name = '$1' and wait_event_type = 'Lock'")" = 0 ] || return 0; sleep 0.05; done; return 1; }
left() { q -c "select (select count(*) from private.live_sessions where host = '$(id 2)' and ended_at is null) + (select count(*) from private.live_members where user_id = '$(id 2)' and status not in ('left', 'removed')) + (select count(*) from private.live_positions where user_id = '$(id 2)')"; }
# A phone is in the middle of a call (its transaction is still open) when its owner is taken off the list, and the other way round
off() { echo "set application_name = 'lead'; delete from private.live_allowed where user_id = '$(id 2)';"; }
both() { # what the phone does
  q -c "$(off | tr -d '\n') select 1" > /dev/null; name 2; q -c "$(as 2)" -c 'select public.live_adult()' > /dev/null
  { as 2; echo "begin; $2; select pg_sleep(0.6); commit;"; } | psql -X -q -d "$DB" > /dev/null 2>&1 & sleep 0.25
  off | q > /dev/null 2>&1; wait; [ "$(left)" = 0 ] || no "$1, and then taken off the list: still there afterwards"
  name 2; q -c "$(as 2)" -c 'select public.live_adult()' > /dev/null
  { echo "begin;"; off; echo "select pg_sleep(0.6); commit;"; } | psql -X -q -d "$DB" > /dev/null 2>&1 & sleep 0.25
  { as 2; echo "$2;"; } | psql -X -q -d "$DB" > /dev/null 2>&1 || true; wait; [ "$(left)" = 0 ] || no "taken off the list, and $1 at that moment: got in"
  q -c "select count(*) from private.live_adults where user_id = '$(id 2)'" | grep -qx 0 || echo "  (a tick is left after $1)"
  if { as 2; echo "select public.live_read();"; } | q > /dev/null 2>&1; then no "$1: taken off the list, and can still read"; fi; }
SHARE="select public.live_create('{\"kind\":\"share\",\"minutes\":60,\"name\":\"Busy\",\"color\":\"#3A86FF\"}')"
both 'saying they are an adult' 'select public.live_adult()'
both 'starting to share' "$SHARE"
both 'starting to share and sending' "$SHARE; select public.live_post(jsonb_build_object('lat', -34.9, 'lon', 138.6, 'at', extract(epoch from clock_timestamp()) * 1000))"
[ -n "$BAD" ] || echo 'ok: taken off the list in the middle of any call, in either order: out, and stays out'
# the same with the off switch
name 2; q -c "$(as 2)" -c 'select public.live_adult()' > /dev/null
{ as 2; echo "begin; $SHARE; select pg_sleep(0.6); commit;"; } | psql -X -q -d "$DB" > /dev/null 2>&1 & sleep 0.25
q -c "select private.live_off()" > /dev/null; wait
[ "$(q -c 'select count(*) from private.live_sessions where ended_at is null')" = 0 ] || no 'started at the very moment it was switched off: still there'
# somebody with a tick who isn't named: it must refuse to go on
q -c "alter table private.live_adults disable trigger user" -c "insert into private.live_adults (user_id) values ('$(id 3)') on conflict do nothing" -c "alter table private.live_adults enable trigger user" > /dev/null
if q -c "select private.live_on()" > /dev/null 2>&1; then no 'switched on with somebody ticked who is not on the list'; fi
[ -z "$BAD" ] || exit 1
echo 'PASSED: at the same moment'
