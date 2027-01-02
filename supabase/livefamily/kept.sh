#!/usr/bin/env bash
# Steps 3 to 5 of docs/BACKUP_SWITCH_ON.md, as written there, on a made-up server on THIS computer. Then everything that must stop
# step 5 is done on purpose, one at a time. Never the real server. Needs root (the restored copy runs as postgres).
set -euo pipefail
cd "$(dirname "$0")"
case "${PGHOST:-/}" in /*|localhost|127.0.0.1) ;; *) echo "local PostgreSQL only"; exit 1;; esac
unset RLT_REAL_SERVER; export RLT_LOCAL_DB=rlt_kept_$$ PYTHONDONTWRITEBYTECODE=1; T=$(mktemp -d); DB=$RLT_LOCAL_DB
createdb "$DB"; trap 'dropdb --if-exists --force "$DB"; rm -rf "$T"' EXIT
q() { psql -X -q -v ON_ERROR_STOP=1 -d "$DB" "$@"; }
no() { echo "FAILED: $1"; exit 1; }
B="$T/b.enc $T/b.key"
same() { python3 backup.py compare $B kept > "$T/said" 2>&1 || { cat "$T/said"; no "$1"; }; grep -q "$2" "$T/said" || { cat "$T/said"; no "$1: it says something else"; }; echo "ok: $1"; }
# stops <what> <how it is named> <how many lines> <do it> <undo it>
stops() { q -c "$4" > /dev/null; if python3 backup.py compare $B kept > "$T/said" 2>&1; then no "not stopped: $1"; fi
  grep -qF "$2" "$T/said" && [ "$(grep -c '^  ' "$T/said")" = "$3" ] && grep -q '^STOP' "$T/said" || { cat "$T/said"; no "stopped, but it doesn't say rightly why: $1"; }
  ! grep -qE 'adult1@|Made-up secret|7.25' "$T/said" || no "it printed what is in a row: $1"
  echo "ok: stopped: $1 —$(grep -m1 -F "$2" "$T/said")"; q -c "$5" > /dev/null; same "and put right, it passes again" 'every row of'; }

q -f ../tests/stubs.sql 2> /dev/null; q -f ../schema.sql 2> /dev/null
q -c "create schema vault; create table vault.secrets (id int)" \
  -c "insert into auth.users (id, email) select ('e0000000-0000-0000-0000-00000000000' || i)::uuid, 'adult' || i || '@example.com' from generate_series(1, 3) i" \
  -c "insert into public.profiles (id, display_name) select id, 'Made-up secret' from auth.users" \
  -c "insert into public.journeys (id, user_id, started_at, title) select ('a0000000-0000-0000-0000-00000000000' || i)::uuid, 'e0000000-0000-0000-0000-000000000001', now(), 'Made-up secret ' || i from generate_series(1, 4) i"
echo '— step 3'; python3 backup.py take $B; python3 backup.py prove $B > "$T/said" || { cat "$T/said"; no 'prove'; }; tail -1 "$T/said"
same 'before the step: nothing of it, and nothing changed' 'nothing of this step'
echo '— step 4'; q --single-transaction -f ../migrations/20270102_kept_online.sql 2> /dev/null
echo '— step 5'; python3 backup.py compare $B kept
[ "$(sed -n 's/^ok: of this step all \([0-9]*\) .*/\1/p' <(python3 backup.py compare $B kept))" = 74 ] || no 'the list isn’t what the step makes'
# the live-sharing use, which doesn't know of this step, still stops at it, and now names all of it
if python3 backup.py compare $B > "$T/said" 2>&1; then no 'without "kept" it let the step through'; fi; grep -q '^STOP: structure: 71 differ: ' "$T/said" && grep -q 'kept_trip_gone' "$T/said" && grep -q 'kept_settings' "$T/said" || { cat "$T/said"; no 'without "kept"'; }; echo 'ok: without "kept" it stops, and names all 71'

