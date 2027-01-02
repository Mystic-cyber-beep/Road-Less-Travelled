#!/usr/bin/env bash
# First run: 2 January 2027. Nothing here had been compiled before it.
# Our map in the Simulator's CarPlay window ("[car]" in live-test.yml, docs/CAR_SCREEN.md). The car opens the app first, with the phone's own
# page never looked at, which is the way it happens on a real drive.   car.sh <App.app> <out> <simulator id>
# Says at the end, in out/car.txt, which of these it was: the map is there; the map isn't there; or the Mac couldn't show a car screen at all
# (then nothing is known about the app). Needs an Xcode with an iOS 26 Simulator: Apple took CarPlay out of the one for iOS 27.
set -u
APP="$1"; OUT="$(mkdir -p "$2" && cd "$2" && pwd)"; SIM="$3"; ID=app.roadlesstravelled; HERE="$(cd "$(dirname "$0")" && pwd)"
BAD=0; LOG=; ALL=; : > "$OUT/car.txt"
say() { echo "$*" | tee -a "$OUT/car.txt"; }
end() { say "RESULT: $*"; [ -z "${GITHUB_STEP_SUMMARY:-}" ] || { echo '```'; cat "$OUT/car.txt"; echo '```'; } >> "$GITHUB_STEP_SUMMARY"
  [ -z "$LOG" ] || kill $LOG $ALL 2> /dev/null; find ~/Library/Logs/DiagnosticReports -name "RoadLess*" -mmin -60 -exec cp {} "$OUT/" \; 2> /dev/null; exit $BAD; }
# waits until the car's screen has said so (plugins/car/RLTCarScene.swift), at most this many seconds
said() { local i; for i in $(seq 1 "$2"); do grep -qF "$1" "$OUT/car-log.txt" && return 0; sleep 1; done; return 1; }
script() { timeout 60 osascript -e 'tell application "System Events" to tell process "Simulator"' -e "$1" -e 'end tell' 2>&1; }

# 1. has the app what a car asks for
plutil -p "$APP/Info.plist" > "$OUT/info.txt"
if grep -q CPTemplateApplicationScene "$OUT/info.txt"; then say "the app has a car scene"; else BAD=1; end "made without the switch: NO car scene in the app"; fi
segedit "$APP/RoadLessTravelled" -extract __TEXT __entitlements "$OUT/entitlements.txt" 2> /dev/null; codesign -d --entitlements - "$APP" >> "$OUT/entitlements.txt" 2>&1
grep -q carplay-maps "$OUT/entitlements.txt" && say "and the entitlement" || say "NO entitlement in it: the car may not list it"

# 2. the practice phone, and a made-up drive along a public road
xcrun simctl install "$SIM" "$APP"
for p in location-always location motion; do xcrun simctl privacy "$SIM" grant $p $ID || true; done
xcrun simctl location "$SIM" start --speed=14 --interval=1 55.94602,-3.18870 55.94250,-3.18300 55.93690,-3.17640 55.93080,-3.17130 55.90430,-3.14520 || say "no made-up drive"
xcrun simctl spawn "$SIM" log stream --style compact --predicate 'eventMessage CONTAINS "[rlt-car]"' > "$OUT/car-log.txt" 2> /dev/null & LOG=$!
xcrun simctl spawn "$SIM" log stream --style compact --predicate 'process == "RoadLessTravelled" OR eventMessage CONTAINS "app.roadlesstravelled"' > "$OUT/car-log-all.txt" 2> /dev/null & ALL=$!

# 3. the CarPlay window: only a menu opens it
W="$(dirname "$OUT")/car-window"
swiftc -O "$HERE/car-window.swift" -o "$W" || { BAD=1; end "the Mac's own helper didn't compile: nothing is known about the app"; }
open -a "$(xcode-select -p)/Applications/Simulator.app" --args -CurrentDeviceUDID "$SIM"; sleep 20
script 'set frontmost to true' > /dev/null
xcrun simctl io "$SIM" enumerate > "$OUT/displays-before.txt" 2>&1
MENU='menu 1 of menu item "External Displays" of menu 1 of menu bar item "I/O" of menu bar 1'
say "menu: $(script "click menu item \"CarPlay\" of $MENU" | tr '\n' ' ')"
# by its name; or else the one that is wider than it is tall
car() { "$W" list | awk 'tolower($0) ~ /carplay/ {a = a ? a : $0} $4 > $5 {b = b ? b : $0} END {print a ? a : b}'; }
for i in $(seq 1 30); do [ -n "$(car)" ] && break; sleep 2; done
xcrun simctl io "$SIM" enumerate > "$OUT/displays.txt" 2>&1; "$W" list > "$OUT/windows.txt" 2>&1; screencapture -x "$OUT/mac-screen.png"
if [ -z "$(car)" ]; then
  script "name of every menu item of $MENU" > "$OUT/menu.txt"; script 'name of every menu bar item of menu bar 1' >> "$OUT/menu.txt"
  BAD=1; end "NO CAR SCREEN: the Mac showed no CarPlay window (menu.txt, mac-screen.png). Nothing is known about the app"
