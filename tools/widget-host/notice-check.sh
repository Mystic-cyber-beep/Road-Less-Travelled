#!/usr/bin/env bash
# On the CI emulator (Android 14), by itself: does the "Ready for your next drive" notice stay away once swiped,
# while the app still watches, still records by itself and still shows a recording? Then the same with that
# notice turned off through the app's own button.  Usage: notice-check.sh <app.apk> <outDir>
# With SWIPES_ONLY=1: only how the notice answers to real swipes, in detail (about 10 minutes).
# Report: <outDir>/notice-report.txt. Ends with an error if anything failed.
set -u
APK="$1"; OUT="$2"; DIR="$(cd "$(dirname "$0")" && pwd)"; APPID=app.roadlesstravelled
mkdir -p "$OUT"; R="$OUT/notice-report.txt"; : > "$R"; FAILS=0
note() { echo "[notice] $(date -u +%H:%M:%S) $*" | tee -a "$R"; }
check() { local n="$1"; shift; if "$@"; then note "PASS $n"; else note "FAIL $n | posted: $(posted | tr '\n' ';')"; FAILS=$((FAILS + 1)); fi; }
not() { ! "$@"; }

# titles of this app's notices that are up now (not the phone's history of them)
posted() { adb shell dumpsys notification --noredact 2>/dev/null | tr -d '\r' | python3 -c '
import re, sys
on, own = False, False
for l in sys.stdin:
    if l.startswith("  Notification List:"): on = True; continue
    if on and re.match(r"  \S", l): on = False
    if not on: continue
    if "NotificationRecord(" in l: own = "pkg='$APPID' " in l
    m = re.search(r"android\.title=\w+ \((.*)\)\s*$", l)
    if own and m: print(m.group(1))'; }
up() { posted | grep -qE "$1"; }
QUIET='^(Ready for your next|Checking for)'
in_front() { adb shell dumpsys activity services $APPID | tr -d '\r' | awk '/ServiceRecord/{s=/LocationTaskService/} s' | grep -q 'isForeground=true'; }
importance() { adb shell dumpsys notification | tr -d '\r' | grep -o "NotificationChannel{mId='rlt-waiting'.*" | head -1 | grep -oE 'mImportance=[A-Za-z0-9_]+' | cut -d= -f2; }
turned_off() { case "$(importance)" in 0|NONE|IMPORTANCE_NONE) true;; *) note "importance: $(importance)"; false;; esac; }

dump1() { rm -f "$OUT/ui.xml"; adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1; adb pull /sdcard/ui.xml "$OUT/ui.xml" > /dev/null 2>&1; }
# a slow emulator puts "... isn't responding" over everything, which hid the app for a whole run: close that and look again
dump() { local i xy; for i in 1 2 3 4 5; do dump1
  grep -q "isn.t responding" "$OUT/ui.xml" 2>/dev/null && xy=$(python3 "$DIR/ui.py" "$OUT/ui.xml" "^Close app$" 2>/dev/null) || return 0
  adb shell input tap $xy; sleep 5; done; }
