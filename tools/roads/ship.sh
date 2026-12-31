#!/usr/bin/env bash
# Puts the road map from the newest "Road squares" run into a test build: every road from the Barossa to Cape Jervis, and the
# main roads of all South Australia. Fetches from this repository's own runs only; changes assets/roads/roads.zip on this machine, never in git.
set -euo pipefail
cd "$(dirname "$0")/../.."
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
ID="$(gh run list --workflow road-squares.yml --status success --limit 1 --json databaseId --jq '.[0].databaseId')"
[ -n "$ID" ] || { echo "no Road squares run"; exit 1; }
gh run download "$ID" -n road-squares-sa -D "$T"
tar -xf "$T/squares.tar" -C "$T"
npx tsx tools/roads/pack.ts "$T" "$T/roads.zip" --near "${NEAR:-138,-35.8,139.4,-34.3}"
cp "$T/roads.zip" assets/roads/roads.zip
