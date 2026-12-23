# Sourced by run-preview.sh on the CI emulator (Android 14, real background-start rules).
# Reproduces Kara's Samsung case: automatic recording on, app in the background (and then killed,
# as Samsung does), GPS fixes of a drive. Records what Android and the app actually did:
# notification titles, the location service state, and Android's own refusal messages.
APPID=app.roadlesstravelled
R="$OUT/auto-report.txt"
: > "$R"
note() { echo "[auto] $*" | tee -a "$R"; }
titles() { adb shell dumpsys notification --noredact 2>/dev/null | grep -o "android.title=String ([^)]*)" | sed 's/android.title=String (//; s/)$//' | grep -v "^$" | sort | uniq -c | tr '\n' ';'; }
svc() { adb shell dumpsys activity services $APPID 2>/dev/null | grep -E "ServiceRecord|isForeground=|foregroundServiceType" | tr -s ' ' | head -6 | tr '\n' ';'; }
state() { note "$1 | notifications: $(titles) | services: $(svc) | pid: $(adb shell pidof $APPID)"; }
LAT=-34.92
X=0
fix() { adb emu geo fix "$(python3 -c "print(round(138.60 + $X/91300, 6))")" $LAT > /dev/null 2>&1; }
drive() { # seconds, metres per second (a fix every 2 s)
  local n=$(( $1 / 2 )); for i in $(seq 1 $n); do X=$(( X + 2 * $2 )); fix; sleep 2; done
}
park() { for i in $(seq 1 $(( $1 / 5 ))); do fix; sleep 5; done; }

note "start: $(date -u +%H:%M:%S)"
adb root > /dev/null 2>&1; sleep 3
adb shell pm grant $APPID android.permission.ACCESS_FINE_LOCATION 2>/dev/null
adb shell pm grant $APPID android.permission.ACCESS_BACKGROUND_LOCATION 2>/dev/null
adb shell pm grant $APPID android.permission.POST_NOTIFICATIONS 2>/dev/null
X=0; fix; sleep 2
adb logcat -c
# turn on automatic recording in the app, as a person would
open_link auto-recording 4
tap "Record my drives automatically" ; sleep 6
appshot auto-0-after-tap 1
# any explanation or permission dialog: accept it
for b in "^(OK|Allow|While using the app|Allow all the time|Continue|Turn on)$"; do tap "$b" > /dev/null 2>&1 && sleep 3; done
appshot auto-1-on 2
grep -q "Automatic recording off" <(adb exec-out uiautomator dump /dev/tty 2>/dev/null) && note "WARNING: the switch did not turn on (the test below does not test automatic recording)"
state "after turning on (app open)"
adb shell input keyevent KEYCODE_HOME
park 40
state "app in background 40 s"

note "--- drive 1: app in the background ---"
drive 30 20
state "drive 1, after 30 s"
drive 90 20
state "drive 1, after 2 min"
park 340
state "drive 1, parked 6.5 min"

note "--- drive 2: straight after, still in the background ---"
drive 120 20
state "drive 2, after 2 min"
park 340
state "drive 2, parked 6.5 min"

note "--- process killed while watching (as Samsung may do) ---"
P=$(adb shell pidof $APPID)
adb shell kill -9 $P 2>/dev/null || adb shell am kill $APPID
sleep 20
state "20 s after the kill"
park 60
state "80 s after the kill"
drive 120 20
state "drive 3 (after the kill), after 2 min"
park 340
state "drive 3, parked 6.5 min"

adb logcat -d > "$OUT/auto-logcat-before-reboot.txt"

note "--- phone restarted, app not opened ---"
adb reboot
adb wait-for-device
for i in $(seq 1 90); do [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ] && break; sleep 2; done
sleep 45
adb root > /dev/null 2>&1; sleep 3
adb shell input keyevent 82 > /dev/null 2>&1
state "45 s after the restart"
park 60
drive 120 20
state "drive 4 (after the restart), after 2 min"
park 340
state "drive 4, parked 6.5 min"

adb logcat -d > "$OUT/auto-logcat-full.txt"
cat "$OUT/auto-logcat-before-reboot.txt" >> "$OUT/auto-logcat-full.txt"
grep -iE "not allowed|ForegroundService|LocationTask|background location service|Trying to start|startForeground|mAllowStartForeground|Geofenc|ReactNativeJS|$APPID.*(died|Killing|restart)|Scheduling restart|AndroidRuntime" "$OUT/auto-logcat-full.txt" | grep -v "WidgetHost" | tail -300 > "$OUT/auto-logcat.txt" || true
note "Android refusals: $(grep -ciE 'not allowed|mAllowStartForeground false' "$OUT/auto-logcat-full.txt")"

# what the app itself says (Readiness and Recently)
adb shell am start -W -n $APPID/.MainActivity > /dev/null; sleep 6
open_link auto-recording 4
appshot auto-2-readiness 2
swipe_up; appshot auto-3-recently 2
swipe_up; appshot auto-4-recently-2 2
open_link journeys 4 2>/dev/null; appshot auto-5-journeys 3
note "end: $(date -u +%H:%M:%S)"
