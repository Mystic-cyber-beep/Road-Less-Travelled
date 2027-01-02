#!/usr/bin/env bash
# Runs the privacy (row-level security) tests against a throwaway database on a local
# PostgreSQL server. Uses the usual PG* environment variables (PGHOST, PGPORT, PGUSER...).
set -euo pipefail
cd "$(dirname "$0")"
DB=rlt_rls_test_$$
createdb "$DB"
trap 'dropdb --if-exists "$DB"' EXIT
q() { psql -X -q -v ON_ERROR_STOP=1 -d "$DB" "$@"; }
q -f stubs.sql
q -f ../schema.sql
q -f ../schema.sql   # must be safe to run twice
q -f rls_test.sql 2>&1 | grep -E 'ok:|FAILED|PASSED|ERROR' 

# Prepared migrations (not yet applied to the live server): apply them on top, check the
# original rules still hold and the new privacy rules work.
DB2=rlt_rls_test2_$$
createdb "$DB2"
trap 'dropdb --if-exists "$DB"; dropdb --if-exists "$DB2"' EXIT
q2() { psql -X -q -v ON_ERROR_STOP=1 -d "$DB2" "$@"; }
q2 -f stubs.sql
q2 -f ../schema.sql
for m in ../migrations/*.sql; do q2 -f "$m"; q2 -f "$m"; done   # each must be safe to run twice
q2 -f rls_test.sql 2>&1 | grep -E 'FAILED|PASSED|ERROR'
q2 -f rls_journal_test.sql 2>&1 | grep -E 'ok:|FAILED|PASSED|ERROR'
q2 -f rls_gems_test.sql 2>&1 | grep -E 'ok:|FAILED|PASSED|ERROR'
q2 -f rls_posts_test.sql 2>&1 | grep -E 'ok:|FAILED|PASSED|ERROR'
q2 -f rls_regions_comments_test.sql 2>&1 | grep -E 'ok:|FAILED|PASSED|ERROR'
q2 -f rls_live_test.sql 2>&1 | grep -E 'ok:|FAILED|PASSED|ERROR'
q2 -f rls_come_test.sql 2>&1 | grep -E 'ok:|FAILED|PASSED|ERROR'
q2 -f rls_social_test.sql 2>&1 | grep -E 'ok:|FAILED|PASSED|ERROR'
q2 -f rls_keep_test.sql 2>&1 | grep -E 'ok:|FAILED|PASSED|ERROR'

# Walks, notes, trip photos and pins online (20270102) is meant to go on alone, on top of today's server: that too, and taken out again.
DB3=rlt_rls_test3_$$
createdb "$DB3"
trap 'for x in "$DB" "$DB2" "$DB3"; do dropdb --if-exists "$x"; done' EXIT
q3() { psql -X -q -v ON_ERROR_STOP=1 -d "$DB3" "$@"; }
q3 -f stubs.sql
q3 -f ../schema.sql
before=$(pg_dump -s -n public -n private -n storage "$DB3" | grep -v '^.\?\(un\)\?restrict\|^--' | md5sum)
q3 -f ../migrations/20270102_kept_online.sql
# an earlier try of it, without what was added to the table since: applied over that, and once more
q3 -c 'drop function public.kept_forget(text[], text[], timestamptz); alter table public.kept_things drop column held'
for i in 1 2; do q3 -f ../migrations/20270102_kept_online.sql; done
q3 -f rls_keep_test.sql 2>&1 | grep -E 'FAILED|PASSED|ERROR'
q3 -f rls_test.sql 2>&1 | grep -E 'FAILED|PASSED|ERROR'
q3 -f ../kept/open.sql >/dev/null; q3 -f ../kept/close.sql >/dev/null; q3 -f ../kept/remove.sql
after=$(pg_dump -s -n public -n private -n storage "$DB3" | grep -v '^.\?\(un\)\?restrict\|^--' | md5sum)
[ "$before" = "$after" ] && echo 'ok: taken out again, the server is as it was' || { echo 'FAILED: taking it out left something'; exit 1; }
