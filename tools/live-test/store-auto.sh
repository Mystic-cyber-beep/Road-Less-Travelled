#!/usr/bin/env bash
# First run asked for on 2 January 2027, for the version Google's 12 testers would get.
# The version for the stores runs nothing between trips (WATCH_ASLEEP, src/config/release.ts). Does a trip still begin by itself, and is the
# phone really left alone in between? "[android store]" in the commit message runs this after the walk through that version (run.sh).
#   store-auto.sh <store.apk> <out>     PARTS="ride zone" store-auto.sh ...   only those
# As in auto-start.sh, the movement is made up, but the zone, the service and Android's rules about starting one are real. A real Samsung's aren't here.
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"; APK="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"; OUT="$(mkdir -p "$2" && cd "$2" && pwd)"
UI="$HERE/../widget-host/ui.py"; ID=app.roadlesstravelled; R="$OUT/store-auto.txt"; BAD=0; UNTRIED=""; X=0; T=0; PARTS="${PARTS:-}"; ALONE=""
LOOK=app.roadlesstravelled.widgethost # another app (tools/widget-host), built for this
source <(sed -n '/^note() /,/^location() /p' "$HERE/auto-start.sh") # the same hands and eyes
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true MAESTRO_DRIVER_STARTUP_TIMEOUT=240000
here() { python3 -c "print('-35.06,%.6f' % (138.8 + $X / 91300))"; }
ours() { shown | grep -cE "^(Ready for|Checking for|Recording your|Your trip is paused)"; }
quiet() { until_is "$1: no service" svc none 30; until_is "$1: no notice" ours 0 5; }
over() { link "track?action=stop" 8; home 10; quiet "afterwards, asleep again"; sleep 20; } # (the zone is set while the service is still there)

adb uninstall $ID > /dev/null 2>&1; adb install -g "$APK" > /dev/null; adb root > /dev/null 2>&1; sleep 4; adb wait-for-device; adb logcat -c
location true; adb shell settings put global hide_error_dialogs 1; adb shell locksettings set-disabled true > /dev/null; adb shell wm dismiss-keyguard
for p in ACCESS_FINE_LOCATION ACCESS_BACKGROUND_LOCATION POST_NOTIFICATIONS ACTIVITY_RECOGNITION; do adb shell pm grant $ID android.permission.$p; done
adb install -r -g "$HERE/../widget-host/app/build/outputs/apk/debug/app-debug.apk" > /dev/null 2>&1 || fail "the other app, which looks where the phone is, couldn't be put on"
fix
( cd "$OUT" && timeout 600 maestro test --debug-output "$OUT/debug/store-auto" "$HERE/flows/00-setup.yaml" > "$OUT/store-auto-setup.txt" 2>&1 ) || { fail "the app couldn't be set up"; tail -20 "$OUT/store-auto-setup.txt"; exit 1; }
adb shell am force-stop dev.mobile.maestro; adb shell am force-stop dev.mobile.maestro.test
link auto-recording; adb exec-out screencap -p > "$OUT/store-auto-words.png"
for s in "Record my drives automatically" "Record my walks automatically"; do
  tap "$s" || fail "the switch wasn't found: $s"; sleep 5
  for i in 1 2; do dump; grep -qE 'text="(OK|Allow|Continue|Count my steps)"' "$OUT/ui.xml" 2>/dev/null && tap "^(OK|Allow|Continue|Count my steps)$" && sleep 3; done
done
# one right after the other, as a person would: the second isn't lost while the first is still being set up
both() { q "SELECT json_extract(v, '$.enabled') || ' ' || COALESCE(json_extract(v, '$.walks'), 0) FROM kv WHERE k = 'autoTrack'"; }
until_is "both are on" both "1 1" 20
home 15; quiet "switched on"
[ $BAD = 0 ] || { note "nothing can be checked like this"; exit 1; }

if part ride "the phone says it is in a vehicle"; then
T=$(now); drive 20; sensed 0; until_is "the service comes up" svc running 5; recorded "sensed"; adb exec-out screencap -p > "$OUT/store-auto-ride.png"; over
fi