fi
script 'perform action "AXRaise" of (first window whose name contains "CarPlay")' > /dev/null; script 'set position of (first window whose name contains "CarPlay") to {20, 40}' > /dev/null; sleep 20
say "car window: $(car)"

# the Mac's window of the car's screen, and the screen by itself when the Simulator can give it
shot() { local w; w=$(car); screencapture -x -o -l "${w%% *}" "$OUT/$1-window.png"; xcrun simctl io "$SIM" screenshot --display=external "$OUT/$1.png" >> "$OUT/shot.txt" 2>&1 || true; }
at() { car | awk -v x="$1" -v y="$2" '{print $2 + $4 * x, $3 + $5 * y}'; }
shot 01-car-home

# 4. opens it from the car's home page, as a driver would: its picture is just over its name
P=
for page in 1 2 3 4; do
  shot home-$page
  if P=$("$W" find "$OUT/home-$page-window.png" Road 2>> "$OUT/read.txt"); then
    say "found on page $page of the car's home"; "$W" press $(at "${P% *}" "$(echo "${P#* }" | awk '{print $1 - 0.1}')"); break
  fi
  "$W" swipe $(at 0.85 0.5) $(at 0.3 0.5); sleep 4
done
if ! said 'connected' 60; then
  shot 02-not-opened; BAD=1
  [ -n "$P" ] && end "NOT OPENED: the app is on the car's home, and pressing it did nothing (02-not-opened-window.png)"
  end "NOT LISTED: a car screen came, without our app on it (home-*-window.png). The entitlement is the first thing to look at"
fi
say "$(grep -oE '\[rlt-car\] connected.*' "$OUT/car-log.txt" | head -1)"
if said 'buttons shown' 20; then say "Apple's buttons are on it"; else BAD=1; say "the buttons NEVER came"; fi
if said 'map drawn' 120; then say "$(grep -oE '\[rlt-car\] (style|map).*' "$OUT/car-log.txt" | tr '\n' ' ')"; else BAD=1; say "the map was NEVER drawn in 120 s"; fi
sleep 5; shot 02-car-map

# 5. it goes on following the car, with the phone locked too; the phone's own page still opens; and night
moved() { local d; d=$("$W" differ "$OUT/$1-window.png" "$OUT/$2-window.png"); say "$3: ${d:-0} in 100 of the picture changed"; [ "${d:-0}" -ge 3 ] || { BAD=1; say "  so the map did NOT move"; }; }
sleep 12; shot 03-further-on; moved 02-car-map 03-further-on "driving"
say "lock: $(script 'click menu item "Lock" of menu 1 of menu bar item "Device" of menu bar 1' | tr '\n' ' ')"; sleep 6; shot 04-locked; sleep 12; shot 05-locked-further-on
xcrun simctl io "$SIM" screenshot "$OUT/04-phone-locked.png" > /dev/null 2>&1
moved 04-locked 05-locked-further-on "driving, phone locked"
P1=$(pgrep -f "RoadLessTravelled.app/RoadLessTravelled" | head -1)
xcrun simctl launch "$SIM" $ID > /dev/null; sleep 25; xcrun simctl io "$SIM" screenshot "$OUT/06-phone-opened-after.png" > /dev/null 2>&1; shot 06-car-beside-it
P2=$(pgrep -f "RoadLessTravelled.app/RoadLessTravelled" | head -1)
if [ -n "$P1" ] && [ "$P1" = "$P2" ]; then say "the phone's page was opened beside it, in the same app (06-phone-opened-after.png)"; else BAD=1; say "the app was CLOSED or started again on the way ('$P1', then '$P2')"; fi
xcrun simctl ui "$SIM" appearance dark; sleep 12; shot 07-phone-dark
say "the phone made dark: $(grep -cE '\[rlt-car\] night$' "$OUT/car-log.txt") change(s) to night in the car, which can have a setting of its own (not counted)"
if grep -qE '\[rlt-car\] (.*NOT |not allowed|disconnected)' "$OUT/car-log.txt"; then BAD=1; say "the car's screen also said: $(grep -oE '\[rlt-car\] (.*NOT |not allowed|disconnected).*' "$OUT/car-log.txt" | sort -u | tr '\n' ' ')"; fi
if [ $BAD = 0 ]; then end "OUR MAP IS ON THE CAR'S SCREEN. Now look at 02-car-map and 03-further-on"; else end "a car screen came and something above is wrong"; fi
