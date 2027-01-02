#!/usr/bin/env bash
# 2 Jan: run 148 ended the app while the car showed it, so its day, lost and cut pictures say nothing. This is the fair one
# Run 148: the app was ended while the car showed it. CarPlay started it again by itself, behind, and never put the map up: see part 7.
# Run 143: it followed the gold road, but one failed first request left the land and streets out. It asks again now.
# Run 136: in front on iOS 26.2, but the map was the sea at 0,0. It asks for a position now.
# First run: 2 January 2027, run 128: our app was on the car, and the part of CarPlay that draws the buttons crashed as the map came up.
# Our map in the Simulator's CarPlay window ("[car]" in live-test.yml, docs/CAR_SCREEN.md). The car opens the app first, with the phone's own
# page never looked at, which is the way it happens on a real drive.   car.sh <App.app> <out> <simulator id>
# TRIES="bare": only whether the car keeps it in front. car-versions.sh runs this on one iOS after another.
# What it says is in front is what it has READ off a picture of the car's screen: our own credit line. No picture is never a good answer (run
# 136 called iOS 26.5 good because the last picture was missing).
# Says at the end, in out/car.txt, which of these it was: the map is there; the map isn't there; or the Mac couldn't show a car screen at all
# (then nothing is known about the app). Needs an Xcode with an iOS 26 Simulator: Apple took CarPlay out of the one for iOS 27.
set -u
APP="$1"; OUT="$(mkdir -p "$2" && cd "$2" && pwd)"; SIM="$3"; ID=app.roadlesstravelled; HERE="$(cd "$(dirname "$0")" && pwd)"
TRIES="${TRIES:-all again buttons bare}"; touch "$OUT/started"; xcrun simctl list devices | grep -B 99 "$SIM" | grep "^-- " | tail -1 > "$OUT/ios.txt"
BAD=0; LOG=; ALL=; : > "$OUT/car.txt"
say() { echo "$*" | tee -a "$OUT/car.txt"; }
end() { { why; grep -hoE "Terminating app due to.*" "$OUT/car-log-all.txt" 2> /dev/null | sort -u | sed "s/^/   in its own words: /"; } | tee -a "$OUT/car.txt"; say "RESULT: $*"; [ -z "${GITHUB_STEP_SUMMARY:-}" ] || { echo '```'; cat "$OUT/car.txt"; echo '```'; } >> "$GITHUB_STEP_SUMMARY"
  [ -z "$LOG" ] || kill $LOG $ALL 2> /dev/null; find ~/Library/Logs/DiagnosticReports \( -name "RoadLess*" -o -name "CarPlay*" \) -newer "$OUT/started" -exec cp {} "$OUT/" \; 2> /dev/null; exit $BAD; }
# waits until the car's screen has said so (plugins/car/RLTCarScene.swift) since this try began, at most this many seconds
FROM=1
since() { tail -n +"$FROM" "$OUT/car-log.txt"; }
said() { local i; for i in $(seq 1 "$2"); do since | grep -F "$1" > /dev/null && return 0; sleep 1; done; return 1; }
# Apple's own part that draws the buttons, and the app: what each crash report says, short
why() { find ~/Library/Logs/DiagnosticReports \( -name "RoadLess*.ips" -o -name "CarPlay*.ips" \) -newer "$OUT/started" 2> /dev/null | sort | while read -r f; do python3 - "$f" <<'PY'
import json, os, sys
try:
    d = json.loads(open(sys.argv[1]).read().split('\n', 1)[1]); im = d.get('usedImages', [])
    print('CRASHED:', d.get('procName'), d.get('captureTime', '')[:19], (d.get('exception') or {}).get('signal', ''), (d.get('termination') or {}).get('indicator', ''))
    for k, v in (d.get('asi') or {}).items(): print('   ', k, '|', ' '.join(v)[:600])
    last = d.get('lastExceptionBacktrace') or next((t['frames'] for t in d.get('threads', []) if t.get('triggered')), [])
    for f in last[:14]: print('     ', im[f['imageIndex']].get('name', '?') if f.get('imageIndex', -1) < len(im) else '?', f.get('symbol', hex(f.get('imageOffset', 0))))
except Exception as e: print('a crash report that could not be read:', os.path.basename(sys.argv[1]), e)
PY
done; }
script() { timeout 60 osascript -e 'tell application "System Events" to tell process "Simulator"' -e "$1" -e 'end tell' 2>&1; }

