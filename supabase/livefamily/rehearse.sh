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

# a person at the keyboard: gives these answers, one a question. What is printed goes to $T/out, what is only on the screen to $T/screen
by_hand() { local a=$1; shift; python3 - "$T" "$a" "$@" <<'PY'
import os, pty, sys
T, answers, cmd = sys.argv[1], sys.argv[2].split(), sys.argv[3:]
pid, fd = pty.fork()
if pid == 0:
    out = os.open(T + '/out', os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600); os.dup2(out, 1); os.dup2(out, 2); os.execvp(cmd[0], cmd)
seen = b''; n = 0
while True:
    try: got = os.read(fd, 4096)
    except OSError: break
    if not got: break
    seen += got
    while seen.count(b'yes or no: ') > n: os.write(fd, (answers[n] if n < len(answers) else answers[-1]).encode() + b'\n'); n += 1
open(T + '/screen', 'wb').write(seen)
code = os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1]); print(open(T + '/out').read(), end=''); sys.exit(code)
PY
}

# the made-up server: a family with journeys, sign-in addresses, one of them not confirmed yet
q -f ../tests/stubs.sql 2> /dev/null; q -f ../schema.sql 2> /dev/null
q -c "create schema vault; create table vault.secrets (id int); alter table auth.users add column email_confirmed_at timestamptz, add column created_at timestamptz default now(); create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, created_at timestamptz default now())"
grep -viE '^\s*(rollback|begin)\s*;' ../tests/rls_test.sql | sed -E 's/00000000-0000-0000-0000-00000000000/e0000000-0000-0000-0000-00000000000/g; s/(1{8}|2{8})-/e\1-/g; s/e1{8}-/e1111111-/g; s/e2{8}-/e2222222-/g' > "$T/p.sql"; q -f "$T/p.sql" > /dev/null 2>&1
q -c "insert into auth.users (id, email, email_confirmed_at) select gen_random_uuid(), 'adult' || i || '@example.com', now() from generate_series(1, 16) i" -c "insert into auth.users (id, email) values (gen_random_uuid(), 'unconfirmed@example.com')"
B="$T/b.enc $T/b.key"; N=0
fresh() { N=$((N + 1)); B="$T/b$N.enc $T/b.key"; } # a copy is never written over: each gets its own name
printf 'adult1@example.com\nadult2@example.com\n' > "$T/two"; printf 'adult3@example.com\n' > "$T/third"; echo 'unconfirmed@example.com' > "$T/unconfirmed"; echo 'nobody@example.com' > "$T/nobody"
seq 3 15 | sed 's/.*/adult&@example.com/' > "$T/thirteen"; echo 'adult16@example.com' > "$T/sixteenth"; echo 'adult2@example.com' > "$T/second"

