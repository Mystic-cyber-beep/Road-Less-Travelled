#!/usr/bin/env bash
# From an OpenStreetMap extract to the app's own squares, with osmium-tool (Ubuntu: apt install osmium-tool).
#   make.sh <extract.osm.pbf> <out folder> <name> <west,south,east,north> [w,s,e,n … small areas to keep as .opl, for comparing]
# The map's own date is used, so the same extract always makes the same files.
set -euo pipefail
IN="$1"; OUT="$2"; NAME="$3"; AREA="$4"; shift 4
HERE="$(cd "$(dirname "$0")" && pwd)"; T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT; mkdir -p "$OUT"
DATE="$(osmium fileinfo -g header.option.osmosis_replication_timestamp "$IN" | cut -c1-10)"
[ -n "$DATE" ] || DATE="$(osmium fileinfo --no-progress -e -g data.timestamp.last "$IN" | cut -c1-10)"
# a little past the edge, so the squares along it are whole
WIDE="$(echo "$AREA" | awk -F, '{printf "%.2f,%.2f,%.2f,%.2f", $1-0.2, $2-0.2, $3+0.2, $4+0.2}')"
osmium tags-filter --no-progress "$IN" w/highway r/type=restriction -o "$T/roads.osm.pbf"
osmium extract --no-progress -b "$WIDE" "$T/roads.osm.pbf" -o "$T/area.osm.pbf"
osmium add-locations-to-ways --no-progress "$T/area.osm.pbf" -o "$T/placed.osm.pbf"
osmium cat --no-progress "$T/placed.osm.pbf" -f opl,locations_on_ways=true -o - |
  npx tsx "$HERE/build.ts" - "$OUT" --date "$DATE" --area "$AREA" --name "$NAME" --source "$(basename "$IN") $(sha256sum "$IN" | cut -c1-16)"
i=0
for A in "$@"; do i=$((i + 1)); osmium extract --no-progress -b "$A" "$T/roads.osm.pbf" -o "$T/c$i.osm.pbf"; osmium add-locations-to-ways --no-progress "$T/c$i.osm.pbf" -o "$T/p$i.osm.pbf"; osmium cat --no-progress "$T/p$i.osm.pbf" -f opl,locations_on_ways=true -o "$OUT/compare-$i.opl" --overwrite; done