# 1. has the app what a car asks for
plutil -p "$APP/Info.plist" > "$OUT/info.txt"
if grep -q CPTemplateApplicationScene "$OUT/info.txt"; then say "the app has a car scene"; else BAD=1; end "made without the switch: NO car scene in the app"; fi
segedit "$APP/RoadLessTravelled" -extract __TEXT __entitlements "$OUT/entitlements.txt" 2> /dev/null; codesign -d --entitlements - "$APP" >> "$OUT/entitlements.txt" 2>&1
grep -q carplay-maps "$OUT/entitlements.txt" && say "and the entitlement" || say "NO entitlement in it: the car may not list it"

# 2. the practice phone, and a made-up drive along a public road
xcrun simctl install "$SIM" "$APP"
for p in location-always location motion; do xcrun simctl privacy "$SIM" grant $p $ID || true; done
# along the streets themselves when they can be asked for (two public places in Edinburgh, nobody's), or else straight across
python3 - "$OUT/way.txt" "$OUT/roads.json" <<'PY'
import json, sys, urllib.request
ends = [(-3.18870, 55.94602), (-3.14520, 55.90430)]; way = [ends[0], (-3.18300, 55.94250), (-3.17640, 55.93690), (-3.17130, 55.93080), ends[1]]
try:
    url = 'https://router.project-osrm.org/route/v1/driving/' + ';'.join('%f,%f' % p for p in ends) + '?overview=full&geometries=geojson'
    way = json.load(urllib.request.urlopen(url, timeout=30))['routes'][0]['geometry']['coordinates']; print('the made-up drive goes along %d points of real streets' % len(way))
except Exception as e: print('the made-up drive goes STRAIGHT ACROSS, not along streets:', e)
open(sys.argv[1], 'w').write('\n'.join('%f,%f' % (y, x) for x, y in way) + '\n')
# and the same way as roads of their own, as the phone's app would have written them down: src/services/carRoads.ts
json.dump({'type': 'FeatureCollection', 'features': [{'type': 'Feature', 'properties': {'color': '#3BCEAC', 'slot': 0, 'user': 'practice', 'hot': 2}, 'geometry': {'type': 'LineString', 'coordinates': way}}]}, open(sys.argv[2], 'w'))
PY
drive() { xcrun simctl location "$SIM" start --speed=14 --interval=1 $(cat "$OUT/way.txt") || say "no made-up drive"; }
drive
xcrun simctl spawn "$SIM" log stream --style compact --predicate 'eventMessage CONTAINS "[rlt-car]"' > "$OUT/car-log.txt" 2> /dev/null & LOG=$!
xcrun simctl spawn "$SIM" log stream --style compact --predicate 'process == "RoadLessTravelled" OR process == "CarPlayTemplateUIHost" OR process == "ReportCrash" OR eventMessage CONTAINS "app.roadlesstravelled"' > "$OUT/car-log-all.txt" 2> /dev/null & ALL=$!

# 3. the CarPlay window: only a menu opens it
W="${RUNNER_TEMP:-$(dirname "$OUT")}/car-window"
[ -x "$W" ] || swiftc -O "$HERE/car-window.swift" -o "$W" || { BAD=1; end "the Mac's own helper didn't compile: nothing is known about the app"; }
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
# in front of everything, and where a press lands on it: in run 131 only the first press ever reached the car
front() { script 'set frontmost to true' > /dev/null; script 'perform action "AXRaise" of (first window whose name contains "CarPlay")' > /dev/null
  script 'set position of (first window whose name contains "CarPlay") to {20, 40}' > /dev/null; sleep 1; }
front; sleep 20
say "car window: $(car)"

# the Mac's window of the car's screen, and the screen by itself when the Simulator can give it
shot() { local w; w=$(car); screencapture -x -o -l "${w%% *}" "$OUT/$1-window.png"; xcrun simctl io "$SIM" screenshot --display=external "$OUT/$1.png" >> "$OUT/shot.txt" 2>&1 || true; }
at() { car | awk -v x="$1" -v y="$2" '{print $2 + $4 * x, $3 + $5 * y}'; }
shot 01-car-home

