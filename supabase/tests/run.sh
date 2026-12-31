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
