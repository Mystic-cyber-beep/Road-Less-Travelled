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
