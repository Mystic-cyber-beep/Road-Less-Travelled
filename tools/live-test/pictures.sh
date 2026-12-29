#!/usr/bin/env bash
# Pictures for the store pages, from the version the stores get, with made-up trips in it.
# The store version can't make sample trips. So the test version makes them on this throwaway phone, their
# roads are matched, and the store version goes over the top, which keeps them (as any update does).
#   pictures.sh android <test.apk> <store.apk> <out>   |   pictures.sh ios <Test.app> <Store.app> <out> <simulator id>
set -u
OS="$1"; TEST="$2"; STORE="$3"; OUT="$4"; SIM="${5:-}"; HERE="$(cd "$(dirname "$0")" && pwd)"; ID=app.roadlesstravelled; N=20-pictures
DEV=(); [ "$OS" = ios ] && DEV=(--device "$SIM")
F=roadlesstravelled.db; T0=$(date +%s); cd "$OUT" || exit 1
fail() { echo "FAIL $N ($1)"; [ -n "${FEED:-}" ] && kill $FEED 2> /dev/null; exit 1; }
if [ "$OS" = android ]; then
  adb root > /dev/null; sleep 4; adb wait-for-device
  put() { adb install -r -g "$1" > /dev/null; }
  sql() { adb shell "sqlite3 -separator ' ' /data/data/$ID/files/SQLite/$F \"$1\"" 2> /dev/null | tr -d '\r'; }
  place() { adb emu geo fix "$2" "$1" 0 10 > /dev/null 2>&1; }
  adb uninstall $ID > /dev/null; put "$TEST" || fail "the test version would not install"
  adb shell cmd locale set-app-locales $ID --user 0 --locales en-AU
  quit() { adb shell am force-stop $ID; }
else
  put() { xcrun simctl install "$SIM" "$1"; }
  sql() { sqlite3 -separator ' ' "$(xcrun simctl get_app_container "$SIM" $ID data)/Documents/SQLite/$F" "$1" 2> /dev/null; }
  place() { xcrun simctl location "$SIM" set "$1,$2" > /dev/null 2>&1; }
  xcrun simctl uninstall "$SIM" $ID
  xcrun simctl spawn "$SIM" defaults write -g AppleLocale -string en_AU; xcrun simctl spawn "$SIM" defaults write -g AppleLanguages -array en-AU
  put "$TEST" || fail "the test version would not install"
  for p in location-always location motion photos; do xcrun simctl privacy "$SIM" grant $p $ID || true; done
  quit() { xcrun simctl terminate "$SIM" $ID 2> /dev/null; }
fi
place -34.95 138.72
flow() { timeout 1500 maestro ${DEV[@]+"${DEV[@]}"} test ${@:2} --debug-output "$OUT/debug/$1" "$HERE/flows/pictures/$1.yaml" > "$1.txt" 2>&1; }
flow 20-samples || { tail -20 20-samples.txt >&2; fail "the test version didn't open"; }
for i in $(seq 1 60); do
  WAIT=$(sql "select count(*) from journeys where status in ('pending','processing')"); ALL=$(sql "select count(*) from journeys")
  [ "${ALL:-0}" -ge 8 ] && [ "${WAIT:-1}" = 0 ] && break; sleep 15
done
echo "made-up trips: ${ALL:-0}, still waiting for their roads: ${WAIT:-?}" >&2
[ "${ALL:-0}" -ge 5 ] || fail "only ${ALL:-0} made-up trips"
quit; sleep 2
TRIP=$(sql "select id from journeys where activity='drive' and status='complete' and new_m > 0 order by distance_m desc limit 1")
MID=$(sql "select round(avg(lat),5), round(avg(lon),5) from points where journey_id='$TRIP'")
[ -n "$TRIP" ] && [ -n "$MID" ] || fail "no finished trip to show"
put "$STORE" || fail "the store version would not install over the top"
[ "$(sql "select count(*) from journeys")" = "$ALL" ] || fail "trips changed when the store version went on"
( while :; do place $MID; sleep 2; done ) & FEED=$!
# a tidy top of the screen: full battery and signal, no notices
if [ "$OS" = android ]; then
  adb shell settings put global sysui_demo_allowed 1
  demo() { adb shell am broadcast -a com.android.systemui.demo -e command "$@" > /dev/null; }
  demo enter; demo clock -e hhmm 0941; demo battery -e level 100 -e plugged false; demo network -e wifi show -e level 4 -e fully true; demo notifications -e visible false
else xcrun simctl status_bar "$SIM" override --time 9:41 --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4; fi
flow $N -e TRIP="$TRIP"; R=$?
[ "$OS" = android ] && demo exit
kill $FEED 2> /dev/null
[ $R = 0 ] || { tail -20 $N.txt >&2; fail "stopped part way, see the pictures"; }
echo "PASS $N ($ALL made-up trips, $(( $(date +%s) - T0 )) s)"
