#!/usr/bin/env bash
# What the map shows round each of the app's own places (src/data/mapFacts.json), from the same OpenStreetMap extract as the squares.
#   around.sh <extract.osm.pbf> <out.json> <west,south,east,north>
set -euo pipefail
IN="$1"; OUT="$2"; AREA="$3"; HERE="$(cd "$(dirname "$0")" && pwd)"; T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
DATE="$(osmium fileinfo -g header.option.osmosis_replication_timestamp "$IN" | cut -c1-10)"
[ -n "$DATE" ] || DATE="$(osmium fileinfo --no-progress -e -g data.timestamp.last "$IN" | cut -c1-10)"
osmium tags-filter --no-progress "$IN" nwr/amenity=toilets,bbq,drinking_water nwr/drinking_water=yes nwr/leisure=playground,picnic_table \
  w/highway=path,footway,steps,bridleway a/leisure=park,nature_reserve,garden a/boundary=protected_area,national_park a/landuse=recreation_ground \
  a/amenity=school,kindergarten,childcare -o "$T/all.osm.pbf"
osmium extract --no-progress -s smart -S types=any -b "$AREA" "$T/all.osm.pbf" -o "$T/area.osm.pbf"
osmium export --no-progress -u type_id -f geojsonseq -x print_record_separator=false "$T/area.osm.pbf" -o "$T/all.ndjson"
npx tsx "$HERE/around.ts" "$T/all.ndjson" "$OUT" --date "$DATE" --area "$AREA"
