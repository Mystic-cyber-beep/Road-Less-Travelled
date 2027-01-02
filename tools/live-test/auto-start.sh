#!/usr/bin/env bash
# Does a drive start by itself when something has gone wrong first? "[auto drive]" in the commit message runs only this (Android 14 (Run 94: an update during a drive once more, in case it only passed by luck.)
# with its real rules). In every part the app is NOT opened between what went wrong and the drive: a phone in a pocket opens nothing.
#   auto-start.sh <app.apk> <out>     (from outing.sh, round "auto")
#   PARTS="paused dark" auto-start.sh ...   only those (the word after each `part` below); "short": the ones that failed in builds 85 and 86,
#                                           about 45 minutes. "[auto drive] [auto short]" in the commit message
# A pretend phone has no movement to sense: the test build is told "in a vehicle" (MotionReceiver), with the short permission that
# Google Play services really gives with it, or without it where Android is to refuse. A real Samsung's own battery rules aren't here.
set -u
PARTS="${PARTS:-}"; [ "$PARTS" != short ] || PARTS="off updated-trip paused hand dark refused"
for p in $PARTS; do grep -qE "^if part $p " "$0" || { echo "no part is called $p"; exit 1; }; done
APK="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"; OUT="$(mkdir -p "$2" && cd "$2" && pwd)"
HERE="$(cd "$(dirname "$0")" && pwd)"; UI="$HERE/../widget-host/ui.py"; ID=app.roadlesstravelled; R="$OUT/results.txt"; BAD=0; UNTRIED=""; X=0; T=0
note() { echo "[auto] $(date -u +%H:%M:%S) $*" | tee -a "$R"; }
pass() { note "PASS $*"; }
fail() { note "FAIL $*"; BAD=1; adb exec-out screencap -p > "$OUT/fail-$(date +%s).png"; note "  notices: $(shown | sort | uniq -c | tr '\n' ';') service: $(svc) pid: $(adb shell pidof $ID)"; told; }
is() { if [ "$2" = "$3" ]; then pass "$1"; else fail "$1: $2, not $3"; fi; } # what, got, wanted
dump() { rm -f "$OUT/ui.xml"; adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1; adb pull /sdcard/ui.xml "$OUT/ui.xml" > /dev/null 2>&1; }
tap() { local xy i; for i in 1 2 3 4; do dump; xy=$(python3 "$UI" "$OUT/ui.xml" "$1" 2>/dev/null) && { adb shell input tap $xy; return 0; }; sleep 2; done; return 1; }
link() { adb shell am start -W -a android.intent.action.VIEW -d "roadlesstravelled://$1" $ID > /dev/null; sleep "${2:-6}"; }
home() { adb shell input keyevent KEYCODE_HOME; sleep "${1:-4}"; }
# titles and texts of what is up now, not of what was up before
shown() { adb shell dumpsys notification --noredact 2>/dev/null | tr -d '\r' | awk '/Notification List:/{f=1} /mUseAttentionLight|mHasLight|mSoundNotificationKey|mArchive/{f=0} f' | grep -oE "android\.(title|text)=String \([^)]*\)" | sed -E 's/android\.(title|text)=String \(//; s/\)$//'; }
up() { shown | grep -c "$1"; }
svc() { adb shell dumpsys activity services $ID 2>/dev/null | grep -q "isForeground=true" && echo running || echo none; }
until_is() { local i; for i in $(seq 1 "$4"); do [ "$($2 "${5:-}")" = "$3" ] && break; sleep 2; done; is "$1" "$($2 "${5:-}")" "$3"; } # what, asks, wanted, tries of 2 s, about
fix() { adb emu geo fix "$(python3 -c "print(round(138.8000 + $X / 91300, 6))")" -35.06 > /dev/null 2>&1; }
drive() { local i; for i in $(seq 1 $(( $1 / 2 ))); do X=$(( X + ${2:-36} )); fix; sleep 2; done; } # seconds; 18 m/s
now() { adb shell date +%s%3N | tr -d '\r'; }
q() { # one answer from a copy of what the app has stored
  local f x; f=$(adb shell "ls /data/data/$ID/files/SQLite/*.db" | tr -d '\r' | head -1); rm -f "$OUT"/n.db*
  adb pull "$f" "$OUT/n.db" > /dev/null 2>&1; for x in wal shm; do adb pull "$f-$x" "$OUT/n.db-$x" > /dev/null 2>&1; done
  python3 -c 'import sqlite3, sys; r = sqlite3.connect(sys.argv[1]).execute(sys.argv[2]).fetchone(); print(r[0] if r else "")' "$OUT/n.db" "$1" 2>/dev/null; rm -f "$OUT"/n.db*; }
