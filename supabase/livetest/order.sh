#!/usr/bin/env bash
# The whole live-sharing test server as ONE piece of SQL, in order, for one brand-new EMPTY Supabase project:
#   bash supabase/livetest/order.sh > livetest.sql      then run livetest.sql there once.
# This only prints. It connects to nothing. It is one transaction: if any step stops, nothing is changed.
# It deliberately leaves out supabase/schema.sql and the other migrations, so the test server has no table
# that could hold a journey, a profile, a family or a photo.
set -euo pipefail
cd "$(dirname "$0")"
plain() { grep -v '^\\' "$1"; }   # the SQL editor doesn't know psql's own \commands
echo 'begin;'
echo '-- 1. only an empty project';                    cat 1_guard.sql
echo '-- 2. live sharing, switched off';               cat ../migrations/20261228_live_sharing.sql
echo '-- 3. privacy checks with made-up people, undone afterwards'
echo 'savepoint checks;';                              plain ../tests/rls_live_test.sql
echo 'rollback to savepoint checks;'; echo 'reset role;'; echo "select set_config('request.jwt.claim.sub', '', false);"
echo '-- 4. test limits, switched on';                 cat 4_switch_on.sql
echo '-- 5. set up as intended?';                      cat 5_check.sql
echo 'commit;'
