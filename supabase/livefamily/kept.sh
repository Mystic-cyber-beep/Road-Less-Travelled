#!/usr/bin/env bash
# Steps 3 to 5 of docs/BACKUP_SWITCH_ON.md, as written there, on a made-up server on THIS computer. Then everything that must stop
# step 5 is done on purpose, one at a time. Never the real server. Needs root (the restored copy runs as postgres).
set -euo pipefail
cd "$(dirname "$0")"
case "${PGHOST:-/}" in /*|localhost|127.0.0.1) ;; *) echo "local PostgreSQL only"; exit 1;; esac
unset RLT_REAL_SERVER; export RLT_LOCAL_DB=rlt_kept_$$ PYTHONDONTWRITEBYTECODE=1; T=$(mktemp -d); DB=$RLT_LOCAL_DB
createdb "$DB"; trap 'dropdb --if-exists --force "$DB"; psql -Xqd postgres -c "drop role if exists rlt_kept_other_$$"; rm -rf "$T"' EXIT
q() { psql -X -q -v ON_ERROR_STOP=1 -d "$DB" "$@"; }
no() { echo "FAILED: $1"; exit 1; }
B="$T/b.enc $T/b.key"
same() { python3 backup.py compare $B kept > "$T/said" 2>&1 || { cat "$T/said"; no "$1"; }; grep -q "$2" "$T/said" || { cat "$T/said"; no "$1: it says something else"; }; echo "ok: $1"; }
# stops <what> <how it is named> <how many lines> <do it> <undo it>
stops() { q -c "$4" > /dev/null; if python3 backup.py compare $B kept > "$T/said" 2>&1; then no "not stopped: $1"; fi
  grep -qF "$2" "$T/said" && { [ "$3" = some ] || [ "$(grep -c '^  ' "$T/said")" = "$3" ]; } && grep -q '^STOP' "$T/said" || { cat "$T/said"; no "stopped, but it doesn't say rightly why: $1"; }
  ! grep -qE 'adult1@|Made-up secret|7.25' "$T/said" || no "it printed what is in a row: $1"
  echo "ok: stopped: $1 —$(grep -m1 -F "$2" "$T/said")"; q -c "$5" > /dev/null; python3 backup.py compare $B kept > "$T/said" 2>&1 || { cat "$T/said"; no "put right, it doesn't pass again: $1"; }; }
# refuses <why> <command…>
refuses() { local want=$1; shift; if "$@" > "$T/said" 2>&1; then no "this should have been refused: $*"; fi; grep -q "$want" "$T/said" || { cat "$T/said"; no "refused, but not for the right reason: $*"; }; echo "ok: refused: $(grep -m1 STOP "$T/said" | cut -c1-150)"; }

OTHER=rlt_kept_other_$$; psql -Xqd postgres -c "create role $OTHER" # as the real server has: a role that gets rights to all new things by itself
q -f ../tests/stubs.sql 2> /dev/null; q -f ../schema.sql 2> /dev/null
q -c "create schema aside; create function aside.f() returns trigger language plpgsql as 'begin return new; end'" -c "create schema vault; create table vault.secrets (id int)" -c "create sequence public.zz_count; create table public.zz_keep (a int); alter table public.zz_keep enable row level security" \
  -c "create schema cron; create table cron.job (jobid int, jobname text, schedule text, command text, active boolean); insert into cron.job values (1, 'nightly', '5 * * * *', 'select 1', true)" \
  -c "alter default privileges in schema public grant all on tables to anon, authenticated, $OTHER; alter default privileges in schema public grant execute on functions to anon, $OTHER; grant select on public.profiles to $OTHER" \
  -c "insert into auth.users (id, email) select ('e0000000-0000-0000-0000-00000000000' || i)::uuid, 'adult' || i || '@example.com' from generate_series(1, 3) i" \
  -c "insert into public.profiles (id, display_name) select id, 'Made-up secret' from auth.users" \
  -c "insert into public.journeys (id, user_id, started_at, title) select ('a0000000-0000-0000-0000-00000000000' || i)::uuid, 'e0000000-0000-0000-0000-000000000001', now(), 'Made-up secret ' || i from generate_series(1, 4) i"
echo '— step 3'; python3 backup.py take $B; python3 backup.py prove $B > "$T/said" || { cat "$T/said"; no 'prove'; }; tail -1 "$T/said"
same 'before the step: nothing of it, and nothing changed' 'nothing of this step'
refuses 'never written over' python3 backup.py take $B
env PGTZ=Asia/Tokyo PGOPTIONS='-c extra_float_digits=-3 -c datestyle=German -c search_path=pg_catalog' python3 backup.py compare $B > "$T/said" 2>&1 || { cat "$T/said"; no 'another time zone'; }; grep -q 'every row identical' "$T/said" || { cat "$T/said"; no 'another time zone'; }; echo 'ok: the same with another time zone, and other ways to write numbers, dates and names'
echo '— step 4'
refuses 'say which server' env -u RLT_LOCAL_DB python3 kept.py apply $B; refuses 'not the Road Less Travelled server' env -u RLT_LOCAL_DB RLT_REAL_SERVER=another python3 kept.py open
refuses 'it is not there' python3 kept.py open; python3 kept.py close
python3 kept.py status | grep -q "\"PostgreSQL\": $(q -At -c "select current_setting('server_version_num')::int / 10000")" || no 'which version'
echo '— a version it was not tried with, a run that was killed, and answers that never come'
python3 - $B "$T/v18.enc" <<'PY'
import base64, sys; sys.path.insert(0, '.'); import backup
d = backup.unseal(*sys.argv[1:3]); d['version'] = 'PostgreSQL 18.1 on x'; backup.seal(base64.b64decode(open(sys.argv[2]).read()), d, sys.argv[3])
PY
refuses 'PostgreSQL 18, and this was only tried with 16 and 17' python3 backup.py prove "$T/v18.enc" "$T/b.key"; [ ! -e "$T/v18.enc.proof" ] || no 'proved all the same'
old() { ls -d /dev/shm/rlt-restore-* 2> /dev/null | sort || true; }
old > "$T/shm0"; python3 backup.py prove $B > /dev/null 2>&1 & P=$!; for _ in $(seq 100); do L=$(old | comm -13 "$T/shm0" - | head -1); [ -n "$L" ] && [ -S "$L/.s.PGSQL.5432" ] && break; sleep 0.1; done
python3 -c "import sys; sys.path.insert(0, '.'); import backup; backup.clear_leftovers()" > /dev/null; [ -d "$L/d" ] || no 'it cleared one that is still at work'
kill -9 $P; wait $P 2> /dev/null || true; PG=$(head -1 "$L/d/postmaster.pid"); [ -d "$L" ] && kill -0 "$PG" || no 'nothing was left to clear'
python3 backup.py prove $B > "$T/said" || { cat "$T/said"; no 'after a killed one'; }; grep -q 'left in memory by a run that was stopped, is deleted' "$T/said" && [ ! -e "$L" ] && ! kill -0 "$PG" 2> /dev/null || no 'the readable copy of a killed run is still there'; echo 'ok: what a killed run left in memory is stopped and deleted, and one still at work is left alone'
python3 - <<'PY'
import contextlib, http.client, io, os, sys, urllib.error
os.environ.pop('RLT_LOCAL_DB'); sys.path.insert(0, '.'); import backup, pilot, kept
backup.WAIT = 0; page = b'<html><head><title>504 Gateway Time-out</title></head>' + b'<p>x</p>' * 500
class Body(io.BytesIO): pass
def http_(code, body): return lambda *a, **k: (_ for _ in ()).throw(urllib.error.HTTPError('u', code, 'x', {}, io.BytesIO(body)))
def raises(e): return lambda *a, **k: (_ for _ in ()).throw(e)
def said(f):
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        try: f(); return 'went on'
        except SystemExit: return out.getvalue()
lost = {'504': http_(504, page), '502': http_(502, b''), 'timed out': raises(TimeoutError()), 'cut off': raises(http.client.IncompleteRead(b'x')), 'reset': raises(ConnectionResetError()), 'a page instead': lambda *a, **k: Body(page), 'no name': raises(urllib.error.URLError('x'))}
for what, f in lost.items():
    backup.urllib.request.urlopen = f
    for step in (kept.close, kept.open_, lambda: pilot.do('select 1')):
        s = said(step)
        if not s.startswith('STOP: no answer') or 'may or may not have been done' not in s or '<' in s or len(s.splitlines()) != 1: sys.exit(f'FAILED: {what}: {s[:300]}')
    s = said(lambda: backup.ask('select 1'))
    if not s.startswith('STOP: no answer') or '<' in s or len(s.splitlines()) != 1: sys.exit(f'FAILED: looking, {what}: {s[:300]}')
backup.urllib.request.urlopen = http_(400, b'{"message": "Failed to run sql query: ERROR:  42P01: no such table"}')
if 'no such table' not in said(lambda: pilot.do('select 1')) or 'may or may not' in said(lambda: pilot.do('select 1')): sys.exit('FAILED: a plain no')
print('ok: a lost answer, a 504 or a page instead of one: one line that says it may or may not have been done')
PY
echo '— adding it'
mv "$T/b.enc.proof" "$T/aside"; refuses 'has not been proved' python3 kept.py apply $B; mv "$T/aside" "$T/b.enc.proof"
q -c "create table public.zz_new (a int)"; refuses '1 not as they should be\|not as they should be' python3 kept.py apply $B; q -c "drop table public.zz_new"
python3 kept.py apply $B; refuses 'already there' python3 kept.py apply $B
echo '— step 5'; python3 backup.py compare $B kept
# the live-sharing use, which doesn't know of this step, still stops at it, and now names all of it
if python3 backup.py compare $B > "$T/said" 2>&1; then no 'without "kept" it let the step through'; fi; grep -q '^STOP: structure: 71 differ: ' "$T/said" && grep -q 'kept_trip_gone' "$T/said" && grep -q 'kept_settings' "$T/said" || { cat "$T/said"; no 'without "kept"'; }; echo 'ok: without "kept" it stops, and names all 71'

# the next copy, taken with the step there (step 8), under its own name: it can be put back too
python3 backup.py take "$T/next.enc" "$T/b.key" > /dev/null; python3 backup.py prove "$T/next.enc" "$T/b.key" > "$T/said" || { cat "$T/said"; no 'a copy with the step in it'; }
python3 backup.py compare "$T/next.enc" "$T/b.key" kept > "$T/said" || { cat "$T/said"; no 'compared with a copy that has the step in it'; }; echo 'ok: a copy taken after the step can be put back, and compared'
echo '— what must stop it'
J="a0000000-0000-0000-0000-000000000001"
q -c "create table public.zz_was as select * from public.journeys" -c "revoke all on public.zz_was from public"; q -c "alter table public.zz_was set schema aside"
stops 'one changed row' 'changed: table public.journeys (4 → 4 rows: of those in the copy 0 gone, 1 changed)' 1 "update public.journeys set distance_m = 7.25 where id = '$J'" "update public.journeys j set distance_m = w.distance_m, updated_at = w.updated_at from aside.zz_was w where w.id = j.id and j.id = '$J'"
stops 'one lost row' 'changed: table public.journeys (4 → 3 rows: of those in the copy 1 gone, 0 changed)' 3 "delete from public.journeys where id = '$J'" "insert into public.journeys select * from aside.zz_was where id = '$J'; delete from public.kept_things; delete from private.kept_people"
stops 'the row of the old photo store' 'changed: table storage.buckets (' 1 "update storage.buckets set public = true where id = 'photos'" "update storage.buckets set public = false where id = 'photos'"
OLD=$(q -At -c "select policyname from pg_policies where schemaname = 'public' and tablename = 'journeys' and cmd in ('SELECT', 'ALL') order by 1 limit 1"); USING=$(q -At -c "select qual from pg_policies where schemaname = 'public' and tablename = 'journeys' and policyname = '$OLD'")
stops 'one changed old rule' "changed: policy public.journeys.$OLD" 1 "alter policy \"$OLD\" on public.journeys using (true)" "alter policy \"$OLD\" on public.journeys using ($USING)"
DEF=$(q -At -c "select pg_get_functiondef('private.family_ids()'::regprocedure)")
stops 'one changed old function' 'changed: function private.family_ids()' 1 "alter function private.family_ids() volatile" "$DEF"
stops 'a new trigger on an old table' 'new: trigger journeys.kept_other' 1 "create trigger kept_other before insert on public.journeys for each row execute function aside.f()" "drop trigger kept_other on public.journeys"
stops 'an unexpected new table, though its name begins the same' 'new: table kept_other' some "create table public.kept_other (a int)" "drop table public.kept_other"
echo '— what the step makes, changed'
fn() { q -At -c "select pg_get_functiondef('$1'::regprocedure)"; }
stops 'the read rule opened to all' 'not as the step makes it: policy public.kept_things.kept_read' 1 "alter policy kept_read on public.kept_things using (true)" "alter policy kept_read on public.kept_things using (user_id = (select auth.uid()))"
stops 'the protection of rows off' 'not as the step makes it: table kept_things' 1 "alter table public.kept_things disable row level security" "alter table public.kept_things enable row level security"
stops 'a function with another body' 'not as the step makes it: function private.kept_open()' 1 "create or replace function private.kept_open() returns boolean language sql stable security definer set search_path = '' as 'select true'" "$(fn 'private.kept_open()')"
stops 'a function for anybody' 'new: right to function private.kept_state() for anon' 1 "grant execute on function private.kept_state() to anon" "revoke execute on function private.kept_state() from anon"
stops 'the photo store public' 'not as the step makes it: the photo store kept, public' 1 "update storage.buckets set public = true where id = 'kept'" "update storage.buckets set public = false where id = 'kept'"
stops 'the store without its limit' 'not as the step makes it: the photo store kept, file_size_limit' 1 "update storage.buckets set file_size_limit = null where id = 'kept'" "update storage.buckets set file_size_limit = 1572864 where id = 'kept'"
stops 'open already' 'not closed: the setting open' 1 "update private.kept_settings set open = true" "update private.kept_settings set open = false"
stops 'another limit' 'not as the step makes it: the setting photos_each' 1 "update private.kept_settings set photos_each = 201" "update private.kept_settings set photos_each = 200"
stops 'another default' 'not as the step makes it: column kept_things.held' 1 "alter table public.kept_things alter held set default true" "alter table public.kept_things alter held set default false"
stops 'another constraint' 'not as the step makes it: constraint kept_things.kept_things_size_check' 1 "alter table public.kept_things drop constraint kept_things_size_check, add constraint kept_things_size_check check (size <= 900000)" "alter table public.kept_things drop constraint kept_things_size_check, add constraint kept_things_size_check check (size <= 600000)"
U=e0000000-0000-0000-0000-000000000002
stops 'somebody has something there' 'not empty: public.kept_things' 2 "insert into public.kept_things (user_id, kind, id, data) values ('$U', 'pin', 'x', '{}')" "delete from public.kept_things; delete from private.kept_people"
for E in 'public.journeys kept_trip_gone journeys' 'public.kept_things kept_stamp kept_things'; do read -r ON NAME AS <<< "$E"
  stops "$NAME switched off" "not as the step makes it: trigger $AS.$NAME" 1 "alter table $ON disable trigger $NAME" "alter table $ON enable trigger $NAME"; done
echo '— what was there, changed'
was() { stops "$1" "$2" 1 "$3" "$4"; }
was 'a check of an old table switched off' 'changed: trigger explored_pieces.explored_touch' "alter table public.explored_pieces disable trigger explored_touch" "alter table public.explored_pieces enable trigger explored_touch"
was 'one column for strangers' 'new: right to column profiles.display_name for anon' "grant select (display_name) on public.profiles to anon" "revoke select (display_name) on public.profiles from anon"
was 'a right for another role' "changed: right to table profiles for $OTHER" "grant delete on public.profiles to $OTHER" "revoke delete on public.profiles from $OTHER"
was 'a role in another' "new: member $OTHER of authenticated" "grant authenticated to $OTHER" "revoke authenticated from $OTHER"
was 'a role that no rule holds' "changed: role $OTHER" "alter role $OTHER bypassrls" "alter role $OTHER nobypassrls"
was 'the steps of a counter' 'changed: counter settings zz_count' "alter sequence public.zz_count increment 2" "alter sequence public.zz_count increment 1"
was 'a counter for strangers' 'new: right to sequence zz_count for anon' "grant usage on sequence public.zz_count to anon" "revoke usage on sequence public.zz_count from anon"
was 'making things in public' 'changed: right to schema public for authenticated' "grant create on schema public to authenticated" "revoke create on schema public from authenticated"
was 'the rights new things get' 'changed: right to new tables of postgres in public for '"$OTHER" "alter default privileges in schema public revoke delete on tables from $OTHER" "alter default privileges in schema public grant delete on tables to $OTHER"
was 'a rule that rewrites' 'new: rule zz_keep.zz_rule' "create rule zz_rule as on insert to public.zz_keep do also select 1" "drop rule zz_rule on public.zz_keep"
was 'a job that runs by itself' 'changed: job nightly' "update cron.job set command = 'select 2'" "update cron.job set command = 'select 1'"
was 'what is sent out' 'new: publication zz_pub' "create publication zz_pub" "drop publication zz_pub"
stops 'another owner' 'changed: table zz_keep' some "alter table public.zz_keep owner to $OTHER" "alter table public.zz_keep owner to postgres"
stops 'another schema' 'new: schema zz_more' some "create schema zz_more" "drop schema zz_more"
q -c "update cron.job set active = false" -c "alter table public.zz_keep disable row level security"; if python3 backup.py compare $B kept > "$T/said" 2>&1; then no 'two at once'; fi; grep -q 'job nightly' "$T/said" && grep -q 'table zz_keep' "$T/said" || no 'two at once'; q -c "update cron.job set active = true" -c "alter table public.zz_keep enable row level security"

stops 'an unexpected new function' 'new: function kept_state(integer)' some "create function public.kept_state(a int) returns int language sql as 'select 1'; revoke all on function public.kept_state(int) from public" "drop function public.kept_state(int)"
stops 'a view' 'new: view kept_view' some "create view public.kept_view as select 1 a" "drop view public.kept_view"
stops 'an old table with one right more' 'changed: right to table journeys for authenticated' some "grant truncate on public.journeys to authenticated" "revoke truncate on public.journeys from authenticated"
stops 'part of the step missing' 'missing from the step: trigger journeys.kept_trip_gone' 1 "alter table public.journeys disable trigger user; alter table public.journeys enable trigger user; drop trigger kept_trip_gone on public.journeys" \
  "create trigger kept_trip_gone after delete on public.journeys referencing old table as gone for each statement execute function private.kept_trip_gone()"
q -c "update public.journeys set distance_m = 7.25 where id = '$J'" -c "delete from public.profiles where id = 'e0000000-0000-0000-0000-000000000003'" -c "create table public.zz_a (a int); create table public.zz_b (a int)"
if python3 backup.py compare $B kept > "$T/said" 2>&1; then no 'several at once'; fi; for n in 'table public.journeys' 'table public.profiles' 'table zz_a' 'table zz_b'; do grep -q "$n" "$T/said" || no "several at once: $n isn't named"; done; echo 'ok: several at once: every one is named'
q -c "drop table public.zz_a, public.zz_b" -c "update public.journeys j set distance_m = w.distance_m, updated_at = w.updated_at from aside.zz_was w where w.id = j.id"
q -c "insert into public.profiles select (json_populate_record(p, json_build_object('id', 'e0000000-0000-0000-0000-000000000003'))).* from public.profiles p where id = 'e0000000-0000-0000-0000-000000000002'"
q -c "update cron.job set active = true"
echo '— the test accounts, and photos that are not theirs'
A1=e0000000-0000-0000-0000-00000000000a; A2=e0000000-0000-0000-0000-00000000000b; REALONE=e0000000-0000-0000-0000-000000000001; printf '%s\n%s\n' $A1 $A2 > "$T/ids"; printf '%s\n%s\n' $REALONE $A2 > "$T/wrong"
refuses 'number 1 is not an account' python3 kept.py made "$T/ids"; q -c "insert into auth.users (id, email) values ('$A1', 'a@example.com'), ('$A2', 'f@example.com')"
refuses 'has drives or photos already' python3 kept.py made "$T/wrong"; python3 kept.py made "$T/ids"; refuses 'not the two' python3 kept.py cleared "$T/wrong"
q -c "insert into storage.objects (bucket_id, name) values ('photos', '$REALONE/real.jpg'), ('photos', '$A1/x.jpg'), ('kept', '$A2/y.jpg')"
refuses 'not cleared' python3 kept.py cleared "$T/ids"; q -c "delete from auth.users where id in ('$A1', '$A2')"; refuses 'not cleared' python3 kept.py cleared "$T/ids"; grep -q 'only the folder named by line 1' "$T/said" && grep -q 'everybody else: kept 0, photos 1. Those stay' "$T/said" && ! grep -q "$REALONE" "$T/said" || { cat "$T/said"; no 'whose photos'; }
q -c "insert into storage.objects (bucket_id, name) values ('kept', '$REALONE/z.jpg')"; refuses 'not cleared' python3 kept.py cleared "$T/ids"; grep -q 'somebody else has photos in kept' "$T/said" || no 'somebody else in kept'
q -c "delete from storage.objects where name not like '%real.jpg'"; python3 kept.py cleared "$T/ids"; [ "$(q -At -c 'select count(*) from storage.objects')" = 1 ] || no 'a real photo is gone'
echo '— a copy while a real photo is there'
refuses 'there are photo files (photos: 1)' python3 backup.py take "$T/c2.enc" "$T/b.key"; refuses 'has to say it' python3 backup.py take "$T/c2.enc" "$T/b.key" without-photos; [ ! -e "$T/c2.enc" ] || no 'a copy was made'
W="$T/second-without-photos.enc $T/b.key"
for C in take prove compare; do A=; [ $C = take ] && A=without-photos; [ $C = compare ] && A=kept; python3 backup.py $C $W $A > "$T/said" || { cat "$T/said"; no "$C without photos"; }; grep -q 'NOT COMPLETE: 1 photo files are NOT in this copy (photos: 1)' "$T/said" || no "$C: it must say that it is not complete"; done; echo 'ok: a copy without the photo files says so, by store and number, whenever it is used'
q -c "delete from storage.objects where bucket_id = 'photos'"; refuses '1 not as they should be\|2 not as they should be' python3 backup.py compare $W kept; grep -q 'table storage.objects (1 → 0 rows: of those in the copy 1 gone, 0 changed)' "$T/said" || { cat "$T/said"; no 'a photo gone'; }
echo '— opened, closed, and days later'
python3 kept.py open; python3 kept.py open; python3 kept.py status | grep -q '"open": true' || no 'open'
python3 kept.py close; python3 kept.py close; python3 kept.py status | grep -q '"open": false' || no 'closed'
q -c "update public.journeys set distance_m = 7.25 where id = '$J'"
refuses '1 not as they should be' python3 backup.py compare $B kept; python3 backup.py compare $B kept used > "$T/said" || { cat "$T/said"; no 'used'; }; grep -q 'changed since the copy: table public.journeys (4 → 4 rows: of those in the copy 0 gone, 1 changed)' "$T/said" || no 'used: it says which'; echo 'ok: days later, changed rows are said and nothing else may differ'
q -c "insert into public.journeys (id, user_id, started_at, title) values ('a0000000-0000-0000-0000-000000000009', '$U', now(), 'x')" -c "delete from public.journeys where id = 'a0000000-0000-0000-0000-000000000009'"; python3 backup.py compare $B kept used > "$T/said" || { cat "$T/said"; no 'a drive deleted since'; }; echo 'ok: and somebody may have deleted a drive since'
q -c "insert into public.kept_things (user_id, kind, id, data) values ('$U', 'pin', 'x', '{}')"; refuses '[23] not as they should be' python3 backup.py compare $B kept used; q -c "delete from public.kept_things; delete from private.kept_people"
q -c "grant select on public.profiles to anon"; refuses '1 not as they should be' python3 backup.py compare $B kept used; q -c "revoke select on public.profiles from anon"
for S in "update storage.buckets set public = true where id = 'photos'|update storage.buckets set public = false where id = 'photos'" "update storage.buckets set id = 'photos2' where id = 'photos'|update storage.buckets set id = 'photos' where id = 'photos2'"; do
  q -c "${S%|*}"; refuses '1 not as they should be' python3 backup.py compare $B kept used; grep -q 'changed: table storage.buckets' "$T/said" || no 'how the store is set'; q -c "${S#*|}"; done
echo '— taken out again'
python3 kept.py open
q -c "insert into public.kept_things (user_id, kind, id, data) values ('$U', 'pin', 'x', '{}')" -c "insert into storage.objects (bucket_id, name) values ('kept', 'x/y.jpg')"
refuses 'nothing taken out: there are 1 photos in the store' python3 kept.py remove $B; q -c "delete from storage.objects"; refuses 'closed, and nothing taken out.*Only if Kara says so' python3 kept.py remove $B; python3 kept.py status | grep -q '"open": false' || no 'it was not closed first'
python3 kept.py remove $B everybody; refuses 'it is not there' python3 kept.py remove $B; python3 kept.py close
q -c "update public.journeys j set distance_m = w.distance_m, updated_at = w.updated_at from aside.zz_was w where w.id = j.id"
same 'with its empty store still there' 'delete "kept" in the dashboard'
q -c "delete from storage.buckets where id = 'kept'"; same 'and without' 'nothing of this step is there$'; python3 backup.py compare $B > /dev/null; echo 'ok: without "kept" too'
echo; echo 'PASSED: the server steps, on a made-up server on this computer'