step "0. Nothing happens by accident"
stops 'say which server' env -u RLT_LOCAL_DB python3 pilot.py on
stops 'not the Road Less Travelled server' env -u RLT_LOCAL_DB RLT_REAL_SERVER=another python3 pilot.py on
step "1. Backup"
stops 'outside the project' python3 backup.py take "$PWD/b.enc" "$T/b.key"; stops 'outside the project' python3 backup.py take "$T/b.enc" "$PWD/../../b.key"
mkdir -p "$T/repo/.git" "$T/repo/in"; stops 'outside any folder git' python3 backup.py take "$T/repo/in/b.enc" "$T/b.key"; [ ! -e "$T/b.key" ] || no 'a key was made'
python3 backup.py take $B; stops 'never written over' python3 backup.py take $B
stops 'has not been proved' python3 pilot.py add $B
step "2. Put back, compared, and live sharing tried on the copy"; python3 backup.py prove $B
head -c 32 /dev/urandom | base64 > "$T/wrong.key"; if python3 backup.py prove "$T/b.enc" "$T/wrong.key" > /dev/null 2>&1; then no 'opened with the wrong key'; fi; echo 'ok: the wrong key opens nothing'
step "3. Add it, switched off"
q -c "insert into public.profiles (id, display_name) select id, 'New' from auth.users where email = 'adult9@example.com'" # a phone backs up in between
stops 'changed since the backup' python3 pilot.py add $B
fresh; python3 backup.py take $B > /dev/null; stops 'has not been proved' python3 pilot.py add $B
python3 backup.py prove $B > /dev/null; echo 'ok: taken and proved again'
python3 pilot.py add $B; stops 'already there' python3 pilot.py add $B
step "4. Compare"; python3 backup.py compare $B
q -c "alter table public.explored_pieces disable trigger explored_touch"; stops 'trigger explored_pieces.explored_touch' python3 backup.py compare $B; q -c "alter table public.explored_pieces enable trigger explored_touch"; python3 backup.py compare $B > /dev/null
q -c "grant update (display_name) on public.profiles to anon"; stops 'profiles.display_name for anon' python3 backup.py compare $B; q -c "revoke update (display_name) on public.profiles from anon"
step "5. Every promise, with made-up people"; python3 pilot.py check
step "6. The two names"
stops 'fewer than two' python3 pilot.py on
q -c "insert into public.profiles (id, display_name) select id, 'Person One' from auth.users where email = 'adult1@example.com'"
stops 'at a keyboard' setsid -w python3 pilot.py allow "$T/two"
stops '0 accounts' by_hand yes python3 pilot.py allow "$T/nobody"; stops 'not confirmed' by_hand yes python3 pilot.py allow "$T/unconfirmed"
stops 'not the person meant' by_hand "yes yes no" python3 pilot.py allow "$T/two"; stops 'may not be on the list' by_hand "yes no" python3 pilot.py allow "$T/two"
[ "$(q -At -c 'select count(*) from private.live_allowed')" = 0 ] || no 'somebody was added although the answer was no'
by_hand yes python3 pilot.py allow "$T/two"; grep -q 'Person One' "$T/screen" && ! grep -q 'adult1@' "$T/screen" && ! grep -qE '@|Person' "$T/out" || no 'who it is: on the screen only, and never the whole address'
echo 'ok: each was shown and asked about on the screen, and nothing of it was printed'
stops 'live_list_full' by_hand yes python3 pilot.py allow "$T/third"
step "   One sign-in each"
stops 'exactly one sign-in' python3 pilot.py signins
q -c "insert into auth.sessions (user_id, created_at) select id, now() - interval '5 minutes' from auth.users where email in ('adult1@example.com', 'adult2@example.com')"; stops 'exactly one sign-in' python3 pilot.py signins
q -c "update auth.sessions set created_at = now() - interval '62 minutes'" -c "insert into auth.sessions (user_id, created_at) select id, now() - interval '3 days' from auth.users where email = 'adult2@example.com'"; stops 'exactly one sign-in' python3 pilot.py on
q -c "delete from auth.sessions where created_at < now() - interval '1 day'"; python3 pilot.py signins
step "7. On"; stops 'try the off switch first' python3 pilot.py on; python3 pilot.py off; python3 pilot.py on; stops "the server says" python3 pilot.py check
as() { q -At -c "select set_config('request.jwt.claim.sub', (select id::text from auth.users where email = '$1'), false), set_config('request.headers', json_build_object('x-rlt-live', 'trial-2', 'x-rlt-device', repeat('$1', 2))::text, false)" -c "set role authenticated" -c "$2" | tail -1; }
as adult1@example.com "select public.live_adult()"; as adult2@example.com "select public.live_adult()"
CODE=$(as adult1@example.com "select public.live_create('{\"kind\":\"share\",\"minutes\":60,\"name\":\"One\",\"color\":\"#3A86FF\"}')->>'code'")
as adult1@example.com "select public.live_post(jsonb_build_object('lat', -34.9, 'lon', 138.6, 'at', extract(epoch from now()) * 1000))" > /dev/null
as adult2@example.com "select public.live_join('$CODE', '{\"name\":\"Two\",\"color\":\"#3A86FF\"}')" > /dev/null
as adult2@example.com "select public.live_read()" | grep -q '34.9' || no 'the two cannot see each other'; echo 'ok: one sees the other'
if as adult3@example.com "select public.live_read()" > /dev/null 2>&1; then no 'a third person got in'; fi; echo 'ok: a third person is refused'
python3 pilot.py status
step "8. Off, and compare"; python3 pilot.py off; python3 pilot.py off; python3 backup.py compare $B
step "9. Later, with its own yes: up to fifteen"
D=$(TZ=Australia/Adelaide date +%F); stops 'has not been proved' python3 pilot.py more 12 "$D" "$T/wrong" "$T/b.key"
fresh; python3 backup.py take $B; python3 backup.py prove $B
stops 'needs its own yes' python3 pilot.py more 12 2020-01-01 $B; stops 'between 2 and 15' python3 pilot.py more 16 "$D" $B
stops 'later day than the test of two' python3 pilot.py more 15 "$D" $B
q -c "update private.live_pilot set tested_on = tested_on - 1" # the next day
stops 'changed since the backup' env RLT_LOCAL_DB=$DB bash -c "psql -Xq -d $DB -c \"insert into public.profiles (id, display_name) select id, 'Later' from auth.users where email = 'adult10@example.com'\" && python3 pilot.py more 15 $D $B"
fresh; python3 backup.py take $B > /dev/null; python3 backup.py prove $B > /dev/null; echo 'ok: taken and proved again'
python3 pilot.py more 15 "$D" $B
by_hand yes python3 pilot.py allow "$T/thirteen"; stops 'live_list_full' by_hand yes python3 pilot.py allow "$T/sixteenth"
stops 'exactly one sign-in' python3 pilot.py on
q -c "delete from auth.sessions" -c "insert into auth.sessions (user_id, created_at) select user_id, now() - interval '2 hours' from private.live_allowed"
python3 pilot.py off; python3 pilot.py on; stops 'the server says' python3 pilot.py more 15 "$D" $B
step "   Nobody presses off"
q -c "update private.live_settings set on_until = now() - interval '1 second'"; python3 pilot.py status | grep -q '"on": false' || no 'still on'; python3 pilot.py tidy; python3 pilot.py status | grep -q '"kept": 0' || no 'something was kept'
echo 'ok: after three hours it is off by itself, and tidy clears it away'
python3 pilot.py drop "$T/second"; python3 pilot.py off
step "10. Take it all out"; python3 pilot.py remove $B; stops 'not there' python3 pilot.py remove $B
echo; echo 'PASSED: the whole switch-on, on a made-up server on this computer'