# the next copy, taken with the step there (step 8): it can be put back too
python3 backup.py take "$T/next.enc" "$T/b.key" > /dev/null; python3 backup.py prove "$T/next.enc" "$T/b.key" > "$T/said" || { cat "$T/said"; no 'a copy with the step in it'; }
python3 backup.py compare "$T/next.enc" "$T/b.key" kept > "$T/said" || { cat "$T/said"; no 'compared with a copy that has the step in it'; }; echo 'ok: a copy taken after the step can be put back, and compared'
echo '— what must stop it'
J="a0000000-0000-0000-0000-000000000001"
q -c "create table public.zz_was as select * from public.journeys" -c "revoke all on public.zz_was from public"; q -c "create schema aside" -c "alter table public.zz_was set schema aside"
stops 'one changed row' 'changed: table public.journeys (4 → 4 rows)' 1 "update public.journeys set distance_m = 7.25 where id = '$J'" "update public.journeys j set distance_m = w.distance_m, updated_at = w.updated_at from aside.zz_was w where w.id = j.id and j.id = '$J'"
stops 'one lost row' 'changed: table public.journeys (4 → 3 rows)' 1 "delete from public.journeys where id = '$J'" "insert into public.journeys select * from aside.zz_was where id = '$J'"
stops 'the row of the old photo store' 'changed: table storage.buckets (1 → 1 rows)' 1 "update storage.buckets set public = true where id = 'photos'" "update storage.buckets set public = false where id = 'photos'"
OLD=$(q -At -c "select policyname from pg_policies where schemaname = 'public' and tablename = 'journeys' and cmd in ('SELECT', 'ALL') order by 1 limit 1"); USING=$(q -At -c "select qual from pg_policies where schemaname = 'public' and tablename = 'journeys' and policyname = '$OLD'")
stops 'one changed old rule' "changed: policy public.journeys.$OLD" 1 "alter policy \"$OLD\" on public.journeys using (true)" "alter policy \"$OLD\" on public.journeys using ($USING)"
DEF=$(q -At -c "select pg_get_functiondef('private.family_ids()'::regprocedure)")
stops 'one changed old function' 'changed: function private.family_ids()' 1 "alter function private.family_ids() volatile" "$DEF"
q -c "create function aside.f() returns trigger language plpgsql as 'begin return new; end'"
stops 'a new trigger on an old table' 'new: trigger journeys.kept_other' 1 "create trigger kept_other before insert on public.journeys for each row execute function aside.f()" "drop trigger kept_other on public.journeys"
stops 'an unexpected new table, though its name begins the same' 'new: table public.kept_other' 3 "create table public.kept_other (a int)" "drop table public.kept_other"
stops 'an unexpected new function' 'new: function kept_state(integer)' 1 "create function public.kept_state(a int) returns int language sql as 'select 1'; revoke all on function public.kept_state(int) from public" "drop function public.kept_state(int)"
stops 'a view' 'new: view public.kept_view' 1 "create view public.kept_view as select 1 a" "drop view public.kept_view"
stops 'an old table with one right more' 'changed: grant journeys' 1 "grant truncate on public.journeys to authenticated" "revoke truncate on public.journeys from authenticated"
stops 'part of the step missing' 'missing from the step: trigger journeys.kept_trip_gone' 1 "alter table public.journeys disable trigger user; alter table public.journeys enable trigger user; drop trigger kept_trip_gone on public.journeys" \
  "create trigger kept_trip_gone after delete on public.journeys referencing old table as gone for each statement execute function private.kept_trip_gone()"
q -c "update public.journeys set distance_m = 7.25 where id = '$J'" -c "delete from public.profiles where id = 'e0000000-0000-0000-0000-000000000003'" -c "create table public.zz_a (a int); create table public.zz_b (a int)"
if python3 backup.py compare $B kept > "$T/said" 2>&1; then no 'several at once'; fi; for n in 'table public.journeys' 'table public.profiles' 'table public.zz_a' 'table public.zz_b'; do grep -q "$n" "$T/said" || no "several at once: $n isn't named"; done; echo 'ok: several at once: every one is named'
q -c "drop table public.zz_a, public.zz_b" -c "update public.journeys j set distance_m = w.distance_m, updated_at = w.updated_at from aside.zz_was w where w.id = j.id"
q -c "insert into public.profiles select (json_populate_record(p, json_build_object('id', 'e0000000-0000-0000-0000-000000000003'))).* from public.profiles p where id = 'e0000000-0000-0000-0000-000000000002'"
echo '— taken out again'; q -f ../kept/remove.sql; same 'with its empty store still there' 'delete "kept" in the dashboard'
q -c "delete from storage.buckets where id = 'kept'"; same 'and without' 'nothing of this step is there$'; python3 backup.py compare $B > /dev/null; echo 'ok: without "kept" too'
echo; echo 'PASSED: steps 3 to 5, on a made-up server on this computer'
