#!/usr/bin/env bash
# Live sharing under load, on a throwaway local database with made-up people (never the live service).
# 1,000 convoys of five (5,000 people sharing): every call is a position sent or everyone's positions read.
set -euo pipefail
cd "$(dirname "$0")"
DB=rlt_liveload_$$; T=$(mktemp -d); SECS="${SECS:-10}"; CLIENTS="${CLIENTS:-40}"
createdb "$DB"; trap 'dropdb --if-exists --force "$DB"; rm -rf "$T"' EXIT
q() { psql -X -q -v ON_ERROR_STOP=1 -d "$DB" "$@"; }
q -f stubs.sql; q -f ../schema.sql 2>/dev/null; q -f ../migrations/20261228_live_sharing.sql 2>/dev/null
q <<'SQL'
create function u(i int) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-' || lpad(to_hex(i), 12, '0'))::uuid $$;
grant execute on function u(int) to authenticated;
insert into auth.users (id) select u(i) from generate_series(1, 5000) i;
update private.live_settings set enabled = true;
insert into private.live_adults (user_id) select u(i) from generate_series(1, 5000) i;
insert into private.live_sessions (id, kind, host, ends_at, max_ends_at) select u(1000000 + c), 'convoy', u(c * 5 + 1), now() + interval '3 hours', now() + interval '6 hours' from generate_series(0, 999) c;
insert into private.live_members (session_id, user_id, device, name, color, status, sharing, until) select u(1000000 + (i - 1) / 5), u(i), private.live_hash(repeat('a', 32)), 'P' || i, '#3A86FF', 'in', true, now() + interval '3 hours' from generate_series(1, 5000) i;
analyze;
SQL
printf '%s\n' '\set i random(1, 5000)' '\set a random(0, 90000)' 'begin;' "select set_config('request.jwt.claim.sub', u(:i)::text, true), set_config('request.headers', '{\"x-rlt-device\":\"$(printf 'a%.0s' $(seq 32))\"}', true);" 'set local role authenticated;' \
  "select public.live_post(jsonb_build_object('lat', -35 + :a / 100000.0, 'lon', 138.6, 'acc', 8, 'heading', 90, 'moving', true, 'at', extract(epoch from now()) * 1000));" 'commit;' > "$T/post.sql"
printf '%s\n' '\set i random(1, 5000)' 'begin;' "select set_config('request.jwt.claim.sub', u(:i)::text, true), set_config('request.headers', '{\"x-rlt-device\":\"$(printf 'a%.0s' $(seq 32))\"}', true);" 'set local role authenticated;' 'select length(public.live_read()::text);' 'commit;' > "$T/read.sql"
for k in post read; do pgbench -n -M simple -c "$CLIENTS" -j 4 -T "$SECS" -f "$T/$k.sql" "$DB" 2>/dev/null | grep -E "latency average|^tps|failed" | sed "s/^/$k: /"; done
q -At -c "select 'positions kept: ' || count(*) || ' (one per person, never more)' from private.live_positions" -c "select 'one answer to a phone in a convoy of five: ' || length(s::text) || ' bytes' from (select set_config('request.headers', '{\"x-rlt-device\":\"$(printf 'a%.0s' $(seq 32))\"}', false), set_config('request.jwt.claim.sub', u(1)::text, false), private.live_read() s) x"