# what the app itself wrote down about it, and its trips: a failure can be explained afterwards, not guessed at
told() {
  note "  the app's own log: $(q "SELECT v FROM kv WHERE k = 'auto:log'" | python3 -c 'import json, sys, time; print("; ".join(time.strftime("%H:%M:%S ", time.gmtime(x["t"] / 1000)) + x["e"] + (" (" + x["d"] + ")" if x.get("d") else "") for x in json.loads(sys.stdin.read() or "[]")[-14:]))' 2>/dev/null)"
  note "  trips (status, start, end, places): $(q "SELECT group_concat(x, '; ') FROM (SELECT status || ' ' || time(started_at / 1000, 'unixepoch') || ' ' || COALESCE(time(ended_at / 1000, 'unixepoch'), '-') || ' ' || (SELECT COUNT(*) FROM points WHERE journey_id = journeys.id) AS x FROM journeys ORDER BY started_at DESC LIMIT 4)")"
  note "  who asks for positions: $(adb shell dumpsys location 2>/dev/null | tr -d '\r' | grep -iE "Request\[" | grep -E "gms|$ID" | sort | uniq -c | head -6 | cut -c1-200 | tr '\n' ';')"
}
going() { q "SELECT COUNT(*) FROM journeys WHERE status = 'recording' AND started_at >= $((T - 60000)) AND (SELECT COUNT(*) FROM points WHERE journey_id = journeys.id) >= 5"; }
recorded() { drive 110; is "$1: the drive is being recorded" "$(going)" 1; } # from what went wrong to here nobody has opened the app
over() { link "track?action=stop" 8; home 6; until_is "then it waits for the next drive" up 1 15 "Ready for your next drive"; } # the app is open here, so the next part begins well
sensed() { [ "${2:-}" = refuse ] || adb shell cmd deviceidle tempwhitelist -d 10000 $ID > /dev/null 2>&1; adb shell am broadcast -a $ID.motion.TEST -n $ID/$ID.motion.MotionReceiver --ei activity "$1" > /dev/null 2>&1; sleep 5; }
killed() { adb shell kill -9 "$(adb shell pidof $ID | tr -d '\r')" 2>/dev/null; sleep "${1:-10}"; }
# closed so that Android doesn't start the service again by itself, as some phones do
gone() { adb shell am stop-service --user 0 -n $ID/expo.modules.location.services.LocationTaskService > /dev/null 2>&1; sleep 2; killed 15; is "the watch is really gone" "$(svc)" none; }
# the newest trip, and how many places it has
P="SELECT status || ' ' || (SELECT COUNT(*) FROM points WHERE journey_id = journeys.id) FROM journeys ORDER BY started_at DESC LIMIT 1"
# the half hour between two notices of a kind is real: each part begins as if it were long ago (test builds only, MotionReceiver)
forget() { adb shell am broadcast -a $ID.motion.TEST -n $ID/$ID.motion.MotionReceiver --ei forget 1 > /dev/null 2>&1; sleep 1; }
part() { # its word, and what it is; false when only others were asked for
  [ -z "$PARTS" ] || case " $PARTS " in *" $1 "*) ;; *) return 1;; esac
  shift; note "--- $*"; forget; }
location() { adb shell cmd location set-location-enabled "$1"; }
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true MAESTRO_DRIVER_STARTUP_TIMEOUT=240000

