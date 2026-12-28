#!/usr/bin/env bash
# The new app installed over an older one: the first version's database (with trips) is put in place,
# the app is installed over the top and opened, and everything must still be there.
#   update.sh android <app.apk> <out>    |    update.sh ios <App.app> <out> <simulator id>
set -u
OS="$1"; APP="$2"; OUT="$3"; SIM="${4:-}"; ID=app.roadlesstravelled; HERE="$(cd "$(dirname "$0")" && pwd)"
T=$(mktemp -d); F=roadlesstravelled.db; WHY=""; HOME_NOW=()
python3 "$HERE/olddb.py" make "$T/$F"
if [ "$OS" = android ]; then
  adb root > /dev/null; sleep 4; adb wait-for-device
  D=/data/data/$ID/files/SQLite; U=$(adb shell stat -c %U /data/data/$ID | tr -d '\r')
  adb shell am force-stop $ID; adb shell rm -f "$D/$F" "$D/$F-wal" "$D/$F-shm"
  adb push "$T/$F" "$D/$F" > /dev/null; adb shell "chown $U:$U $D/$F; restorecon $D/$F"
  adb install -r -g "$APP" > /dev/null || WHY="would not install over the top"
  for n in 1 2; do adb shell am start -n $ID/.MainActivity > /dev/null; sleep 45; adb exec-out screencap -p > "$OUT/13-update-$n.png"; adb shell pidof $ID > /dev/null || WHY="not running after opening ($n)"; adb shell am force-stop $ID; sleep 2; done
  for x in "" -wal -shm; do adb pull "$D/$F$x" "$T/after$x" > /dev/null 2>&1; done
else
  where() { xcrun simctl get_app_container "$SIM" $ID data; }
  xcrun simctl terminate "$SIM" $ID 2>/dev/null; sleep 2
  D="$(where)/Documents/SQLite"; rm -f "$D/$F" "$D/$F-wal" "$D/$F-shm"; cp "$T/$F" "$D/$F"
  xcrun simctl install "$SIM" "$APP" || WHY="would not install over the top"
  for n in 1 2; do xcrun simctl launch "$SIM" $ID > /dev/null; sleep 45; xcrun simctl io "$SIM" screenshot "$OUT/13-update-$n.png" > /dev/null 2>&1; pgrep -f "RoadLessTravelled.app/RoadLessTravelled" > /dev/null || WHY="not running after opening ($n)"; xcrun simctl terminate "$SIM" $ID 2>/dev/null; sleep 2; done
  D="$(where)/Documents/SQLite"; for x in "" -wal -shm; do cp "$D/$F$x" "$T/after$x" 2>/dev/null; done
  HOME_NOW=("$(basename "$(where)")") # the folder's own name: its path can be written two ways
fi
SAID=$(python3 "$HERE/olddb.py" check "$T/after" "$T/$F.json" ${HOME_NOW[@]+"${HOME_NOW[@]}"} 2>&1) || WHY="${WHY:+$WHY; }$SAID"
rm -rf "$T"
if [ -z "$WHY" ]; then echo "PASS 13-update ($SAID)"; else echo "FAIL 13-update ($WHY)"; exit 1; fi
