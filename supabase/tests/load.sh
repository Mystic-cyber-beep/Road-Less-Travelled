#!/usr/bin/env bash
# Load check for the backup/family server's own rules and queries: many synthetic people at once on
# a throwaway local PostgreSQL database (never the live service; no real data). It measures the
# database only, not Supabase's network, sign-in or storage. Uses the usual PG* variables.
#   USERS=4000 CLIENTS=50 SECS=10 bash supabase/tests/load.sh
set -euo pipefail
cd "$(dirname "$0")"
USERS="${USERS:-4000}"; CLIENTS="${CLIENTS:-50}"; SECS="${SECS:-10}"
DB=rlt_load_$$; T=$(mktemp -d)
createdb "$DB"; trap 'dropdb --if-exists --force "$DB"; rm -rf "$T"' EXIT
q() { psql -X -q -v ON_ERROR_STOP=1 -d "$DB" "$@"; }
q -f stubs.sql; q -f ../schema.sql 2>/dev/null
[ "${MIGRATIONS:-0}" = 1 ] && for m in ../migrations/*.sql; do q -f "$m" 2>/dev/null; done
q <<SQL
create function u(i int) returns uuid language sql immutable as \$\$ select ('00000000-0000-4000-8000-' || lpad(to_hex(i), 12, '0'))::uuid \$\$;
grant execute on function u(int) to authenticated;
set session_replication_role = replica;
insert into auth.users select u(i) from generate_series(1, $USERS) i;
insert into profiles (id, display_name, share_history) select u(i), 'Test ' || i, i % 10 <> 0 from generate_series(1, $USERS) i;
insert into families (id, name, invite_code, created_by) select u(1000000 + f), 'Fam ' || f, 'C' || f, u(f * 4 + 1) from generate_series(0, $USERS / 4 - 1) f;
insert into family_members (family_id, user_id) select u(1000000 + (i - 1) / 4), u(i) from generate_series(1, $USERS) i;
-- 250 road pieces each, and 20,000 for one person in fifty
insert into explored_pieces (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at, updated_at)
  select u(i), 'p' || k, k, 0, 138.6, -34.9, 138.601, -34.9, 90, now(), now(), now() - (k || ' hours')::interval
  from generate_series(1, $USERS) i, lateral generate_series(1, case when i % 50 = 2 then 20000 else 250 end) k;
insert into journeys (id, user_id, started_at) select gen_random_uuid(), u(i), now() - (k || ' days')::interval from generate_series(1, $USERS) i, generate_series(1, 100) k;
set session_replication_role = default;
analyze;
SQL
# proof that the privacy check below would notice: LEAK=1 opens every road to everyone, and must fail
[ "${LEAK:-0}" = 1 ] && q -c 'create policy hole on explored_pieces for select to authenticated using (true)'
AS="select set_config('request.jwt.claim.sub', u(:me)::text, true);"
HEAD="\\set me random(1, $USERS)
begin; set local role authenticated; $AS"
# opening the app: the family's names, and what changed for one family member in the last day
cat > "$T/open.sql" <<SQL
$HEAD
\\set peer ((:me - 1) / 4) * 4 + 1 + random(0, 3)
select id, display_name from profiles where id in (select user_id from family_members);
select * from explored_pieces where user_id = u(:peer) and updated_at > now() - interval '1 day' order by updated_at limit 1000;
select count(*) from explored_pieces where user_id = u(:peer);
commit;
SQL
# after a drive: 100 road pieces (sent twice, as after a lost connection) and the journey
cat > "$T/drive.sql" <<SQL
$HEAD
\\set at random(1, 200)
insert into explored_pieces (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at)
  select u(:me), 'p' || k, k, 0, 138.6, -34.9, 138.601, -34.9, 90, now(), now() from generate_series(:at, :at + 99) k
  on conflict (user_id, piece_id) do update set last_at = excluded.last_at, times = explored_pieces.times + 1;
insert into journeys (id, user_id, started_at) values (gen_random_uuid(), u(:me), now());
commit;
SQL
# privacy under load: anyone outside the family (or not sharing) is invisible; a leak stops the run
cat > "$T/leak.sql" <<SQL
$HEAD
\\set other 1 + ((:me + 3 + random(4, $USERS - 8)) % $USERS)
select 1 / (case when (u(:other) not in (select user_id from family_members)) and exists (select 1 from explored_pieces where user_id = u(:other)) then 0 else 1 end);
select 1 / (case when exists (select 1 from journeys where user_id <> u(:me)) then 0 else 1 end);
commit;
SQL
echo "people $USERS · road pieces $(q -At -c 'select count(*) from explored_pieces') · at once $CLIENTS"
for s in open drive leak; do
  pgbench -n -M simple -c "$CLIENTS" -j 4 -T "$SECS" -l --log-prefix="$T/$s" -f "$T/$s.sql" "$DB" > "$T/$s.out" 2>&1 || { tail -5 "$T/$s.out"; echo "FAILED: $s"; exit 1; }
  fail=$(grep -oE 'failed transactions: [0-9]+' "$T/$s.out" | grep -oE '[0-9]+$')
  cat "$T/$s".* | grep -E '^[0-9]+ [0-9]+ [0-9]+ ' | awk '{print $3/1000}' | sort -n > "$T/lat"
  n=$(wc -l < "$T/lat"); p() { sed -n "$(( n * $1 / 100 + 1 ))p" "$T/lat"; }
  printf '%-6s %6d done · %5d a second · half within %s ms · 95%% within %s ms · 99%% within %s ms · failed %s\n' "$s" "$n" "$(( n / SECS ))" "$(p 50)" "$(p 95)" "$(p 99)" "$fail"
  [ "$fail" = 0 ]
done
[ "$(q -At -c 'select count(*) from (select 1 from explored_pieces group by user_id, piece_id having count(*) > 1) x')" = 0 ] && echo "no duplicate road pieces"
q -At -c "select 'storage: ' || pg_size_pretty(pg_total_relation_size('explored_pieces')) || ' for road pieces, ' || round(pg_total_relation_size('explored_pieces')::numeric / (select count(*) from explored_pieces)) || ' bytes each'"