where() { dump; python3 "$DIR/ui.py" "$OUT/ui.xml" "$1" 2>/dev/null; }
tap() { local i xy; for i in 1 2 3 4; do xy=$(where "$1") && { adb shell input tap $xy; return 0; }; sleep 2; done; return 1; }
# what can be read on the screen now, in the log (this copy of the app holds only made-up things)
words() { dump; note "on screen ($1): $(python3 -c '
import sys, xml.etree.ElementTree as ET
out = []
for n in ET.parse(sys.argv[1]).iter("node"):
    w = (n.get("text") or n.get("content-desc") or "").strip()[:60]
    if w and w not in out: out.append(w + (" [on]" if n.get("checked") == "true" else ""))
print(" | ".join(out)[:900])' "$OUT/ui.xml" 2>/dev/null)"; }
shot() { adb exec-out screencap -p > "$OUT/$1.png"; }
link() { adb shell am start -W -a android.intent.action.VIEW -d "roadlesstravelled://$1" $APPID > /dev/null; sleep "${2:-5}"; }
home() { adb shell input keyevent KEYCODE_HOME; sleep 2; }

# what the app wrote down and saved since a moment (device clock, ms)
since() { adb shell date +%s%3N | tr -d '\r'; }
db() { # sql using ? once, for the moment
  local f x; f=$(adb shell "ls /data/data/$APPID/files/SQLite/*.db" | tr -d '\r' | head -1)
  rm -f "$OUT"/n.db*; adb pull "$f" "$OUT/n.db" > /dev/null 2>&1; for x in wal shm; do adb pull "$f-$x" "$OUT/n.db-$x" > /dev/null 2>&1; done
  python3 - "$OUT/n.db" "$1" "$2" <<'PY'
import json, sqlite3, sys
d = sqlite3.connect(sys.argv[1]); t = int(sys.argv[3])
if sys.argv[2] == 'log':
    r = d.execute("select v from kv where k = 'auto:log'").fetchone()
    print(' '.join(x['e'] for x in (json.loads(r[0]) if r else []) if x['t'] >= t))
elif sys.argv[2] == 'walks':
    n = 0
    for i, st, a in d.execute("select id, status, started_at from journeys where activity = 'walk' and started_at >= ? order by started_at", (t,)).fetchall():
        p = d.execute("select lon from points where journey_id = ? order by t", (i,)).fetchall(); n += 1
        print(f"[notice] walk: {st}, began {round((a - t) / 1000)} s after, {len(p)} points, first one {round((p[0][0] - 138.60) * 91300) if p else '-'} m along", file=sys.stderr)
    print(n)
else:
    from math import cos, radians, hypot
    n = 0
    for i, st, a, e, m in d.execute("select id, status, started_at, ended_at, distance_m from journeys where coalesce(ended_at, started_at) >= ? order by started_at", (t,)).fetchall():
        p = d.execute("select lat, lon from points where journey_id = ? order by seg, t", (i,)).fetchall()
        far = sum(hypot(y[0] - x[0], (y[1] - x[1]) * cos(radians(x[0]))) * 111195 for x, y in zip(p, p[1:]))
        n += st != 'recording' and far > 700 # not told of the movement, about 1 km of the 2.1 to 2.4 km is left (968 m once): how late it began is checked by itself
        print(f"[notice] trip: {st}, began {round((a - t) / 1000)} s after, ended {round((e - t) / 1000) if e else '-'} s after, {len(p)} points, {round(far)} m by its points, {round(m or 0)} m saved", file=sys.stderr)
    print(n)
PY
  rm -f "$OUT"/n.db*; }
logged() { db log "$1" | tr ' ' '\n' | grep -qx "$2"; }
began() { db trips "$1" 2>&1 > /dev/null | grep -oE 'began -?[0-9]+' | grep -oE '[0-9]+' | head -1; }
# a phone's own "it is moving", which a pretend phone can't feel (test build only; the app then takes closer looks)
moving() { adb shell am broadcast -a app.roadlesstravelled.motion.TEST -n $APPID/app.roadlesstravelled.motion.MotionReceiver --ei activity 0 > /dev/null 2>&1; }
# the movement sensor, which a pretend phone hasn't got either: 0 gives it one, 1 has it feel movement (heard only if the app has asked)
sensor() { adb shell am broadcast -a app.roadlesstravelled.motion.TEST -n $APPID/app.roadlesstravelled.motion.MotionReceiver --ei sensor "$1" > /dev/null 2>&1; }
sensor_log() { sleep 2; adb shell cat /data/data/$APPID/shared_prefs/rlt_motion.xml | tr -d '\r' | sed 's/&quot;/"/g' | grep -o 'name="sensor">[^<]*' | grep -oE '"e":"[a-z-]+"' | cut -d'"' -f4 | tr '\n' ' '; }
# At home, up and about again and again for nothing, then the phone asleep, then a drive. Android's deep idle is forced, but
# a pretend phone's own clock never stops, so this can't show a timer that sleeps with a real phone: it shows that the app is
# never without a request to the sensor, and that closer looks still begin in deep idle.
asleep() {
  local t b l i; home; park 30; sensor 0; sleep 2
  for i in 1 2 3 4 5; do sensor 1; park 20; done
  sensor 1; sleep 3; l=$(sensor_log); note "sensor after six hints for nothing: $l"
  check "asleep: six hints for nothing were felt" [ "$(echo "$l" | grep -oE 'fired|resting' | wc -l)" -ge 2 ]
  check "asleep: there was never a moment when nobody listened" not grep -q not-asked <<< "$l"
  adb shell dumpsys battery unplug > /dev/null; adb shell input keyevent KEYCODE_SLEEP; sleep 3
  note "deep idle: $(adb shell dumpsys deviceidle force-idle | tr -d '\r' | tail -1)"; park 60
  note "still: $(adb shell dumpsys deviceidle get deep | tr -d '\r')"
  t=$(since); drive 10; sensor 1; drive 110; note "sensor: $(sensor_log)"
  adb shell dumpsys deviceidle unforce > /dev/null; adb shell dumpsys battery reset > /dev/null; adb shell input keyevent KEYCODE_WAKEUP; adb shell wm dismiss-keyguard
  check "asleep: the drive started by itself" logged "$t" drive
  b=$(began "$t"); note "asleep: began ${b:-?} s after setting off"; check "asleep: the beginning was kept" [ "${b:-99}" -le 30 ]
  park 360; check "asleep: the drive was saved, once" saved "$t"; home; }
# the phone's step counter, which a pretend phone hasn't got: its total so far (test build only)
steps() { adb shell am broadcast -a app.roadlesstravelled.motion.TEST -n $APPID/app.roadlesstravelled.motion.MotionReceiver --ei steps "$1" > /dev/null 2>&1; }
says_walking() { adb shell am broadcast -a app.roadlesstravelled.motion.TEST -n $APPID/app.roadlesstravelled.motion.MotionReceiver --ei activity 7 > /dev/null 2>&1; }
STEPS=7000
on_foot() { # seconds, metres a second times 100: along the road with steps to match, by the clock
  local a=$SECONDS x=$X n=$STEPS e last=0 said=0; while e=$((SECONDS - a)); [ $e -lt "$1" ]; do X=$(( x + e * $2 / 100 )); fix; STEPS=$(( n + e * 18 / 10 ))
    [ $((e - last)) -ge 4 ] && { steps $STEPS; last=$e; }; [ $said = 0 ] && [ $e -ge 15 ] && { says_walking; said=1; }; sleep 1; done; }
walks() { db walks "$1" 2>&1 | grep -v '^[0-9]*$' | tee -a "$R" >&2; db walks "$1" 2> /dev/null; }
walk_by_itself() {
  local t b; link auto-recording
  tap "Record my walks automatically" || { note "the walks switch wasn't found"; adb shell input swipe 540 1500 540 900 300; tap "Record my walks automatically"; }
  sleep 5; words "after turning walks on"; home; steps $STEPS; park 60
  t=$(since); on_foot 180 0
  check "walk: steps about the house start nothing" [ "$(walks "$t")" = 0 ]
  park 60; t=$(since); on_foot 420 135
  check "walk: it started by itself" logged "$t" walk
  check "walk: 'Recording your walk' shows" up '^Recording your walk'; shot 3-walk
  b=$(db walks "$t" 2>&1 > /dev/null | grep -oE 'began -?[0-9]+' | grep -oE '[0-9]+' | head -1); note "the walk began ${b:-?} s after setting off"
  check "walk: it began near the door" [ "${b:-999}" -le 60 ]
  park 660
  check "walk: it ended by itself, once" [ "$(walks "$t")" = 1 ]
  check "walk: nothing left saying Recording" not up Recording
  check "walk: watching in front again" in_front
  link auto-recording; tap "Record my walks automatically"; sleep 5; home; }   # off again: the next round looks for a drive only
saved() { [ "$(db trips "$1")" = 1 ]; }

X=0
fix() { adb emu geo fix "$(python3 -c "print(round(138.60 + $X/91300, 6))")" -34.92 > /dev/null 2>&1; }
drive() { local i; for i in $(seq 1 $(( $1 / 2 ))); do X=$(( X + 40 )); fix; sleep 2; done; }   # seconds, at about 20 m/s
stroll() { local i; for i in $(seq 1 "$1"); do X=$(( X + 3 )); fix; sleep 1; done; }              # metres / 3, below driving speed
park() { local i; for i in $(seq 1 $(( $1 / 5 ))); do fix; sleep 5; done; }
# ── only the swipes: what Android holds about the notice before and after each, and whether it was put back
record() { # title: flags, channel, importance and times of the notice with this title, one line; "not posted" if none
  adb shell dumpsys notification --noredact 2>/dev/null | tr -d '\r' | python3 -c '
import re, sys
title, on, cur, out = sys.argv[1], False, [], []
def done():
    t = "\n".join(cur)
    if cur and re.search(r"android\.title=\w+ \(" + re.escape(title), t):
        f = lambda p: (re.search(p, t) or [None, "?"])[1]
        out.append("id %s, channel %s, importance %s, flags %s, made %s, updated %s, when %s" % (f(r" id=(\S+)"), f(r"channel=(\S+)"), f(r" importance=(\S+)"), f(r"flags=(\S+)"), f(r"mCreationTimeMs=(\d+)"), f(r"mUpdateTimeMs=(\d+)"), f(r"\bwhen=(\S+)")))
for l in sys.stdin:
    if l.startswith("  Notification List:"): on = True; continue
    if on and re.match(r"  \S", l): on = False
    if not on: continue
    if "NotificationRecord(" in l: done(); cur = []
    cur.append(l.rstrip())
done()
print(" ;; ".join(out) or "not posted")' "$1"; }
card() { # title: left top right bottom of its card in the shade
  dump; python3 -c '
import re, sys, xml.etree.ElementTree as ET
r = ET.parse(sys.argv[1]).getroot(); up = {c: p for p in r.iter() for c in p}
for n in r.iter("node"):
    if (n.get("text") or "").startswith(sys.argv[2]):
        while n is not None and "expandableNotificationRow" not in (n.get("resource-id") or ""): n = up.get(n)
        if n is not None: print(*re.findall(r"\d+", n.get("bounds"))); sys.exit(0)
sys.exit(1)' "$OUT/ui.xml" "$1"; }
swipe_card() { # title, from (share of the width), to, ms; prints what happened
  local title="$1" b x1 x2 y w=1080
  adb shell cmd statusbar expand-notifications; sleep 3
  note "before: $(record "$title")"; dump1
  grep -q "isn.t responding" "$OUT/ui.xml" && note "WARNING a box from Android lies over the shade and takes the touches: this try says nothing"
  if ! b=$(card "$title"); then shot "swipe-$SW-missing"; words "the shade, without '$title'"; adb shell cmd statusbar collapse; return; fi
  set -- "$1" "$2" "$3" "$4" $b; y=$(( ($6 + $8) / 2 )); x1=$(( w * $2 / 100 )); x2=$(( w * $3 / 100 ))
  shot "swipe-$SW-before"; adb logcat -b events -c
  note "swipe from $x1,$y to $x2,$y in $4 ms (card $5,$6 to $7,$8)"; adb shell input swipe "$x1" "$y" "$x2" "$y" "$4"; sleep 1
  shot "swipe-$SW-after"; note "1 s after: $(record "$title")"; sleep 12; note "13 s after: $(record "$title")"
  adb logcat -b events -d -v time | tr -d '\r' | grep -E 'notification_(cancel|canceled|enqueue)' | cut -c1-330 | head -12 | while read -r l; do note "event: $l"; done
  adb shell cmd statusbar collapse; sleep 2; }
# what the shade itself tells Android once a swipe has taken a notice away (IStatusBarService.onNotificationClear,
# number 22 in Android 14): the same thing to the app, whatever the pretend finger did. swipes() proves it on an ordinary notice
told_gone() { # title
  local k; k=$(adb shell dumpsys notification --noredact | tr -d '\r' | python3 -c '
import re, sys
on, key = False, ""
for l in sys.stdin:
    if l.startswith("  Notification List:"): on = True; continue
    if on and re.match(r"  \S", l): on = False
    if on and "NotificationRecord(" in l: key = (re.search(r" key=(\S+?):? ", l) or [0, ""])[1]
    if on and re.search(r"android\.title=\w+ \(" + re.escape(sys.argv[1]), l): print(key); break' "$1")
  [ -n "$k" ] || { note "no key found for '$1'"; return 1; }
  adb logcat -b events -c
  note "told Android it was dismissed ($k): $(adb shell "service call statusbar 22 s16 '$(echo "$k" | cut -d'|' -f2)' i32 0 s16 '$k' i32 3 i32 1 i32 1 s16 '$k' i32 0 i32 1 i32 1 s16 LOCATION_MAIN_AREA" 2>&1 | tr -d '\r' | head -1)"
  sleep 3; adb logcat -b events -d -v time | tr -d '\r' | grep -E 'notification_(cancel|canceled|enqueue)' | cut -c1-330 | head -6 | while read -r l; do note "event: $l"; done; }
gone() { [ "$(record "$1")" = "not posted" ]; }
dismiss() { # title: swipes to the left, clear of the edges (a swipe from an edge can mean "back"), then by telling Android
  local s; [ "$(record "$1")" = "not posted" ] && { note "'$1' wasn't up, so nothing was tried"; return 1; }
  for s in "88 6 250" "80 4 150" "88 6 400"; do SW=$((SW + 1)); swipe_card "$1" $s; gone "$1" && { note "'$1' went by a swipe"; return 0; }; done
  told_gone "$1"; gone "$1" && { note "'$1' went once Android was told"; return 0; }
  note "'$1' didn't go"; return 1; }
swipe_away() { dismiss "Ready for your next"; }
SW=0
swipes() {
  local n OURS="Ready for your next" ok=0
  for n in 1 2; do
    note "== try $n =="
    note "post: $(adb shell "su shell cmd notification post -t Control control 'an ordinary notice'" 2>&1 | tr -d '\r' | tail -1)"; sleep 2   # as root it isn't posted at all
    dismiss Control
    [ $n = 1 ] && { note "post: $(adb shell "su shell cmd notification post -t Control control 'an ordinary notice'" 2>&1 | tr -d '\r' | tail -1)"; sleep 2; told_gone Control; gone Control && note "telling Android works on an ordinary notice" || note "telling Android does NOT work here"; }
    up "$QUIET" || { link auto-recording; tap "Record my drives automatically"; sleep 6; tap "Record my drives automatically"; park 10; home; park 30; }
    dismiss "$OURS" || { note "RESULT $n: it couldn't be dismissed"; continue; }
    park 20; adb shell am start -W -n $APPID/.MainActivity > /dev/null; park 20; home; park 20
    if up "$QUIET"; then note "RESULT $n: went, and came back: $(record "$OURS")"; else note "RESULT $n: went, and stayed away"; ok=$((ok + 1)); fi
    in_front && note "still watching in front" || { note "NOT watching in front"; ok=0; }
  done
  [ $ok = 2 ]; }

round() { # name; the notice is not showing at the start, and must stay that way until the drive
  local n="$1" t i seen=0
  for i in 1 2; do
    adb shell am start -W -n $APPID/.MainActivity > /dev/null; park 20; home; park 10
    check "$n: app opened and closed ($i), the notice stays away" not up "$QUIET"
  done
  check "$n: still watching in front" in_front
  t=$(since); stroll 160
  for i in $(seq 1 14); do park 30; up "$QUIET" && seen=1; done
  check "$n: moving off a little was checked" logged "$t" checking
  check "$n: and found not to be a drive" logged "$t" not-drive
  check "$n: no notice during or after that check" [ $seen = 0 ]
  check "$n: still watching in front after it" in_front
  # picked up and put down while standing still: closer looks, but nothing starts
  if [ "$n" = swiped ]; then t=$(since); moving; park 60; moving; park 120
    check "$n: moved about while standing still, no drive starts" not logged "$t" drive
    check "$n: and no trip is made" [ "$(db trips "$t")" = 0 ]
    check "$n: still watching in front after that" in_front; fi
  t=$(since)
  [ "$n" = swiped ] && { drive 10; moving; drive 110; } || drive 120
  check "$n: a drive shows 'Recording your drive'" up '^Recording your drive'
  check "$n: it started by itself" logged "$t" drive
  shot "$n-recording"
  park 360
  check "$n: nothing left saying Recording" not up Recording
  check "$n: the drive was saved, once" saved "$t"
  # told of the movement after 10 s, its beginning is kept; never told (no sensor), it looks once a minute: 68 to 70 s late, never more
  local b; b=$(began "$t"); note "began ${b:-?} s after setting off"
  if [ "$n" = swiped ]; then check "$n: the beginning was kept" [ "${b:-99}" -le 30 ]; else check "$n: with no sensor, noticed at the next look" [ "${b:-999}" -le 80 ]; fi
  check "$n: watching in front again" in_front
}

adb install -r -g "$APK" > /dev/null
adb root > /dev/null 2>&1; sleep 4; adb wait-for-device
adb shell cmd location set-location-enabled true
adb shell settings put secure immersive_mode_confirmations confirmed
# as in tools/live-test/run.sh: the emulator's own launcher stalls and says so over everything, taking every touch
adb shell settings put global hide_error_dialogs 1; adb shell am force-stop com.google.android.apps.nexuslauncher
# movements on, as on a person's phone: a swiped notice leaves by one
adb shell settings put global animator_duration_scale 1
# not on the lock screen, where Android judges swipes more strictly
adb shell locksettings set-disabled true > /dev/null; adb shell wm dismiss-keyguard
for p in ACCESS_FINE_LOCATION ACCESS_BACKGROUND_LOCATION POST_NOTIFICATIONS ACTIVITY_RECOGNITION; do adb shell pm grant $APPID android.permission.$p; done
fix; adb shell am start -W -n $APPID/.MainActivity > /dev/null; sleep 20
if tap "#welcome-go"; then sleep 2; tap "#welcome-name" && adb shell input text "Test"; adb shell input keyevent KEYCODE_BACK; sleep 1
  for i in 1 2 3 4 5 6; do where "#welcome-skip" > /dev/null && break; tap "#welcome-next"; sleep 3; done; tap "#welcome-skip"; sleep 6; fi
words "after setup"
link auto-recording
tap "Record my drives automatically" || { note "the switch wasn't found, trying once more"; link auto-recording 15; tap "Record my drives automatically" || note "the switch wasn't found"; }
park 10; words "after turning it on"; shot 0-turned-on
for i in 1 2; do dump; grep -qE 'text="(OK|Allow|Continue|Turn on|While using the app)"' "$OUT/ui.xml" && tap "^(OK|Allow|Continue|Turn on|While using the app)$" && sleep 3; done
home; park 30
check "the notice shows while waiting" up "$QUIET"
check "watching in front" in_front
if [ "${SWIPES_ONLY:-}" = 1 ]; then swipes; r=$?; [ $r = 0 ] || echo "::error::the notice was not seen to stay away"; exit $r; fi
SW=0; swipe_away
check "swiped: the notice is gone" not up "$QUIET"
check "swiped: still watching in front" in_front
round swiped
check "after a trip, the notice may show again" up "$QUIET"

asleep

walk_by_itself

link auto-recording
for i in 1 2 3 4 5 6 7 8; do where "^Turn that notice off" > /dev/null && break; adb shell input swipe 540 1700 540 800 300; sleep 1; done
tap "^Turn that notice off"; sleep 4; shot 2-android-settings; words "Android's settings"
# the switch, not the page's title, which has the notice's name too
for i in 1 2 3; do case "$(importance)" in 0|NONE|IMPORTANCE_NONE) break;; esac; tap "^Show notifications" || tap "#switch_widget" || note "Android's switch wasn't found"; sleep 3; done; shot 2-android-settings-off; words "Android's settings, after"
check "turned off with the app's own button" turned_off
home; park 20
check "turned off: the notice is gone" not up "$QUIET"
round off
check "turned off: it hasn't come back after a trip" not up "$QUIET"

adb logcat -d | grep -iE "LocationTask|not allowed|AndroidRuntime|ReactNativeJS" | tail -200 > "$OUT/notice-logcat.txt"
check "the app didn't crash" not grep -q "FATAL EXCEPTION" "$OUT/notice-logcat.txt"
note "$FAILS failed"
[ $FAILS = 0 ] || { echo "::error::notice check: $FAILS failed (see notice-report.txt)"; exit 1; }
