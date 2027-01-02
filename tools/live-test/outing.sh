#!/usr/bin/env bash
# A pretend Android phone sets off by itself, parks, walks about and drives home, with nobody touching the app: is that kept as a
# drive, a walk and a drive? "[outing]" in the commit message runs it beside the others, "[outing only]" by itself.
#   outing.sh <app.apk> <out> whole     drive, park, walk 15 minutes with steps, drive home. The app isn't opened until it is over
#   outing.sh <app.apk> <out> auto      something goes wrong before a drive (auto-start.sh)
#   outing.sh <app.apk> <out> finish    drive, park, walk off, and Finish pressed while the app says "Parked? Still checking"
# A pretend phone has no step counter: the test build is told its steps (MotionReceiver). From there on the app keeps and uses them
# as it does real ones, but Android's own sensor, and how late a real one speaks, isn't tried here.
set -u
[ "$3" != auto ] || exec bash "$(dirname "$0")/auto-start.sh" "$1" "$2"
APK="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"; OUT="$(mkdir -p "$2" && cd "$2" && pwd)"; WHAT="$3"
HERE="$(cd "$(dirname "$0")" && pwd)"; UI="$HERE/../widget-host/ui.py"; ID=app.roadlesstravelled; R="$OUT/results.txt"; BAD=0; FEED=
note() { echo "[outing] $(date -u +%H:%M:%S) $*" | tee -a "$R"; }
fail() { note "FAIL $*"; BAD=1; }
dump() { rm -f "$OUT/ui.xml"; adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1; adb pull /sdcard/ui.xml "$OUT/ui.xml" > /dev/null 2>&1; }
tap() { local xy i; for i in 1 2 3 4; do dump; xy=$(python3 "$UI" "$OUT/ui.xml" "$1" 2>/dev/null) && { adb shell input tap $xy; return 0; }; sleep 2; done; return 1; }
shot() { adb exec-out screencap -p > "$OUT/$1.png"; }
link() { adb shell am start -W -a android.intent.action.VIEW -d "roadlesstravelled://$1" $ID > /dev/null; sleep "${2:-6}"; }
db() { # a copy of what the app has stored
  local f x; f=$(adb shell "ls /data/data/$ID/files/SQLite/*.db" | tr -d '\r' | head -1); rm -f "$OUT"/n.db*
  adb pull "$f" "$OUT/n.db" > /dev/null 2>&1 || return 1; for x in wal shm; do adb pull "$f-$x" "$OUT/n.db-$x" > /dev/null 2>&1; done; return 0; }
phase() { tail -n 1 "$OUT/truth.csv" 2>/dev/null | cut -d, -f2; }
SAID=; GOING=0
look() { # what the app is doing, when that changes; and never two trips at once
  local n; db && n=$(python3 "$HERE/outing.py" now "$OUT/n.db" "$T0" 2>/dev/null) || return 0
  GOING=${n%% *}; [ "$GOING" -le 1 ] || fail "$GOING trips are being recorded at once"
  [ "$n" = "$SAID" ] || { note "(really: $(phase)) ${n#* }"; SAID="$n"; }; }
end() { [ -z "$FEED" ] || kill $FEED 2>/dev/null; rm -f "$OUT"/n.db* "$OUT/ui.xml"; [ $BAD = 0 ] && note "PASS $WHAT" || { note "FAILED $WHAT"; echo "::error::outing ($WHAT) failed: see results.txt"; }; exit $BAD; }
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true MAESTRO_DRIVER_STARTUP_TIMEOUT=240000

adb install -r -g "$APK" > /dev/null
adb root > /dev/null 2>&1; sleep 4; adb wait-for-device
adb logcat -G 8M; adb logcat -c
adb shell cmd location set-location-enabled true
adb shell settings put secure immersive_mode_confirmations confirmed
adb shell settings put global hide_error_dialogs 1; adb shell am force-stop com.google.android.apps.nexuslauncher
adb shell locksettings set-disabled true > /dev/null; adb shell wm dismiss-keyguard
for p in ACCESS_FINE_LOCATION ACCESS_BACKGROUND_LOCATION POST_NOTIFICATIONS ACTIVITY_RECOGNITION; do adb shell pm grant $ID android.permission.$p; done
adb emu geo fix 138.8000 -35.0600 > /dev/null
( cd "$OUT" && timeout 600 maestro test --debug-output "$OUT/debug/setup" "$HERE/flows/00-setup.yaml" > "$OUT/setup.txt" 2>&1 ) || { fail "the app couldn't be set up"; tail -20 "$OUT/setup.txt"; shot setup-failed; end; }
# the test tool's helper reads the screen the way this script does, and only one of them can at a time
adb shell am force-stop dev.mobile.maestro; adb shell am force-stop dev.mobile.maestro.test
for w in drives; do # walks go on with them
  link auto-recording; tap "Record my $w automatically" || { adb shell input swipe 540 1500 540 1000 300; tap "Record my $w automatically" || fail "the switch for $w wasn't found"; }
  sleep 5; for i in 1 2; do dump; grep -qE 'text="(OK|Allow|Continue|Turn on)"' "$OUT/ui.xml" 2>/dev/null && tap "^(OK|Allow|Continue|Turn on)$" && sleep 3; done