# 4. opens it from the car's home page, as a driver would: its picture is just over its name
taps() { grep -c "Icon tapped.*app.roadlesstravelled" "$OUT/car-log-all.txt"; }
press_app() { local page p n i
  front
  for page in 1 2 3 4; do
    shot "$1-home-$page"
    if p=$("$W" find "$OUT/$1-home-$page-window.png" Road 2>> "$OUT/read.txt"); then
      n=$(taps)
      for i in 1 2 3; do
        "$W" press $(at "${p% *}" "$(echo "${p#* }" | awk '{print $1 - 0.1}')"); sleep 3; screencapture -x "$OUT/$1-mac-$i.png"
        [ "$(taps)" = "$n" ] || { say "   the car felt press $i"; return 0; }; front
      done
      say "   the car felt NONE of three presses ($1-mac-3.png): nothing is known from this try"; return 2
    fi
    "$W" swipe $(at 0.85 0.5) $(at 0.3 0.5); sleep 4
  done; return 1; }
# the car's screen by itself, or else the Mac's window of it; nothing when neither was to be had
pic() { local f; for f in "$OUT/$1.png" "$OUT/$1-window.png"; do [ -s "$f" ] && { echo "$f"; return; }; done; }
# what the screen SHOWS, not what the log says: the car's home has these names on it, and our map never does
home() { "$W" find "$(pic "$1")" "Now Playing" > /dev/null 2>&1 || "$W" find "$(pic "$1")" Messages > /dev/null 2>&1; }
# ours only when our own credit line can be read on it, and the car's home can't. Anything else is not ours: no picture at all too
ours() { local p; p=$(pic "$1"); [ -n "$p" ] && "$W" find "$p" "$OURS" > /dev/null 2> "$OUT/read-$1.txt" && ! home "$1"; }
OURS="OpenStreetMap|OpenMapTiles|OpenFreeMap"
# a map with something on it: run 136 had our credit over one flat blue
looks() { local f; f=$("$W" flat "$(pic "$1")" 2> /dev/null); say "$1: one colour is ${f:-?} in 100 of the middle of the map"; [ "${f:-100}" -lt 90 ] || { BAD=1; say "  so it is EMPTY"; }; }
gold() { local g; g=$("$W" gold "$(pic "$1")" 2> /dev/null); say "$1: gold roads are ${g:-?} in 1000 of the picture"; [ "${g:-0}" -ge 3 ] || { BAD=1; say "  so their own roads are NOT gold on it"; }; }
# Run 128: the press was good and the app came up, but Apple's own part that draws the buttons (CarPlayTemplateUIHost) crashed a tenth of a
# second later, and the car went back to its home page. So: all of it; the same again with the app already running; then fewer of Apple's parts
DATA=$(xcrun simctl get_app_container "$SIM" $ID data); SEEN=
choose() { mkdir -p "$DATA/Library" "$DATA/Documents"; echo "$1" > "$DATA/Library/rlt-car-try"; cp "$OUT/roads.json" "$DATA/Documents/car-roads.json"; }
for try in $TRIES; do
  if [ $try != again ]; then xcrun simctl terminate "$SIM" $ID 2> /dev/null; sleep 4; choose $try; fi
  # with the app still running, the car may only bring back the screen it had: what that said before counts too
  [ $try = again ] || FROM=$(($(wc -l < "$OUT/car-log.txt") + 1)); say "-- try: $try"; drive
  press_app "try-$try"; R=$?
  [ $R != 2 ] || continue
  [ $R = 0 ] || { shot 02-not-listed; BAD=1; end "NOT LISTED: our app isn't on the car's home (try-$try-home-*-window.png). The entitlement is the first thing to look at"; }
  for s in 03 06 09 12 15 18 21; do sleep 2; shot "try-$try-${s}s"; done
  since | grep -oE '\[rlt-car\] .*' | sed 's/^/   /' | tee -a "$OUT/car.txt"
  # (what it said last: for "again" that may be a connection of an earlier try)
  if since | grep -oE '\[rlt-car\] (connected|disconnected)' | tail -1 | grep -F "] disconnected" > /dev/null; then say "   the car put our app away again"; continue; fi
  if said 'in front' 1 && ours "try-$try-21s"; then SEEN=$try; break; fi
  if home "try-$try-21s"; then say "   after 21 s the car shows its home page again"; else say "   after 21 s our map can NOT be read on the car's screen (try-$try-21s)"; fi
done
[ -n "$SEEN" ] || { BAD=1; end "NEVER IN FRONT: our map was not on the car's screen after any try. The lines above say which presses it felt, and what crashed"; }
say "in front, with: $SEEN"
[ "$TRIES" != bare ] || end "STAYS IN FRONT on this iOS (only the bare one was asked)"
[ $SEEN = all ] || [ $SEEN = again ] || { BAD=1; say "but only with fewer buttons: those left out are what crashes"; }
[ $SEEN != again ] || { BAD=1; say "but not the first time: a driver would have to press it twice"; }
# our buttons, long after they came: where the closer and back-to-the-car ones are on this window (400 x 240 of a car, a Mac's 454 x 318). Felt is
# what our own code says, so a button that isn't there can't pass
button() { local n; n=$(since | grep -cF "pressed: $3"); front; "$W" press $(at $1 $2); sleep 4; shot "button-$3"
  if [ "$(since | grep -cF "pressed: $3")" -gt "$n" ]; then say "the button $3 is there and works"; else BAD=1; say "the button $3 did NOT answer a press (button-$3)"; fi; }
said 'buttons shown' 20 || { BAD=1; say "the buttons NEVER came"; }
if [ $SEEN != bare ]; then button 0.892 0.459 plus; button 0.892 0.597 minus; button 0.892 0.874 location.fill; fi
if said 'first position' 30; then say "the car's map knows where it is"; else BAD=1; say "the map was NEVER told where it is"; fi
if said 'the map has come' 60; then say "the map's own pieces came$(since | grep -q 'asking again' && echo ", after asking again")"; else BAD=1; say "the map's own pieces NEVER came"; fi
if said 'map drawn' 120; then say "the map is drawn, with the phone's own page never opened"; else BAD=1; say "the map was NEVER drawn in 120 s"; fi
sleep 5; shot 02-car-map; looks 02-car-map; gold 02-car-map

# 5. it goes on following the car, with the phone locked too; the phone's own page still opens; and night
moved() { local d; d=$("$W" differ "$(pic "$1")" "$(pic "$2")" 2> /dev/null); say "$3: ${d:-0} in 100 of the picture changed"; [ "${d:-0}" -ge 3 ] || { BAD=1; say "  so the map did NOT move"; }; }
sleep 12; shot 03-further-on; moved 02-car-map 03-further-on "driving"
say "lock: $(script 'click menu item "Lock" of menu 1 of menu bar item "Device" of menu bar 1' | tr '\n' ' ')"; sleep 6; shot 04-locked; sleep 12; shot 05-locked-further-on
xcrun simctl io "$SIM" screenshot "$OUT/04-phone-locked.png" > /dev/null 2>&1
moved 04-locked 05-locked-further-on "driving, phone locked"
P1=$(pgrep -f "RoadLessTravelled.app/RoadLessTravelled" | head -1)
# a locked iPhone opens nothing, and its picture is black (run 143 took that for opened). Home twice wakes it and lets us in: it has no code
for i in 1 2 3; do
  script 'click menu item "Home" of menu 1 of menu bar item "Device" of menu bar 1' > /dev/null; sleep 3
  L=$(xcrun simctl launch "$SIM" $ID 2>&1) && break; L=; sleep 3
done
sleep 25; xcrun simctl io "$SIM" screenshot "$OUT/06-phone-opened-after.png" > /dev/null 2>&1; shot 06-car-beside-it
P2=$(pgrep -f "RoadLessTravelled.app/RoadLessTravelled" | head -1); DARK=$("$W" flat "$OUT/06-phone-opened-after.png" 2> /dev/null)
if [ -z "$L" ] || [ "${DARK:-100}" -ge 97 ]; then BAD=1; say "the phone's page was NOT opened: the phone stayed locked (06-phone-opened-after.png)"
elif [ -n "$P1" ] && [ "$P1" = "$P2" ]; then say "the phone's page was opened beside it, in the same app (06-phone-opened-after.png)"; else BAD=1; say "the app was CLOSED or started again on the way ('$P1', then '$P2')"; fi
xcrun simctl ui "$SIM" appearance dark; sleep 12; shot 07-phone-dark
say "the phone made dark: $(since | grep -cE '\[rlt-car\] night$') change(s) to night in the car, which can have a setting of its own (not counted)"
if since | grep -E '\[rlt-car\] (.*NOT |not allowed|disconnected)' > /dev/null; then BAD=1; say "the car's screen also said: $(since | grep -oE '\[rlt-car\] (.*NOT |not allowed|disconnected).*' | sort -u | tr '\n' ' ')"; fi
if ! ours 06-car-beside-it; then BAD=1; say "our map is NOT on the car's screen at the end"; fi

# 6. by day; with no position ever coming, which must never be an empty blue; and with the map's first request going nowhere
# The car goes to its own home first: an app that ends while the car shows it is started again by CarPlay itself (run 148)
car_home() { local i; for i in 1 2 3; do front; "$W" press $(at 0.117 0.854); sleep 4; shot go-home; home go-home && return 0; done; say "   the car did NOT go to its home page (go-home)"; return 1; }
behind() { since | grep -qF 'connected in the background'; }
for try in day lost cut; do
  car_home; choose $try; xcrun simctl terminate "$SIM" $ID 2> /dev/null; sleep 4; FROM=$(($(wc -l < "$OUT/car-log.txt") + 1)); drive; say "-- $try"
  press_app "try-$try" || { BAD=1; say "   not opened"; continue; }
  sleep 20; shot 08-$try
  # (the words may lie over our credit line)
  told() { "$W" find "$(pic 08-lost)" "Finding where" > /dev/null 2>&1; }
  if ! ours 08-$try && ! { [ $try = lost ] && told; }; then BAD=1; say "our map is NOT on the car's screen (08-$try)"; behind && say "   CarPlay had started the app by itself, behind: Apple's fault of run 148, so nothing is known about '$try'"; continue; fi
  [ $try != cut ] || said 'the map has come' 30 || { BAD=1; say "asked again, and the map STILL didn't come"; }
  [ $try != cut ] || { sleep 5; shot 08-cut; }
  looks 08-$try
  if [ $try = day ]; then gold 08-day
  elif [ $try = cut ]; then if since | grep -q 'asking again'; then say "its first request went nowhere, and asked again it came"; else BAD=1; say "the first request wasn't cut off: nothing was tried"; fi
  elif told; then say "with no position the driver is told so, in words"
  else BAD=1; say "with no position the driver is told NOTHING (08-lost)"; fi
done
# 7. the app ends while the car shows it, as after a crash. CarPlay starts it again behind, and when the driver opens it there are our buttons and
# no map. Is there a way back? RLTCarScene.swift tries one thing after another. Only looked into: it makes nothing good or bad above
choose killed; FROM=$(($(wc -l < "$OUT/car-log.txt") + 1)); xcrun simctl terminate "$SIM" $ID 2> /dev/null; sleep 12; drive; say "-- ended while the car showed it"
if ! since | grep -qF '[rlt-car] connected '; then say "   CarPlay did not start it again by itself: nothing learned"
elif ! press_app try-killed; then say "   not opened"
else
  sleep 8; shot 09-killed
  if ours 09-killed; then say "   and the map is there all the same"; else
    say "   our buttons and NO map (09-killed)"; BACK=
    for w in window template wake end; do
      said "way back: $w" 60 || { say "   '$w' was never tried"; break; }
      sleep 6; [ $w != end ] || press_app try-killed-end; [ $w != end ] || sleep 10
      shot 09-killed-$w; if ours 09-killed-$w; then BACK=$w; break; fi; say "   not by '$w'"
    done
    [ -n "$BACK" ] && say "   the map came BACK by '$BACK' (09-killed-$BACK)"
  fi
fi
# every answer the map's requests got, as the iPhone itself wrote them down
{ echo "answers to the app's requests: $(grep -E "RoadLessTravelled\[.*Task <.*received response, status" "$OUT/car-log-all.txt" | grep -oE "status [0-9]+" | sort | uniq -c | tr '\n' ',')"
  grep -E "RoadLessTravelled\[.*Task <.*finished with error" "$OUT/car-log-all.txt" | sed -E 's/^[^ ]+ ([0-9:.]+).*finished with error ([^ ]+).*Code=[-0-9]+ "([^"]*)".*/   \1 failed \2 \3/' | cut -c1-160 | head -20; } | tee -a "$OUT/car.txt"
if [ $BAD = 0 ]; then end "OUR MAP IS ON THE CAR'S SCREEN. Now look at 02-car-map, 03-further-on, 08-day, 08-lost and 08-cut"; else end "a car screen came and something above is wrong"; fi
