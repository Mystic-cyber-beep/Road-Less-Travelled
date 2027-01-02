#!/usr/bin/env bash
# Judges named trips, and wrong turns along them, on real roads (src/services/__tests__/realTrips.test.ts).
#   bash tools/roads/trips.sh            South Australia, from this repository's newest "Road squares" run
#   bash tools/roads/trips.sh FOLDER     squares already made with tools/roads/build.ts
# REAL_OUT=folder/name keeps the tables as folder/name-*.md. A failing trip makes this fail, and is printed as "FAILED TRIP …".
# Nothing is published or changed: the squares go to a folder of their own and are deleted at the end.
set -euo pipefail
cd "$(dirname "$0")/../.."
[ -z "${1:-}" ] || set -- "$(realpath "$1")"
[ -z "${REAL_OUT:-}" ] || { mkdir -p "$(dirname "$REAL_OUT")"; export REAL_OUT="$(realpath -m "$REAL_OUT")"; }
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
D="${1:-$T/squares}"
if [ -z "${1:-}" ]; then
  ID="$(gh run list --workflow road-squares.yml --status success --limit 1 --json databaseId --jq '.[0].databaseId')"
  [ -n "$ID" ] || { echo "no Road squares run"; exit 1; }
  mkdir "$D"; gh run download "$ID" -n road-squares-sa -D "$T"; tar -xf "$T/squares.tar" -C "$D"
fi
npx tsx tools/roads/pack.ts "$D" "$T/roads.zip" --near "${NEAR:-138,-35.9,139.4,-34.3}"
export REAL_SQUARES="$D" REAL_PACK="$T/roads.zip"
BAD=0; npx jest --maxWorkers=1 services/__tests__/realTrips || BAD=1
# for knowing only: the same app with squares made before 2 January 2027, which a test build may still carry
REAL_OLD=1 npx jest --maxWorkers=1 services/__tests__/realTrips -t 'the trips' 2>&1 | grep '^OLDER SQUARES' || echo 'OLDER SQUARES: not tried'
exit $BAD