adb install -r -g "$APK" > /dev/null; adb root > /dev/null 2>&1; sleep 4; adb wait-for-device; adb logcat -G 8M; adb logcat -c
location true; adb shell settings put secure immersive_mode_confirmations confirmed; adb shell settings put global hide_error_dialogs 1
adb shell locksettings set-disabled true > /dev/null; adb shell wm dismiss-keyguard
for p in ACCESS_FINE_LOCATION ACCESS_BACKGROUND_LOCATION POST_NOTIFICATIONS ACTIVITY_RECOGNITION; do adb shell pm grant $ID android.permission.$p; done
fix
( cd "$OUT" && timeout 600 maestro test --debug-output "$OUT/debug/setup" "$HERE/flows/00-setup.yaml" > "$OUT/setup.txt" 2>&1 ) || { fail "the app couldn't be set up"; tail -20 "$OUT/setup.txt"; exit 1; }
adb shell am force-stop dev.mobile.maestro; adb shell am force-stop dev.mobile.maestro.test
link auto-recording; tap "Record my drives automatically" || fail "the switch wasn't found"; sleep 5
for i in 1 2; do dump; grep -qE 'text="(OK|Allow|Continue|Turn on)"' "$OUT/ui.xml" 2>/dev/null && tap "^(OK|Allow|Continue|Turn on)$" && sleep 3; done
# walks go on with drives; this round is about drives alone, so they are switched off again, by their own switch
tap "^Not now$" && sleep 2; tap "Record my walks automatically" || fail "the switch for walks wasn't found"; sleep 3
home 15; until_is "switched on, and waiting" up 1 15 "Ready for your next drive"
[ $BAD = 0 ] || { note "nothing can be checked like this"; exit 1; }

if part off "Location off before the drive, and on again"; then
T=$(now); location false
until_is "one notice says so" up 1 15 "^Location is off$"; is "nothing claims to be ready" "$(up 'Ready for')" 0
sleep 20; is "still one" "$(up '^Location is off$')" 1; adb exec-out screencap -p > "$OUT/location-off.png"
location true; until_is "on again: the notice goes" up 0 15 "^Location is off$"; until_is "and it is ready" up 1 10 "Ready for your next drive"
recorded "Location was off"; over
fi

if part off-closed "Location off while the app is closed"; then
T=$(now); gone; location false
until_is "one notice says so" up 1 45 "^Location is off$"
location true; until_is "on again: the notice goes" up 0 45 "^Location is off$"
drive 20; sensed 0; recorded "closed with Location off, then on"; over
fi

if part closed "closed by the phone, then movement is sensed"; then
T=$(now); gone; drive 20; sensed 0; recorded "closed"; over
fi

if part updated "updated over the top"; then
T=$(now); adb install -r -g "$APK" > /dev/null; until_is "it waits again without being opened" up 1 20 "Ready for your next drive"
recorded "updated"; over
fi

if part opened "opened for three seconds"; then
gone; adb shell am start -W -n $ID/.MainActivity > /dev/null; sleep 3; home 8; T=$(now)
is "the watch runs" "$(svc)" running; recorded "opened for three seconds"; over
fi

if part updated-trip "updated while a trip was being recorded"; then
link "track?action=start" 8; home 2; T=$(now); drive 30; adb install -r -g "$APK" > /dev/null; sleep 15; T2=$(now); drive 110
is "one trip" "$(q "SELECT COUNT(*) FROM journeys WHERE status = 'recording'")" 1
[ "$(q "SELECT COUNT(*) FROM points WHERE t > $T2 AND journey_id = (SELECT id FROM journeys WHERE status = 'recording')")" -ge 5 ] && pass "the same trip carries on" || fail "nothing more was added to it"
over
fi

if part paused "updated with a trip left paused"; then
link "track?action=start" 8; link "" 4; tap "^Pause$" || fail "Pause wasn't found"; sleep 4; home 4; T=$(now)
WAS=$(q "$P"); N=$(q "SELECT COUNT(*) FROM journeys")
is "it is paused" "${WAS%% *}" paused
adb install -r -g "$APK" > /dev/null; sleep 20; is "nothing claims to be ready" "$(up 'Ready for')" 0
drive 200; is "said once that they drive on with it paused" "$(up '^Tap to carry on')" 1; is "one notice of a pause, not two" "$(up '^Your trip is paused$')" 1
is "the paused trip is as it was" "$(q "$P")" "$WAS"; is "and no other was made" "$(q "SELECT COUNT(*) FROM journeys")" "$N"
over; is "nothing says paused any more" "$(up 'Your trip is paused')" 0
fi

