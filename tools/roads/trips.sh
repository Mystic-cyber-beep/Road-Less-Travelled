#!/usr/bin/env bash
# Judges named trips, and wrong turns along them, on real roads (src/services/__tests__/realTrips.test.ts).
#   bash tools/roads/trips.sh            South Australia, from this repository's newest "Road squares" run
#   bash tools/roads/trips.sh FOLDER     squares already made with tools/roads/build.ts
# Nothing is published or changed: the squares go to a folder of their own and are deleted at the end.
set -euo pipefail
cd "$(dirname "$0")/../.."
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
D="${1:-$T/squares}"
if [ -z "${1:-}" ]; then
  ID="$(gh run list --workflow road-squares.yml --status success --limit 1 --json databaseId --jq '.[0].databaseId')"
  [ -n "$ID" ] || { echo "no Road squares run"; exit 1; }
  mkdir "$D"; gh run download "$ID" -n road-squares-sa -D "$T"; tar -xf "$T/squares.tar" -C "$D"
fi
npx tsx tools/roads/pack.ts "$D" "$T/roads.zip" --near "${NEAR:-138,-35.9,139.4,-34.3}"
REAL_SQUARES="$(realpath "$D")" REAL_PACK="$T/roads.zip" npx jest --maxWorkers=1 services/__tests__/realTrips