# A pretend phone has no network position, which is what Google's zones go by, and its Google Play services never looked by itself (run 118:
# seven minutes, 7.5 km, its last known place still the old one). So: left alone, whatever happens is only reported. Then ANOTHER app looks where the phone
# is, as a map would: from then on all is our own zone's doing, with no "in a vehicle" and nobody opening our app. That has to work.
if part zone "nothing is sensed: only the zone round the last stop is left"; then
T=$(now); N=0; FROM=$(here); while [ "$(svc)" = none ] && [ $N -lt 420 ]; do drive 10; N=$((N + 10)); done # seven minutes: Google says up to six for a phone that has lain still
if [ "$(svc)" = running ]; then note "left alone, the zone woke it after about $N s, $((N * 18)) m"; else
  ALONE="whether the zone wakes it when nothing looks where the phone is"
  note "NOT PROVEN HERE, only on a real phone: left alone, the zone didn't wake it in $N s, $((N * 18)) m"
  # was it set, and round the right place? If not, that is our fault, and what follows fails
  note "  the app last stopped at $(q "SELECT json_extract(v, '$.lat') || ',' || json_extract(v, '$.lon') FROM kv WHERE k = 'auto:anchor'"), the phone set off from $FROM and is at $(here)"
  note "  the last places the phone itself knows: $(adb shell dumpsys location | tr -d '\r' | grep -oE 'last location=Location\[[a-z]+ [-0-9.,]+' | sort | uniq -c | tr '\n' ';')"
  T=$(now)
  for i in 1 2; do [ "$(svc)" = none ] || break; adb shell am start -W -n $LOOK/.LookActivity > /dev/null; drive 20; home 2; drive 10; done
  note "  what the other app saw: $(adb logcat -d -s RltLook | grep -oE '(fused|gps) [-0-9.,]+|no (fused|gps)' | sort | uniq -c | tail -3 | tr '\n' ';')"
  is "another app looked, $i time(s): the zone woke ours" "$(svc)" running
fi
recorded "the zone alone"
is "and the app says it was the zone" "$(q "SELECT v FROM kv WHERE k = 'auto:log'" | python3 -c 'import json, sys; print([x.get("d") for x in json.loads(sys.stdin.read() or "[]") if x["e"] == "checking"][-1:])')" "['woken: you left the place you stopped']"
over
fi

if part closed "the app closed by the phone, then a ride"; then
killed 15; is "nothing of it is left" "$(svc)" none; T=$(now); drive 20; sensed 0; recorded "closed"; over
fi

if part updated "updated over the top, never opened, then a ride"; then
adb install -r -g "$APK" > /dev/null; sleep 20; quiet "updated"; T=$(now); drive 20; sensed 0; recorded "updated"; over
fi

if part indoors "walking is sensed without going anywhere"; then
N=$(q "SELECT COUNT(*) FROM journeys"); sleep 30; for i in 1 2 3; do sensed 7; sleep 10; is "nothing starts" "$(svc)" none; done; is "and no trip was made" "$(q "SELECT COUNT(*) FROM journeys")" "$N"
fi

if part false "a ride is sensed, and nobody goes anywhere"; then
N=$(q "SELECT COUNT(*) FROM journeys WHERE status != 'recording'"); sensed 0; for i in $(seq 1 30); do fix; sleep 15; [ "$(svc)" = none ] && break; done
quiet "it gives up by itself"; is "and no trip is kept" "$(q "SELECT COUNT(*) FROM journeys WHERE status != 'recording'")" "$N"
fi

if part off "Location off, then a ride"; then
location false; sleep 8; sensed 0; is "nothing starts" "$(svc)" none; until_is "and it says why" up 1 15 "^Location is off$"; location true; sleep 20
T=$(now); drive 20; sensed 0; recorded "Location back on"; over
fi

if part hand "a trip started by hand"; then link "track?action=start" 8; home 2; T=$(now); recorded "by hand"; over; fi

is "nothing but this moved the phone: places elsewhere" "$(q "SELECT COUNT(*) FROM points WHERE ABS(lat + 35.06) > 0.002")" 0
adb logcat -d -v time | grep -E "RltMotion|RltLook|ReactNativeJS|AndroidRuntime|FATAL|ANR in|LocationTask|Geofenc|ForegroundService|TaskService" | tail -3000 > "$OUT/store-auto-log.txt"
! grep -q "FATAL EXCEPTION" "$OUT/store-auto-log.txt" || fail "the app crashed"
rm -f "$OUT"/n.db* "$OUT/ui.xml"
[ $BAD = 0 ] && note "PASS store version: trips begin by themselves, and nothing runs in between${ALONE:+. NOT PROVEN HERE, only on a real phone: $ALONE}" || { note "FAIL store version, trips by themselves"; echo "::error::store-auto failed: see store-auto.txt"; }
exit $BAD