if part bumped "Pause bumped while driving, the app alive"; then
link "track?action=start" 8; drive 30; link "" 3; tap "^Pause$" || fail "Pause wasn't found"; home 2; WAS=$(q "$P"); N=$(q "SELECT COUNT(*) FROM journeys")
drive 130; until_is "said within about two minutes" up 1 5 "^Tap to carry on"
is "the watch's own notice, and only that" "$(up '^Your trip is paused$')" 1; is "the trip is as it was" "$(q "$P")" "$WAS"; is "and no other was made" "$(q "SELECT COUNT(*) FROM journeys")" "$N"
link "track?action=open" 6; dump; adb exec-out screencap -p > "$OUT/paused-driving.png"
grep -q "Your trip is paused. Tap to carry on" "$OUT/ui.xml" && pass "the map says it over the trip" || fail "the map doesn't say it"
grep -q 'text="Resume"' "$OUT/ui.xml" && pass "with Resume there" || fail "no Resume"
tap "Your trip is paused. Tap to carry on" || fail "the line can't be pressed"; sleep 5; home 3
is "pressed: it records again" "$(q "SELECT status FROM journeys ORDER BY started_at DESC LIMIT 1")" recording; is "and nothing says paused" "$(up 'Your trip is paused')" 0
fi

if part hand "Location off during a trip started by hand"; then
[ "$(q "SELECT status FROM journeys ORDER BY started_at DESC LIMIT 1")" = recording ] || { link "track?action=start" 8; drive 60; home 3; } # (else the trip of the part before)
location false; until_is "the one notice says so" up 1 15 "^Location is off$"; until_is "nothing says Recording, a moment later" up 0 2 "^Recording your"
location true; until_is "on again: recording" up 1 15 "^Recording your"; is "and nothing else" "$(up '^Location is off$')" 0
over
fi

if part dark "driven with Location off, parked, and on again"; then
sleep 150; N=$(q "SELECT COUNT(*) FROM journeys"); location false; sleep 8; sensed 0 refuse; for i in 1 2 3; do drive 100; done; sensed 3 refuse; location true; sleep 360 # (it looks round where it is first, and that takes some minutes)
adb shell am start -W -n $ID/.MainActivity > /dev/null; sleep 15; dump; adb exec-out screencap -p > "$OUT/missed-off.png"
grep -q "A drive wasn.t recorded" "$OUT/ui.xml" && pass "a card says a drive wasn't recorded" || fail "no card about the drive with Location off"
grep -q "Location was off" "$OUT/ui.xml" && pass "and why" || fail "not why"
is "and no trip was made up for it" "$(q "SELECT COUNT(*) FROM journeys WHERE status != 'recording'")" "$N"
tap "#missed-drive-close" || tap "Put this away"; over
fi

if part refused "closed, movement sensed, and Android refuses; there and back, parked 900 m from where the car stood"; then
sleep 150 # the trip before this is well over when the ride begins
T=$(now); gone; drive 20; for i in 1 2 3; do sensed 0 refuse; drive 30; done
if [ "$(going)" = 0 ]; then
  is "exactly one notice" "$(up "^Recording didn.t start by itself$")" 1
  for i in 1 2 3 4; do drive 40 -36; done; sensed 3 refuse; sleep 130
  is "still one" "$(up "^Recording didn.t start by itself$")" 1
  adb shell am start -W -n $ID/.MainActivity > /dev/null; sleep 15; dump; adb exec-out screencap -p > "$OUT/missed.png"
  grep -q "A drive wasn.t recorded" "$OUT/ui.xml" && pass "a card says a drive wasn't recorded" || fail "no card about the drive that wasn't recorded"
  until_is "and being parked there isn't taken for a drive" up 0 10 "^Checking for a drive"
else
  UNTRIED="the refused start"; note "NOT TESTED $UNTRIED: Android let another event (the zone) start it"; is "no notice then" "$(up "^Recording didn.t start by itself$")" 0
fi
fi

adb logcat -d -v time | grep -E "RltMotion|ReactNativeJS|AndroidRuntime|FATAL|ANR in|LocationTask|Geofenc|ForegroundService|ReactHost|TaskService" | tail -3000 > "$OUT/app-log.txt"
! grep -q "FATAL EXCEPTION" "$OUT/app-log.txt" || fail "the app crashed"
rm -f "$OUT"/n.db* "$OUT/ui.xml"
if [ $BAD != 0 ]; then note "FAILED${UNTRIED:+, and NOT TESTED: $UNTRIED}"; echo "::error::auto drive failed: see results.txt"; exit 1; fi
if [ -n "$UNTRIED" ]; then note "NOT TESTED: $UNTRIED. The rest passed"; echo "::error::auto drive: $UNTRIED was NOT TESTED, so this is not a pass"; exit 2; fi
note "PASS drives start by themselves"
