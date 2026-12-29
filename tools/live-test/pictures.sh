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
  # satellites, and the rough network position a real phone also has (the app's quick look asks only for that)
  net() { adb shell "su shell cmd location providers $*" 2>&1; }
  adb shell appops set com.android.shell android:mock_location allow; net add-test-provider network; net set-test-provider-enabled network true
  place() { adb emu geo fix "$2" "$1" 0 10 > /dev/null 2>&1; net set-test-provider-location network --location "$1,$2" --accuracy 12; }
  adb uninstall $ID > /dev/null; put "$TEST" || fail "the test version would not install"
  adb shell settings put global hide_error_dialogs 1 # the emulator's own launcher stalls, and says so over the app
  adb shell service call alarm 3 s16 Australia/Adelaide > /dev/null; adb shell setprop persist.sys.timezone Australia/Adelaide
  adb shell cmd locale set-app-locales $ID --user 0 --locales en-AU
  quit() { adb shell am force-stop $ID; }
else
  put() { xcrun simctl install "$SIM" "$1"; }
  sql() { sqlite3 -separator ' ' "$(xcrun simctl get_app_container "$SIM" $ID data)/Documents/SQLite/$F" "$1" 2> /dev/null; }
  place() { xcrun simctl location "$SIM" set "$1,$2" > /dev/null 2>&1; }
  xcrun simctl uninstall "$SIM" $ID
  sudo -n systemsetup -settimezone Australia/Adelaide > /dev/null 2>&1 # a simulator keeps the Mac's time zone
  xcrun simctl spawn "$SIM" defaults write -g AppleLocale -string en_AU; xcrun simctl spawn "$SIM" defaults write -g AppleLanguages -array en-AU
  put "$TEST" || fail "the test version would not install"
  for p in location-always location motion photos; do xcrun simctl privacy "$SIM" grant $p $ID || true; done
  quit() { xcrun simctl terminate "$SIM" $ID 2> /dev/null; }
fi
place -35.005 138.72
flow() { timeout 1500 maestro ${DEV[@]+"${DEV[@]}"} test ${@:2} --debug-output "$OUT/debug/$1" "$HERE/flows/pictures/$1.yaml" > "$1.txt" 2>&1; }
if [ "$OS" = android ]; then # let the new phone settle: it is busiest just after starting
  for i in $(seq 1 24); do adb shell "cat /proc/loadavg" | awk '{exit !($1 < 3)}' && break; sleep 5; done
fi
flow 20-samples || { quit; sleep 20; flow 20-samples; } || { tail -20 20-samples.txt >&2; fail "the test version didn't open"; }
# the first version's few trips download the roads around the Adelaide Hills
for i in $(seq 1 40); do [ "$(sql "select count(*) from road_tiles")" -ge 12 ] 2> /dev/null && break; sleep 15; done
# ... and it is still adding places visited, pins and walks after that
for i in $(seq 1 20); do [ "$(sql "select count(*) from journeys where activity='walk'")" -ge 2 ] 2> /dev/null && break; sleep 15; done
sleep 60; echo "walks: $(sql "select count(*) from journeys where activity='walk'"), places visited: $(sql "select count(*) from discoveries where wish=0")" >&2; quit; sleep 2
T=$(mktemp -d)
if [ "$OS" = android ]; then
  D=/data/data/$ID/files/SQLite; U=$(adb shell stat -c %U /data/data/$ID | tr -d '\r')
  for x in "" -wal -shm; do adb pull "$D/$F$x" "$T/$F$x" > /dev/null 2>&1; done
  MADE=$(python3 "$HERE/samples.py" "$T/$F"); adb shell rm -f "$D/$F" "$D/$F-wal" "$D/$F-shm"
  adb push "$T/$F" "$D/$F" > /dev/null; adb shell "chown $U:$U $D/$F; restorecon $D/$F"
  open() { adb shell am start -n $ID/.MainActivity > /dev/null; }
else
  MADE=$(python3 "$HERE/samples.py" "$(xcrun simctl get_app_container "$SIM" $ID data)/Documents/SQLite/$F")
  open() { xcrun simctl launch "$SIM" $ID > /dev/null; }
fi
rm -rf "$T"; echo "made-up drives: ${MADE:-none}, road squares on the phone: $(sql "select count(*) from road_tiles")" >&2
[ "${MADE:-0}" -ge 10 ] || fail "only ${MADE:-0} drives could be made"
# opened again and again: each time it carries on matching what is left. Each opening is long, as a slow
# roads server can take minutes to answer and closing the app throws that answer away.
for i in $(seq 1 8); do
  open; for k in $(seq 1 20); do sleep 15; WAIT=$(sql "select count(*) from journeys where status in ('pending','processing')"); [ "${WAIT:-1}" = 0 ] && break 2; done; echo "opening $i: ${WAIT:-?} left" >&2; quit; sleep 2
done
quit; sleep 2; DONE=$(sql "select count(*) from journeys where status='complete'")
echo "trips with their roads: ${DONE:-0}, still waiting: ${WAIT:-?}" >&2
[ "${DONE:-0}" -ge 15 ] || fail "only ${DONE:-0} trips got their roads"
# the few the server never answered for are left out of the pictures (they are made up)
[ "${WAIT:-0}" = 0 ] || sql "delete from journeys where status in ('pending','processing')"
ALL=$(sql "select count(*) from journeys")
TRIP=$(sql "select id from journeys where activity='drive' and status='complete' and new_m > 0 order by purpose='adventure' desc, distance_m desc limit 1")
[ -n "$TRIP" ] || fail "no finished trip to show"
put "$STORE" || fail "the store version would not install over the top"
[ "$(sql "select count(*) from journeys")" = "$ALL" ] || fail "trips changed when the store version went on"
place -34.915 138.695; [ "$OS" = android ] && adb shell dumpsys location | grep -iE "last location|network provider" | head -6 >&2
( while :; do place -34.915 138.695 > /dev/null 2>&1; sleep 2; done ) & FEED=$!
# a tidy top of the screen: full battery and signal, no notices
if [ "$OS" = android ]; then
  # started afresh, or the clock can sit against the edge of the screen
  adb shell pkill -f com.android.systemui; sleep 20; adb shell settings put global sysui_demo_allowed 1
  demo() { adb shell am broadcast -a com.android.systemui.demo -e command "$@" > /dev/null; }
  demo enter; demo clock -e hhmm 0941; demo battery -e level 100 -e plugged false; demo network -e wifi show -e level 4 -e fully true; demo notifications -e visible false
else xcrun simctl status_bar "$SIM" override --time 9:41 --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4; fi
flow $N -e TRIP="$TRIP"; R=$?
[ "$OS" = android ] && demo exit
kill $FEED 2> /dev/null
[ $R = 0 ] || { tail -20 $N.txt >&2; fail "stopped part way, see the pictures"; }
echo "PASS $N ($ALL made-up trips, $(( $(date +%s) - T0 )) s)"
