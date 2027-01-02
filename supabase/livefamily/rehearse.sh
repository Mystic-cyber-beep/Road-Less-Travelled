#!/usr/bin/env bash
# The whole switch-on, start to finish, on a made-up server on THIS computer: the same commands as on the day, in the same
# order, and every mistake that should be stopped is made on purpose. Never the real server. Needs root (the restored copy runs as postgres).
set -euo pipefail
cd "$(dirname "$0")"
case "${PGHOST:-/}" in /*|localhost|127.0.0.1) ;; *) echo "local PostgreSQL only"; exit 1;; esac
unset RLT_REAL_SERVER; export RLT_LOCAL_DB=rlt_rehearsal_$$ PYTHONDONTWRITEBYTECODE=1; T=$(mktemp -d); DB=$RLT_LOCAL_DB
createdb "$DB"; trap 'dropdb --if-exists --force "$DB"; rm -rf "$T"' EXIT
q() { psql -X -q -v ON_ERROR_STOP=1 -d "$DB" "$@"; }
no() { echo "FAILED: $1"; exit 1; }
step() { echo; echo "— $*"; }
stops() { local want=$1; shift; if "$@" > "$T/said" 2>&1; then no "this should have been stopped: $*"; fi; grep -q "$want" "$T/said" || { cat "$T/said"; no "stopped, but not for the right reason: $*"; }; echo "ok: stopped, as it should be: $(grep -m1 STOP "$T/said" | cut -c1-150)"; }

# the made-up server: a family with journeys, sign-in addresses, one of them not confirmed yet
q -f ../tests/stubs.sql 2> /dev/null; q -f ../schema.sql 2> /dev/null
q -c "create schema vault; create table vault.secrets (id int); alter table auth.users add column email_confirmed_at timestamptz"
grep -viE '^\s*(rollback|begin)\s*;' ../tests/rls_test.sql | sed -E 's/00000000-0000-0000-0000-00000000000/e0000000-0000-0000-0000-00000000000/g; s/(1{8}|2{8})-/e\1-/g; s/e1{8}-/e1111111-/g; s/e2{8}-/e2222222-/g' > "$T/p.sql"; q -f "$T/p.sql" > /dev/null 2>&1
q -c "insert into auth.users (id, email, email_confirmed_at) select gen_random_uuid(), 'adult' || i || '@example.com', now() from generate_series(1, 16) i" -c "insert into auth.users (id, email) values (gen_random_uuid(), 'unconfirmed@example.com')"
B="$T/b.enc $T/b.key"
printf 'adult1@example.com\nadult2@example.com\n' > "$T/two"; printf 'adult3@example.com\n' > "$T/third"; echo 'unconfirmed@example.com' > "$T/unconfirmed"; echo 'nobody@example.com' > "$T/nobody"
seq 3 15 | sed 's/.*/adult&@example.com/' > "$T/thirteen"; echo 'adult16@example.com' > "$T/sixteenth"; echo 'adult2@example.com' > "$T/second"

step "0. Nothing happens by accident"
stops 'say which server' env -u RLT_LOCAL_DB python3 pilot.py on
stops 'not the Road Less Travelled server' env -u RLT_LOCAL_DB RLT_REAL_SERVER=another python3 pilot.py on
step "1. Backup"; python3 backup.py take $B
step "2. Put back, compared, and live sharing tried on the copy"; python3 backup.py prove $B
head -c 32 /dev/urandom | base64 > "$T/wrong.key"; if python3 backup.py prove "$T/b.enc" "$T/wrong.key" > /dev/null 2>&1; then no 'opened with the wrong key'; fi; echo 'ok: the wrong key opens nothing'
step "3. Add it, switched off"
q -c "insert into public.profiles (id, display_name) select id, 'New' from auth.users where email = 'adult9@example.com'" # a phone backs up in between
stops 'changed since the backup' python3 pilot.py add $B
python3 backup.py take $B > /dev/null; python3 backup.py prove $B > /dev/null; echo 'ok: taken and proved again'
python3 pilot.py add $B; stops 'already there' python3 pilot.py add $B
step "4. Compare"; python3 backup.py compare $B
step "5. Every promise, with made-up people"; python3 pilot.py check
step "6. The two names"
stops 'fewer than two' python3 pilot.py on
stops '0 accounts' python3 pilot.py allow "$T/nobody"; stops 'not confirmed' python3 pilot.py allow "$T/unconfirmed"
python3 pilot.py allow "$T/two"; stops 'live_list_full' python3 pilot.py allow "$T/third"
step "7. On"; python3 pilot.py on; stops "the server says" python3 pilot.py check
as() { q -At -c "select set_config('request.jwt.claim.sub', (select id::text from auth.users where email = '$1'), false)" -c "set role authenticated" -c "$2" | tail -1; }
as adult1@example.com "select public.live_adult()"; as adult2@example.com "select public.live_adult()"
CODE=$(as adult1@example.com "select public.live_create('{\"kind\":\"share\",\"minutes\":60,\"name\":\"One\",\"color\":\"#3A86FF\"}')->>'code'")
as adult1@example.com "select public.live_post(jsonb_build_object('lat', -34.9, 'lon', 138.6, 'at', extract(epoch from now()) * 1000))" > /dev/null
as adult2@example.com "select public.live_join('$CODE', '{\"name\":\"Two\",\"color\":\"#3A86FF\"}')" > /dev/null
as adult2@example.com "select public.live_read()" | grep -q '34.9' || no 'the two cannot see each other'; echo 'ok: one sees the other'
if as adult3@example.com "select public.live_read()" > /dev/null 2>&1; then no 'a third person got in'; fi; echo 'ok: a third person is refused'
python3 pilot.py status
step "8. Off, and compare"; python3 pilot.py off; python3 pilot.py off; python3 backup.py compare $B
step "9. Later, with its own yes: up to fifteen"
stops 'needs its own yes' python3 pilot.py more 12 2020-01-01; stops 'between 2 and 15' python3 pilot.py more 16 "$(date +%F)"
python3 pilot.py more 15 "$(date +%F)"
python3 pilot.py allow "$T/thirteen"; stops 'live_list_full' python3 pilot.py allow "$T/sixteenth"
python3 pilot.py check; python3 pilot.py on; stops 'switch it off first' python3 pilot.py more 15 "$(date +%F)"
python3 pilot.py drop "$T/second"; python3 pilot.py off
step "10. Take it all out"; python3 pilot.py remove $B; stops 'not there' python3 pilot.py remove $B
echo; echo 'PASSED: the whole switch-on, on a made-up server on this computer'
