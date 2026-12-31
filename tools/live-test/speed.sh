#!/usr/bin/env bash
# Compare memory-tidied.txt and parts-late.txt with the early ones before changing the 900 MB limit in speed-limits.json. Trust memory-tidied only when speed.json says really_tidied.
# How quick the app is on the simulated Android phone, after the walkthrough has filled it: opening, tabs, the Feed,
# memory after ten minutes of use.   speed.sh <out>
# A pretend phone's numbers say nothing about a real Samsung: they only show when a change made the app slower.
set -u
OUT="$1"; ID=app.roadlesstravelled; HERE="$(cd "$(dirname "$0")" && pwd)"; S="$OUT/speed"; mkdir -p "$S"
for p in dev.mobile.maestro dev.mobile.maestro.test; do adb shell am force-stop $p; done
curl -s "http://127.0.0.1:8788/me" > /dev/null # standing still
adb logcat -v epoch -T 1 ReactNativeJS:I ActivityTaskManager:I AndroidRuntime:E '*:S' > "$S/log.txt" 2>/dev/null & L=$!
mark() { echo "$(adb shell date +%s.%N | tr -d '\r') $*" >> "$S/marks.txt"; }
: > "$S/marks.txt"
frames() { adb shell dumpsys gfxinfo $ID > "$S/frames-$1.txt"; }
memory() { mark "memory $1"; adb shell dumpsys meminfo $ID > "$S/memory-$1.txt"; }
# which part of the app owns its memory: the names the phone gives each piece (scudo: pictures and native code, dalvik: Java, hermes: JavaScript)
parts() { adb shell "su 0 cat /proc/$PID/smaps" 2>/dev/null | tr -d '\r' > "$S/smaps.tmp"; python3 "$HERE/speed.py" --parts "$S/smaps.tmp" > "$S/parts-$1.txt"; rm -f "$S/smaps.tmp"; }
find_tab() { for i in 1 2 3 4 5 6; do adb shell uiautomator dump /sdcard/speed.xml > /dev/null 2>&1; adb pull /sdcard/speed.xml "$S/screen.xml" > /dev/null 2>&1; python3 "$HERE/../widget-host/ui.py" "$S/screen.xml" "#tab-$1" && return; sleep 3; done; return 1; }

for n in 1 2 3 4; do # the first one warms the phone up and isn't counted
  adb shell am force-stop $ID; sleep 4; mark "open $n"
  adb shell am start -W -n $ID/.MainActivity > "$S/start-$n.txt"; sleep 25
done
mark opened
SIZE=$(adb shell wm size | tail -1 | grep -oE '[0-9]+x[0-9]+'); W=${SIZE%x*}; H=${SIZE#*x}
TABS="journeys feed discover pins profile home"; declare -A AT; MISSING=
for t in $TABS; do AT[$t]=$(find_tab "$t") || MISSING="$MISSING $t"; done
[ -z "$MISSING" ] || { kill $L; echo "FAIL 21-speed (couldn't find the tabs:$MISSING)"; exit 1; }
press() { adb shell input tap ${AT[$1]}; }
up() { adb shell input swipe $((W / 2)) $((H * 72 / 100)) $((W / 2)) $((H * 28 / 100)) 350; }
down() { adb shell input swipe $((W / 2)) $((H * 30 / 100)) $((W / 2)) $((H * 72 / 100)) 350; }

PID=$(adb shell pidof $ID | tr -d '\r'); T0=$(date +%s)
adb shell dumpsys gfxinfo $ID reset > /dev/null
adb shell dumpsys meminfo $ID > "$S/memory-tab-0-before.txt"; sleep 2; N=0
# after each tab's first opening, once it has settled: what that tab costs. The two seconds after it are so the reading isn't part of the next opening. Never judged
for round in first again; do for t in $TABS; do mark "tab $round $t"; press $t; sleep 6; [ $round = again ] || { N=$((N + 1)); adb shell dumpsys meminfo $ID > "$S/memory-tab-$N-$t.txt"; sleep 2; }; done; done
frames tabs
press feed; sleep 8; adb shell dumpsys gfxinfo $ID reset > /dev/null; mark "scroll"
for i in $(seq 1 14); do up; sleep 1; done; for i in $(seq 1 6); do down; sleep 1; done
mark "scrolled"; frames feed; adb exec-out screencap -p > "$S/feed.png"
memory early; parts early; ROUND=0
while [ $(( $(date +%s) - T0 )) -lt 600 ]; do
  for t in $TABS; do press $t; sleep 3; [ $t = home ] || { up; sleep 1; up; sleep 1; down; sleep 1; }; done
  ROUND=$((ROUND + 1)); adb shell dumpsys meminfo $ID > "$S/memory-round-$ROUND.txt"
done
sleep 5; memory late; parts late; mark end
# what only looked used: the app is told the phone is short of memory (JavaScript and pictures let go), then Android clears up. Never judged
adb shell am send-trim-memory $ID RUNNING_CRITICAL > "$S/tidy.txt" 2>&1; sleep 6
adb shell "su 0 kill -10 $PID" >> "$S/tidy.txt" 2>&1; sleep 8; adb shell dumpsys meminfo $ID > "$S/memory-tidied.txt"; parts tidied
adb logcat -d -t 4000 -v brief 2>/dev/null | grep -E "\( *$PID\)" | grep -iE "SIGUSR1|GC freed|trim" | tail -20 >> "$S/tidy.txt" # nothing about a GC here: it wasn't cleared up, and the reading says nothing
[ "$(adb shell pidof $ID | tr -d '\r')" = "$PID" ] && echo same > "$S/process.txt" || echo restarted > "$S/process.txt"
adb exec-out screencap -p > "$S/end.png"
kill $L
python3 "$HERE/speed.py" "$S" "$HERE/speed-limits.json"