done
shot turned-on; db
python3 - "$OUT/n.db" <<'PY' || { fail "automatic drives and walks aren't both on, so nothing can be checked"; end; }
import json, sqlite3, sys
r = sqlite3.connect(sys.argv[1]).execute("SELECT v FROM kv WHERE k = 'autoTrack'").fetchone(); a = json.loads(r[0]) if r else {}
print('automatic recording:', a); sys.exit(0 if a.get('enabled') and a.get('walks') else 1)
PY
adb shell input keyevent KEYCODE_HOME; sleep 5

T0=$(adb shell date +%s%3N | tr -d '\r'); rm -f "$OUT/stand-still"
python3 "$HERE/outing.py" feed "$WHAT" "$OUT/truth.csv" "$OUT/stand-still" > "$OUT/feed.txt" 2>&1 & FEED=$!; sleep 5
until [ "$(phase)" = "$([ "$WHAT" = whole ] && echo end || echo walk)" ]; do
  kill -0 $FEED 2>/dev/null || { fail "the pretend journey stopped"; tail -5 "$OUT/feed.txt" | tee -a "$R"; end; }
  look; [ "$WHAT" = whole ] && sleep 20 || sleep 3
done
if [ "$WHAT" = whole ]; then
  # home, and still: it ends by itself some minutes later
  for i in $(seq 1 30); do look; [ "$GOING" = 0 ] && break; sleep 20; done
  sleep 45 # its roads and distance
else
  sleep 65; look # the app is unsure from about 1 to 4 minutes after parking, and by now they are some 80 m away
  ( # the message is up for three and a half seconds: pictures one after another from when Save can be pressed
    for i in $(seq 1 240); do grep -q 'rec-save.*COMPLETED' "$OUT/finish.txt" 2>/dev/null && break; sleep 0.5; done
    for i in $(seq -w 1 16); do shot "saved-$i"; done ) & BURST=$!
  if ( cd "$OUT" && timeout 260 maestro test --debug-output "$OUT/debug/finish" "$HERE/flows/outing-finish.yaml" > "$OUT/finish.txt" 2>&1 ); then note "PASS it said 'Parked? Still checking'; Finish and Save answered; it said 'Two trips saved'"
  else fail "Finish while it was still checking"; tail -25 "$OUT/finish.txt" | tee -a "$R"; shot finish-failed; fi
  touch "$OUT/stand-still"; wait $BURST
  for i in 1 2 3 4 5; do sleep 20; look; done # and nothing begins by itself from what was finished
fi
kill $FEED 2>/dev/null; FEED=
db || fail "what was stored couldn't be read"
python3 "$HERE/outing.py" judge "$WHAT" "$OUT/n.db" "$OUT/truth.csv" "$T0" 2>&1 | tee -a "$R"; [ "${PIPESTATUS[0]}" = 0 ] || BAD=1
# how each drive was noticed, as the problem report tells it: seconds and metres, no places
python3 - "$OUT/n.db" <<'PY' 2>&1 | tee -a "$R"
import sqlite3, sys
r = sqlite3.connect(sys.argv[1]).execute("SELECT v FROM kv WHERE k = 'diag:starts:v1'").fetchone(); print('[outing] how the drives were noticed:', r[0] if r else 'nothing noted')
PY
adb shell am start -W -n $ID/.MainActivity > /dev/null; sleep 6; shot home; link journeys 8; shot journeys
adb logcat -d -v time | grep -E "ReactNativeJS|AndroidRuntime|FATAL|ANR in|LocationTask" | tail -400 > "$OUT/app-log.txt"
! grep -q "FATAL EXCEPTION" "$OUT/app-log.txt" || fail "the app crashed"
end
