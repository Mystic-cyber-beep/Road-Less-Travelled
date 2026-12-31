#!/usr/bin/env bash
# Runs on the CI emulator: installs the app and the widget host, opens the app once (it draws
# the widget map), then screenshots both widgets at Samsung-like sizes in light and dark mode,
# idle and while recording.  Usage: run-preview.sh <app.apk> <host.apk> <outDir>
set -u
APK="$1"; HOST_APK="$2"; OUT="$3"
mkdir -p "$OUT"
HOST=app.roadlesstravelled.widgethost
adb install -r -g "$APK"
adb install -r "$HOST_APK"
adb shell appwidget grantbind --package $HOST --user 0
adb emu geo fix 138.80 -35.02 || true
adb shell settings put system font_scale 1.0

# Samsung One UI cell sizes, roughly: 1×1 76×90, 2×1 170×90, 3×1 260×90, 2×2 170×190,
# 3×2 260×190, 4×2 350×190, 4×3 350×290, 4×4 350×400 (dp)
SMALL="RoadTracker:76x90,RoadTracker:170x90,RoadTracker:260x90,RoadTracker:110x110,RoadTracker:170x190"
LARGE="RoadExplorer:350x190,RoadExplorer:260x190,RoadExplorer:180x110"
TALL="RoadExplorer:350x290,RoadExplorer:350x400"

shot() { # name spec
  adb shell am force-stop $HOST
  adb shell am start -W -n $HOST/.MainActivity --es spec "$2" > /dev/null
  sleep 9
  adb exec-out screencap -p > "$OUT/$1.png"
}

# before the app has ever run: built-in artwork only
adb shell cmd uimode night no
shot 0-before-app-small "$SMALL"
shot 0-before-app-large "$LARGE"

# open the app once (it draws the map), then go home so the widgets refresh
adb shell am start -W -n app.roadlesstravelled/.MainActivity
sleep 30
adb exec-out screencap -p > "$OUT/0-app.png"
adb shell input keyevent KEYCODE_HOME
sleep 12
# the help screen shows the widgets' last update and any error
adb shell am start -W -a android.intent.action.VIEW -d "roadlesstravelled://tracking-help" app.roadlesstravelled > /dev/null
sleep 6
for i in 1 2 3 4; do adb shell input swipe 540 1800 540 500 300; sleep 1; done
adb exec-out screencap -p > "$OUT/0-help.png"
adb shell input keyevent KEYCODE_HOME
sleep 8

for mode in no yes; do
  adb shell cmd uimode night $mode
  sleep 3
  name=$([ $mode = yes ] && echo dark || echo light)
  shot "1-$name-small" "$SMALL"
  shot "2-$name-large" "$LARGE"
  shot "3-$name-tall" "$TALL"
done

# ---- The app itself: finish first-time setup, then the Explore screen (normal and Wander) ----
DIR="$(cd "$(dirname "$0")" && pwd)"
tap() { # tap the first element whose text or accessibility label matches the regex
  for i in 1 2 3 4 5; do
    rm -f /tmp/ui.xml; adb shell rm -f /sdcard/ui.xml; adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1
    adb pull /sdcard/ui.xml /tmp/ui.xml > /dev/null 2>&1
    if xy=$(python3 "$DIR/ui.py" /tmp/ui.xml "$1" 2>/dev/null); then adb shell input tap $xy; return 0; fi
    sleep 2
  done
  echo "not found on screen: $1"
  # what was on screen instead (the first 80 misses), so a failed step can be read without a re-run
  mkdir -p "$OUT/missed"; FAILS=$(( $(cat "$OUT/missed/index.txt" 2>/dev/null | wc -l) + 1 ))
  if [ "$FAILS" -le 80 ]; then
    n=$(printf '%02d' "$FAILS")
    adb exec-out screencap -p > "$OUT/missed/$n.png" 2>/dev/null
    cp /tmp/ui.xml "$OUT/missed/$n.xml" 2>/dev/null
    echo "$n: $1" >> "$OUT/missed/index.txt"
  fi
  return 1
}
# along the page's edge: a swipe across the planner's time slider would move the slider
to_top() { for k in 1 2 3 4 5 6; do adb shell input swipe 24 700 24 2000 150; done; sleep 1; }
# tap it if it is there right now; not a miss if it isn't
maybe() { rm -f /tmp/ui.xml; adb shell rm -f /sdcard/ui.xml; adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1; adb pull /sdcard/ui.xml /tmp/ui.xml > /dev/null 2>&1; local xy; if xy=$(python3 "$DIR/ui.py" /tmp/ui.xml "$1" 2>/dev/null); then adb shell input tap $xy; sleep 1; return 0; fi; return 1; }
# keep the phone's position for a screen that needs it (the feed at the start of the walkthrough has ended by then)
geo_now() { for k in 1 2 3; do adb emu geo fix "${1:-138.80}" "${2:--35.02}" > /dev/null 2>&1; sleep 2; done; }
# like seek, but scrolling back up the page (for buttons above the part on screen)
seek_up() { for k in 1 2 3 4 5 6 7 8 9; do rm -f /tmp/ui.xml; adb shell rm -f /sdcard/ui.xml; adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1; adb pull /sdcard/ui.xml /tmp/ui.xml > /dev/null 2>&1; if xy=$(python3 "$DIR/ui.py" /tmp/ui.xml "$1" 2>/dev/null); then adb shell input tap $xy; return 0; fi; [ $k = 9 ] || { adb shell input swipe 24 800 24 1600 400; sleep 1; }; done; tap "$1"; }
# close the keyboard if it is up: a scroll that starts on it types letters into the search box instead
no_keys() { adb shell dumpsys input_method 2>/dev/null | grep -q "mInputShown=true" && { adb shell input keyevent KEYCODE_BACK; sleep 1; }; return 0; }
# the planner's button, above or below what is on screen ("Plan again" once there are results)
plan_it() { local k; for k in 1 2 3 4 5; do maybe "^Plan again$|^Plan my adventure$" && return 0; adb shell input swipe 24 1500 24 800 400; sleep 1; done; for k in 1 2 3; do adb shell input swipe 24 800 24 1600 400; sleep 1; done; seek_up "^Plan again$|^Plan my adventure$"; }
# Browse countries is the last chip in a row that slides sideways
browse() { local k xy; for k in 1 2 3 4 5 6; do maybe "^Browse countries" && return 0; xy=$(python3 "$DIR/ui.py" /tmp/ui.xml "^Nearby$|^Recent: " 2>/dev/null) || break; set -- $xy; adb shell input swipe 950 "$2" 250 "$2" 400; sleep 1; done; tap "^Browse countries"; }
# back out of stacked screens until the tab bar shows
to_tabs() { for k in 1 2 3 4 5 6; do adb shell dumpsys window 2>/dev/null | grep -m1 mCurrentFocus | grep -q app.roadlesstravelled || { adb shell am start -W -n app.roadlesstravelled/.MainActivity > /dev/null; sleep 4; }; adb exec-out uiautomator dump /dev/tty 2>/dev/null | grep -q 'text="Discover"' && return 0; adb shell input keyevent KEYCODE_BACK; sleep 2; done; }
appshot() { sleep "${2:-3}"; adb exec-out screencap -p > "$OUT/$1.png"; }

# the emulator image starts with location switched off
adb shell cmd location set-location-enabled true || adb shell settings put secure location_mode 3 || true
adb shell appops set app.roadlesstravelled android:mock_location allow > /dev/null 2>&1 || true
# keep the emulator's GPS fed (Adelaide Hills) so "where am I" answers quickly
( for i in $(seq 1 150); do adb emu geo fix 138.80 -35.02 > /dev/null 2>&1; sleep 2; done ) &
GEO=$!
adb shell am start -W -n app.roadlesstravelled/.MainActivity > /dev/null
sleep 8
# the help page opened above is still on top of the welcome page: back to it first
for k in 1 2 3; do adb exec-out uiautomator dump /dev/tty 2>/dev/null | grep -q "welcome-go" && break; adb shell input keyevent KEYCODE_BACK; sleep 2; adb shell am start -W -n app.roadlesstravelled/.MainActivity > /dev/null; sleep 4; done
if tap "#welcome-go"; then
  sleep 2; tap "#welcome-name" && adb shell input text "Kara"; adb shell input keyevent KEYCODE_BACK; sleep 1
  for k in 1 2 3 4 5 6; do maybe "#welcome-skip" && break; maybe "#welcome-next"; sleep 2; done; sleep 6
fi
# The widgets during a real trip: started by their own link (which goes to the welcome page until the app is set up), left, moving,
# then their own Stop. Up a street at about 14 m/s; what each picture should say is in 4-widgets.txt
kill $GEO 2>/dev/null || true
( for i in $(seq 1 400); do adb emu geo fix 138.80 "$(awk "BEGIN{printf \"%.6f\", -35.02 + $i * 0.000126}")" > /dev/null 2>&1; sleep 1; done ) &
MOVE=$!
adb root > /dev/null 2>&1; sleep 3; adb wait-for-device
# read on this computer, with its unwritten part (-wal), as the practice phone may have no sqlite3 of its own
rows() { local d=/tmp/rlt-rows; rm -rf $d; mkdir -p $d; for f in "" -wal; do adb pull "/data/data/app.roadlesstravelled/files/SQLite/roadlesstravelled.db$f" "$d/a.db$f" > /dev/null 2>&1; done
  python3 -c 'import sqlite3; print("|".join(map(str, sqlite3.connect("/tmp/rlt-rows/a.db").execute("select status, round(distance_m), (select count(*) from points where journey_id = journeys.id) from journeys order by started_at desc limit 1").fetchone() or ["no trip"])))' 2>&1 | tail -1; }
adb shell am start -W -a android.intent.action.VIEW -d "roadlesstravelled://track?action=start" app.roadlesstravelled > /dev/null
sleep 15; adb exec-out screencap -p > "$OUT/4-recording-app.png"
adb shell input keyevent KEYCODE_HOME; sleep 6
shot 4-recording-small "$SMALL"; shot 4-recording-large "$LARGE"; echo "at first: $(rows)" > "$OUT/4-widgets.txt"
sleep 100; adb shell cmd uimode night yes; sleep 3
shot 4-recording-later-small "$SMALL"; shot 4-recording-later-large "$LARGE"; echo "two minutes on, distance should have moved: $(rows)" >> "$OUT/4-widgets.txt"
adb shell cmd uimode night no; sleep 3; shot 4-recording-stop "RoadTracker:260x90"
if tap "Stop"; then sleep 12; adb exec-out screencap -p > "$OUT/4-recording-stopped-app.png"; echo "after the widget's own Stop: $(rows)" >> "$OUT/4-widgets.txt"; else echo "NO STOP on the widget" >> "$OUT/4-widgets.txt"; fi
kill $MOVE 2>/dev/null || true; adb shell input keyevent KEYCODE_HOME; sleep 6
shot 4-recording-over "$SMALL"; cat "$OUT/4-widgets.txt"
[ "${WIDGETS_ONLY:-}" = true ] && { adb logcat -d | grep -iE "widget|glance|ReactNativeJS|AndroidRuntime|FATAL" | tail -600 > "$OUT/logcat.txt"
  # a trip that never started, or a Stop that did nothing, is a failure, not a set of pictures
  grep -q "^at first: recording|" "$OUT/4-widgets.txt" && grep -q "^two minutes on.*: recording|" "$OUT/4-widgets.txt" && grep -q "own Stop: [a-z]" "$OUT/4-widgets.txt" && ! grep -q "own Stop: recording|" "$OUT/4-widgets.txt" && exit 0
  echo "FAIL: the widgets were not seen through a whole trip"; exit 1; }
( for i in $(seq 1 150); do adb emu geo fix 138.80 -35.02 > /dev/null 2>&1; sleep 2; done ) &
GEO=$!
adb shell am start -W -n app.roadlesstravelled/.MainActivity > /dev/null; sleep 5
# Home: the parked, cold-launch adventure hub (brand masthead, real photo, Explore, your map)
to_map() { maybe "#home-map" && sleep 3; }
appshot 4-home 20
adb shell input swipe 540 1700 540 500 600; sleep 2; appshot 4-home-2 2
adb shell input swipe 540 700 540 1900 300; sleep 1

to_map
appshot 5-explore-start 8
# bring the map in close the way a person would: search a real place (Morialta, Adelaide foothills)
if tap "Search a place or address|Search places"; then
  sleep 2; adb shell input text "Morialta%sConservation%sPark"; sleep 6
  adb exec-out screencap -p > "$OUT/5-search.png"
  tap "Montacute, South Australia|Woodforde, South Australia" && sleep 10
  adb exec-out screencap -p > "$OUT/5-destination.png"
  tap "Clear destination"; sleep 4
fi
appshot 5-explore-local 20
tap "^Wander" && appshot 6-wander 45
if tap "(Lookout|Waterfall|Beach|Picnic spot|Nature reserve|Campground)$"; then appshot 7-place 4; tap "^Close"; sleep 1; fi
tap "^Wander" && sleep 3
# Back on the map goes Home; back on Home leaves the app (never reopens first-time setup)
adb shell input keyevent KEYCODE_BACK; sleep 3
adb exec-out screencap -p > "$OUT/8-back-home.png"
adb shell input keyevent KEYCODE_BACK; sleep 3
adb exec-out screencap -p > "$OUT/8-after-back.png"
adb shell am start -W -n app.roadlesstravelled/.MainActivity > /dev/null; sleep 6
adb shell cmd uimode night yes
appshot 9-home-dark 10
to_map
appshot 9-explore-dark 10
tap "^Wander" && appshot 9-wander-dark 12
tap "^Wander"; adb shell cmd uimode night no
sleep 4

# ---- The redesigned screens, with the emulator build's sample journeys and places ----
open_link() { adb shell am start -W -a android.intent.action.VIEW -d "roadlesstravelled://$1" app.roadlesstravelled > /dev/null; sleep "${2:-4}"; }
back() { adb shell input keyevent KEYCODE_BACK; sleep 2; }
# choose a search result in a sheet the way a person does (keyboard up); if that first tap only closed the
# keyboard, say so in the report (an app problem to fix) and tap once more so the walkthrough carries on
choose() {
  # inside a pop-up sheet Android slides the whole window up over the keyboard, but the screen layout
  # (what uiautomator and TalkBack read) keeps the unmoved positions, about 750 px lower (build 107,
  # 72-start-search-ui.xml against 72-start-search.png): a tap there lands on the keyboard. Closing
  # the keyboard first puts the sheet back where the layout says it is.
  sleep 2; kb_down
  tap "$1" || return 1; sleep 2
  if adb exec-out uiautomator dump /dev/tty 2>/dev/null | grep -q "$2"; then
    echo "$1: still open after the first tap" >> "$OUT/sheet-taps.txt"; tap "$1"; sleep 2
  else echo "$1: chosen with the first tap" >> "$OUT/sheet-taps.txt"; fi
}
kb_down() { if adb shell dumpsys input_method | grep -q 'mInputShown=true'; then adb shell input keyevent KEYCODE_BACK; sleep 1; fi; }
# the planner's answer, whichever heading it has (up to 8 min: a wide search on the emulator is slow)
plan_wait() { for i in $(seq 1 96); do rm -f /tmp/ui.xml; adb shell rm -f /sdcard/ui.xml; adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1; adb pull /sdcard/ui.xml /tmp/ui.xml > /dev/null 2>&1; grep -q "Outings worth the trip\|Stops on the way\|Nothing worthwhile fits\|The drive alone is longer" /tmp/ui.xml && return 0; grep -q "Choose a start above" /tmp/ui.xml && { echo "planner: no location"; return 1; }; sleep 5; done; echo "planner gave no answer in 8 min"; return 1; }
# tap something further down the screen: look, then scroll a little at a time (up to 4 times)
seek() { for k in 1 2 3 4 5 6 7; do rm -f /tmp/ui.xml; adb shell rm -f /sdcard/ui.xml; adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1; adb pull /sdcard/ui.xml /tmp/ui.xml > /dev/null 2>&1; if xy=$(python3 "$DIR/ui.py" /tmp/ui.xml "$1" 2>/dev/null); then adb shell input tap $xy; return 0; fi; [ $k = 7 ] || { adb shell input swipe 24 1500 24 800 400; sleep 1; }; done; tap "$1"; }
# a locked Wanderer screen: open the features with the test build's own switch, and come back
# (the switch by its label: the words beside it start the same and do nothing when pressed)
unlock() { if adb exec-out uiautomator dump /dev/tty 2>/dev/null | grep -qi "Part of Wanderer"; then tap "^See what Wanderer"; sleep 4; seek "\|Open every Wanderer feature\$"; sleep 1; adb shell input keyevent KEYCODE_BACK; sleep 3; fi; return 0; }
swipe_up() { adb shell input swipe 24 1900 24 700 400; sleep 2; }
# sample journeys need their roads downloaded and matched first (logged when ready)
open_link brand 4 && appshot 4-brand 2 && swipe_up && appshot 4-brand-2 1; back
for i in $(seq 1 60); do adb logcat -d | grep -q "\[sample\] sample journeys ready" && break; sleep 5; done
tap "^Layers" && appshot 10-explore-layers 3 && tap "^Layers"
tap "Make the card smaller" && appshot 11-card-small 3 && tap "Show the adventure card"
tap "^Journeys\|" && appshot 12-journeys 6
swipe_up; appshot 12-journeys-more 2
adb shell input swipe 540 700 540 1900 400; sleep 2
seek "Purpose: " && appshot 13-purpose-sheet 3 && adb shell input keyevent KEYCODE_BACK && sleep 2
tap "^Journeys\|" ; sleep 2; seek "^[A-Z][^|]*, [0-9]{1,2}:[0-9]{2}" && appshot 14-journey-detail 8 && swipe_up && appshot 14-journey-detail-2 2 && adb shell input keyevent KEYCODE_BACK && sleep 2
# map by day (25 Dec 17:39): one day's recorded routes only, a calendar, back to all time
tap "^Journeys\|" ; sleep 2; to_top; seek "^View this day on the map" && sleep 6 && appshot 85-map-day 3
tap "^Change the time shown" && sleep 2 && appshot 85-range-sheet 1 && tap "^Show This month" && sleep 5 && appshot 85-map-month 2
tap "^Change the time shown" && sleep 2 && tap "^Show Yesterday" && sleep 4 && appshot 85-map-yesterday 1
tap "^All time$" && sleep 4 && appshot 85-map-all-time 2
tap "^Layers" && sleep 1 && appshot 85-layers-when 1 && tap "^Layers"
tap "^Journeys\|" ; sleep 2; to_top; tap "^Calendar: show a day" && sleep 2 && appshot 86-journeys-calendar 1 && back
to_top; tap "^My life mapped" && appshot 12-life 4 && tap "^Month$" && appshot 12-life-month 2 && tap "^All$" && appshot 12-life-all 2 && back
tap "^Discover\|" && sleep 5
# the first download of places for an area can take up to a minute on the free server
for i in $(seq 1 18); do rm -f /tmp/ui.xml; adb shell rm -f /sdcard/ui.xml; adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1; adb pull /sdcard/ui.xml /tmp/ui.xml > /dev/null 2>&1; grep -q "Save for later\|text=\"Pin\"\|Directions" /tmp/ui.xml && break; sleep 5; done
appshot 15-discoveries-nearby 3
swipe_up; appshot 15-discoveries-nearby-2 2
to_top; tap "^Want to go" && appshot 16-want-to-go 3
to_top; tap "^Been there" && appshot 17-been-there 3
to_top; tap "^Inspiration" && appshot 43-inspiration 6 && swipe_up && appshot 43-inspiration-2 3 && tap "^Adelaide Hills" && appshot 43-inspiration-hills 3
to_top; tap "^Shared adventures" && appshot 46-inspiration-adventures 3 && swipe_up && appshot 46-inspiration-adventures-2 2
tap "^Journeys\|" && sleep 2 && to_top && appshot 18-journeys-passport-entry 1 && tap "^Adventure Passport" && appshot 18-passport 8
swipe_up; appshot 19-passport-2 2
swipe_up; appshot 19-passport-3 2
tap "[Cc]ollected|Not yet collected" && appshot 20-patch-detail 3 && tap "^Close" && sleep 1
adb shell input swipe 540 700 540 1900 300; adb shell input swipe 540 700 540 1900 300; sleep 1
adb shell input swipe 540 1800 540 900 600; sleep 2
seek "More insights" && appshot 21-insights-locked 4 && unlock && appshot 22-insights 5 && swipe_up && appshot 22-insights-2 2 && adb shell input keyevent KEYCODE_BACK && sleep 2
back  # the Passport is a screen above the tabs now
tap "^Home\|" && sleep 3
tap "Plan a trip|^Find an adventure|^Explore: find an adventure" && sleep 3 && unlock && appshot 23-plan 2
# the time scale: Half day, then one step more (4 h 30 min), planned with that custom budget
tap "^Half day" && sleep 1 && tap "^More time" && sleep 1 && appshot 23-plan-budget 1
seek "^Hills & mountains" && sleep 1
swipe_up; appshot 23-plan-2 1; swipe_up; swipe_up; appshot 23-plan-3 1
plan_it && sleep 5
plan_wait
appshot 24-plan-results 2; swipe_up; appshot 24-plan-results-2 2
seek "^See the plan" && appshot 24-outing 6 && swipe_up && appshot 24-outing-2 2 && swipe_up && appshot 24-outing-3 2 && back
adb shell input keyevent KEYCODE_BACK; sleep 2
# the saved sample outing (built from real places): its itinerary with stops to tick off
open_link plan 4 && unlock && tap "Mount Lofty Botanic Garden" && appshot 24-saved-outing 6 && swipe_up && appshot 24-saved-outing-2 2 && back && back
open_link plan 4 && unlock && tap "Second Falls, Waterfall Gully" && appshot 44-hills-outing 6 && swipe_up && appshot 44-hills-outing-2 2 && swipe_up && appshot 44-hills-outing-3 2 && back && back
# themed day: an op-shop day on Saturday (real OpenStreetMap places near the emulator's location)
open_link plan 4 && unlock && seek "^Anything good" && seek "^Op shops" && sleep 1 && appshot 47-thrift-interests 1 && swipe_up && tap "^Saturday" && appshot 47-thrift-plan 2
swipe_up; swipe_up; plan_it && sleep 5
plan_wait
appshot 47-thrift-results 2; swipe_up; appshot 47-thrift-results-2 2
seek "^See the plan" && appshot 47-thrift-outing 6 && swipe_up && appshot 47-thrift-outing-2 2 && back
back
# shared adventures: the editorial sample route and its directions
open_link "route/adv:hills-summit-loop" 6 && appshot 45-shared-adventure 2 && swipe_up && appshot 45-shared-adventure-2 2 && swipe_up && appshot 45-shared-adventure-3 2 && back
tap "^Profile\|" && appshot 25-profile 4
open_link "settings/look" 4 && appshot 25-my-look 1 && back
open_link "wanderer" 4 && appshot 26-wanderer 4 && swipe_up && appshot 26-wanderer-2 2 && adb shell input keyevent KEYCODE_BACK && sleep 2
# ---- New in this build: purposes, walks, adventures, memories and recap, Hidden Gems ----
tap "^Home\|" && sleep 2
tap "^Start adventure|^Start recording" && appshot 30-start-sheet 3 && back
open_link purposes && appshot 31-purposes 1 && swipe_up && swipe_up && appshot 31-purposes-2 1 && tap "Show my roads by purpose" && appshot 32-purpose-map 12
tap "^Journeys\|" && sleep 3 && tap "^Walks" && appshot 33-walks 3 && seek "(Morning|Afternoon|Evening|Night) walk" && appshot 34-walk-detail 8 && back
open_link adventures 6 && appshot 35-adventures 2 && swipe_up && appshot 35-adventures-2 2 && back
open_link challenge-new && appshot 36-custom-challenge 2 && back
open_link memories 6 && appshot 37-memories 2 && swipe_up && appshot 37-memories-2 2
tap "recap" && appshot 38-recap 4 && adb shell input swipe 950 1200 120 1200 250 && appshot 38-recap-2 2 && adb shell input swipe 950 1200 120 1200 250 && appshot 38-recap-3 2 && back
back
open_link gems && appshot 39-gems 2 && tap "^Review queue" && appshot 40-gems-review 2 && back
open_link auto-recording && appshot 41-auto-recording 2 && back
tap "^Discover\|" && sleep 4 && to_top && tap "^Been there" && sleep 2 && tap "Morialta Falls" && appshot 42-discovery-gem-button 3 && swipe_up && appshot 42-discovery-2 2 && back

# ---- My Pins: boards overview, a board (photos, map, itinerary), plan from the board, pin picker ----
# Sample boards (named "(sample)") come from sampleData.ts in this emulator build only.
open_link pins 5 && appshot 60-pins 3
tap "Adelaide Hills escapes" && appshot 61-board 5 && swipe_up && appshot 61-board-2 2 && to_top
tap "^Map$" && appshot 62-board-map 4 && to_top
tap "^Itinerary$" && appshot 62-board-itinerary 2 && back
tap "Bali [0-9]{4}" && sleep 3 && tap "^Itinerary$" && appshot 64-bali-itinerary 3 && tap "^Map$" && appshot 64-bali-map 3
tap "^Plan from this board" && sleep 4 && appshot 64-bali-plan 2 && seek "^Plan 3 h from this board" && sleep 4 && appshot 64-bali-plan-result 2 && back && back
open_link pins 3 && tap "Adelaide Hills escapes" && sleep 3
tap "^Plan from this board" && sleep 6 && seek "^Plan 3 h from this board" && sleep 4 && appshot 63-board-plan 2 && swipe_up && appshot 63-board-plan-2 2
seek "^Save & open the outing" && appshot 63-board-outing 5 && back && back && back
# Plan a holiday board as days (26 Dec): the board's own days, a split from one base, then a road trip
open_link pins 3 && tap "Bali [0-9]{4}" && sleep 3
tap "^Plan it as days" && sleep 6 && appshot 95-plan-board-mydays 1
seek "^Plan my days" && sleep 4 && appshot 95-plan-board-mydays-result 2 && swipe_up && appshot 95-plan-board-mydays-result-2 2
seek_up "^Split into days" && sleep 1 && seek "^Full day" && sleep 1 && appshot 95-plan-board-split 1
seek "^Plan days of 8 h" && sleep 5 && appshot 95-plan-board-split-result 2 && swipe_up && appshot 95-plan-board-split-result-2 2 && swipe_up && appshot 95-plan-board-split-result-3 2
seek_up "^Move on each day" && sleep 1 && seek "^Plan days of 8 h" && sleep 5 && appshot 95-plan-board-roadtrip 2 && swipe_up && appshot 95-plan-board-roadtrip-2 2
# put the split on the board (the sample board already has days: confirm), then its itinerary
seek_up "^Stay in one place" && sleep 1 && seek "^Plan days of 8 h" && sleep 5
seek "^Put these days on the board"
sleep 2; tap "^(Arrange|ARRANGE)$" ; sleep 4
# never leave a dialog up for the steps after this
adb exec-out uiautomator dump /dev/tty 2>/dev/null | grep -q "Arrange the board" && { adb shell input keyevent KEYCODE_BACK; sleep 1; }
 appshot 95-plan-board-days-saved 2 && back
# the picker: pin a nearby place from Discover to a board
to_tabs; tap "^Discover\|" && sleep 4 && to_top && tap "^Nearby" && sleep 2 && seek "^Pin$" && appshot 65-pin-picker 2 && tap "^(Done|Not now)" && sleep 1
open_link pins/shared 3 && appshot 66-shared-boards 2 && back

# ---- Christmas afternoon feedback (25 Dec): My Pins during an active recording, and Start + Finish ----
# 1. Active recording -> My Pins -> back: the recording carries on (clock and distance from the same start).
rec_line() { # Android's own record (the screen's ticking clock keeps the UI dump from settling)
  local t n; t=$(adb shell dumpsys notification --noredact 2>/dev/null | grep -o "android.title=String (Recording[^)]*)" | head -1 | sed 's/android.title=String (//; s/)$//')
  adb root > /dev/null 2>&1
  n=$(adb shell "sqlite3 /data/data/app.roadlesstravelled/files/SQLite/roadlesstravelled.db \"select count(*) from points p join journeys j on j.id=p.journey_id where j.status='recording'\"" 2>/dev/null | tr -d '\r')
  echo "${t:-no recording notification} | points in the open journey: ${n:-?}"; }
# a moving GPS track for the whole test (along Greenhill Road, about 40 km/h): points must keep growing
( for i in $(seq 1 400); do adb emu geo fix $(awk "BEGIN{printf \"%.5f\", 138.700 + $i * 0.00012}") -34.950 > /dev/null 2>&1; sleep 1; done ) &
DRIVE=$!
open_link "track?action=start" 10
appshot 70-recording-map 2
echo "before: $(rec_line)" > "$OUT/70-recording-report.txt"
tap "^My Pins$" && appshot 70-recording-pins 3
tap "Adelaide Hills escapes" && appshot 70-recording-board 4 && back
back && sleep 2 && appshot 70-recording-back 1
echo "after My Pins and back: $(rec_line)" >> "$OUT/70-recording-report.txt"
open_link plan 4; unlock; appshot 70-recording-plan 2; back
echo "after the planner and back: $(rec_line)" >> "$OUT/70-recording-report.txt"
tap "^Feed" ; sleep 4; appshot 71-feed-my-pins 2; tap "^My Pins$" && appshot 71-feed-to-pins 3 && back
tap "^Home" ; sleep 3; appshot 70-recording-still 2
echo "after the feed and back: $(rec_line)" >> "$OUT/70-recording-report.txt"
kill $DRIVE 2>/dev/null || true
# the last look at the open journey: seconds from its first fix, metres from it (test route, not a real place)
adb root > /dev/null 2>&1
adb shell "sqlite3 /data/data/app.roadlesstravelled/files/SQLite/roadlesstravelled.db \"select p.seg, (p.t-j.started_at)/1000, round(p.lat,5), round(p.lon,5), p.acc from points p join journeys j on j.id=p.journey_id where j.status='recording' order by p.t limit 80\"" > "$OUT/70-recording-fixes.txt" 2>&1
open_link "track?action=stop" 8
adb shell "sqlite3 /data/data/app.roadlesstravelled/files/SQLite/roadlesstravelled.db \"select status, distance_m, (ended_at-started_at)/1000 from journeys order by updated_at desc limit 1\"" >> "$OUT/70-recording-fixes.txt" 2>&1
# ---- The stuck walk of 27 Dec: start a walk, let the process die, reopen, and Finish from the card ----
RLT_DB="/data/data/app.roadlesstravelled/files/SQLite/roadlesstravelled.db"
wq() { adb shell "sqlite3 $RLT_DB \"$1\"" 2>/dev/null | tr -d '\r'; }
W="$OUT/72-walk-check.txt"
( for i in $(seq 1 420); do adb emu geo fix $(awk "BEGIN{printf \"%.6f\", 138.7100 + $i * 0.000015}") -34.960 > /dev/null 2>&1; sleep 1; done ) &
WALK=$!
to_tabs; tap "^Home\|?" ; sleep 2; to_map
if tap "^Start adventure|^Start recording|^Start$"; then
  sleep 2; tap "^Walking"; sleep 45; appshot 72-walk-recording 1
  echo "recording: $(wq "select activity, status, (select count(*) from points where journey_id=id) from journeys where status='recording'")" >> "$W"
  # Android closes the app mid-walk; it must open again on the walk, not a blank screen
  adb shell input keyevent KEYCODE_HOME; sleep 2
  adb shell "kill -9 \$(pidof app.roadlesstravelled)" > /dev/null 2>&1; sleep 2
  adb shell am start -W -n app.roadlesstravelled/.MainActivity | grep -E "TotalTime" >> "$W"; appshot 72-walk-reopened-3s 3; appshot 72-walk-reopened 6
  tap "^Finish$" && appshot 72-walk-confirm 1
  tap "^Save walk$" && appshot 72-walk-saved-1s 1
  sleep 5
  echo "after Finish: $(wq "select activity, status, round(distance_m), (ended_at-started_at)/1000, (select count(*) from points where journey_id=id) from journeys order by started_at desc limit 1") | still recording: $(wq "select count(*) from kv where k='recording'")" >> "$W"
  # how long the save itself took, as the app's own log has it (the target is under 2 s)
  echo "save times (ms): $(wq "select v from kv where k='diag:incidents:v1'" | grep -oE '"e":"finish-saved","ms":[0-9]+' | tail -3 | tr '\n' ' ')" >> "$W"
  appshot 72-walk-after 1
  # the widget's Stop link, with the app closed: straight to the app, never an empty screen
  open_link "track?action=start" 10; adb shell input keyevent KEYCODE_HOME; sleep 1
  adb shell "kill -9 \$(pidof app.roadlesstravelled)" > /dev/null 2>&1; sleep 1
  open_link "track?action=stop" 5; appshot 72-widget-stop-cold 1; sleep 4
  echo "after the widget's Stop, app closed: still recording: $(wq "select count(*) from kv where k='recording'")" >> "$W"
  # A walk left unfinished by 1.0.111 (force-stopped yesterday, no note of where it last moved), then
  # this build installed over the top and opened from its icon, and again from the widget's Stop
  for how in icon widget; do
    open_link "track?action=start" 2; sleep 20
    adb shell am force-stop app.roadlesstravelled; sleep 1
    J=$(wq "select json_extract(v,'$.journeyId') from kv where k='recording'")
    wq "update journeys set activity='walk', started_at=started_at-72000000 where id='$J'"
    wq "update points set t=t-72000000 where journey_id='$J'"
    wq "update kv set v=json_remove(json_set(v,'$.activity','walk','$.startedAt',json_extract(v,'$.startedAt')-72000000),'$.stop') where k='recording'"
    echo "left by 1.0.111 ($how): $(wq "select status, (select count(*) from points where journey_id=id) from journeys where id='$J'") | no stop note: $(wq "select json_extract(v,'$.stop') is null from kv where k='recording'")" >> "$W"
    adb install -r -g "$APK" > /dev/null 2>&1
    if [ $how = icon ]; then adb shell am start -W -n app.roadlesstravelled/.MainActivity | grep TotalTime >> "$W"; appshot 72-left-by-111-icon 3
    else open_link "track?action=stop" 3; appshot 72-left-by-111-widget 1; fi
    sleep 8
    echo "after the update, opened from the $how: $(wq "select status, (ended_at-started_at)/1000 || ' s long', (select count(*) from points where journey_id=id) || ' points' from journeys where id='$J'") | still recording: $(wq "select count(*) from kv where k='recording'")" >> "$W"
  done
fi
kill $WALK 2>/dev/null || true
# 2. One way from the Fleurieu (Goolwa) to Adelaide in 2 h with Hills & mountains
open_link plan 4 && unlock && sleep 2
tap "^Start: " && sleep 2 && tap "Search a town or place" && adb shell input text "Goolwa" && sleep 7 && appshot 72-start-search 1 && choose "^Choose Goolwa" "Where do you start"; cp /tmp/ui.xml "$OUT/72-start-search-ui.xml" 2>/dev/null; appshot 72-start-chosen 1
tap "^Finish: " && sleep 2 && tap "Search a town or place" && adb shell input text "Adelaide" && sleep 7 && choose "^Choose Adelaide, .*South Australia" "Where do you finish"
appshot 72-ends 1
tap "^2 h$" && sleep 1 && appshot 72-ends-budget 1
swipe_up; tap "^Hills & mountains" && sleep 1 && appshot 72-hills-chip 1
swipe_up; swipe_up; plan_it && sleep 5
for i in $(seq 1 36); do rm -f /tmp/ui.xml; adb shell rm -f /sdcard/ui.xml; adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1; adb pull /sdcard/ui.xml /tmp/ui.xml > /dev/null 2>&1; grep -q "Stops on the way\|Nothing worthwhile fits\|drive alone is longer" /tmp/ui.xml && break; sleep 5; done
appshot 73-oneway-results 2; swipe_up; appshot 73-oneway-results-2 2
seek "^See the plan" && appshot 73-oneway-outing 6 && swipe_up && appshot 73-oneway-outing-2 2 && swipe_up && appshot 73-oneway-outing-3 2
seek_up "^Save for later" && sleep 2 && back
# saved: reopen it from the planner's list (it keeps its start and finish)
back; open_link plan 4 && unlock && appshot 74-saved-oneway 2
# 3. The same trip in 45 min: the drive alone is longer, said plainly
to_top; seek "^45 min$" && sleep 1 && swipe_up; swipe_up; swipe_up; plan_it && sleep 8 && appshot 75-too-long 2
back
# 4. A future base in Bali (Ubud), finishing in Seminyak
open_link plan 4 && unlock && sleep 2
tap "^Start: " && sleep 2 && tap "Search a town or place" && adb shell input text "Ubud" && sleep 7 && appshot 76-bali-start-search 1 && choose "^Choose Ubud, .*Bali" "Where do you start"
tap "^Finish: " && sleep 2 && tap "Search a town or place" && adb shell input text "Seminyak" && sleep 7 && choose "^Choose Seminyak" "Where do you finish"
seek "^Full day" && sleep 1 && appshot 76-bali-ends 1
swipe_up; swipe_up; swipe_up; plan_it && sleep 5
for i in $(seq 1 36); do rm -f /tmp/ui.xml; adb shell rm -f /sdcard/ui.xml; adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1; adb pull /sdcard/ui.xml /tmp/ui.xml > /dev/null 2>&1; grep -q "Stops on the way\|Nothing worthwhile fits\|drive alone is longer" /tmp/ui.xml && break; sleep 5; done
appshot 76-bali-results 2; swipe_up; appshot 76-bali-results-2 2
# back to the defaults (your location, round trip) for the rest of the walkthrough
to_top; tap "^Start: " && sleep 2 && tap "^Choose Your location" && sleep 1
tap "^Finish: " && sleep 2 && tap "^Choose Back to the start" && sleep 1 && appshot 77-roundtrip-again 1
back
# An unfamiliar start typed in (26 Dec): Lorne on the Great Ocean Road, 45 min then half a day, there and back
open_link plan 4 && unlock && sleep 2
tap "^Start: " && sleep 2 && tap "Search a town or place" && adb shell input text "Lorne" && sleep 7 && appshot 95-plan-lorne-search 1 && choose "^Choose Lorne" "Where do you start"
seek "^45 min$" && sleep 1 && swipe_up; swipe_up; swipe_up; plan_it && sleep 8 && appshot 95-plan-lorne-45 2
to_top; seek "^Half day" && sleep 1 && swipe_up; swipe_up; swipe_up; plan_it && sleep 8 && appshot 95-plan-lorne-half 2 && swipe_up && appshot 95-plan-lorne-half-2 2
seek "^See the plan" && appshot 95-plan-lorne-outing 6 && back
to_top; tap "^Start: " && sleep 2 && tap "^Choose Your location" && sleep 1
back

# ---- Start-up responsiveness (Samsung freeze report, 24 Dec): with the sample journeys and explored
# roads loaded, reopen the app from cold and from the background and tap straight into each tab.
# Every tab must answer within a few seconds; the times go into the log and the help screen trace.
tab_ms() { # tap a tab right away, report how long until its screen shows the given text
  local t0=$(date +%s%N); tap "^$1" > /dev/null || true
  for i in $(seq 1 20); do
    if adb exec-out uiautomator dump /dev/tty 2>/dev/null | grep -Eq "$2"; then echo "$1 answered in $(( ($(date +%s%N) - t0) / 1000000 )) ms"; return 0; fi
    sleep 0.5
  done
  echo "::warning::$1 did not answer within 10 s after start-up"; return 1
}
adb shell am force-stop app.roadlesstravelled
adb shell am start -n app.roadlesstravelled/.MainActivity > /dev/null; sleep 3
tab_ms "Discover\|" "Discoveries nearby|Themed days|Thrifting day" | tee -a "$OUT/startup-check.txt"
tab_ms "Journeys" "Journeys|journal" | tee -a "$OUT/startup-check.txt"
tab_ms "Home\|" "explored|Loading your roads|out there|Open the live map|EXPLORE" | tee -a "$OUT/startup-check.txt"
appshot 58-cold-start-home 2
adb shell input keyevent KEYCODE_HOME; sleep 20
adb shell am start -n app.roadlesstravelled/.MainActivity > /dev/null; sleep 1
tab_ms "Discover\|" "Discoveries nearby|Themed days|Thrifting day" | tee -a "$OUT/startup-check.txt"
tab_ms "Home\|" "explored|Loading your roads|out there|Open the live map|EXPLORE" | tee -a "$OUT/startup-check.txt"
appshot 58-resume-home 3
open_link tracking-help 6; to_top; appshot 58-preflight 1; tap "^Show [0-9]+ that" && appshot 58-preflight-all 1
for i in 1 2 3 4 5 6; do maybe "^Show problem report" && break; swipe_up; done; appshot 58-problem-report 3
adb exec-out uiautomator dump /dev/tty 2>/dev/null | grep -o 'text="Launch [^"]*"' | head -3 | sed 's/&#10;/\n/g' >> "$OUT/startup-check.txt" || true
back

# zoomed right out (Kara's 1.0.66 video: whole-world view, nothing tappable): search a country, then tap away
tap "^Home\|" > /dev/null; sleep 2; to_map
if tap "Search a place or address|Search places"; then
  sleep 2; adb shell input text "Australia"; sleep 6; tap "^Go to Australia" ; sleep 6
  appshot 58-zoomed-out 1
  tab_ms "Discover\|" "Discoveries nearby|Themed days|Thrifting day" | sed 's/^/zoomed out: /' | tee -a "$OUT/startup-check.txt"
  tab_ms "Home\|" "explored|Loading your roads|out there|Open the live map|EXPLORE" | sed 's/^/zoomed out: /' | tee -a "$OUT/startup-check.txt"
fi

# ---- Community feed: post as test explorer A, approve as the test moderator, see it as explorer B ----
tap "^Feed\|" && appshot 50-feed-empty 4
tap "^(Test explorer A|Explorer A)" ; sleep 1
tap "^Post$|^Create a post" && sleep 3
tap "Search public places" && adb shell input text "Semaphore" && sleep 6 && appshot 51-post-mapped 1 && adb shell input keyevent $(printf "KEYCODE_DEL %.0s" $(seq 12)) && sleep 1 && adb shell input text "Second%sValley" && sleep 3 && tap "^Tag Second Valley" && sleep 2
appshot 51-post-new 1
tap "reviewed photo" && sleep 3
tap "Your story|Where you went and what you found" && adb shell input text "Clear%swater%sand%srock%spools%sby%sthe%sjetty,%sa%sgreat%sswim%sstop." && adb shell input keyevent KEYCODE_BACK && sleep 1
swipe_up; appshot 51-post-preview 2
swipe_up; tap "^Show this to other members"; sleep 1; appshot 51-post-consent 1
kb_down; seek "^Send for review" && sleep 3 && appshot 51-post-sent 2
tap "^My posts" && appshot 51-my-posts 2
to_top; tap "^Moderator" && appshot 52-review-queue 3
swipe_up; swipe_up; tap "^Approve" && sleep 2 && appshot 52-approved 1; to_top
tap "^(Test explorer B|Explorer B)" && sleep 2 && tap "^Posts$" ; appshot 53-feed-b 3
swipe_up; appshot 53-feed-b-2 2
tap "^Pin$" && sleep 2 && tap "^Want to go, " && sleep 1 && tap "^Done$" && sleep 1 && to_top && tap "^Pinned$" && appshot 53-saved-b 2
tap "^Posts$" && sleep 1 && tap "More: report, block or withdraw" && sleep 1 && appshot 53-post-menu 1
tap "^Report this post" && sleep 1 && tap "^Not this place" && sleep 2 && appshot 53-reported 2
to_top; tap "^Moderator" && appshot 52-review-reported 3
tap "^(Test explorer A|Explorer A)" && sleep 1 && tap "^My posts" && appshot 51-my-posts-approved 2 && tap "^Posts$"

# ---- Worldwide feed (25 Dec 14:30): search any place directly, no Change first; labelled test posts ----
fsearch() { no_keys; to_top; maybe "^Clear search$"; tap "Search any place, city or country" && for w in $1; do adb shell input text "$w"; sleep 1; done && sleep 9; }
to_top; tap "^Worldwide$" ; sleep 2; appshot 59-feed-region-all 2
swipe_up; appshot 59-feed-region-all-2 2; to_top
fsearch "Victor %sHarbour" && appshot 78-feed-search-victor 1 && tap "^Show posts from Victor Harbo" && sleep 2 && appshot 78-feed-victor 2
fsearch "Florence" && appshot 79-feed-search-florence 1 && tap "^Show posts from Florence, .*Italy" && sleep 2 && appshot 79-feed-florence 2
fsearch "Tuscany" && tap "^Show posts from Tuscany" && sleep 2 && appshot 79-feed-tuscany 2
fsearch "Siena" && tap "^Show posts from Siena" && sleep 2 && appshot 79-feed-siena 2
fsearch "Kyoto" && tap "^Show posts from Kyoto" && sleep 2 && appshot 80-feed-kyoto 2
fsearch "Peru" && tap "^Show posts from Peru" && sleep 2 && appshot 80-feed-peru-empty 2
fsearch "Hahndorf" && tap "^Show posts from Hahndorf" && sleep 2 && appshot 80-feed-hahndorf-empty 2 && swipe_up && appshot 80-feed-hahndorf-empty-2 1 && to_top
no_keys; to_top; browse && sleep 2 && appshot 59-feed-picker 1 && swipe_up && swipe_up && appshot 59-feed-picker-all 1 ; maybe "^Close place picker" ; sleep 1
fsearch "Ubud" && appshot 59-feed-picker-search 1 && tap "^Show posts from Ubud" && sleep 2 && appshot 59-feed-bali 2
swipe_up; appshot 59-feed-bali-2 2; to_top
no_keys; seek "^Tips: [1-9]" && sleep 3 && appshot 60-tips-thread 1
tap "Add a useful tip" && adb shell input text "Test%stip:%sthe%sbest%slight%sis%searly%smorning." && sleep 1 && tap "^Send$" && sleep 2 && appshot 60-tips-added 1
no_keys; back; to_top; tap "^Worldwide$" ; sleep 2; appshot 59-feed-cleared 1

# ---- Release blocker (25 Dec 15:31): verified-only recommendations, hidden gem nearby, report wrong place ----
geo_now; open_link gem-nearby 6 && appshot 81-gem-nearby 3 && swipe_up && appshot 81-gem-nearby-2 1
to_top; tap "#time-240" && sleep 4 && appshot 81-gem-halfday 1
seek "^Show me something different" && sleep 3 && to_top && appshot 81-gem-different 1
seek "^Report wrong place: " && sleep 2 && appshot 82-report-sheet 1 && tap "^Not what it says" && sleep 1 && tap "^Report and hide it" && sleep 3 && appshot 82-report-hidden 1
back; tap "^Discover\|" && sleep 3 && to_top && tap "^Nearby" ; to_top; appshot 83-discover-verified 4 && swipe_up && appshot 83-discover-verified-2 1
to_top; seek "^Also show [0-9]+ unverified" && sleep 2 && appshot 83-discover-unverified 1 && swipe_up && swipe_up && appshot 83-discover-unverified-2 1
to_top; seek "^Hide unverified map places" ; sleep 1
tap "^Lookouts$" && sleep 2 && appshot 83-discover-lookouts 1 && tap "^Everything$" ; sleep 1
open_link place-reports 4 && appshot 82-review-queue 1 && back
# the same screen from several regions (fixes the emulator's location for each), then home again
gem_at() { for i in 1 2 3; do adb emu geo fix $1 $2 > /dev/null 2>&1; sleep 2; done; open_link gem-nearby 8; appshot "84-gem-$3" 2; }
gem_at 138.6178 -35.5520 victor-harbor; gem_at 137.2100 -35.7700 kangaroo-island; gem_at 140.7400 -34.1800 riverland; gem_at 115.2625 -8.5069 ubud; gem_at 133.88 -23.70 alice-springs
# 18:50 QA: the whole outing (drive both ways, walk both ways, time there); half day; 4WD; and from a browsed
# map area (north Bali) while the phone is in Adelaide: the origin is chosen, never silently swapped
for i in 1 2 3; do adb emu geo fix 138.6007 -34.9285 > /dev/null 2>&1; sleep 2; done
open_link gem-nearby 8; tap "#time-240" && sleep 4 && appshot 84-gem-fit-halfday 1; tap "^Ordinary car" && sleep 4 && appshot 84-gem-4wd 1
back; tap "^Home\\|" ; to_map; tap "Search a place or address" && sleep 2 && adb shell input text "Munduk" && sleep 8 && tap "^Munduk" && sleep 8
open_link gem-nearby 8; tap "^This map area" && sleep 6 && appshot 84-gem-from-map-bali 1; back
for i in 1 2 3; do adb emu geo fix 138.80 -35.02 > /dev/null 2>&1; sleep 2; done; back

# ---- 18:31/18:38: My Pins as a tab, Save from a link (paste and the Android share sheet), world view ----
tap "^My Pins\|" && sleep 3 && appshot 87-pins-tab 3 && swipe_up && appshot 87-pins-tab-2 1 && to_top
tap "Show all pins on a map" && sleep 6 && appshot 87-pins-map 2 && tap "Show boards as a list" ; sleep 1
tap "^Add from link" && sleep 2 && adb shell input text "https://www.google.com/maps/place/Tegenungan+Waterfall/@-8.5752,115.2878,17z/data=!3m1!4b1!3d-8.5753556!4d115.2899169" && sleep 1 && appshot 88-add-link-paste 1
tap "^Continue" && sleep 6 && appshot 88-add-link-place 1 && swipe_up && appshot 88-add-link-board 1
tap "^Board Bali" ; tap "^Save Tegenungan" && sleep 4 && appshot 88-add-link-saved 2 ; back
# the real share sheet route: another app sends text/plain to Road Less Travelled
adb shell am start -W -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT "'https://www.instagram.com/reel/C1abcDEF/?igsh=abc'" -n app.roadlesstravelled/.MainActivity > /dev/null; sleep 6
appshot 89-share-instagram 1
fsearch2() { tap "Place, town or landmark" && for w in $1; do adb shell input text "$w"; sleep 1; done && sleep 8; }
fsearch2 "Tegenungan" && appshot 89-share-search 1
tap "^Keep it to find the location later|^Choose Tegenungan" ; sleep 3; appshot 89-share-after 2
adb shell am start -W -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT "'Piazzale Michelangelo https://maps.app.goo.gl/AbCdEf123'" -n app.roadlesstravelled/.MainActivity > /dev/null; sleep 8
appshot 89-share-maps-text 1; back
tap "^Home\|" ; sleep 2; tap "^Home\|" ; to_map; tap "Search a place or address" && sleep 2 && adb shell input text "Australia" && sleep 8 && tap "^Go to Australia" && sleep 8 && appshot 90-world-australia 3
adb shell input tap 707 1051 ; sleep 6; # a marker drawn on the map has no text to look for
 appshot 90-world-region-tap 2
back; back

# ---- 19:23 Samsung test: Instagram share -> Morialta -> board -> Open Instagram post -> swipe the photos; keyboard; Mount Barker ----
adb shell am start -W -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT "'https://www.instagram.com/share/reel/BAabc123XYZ?igsh=xyz'" -n app.roadlesstravelled/.MainActivity > /dev/null; sleep 6
tap "Place, town or landmark" && sleep 2 && appshot 91-keyboard-search 1 && adb shell input text "Morialta" && sleep 8 && appshot 91-search-morialta 1
tap "^Choose Morialta Conservation Park" ; sleep 2; appshot 91-chosen 1
swipe_up; tap "New board name" && sleep 2 && adb shell input text "Hills%sweekend" && sleep 1 && appshot 91-keyboard-newboard 1
tap "Your note" && sleep 2 && adb shell input text "Go%searly" && sleep 1 && appshot 91-keyboard-note 1
kb_down; swipe_up; tap "^Save Morialta" ; sleep 5; appshot 91-board-with-source 2
if tap "^Open Instagram post|Open the Instagram post|^Open Instagram"; then sleep 5; appshot 91-open-instagram 1; open_link pins 4; tap "Hills weekend" ; sleep 3; fi
if tap "^1 / |See all .* photos|^Photo of Morialta"; then sleep 5; appshot 92-gallery-1 1; adb shell input swipe 900 700 150 700 300; sleep 2; appshot 92-gallery-2 1; tap "^Next photo" ; sleep 2; appshot 92-gallery-3 1; back; else appshot 92-no-gallery-button 1; fi
open_link add-link 5; adb shell input text "Mount%sBarker%sSummit" ; tap "^Continue" ; sleep 9; appshot 93-mount-barker-search 1; back
open_link scenic-drives 5 && appshot 94-scenic-drives 1 && swipe_up && appshot 94-scenic-drives-2 1
# back only if the gallery opened: a back from the list itself leaves the page (build 107)
to_top; if seek "^1 / |See all .* photos|^Photo of "; then sleep 4; appshot 94-drive-gallery 1; adb shell input swipe 900 700 150 700 300; sleep 2; appshot 94-drive-gallery-2 1; back; fi
tap "^Coastal roads" ; sleep 1; tap "^45 min" ; sleep 1; appshot 94-scenic-coast-45 1; to_top; tap "^All$" ; tap "^Any time" ; back

# ---- 26 Dec: zoomable gallery on Android (double-tap in, drag around, double-tap out, then swipe on) ----
# both taps in one adb shell so they land inside the double-tap window; the counter must not move while zoomed
gcount() { adb exec-out uiautomator dump /dev/tty 2>/dev/null | grep -o 'text="[0-9]* / [0-9]*"' | head -1; }
dtap() { adb shell "input tap $1 $2; input tap $1 $2"; sleep 2; }
open_link scenic-drives 5; to_top
if seek "^1 / |See all .* photos|^Photo of "; then
  sleep 4; appshot 96-gallery-normal 1; echo "before zoom: $(gcount)" > "$OUT/gallery-zoom-check.txt"
  dtap 540 700; appshot 96-gallery-zoomed 1
  adb shell input swipe 700 700 300 760 400; sleep 2; appshot 96-gallery-zoomed-drag 1; echo "zoomed, after a drag: $(gcount)" >> "$OUT/gallery-zoom-check.txt"
  dtap 540 700; appshot 96-gallery-zoomed-out 1
  adb shell input swipe 900 700 150 700 300; sleep 2; appshot 96-gallery-next-after-zoom 1; echo "after zoom out and a swipe: $(gcount)" >> "$OUT/gallery-zoom-check.txt"
  back
else appshot 96-gallery-no-button 1; fi
back
# ---- 26 Dec: the Feed's region shortcuts (regions people posted from) and an honest empty region ----
to_tabs; tap "^Feed\|" && sleep 3; to_top; tap "^Worldwide$" ; sleep 2; appshot 96-feed-regions 1
if tap "^Region: South Australia"; then sleep 2; appshot 96-feed-region-sa 1; fi
to_top; if tap "^Region: Bali"; then sleep 2; appshot 96-feed-region-bali 1; fi
no_keys; to_top; browse && sleep 2 && appshot 96-feed-region-picker 1; maybe "^Close place picker" ; sleep 1
fsearch "Hahndorf" && tap "^Show posts from Hahndorf" && sleep 2 && appshot 96-feed-region-empty 2
to_top; tap "^Worldwide$" ; sleep 1

# ---- Themed days and the discovery catalogue ----
to_tabs; tap "^Discover\|" && sleep 3 && to_top && tap "^Nearby" ; to_top; appshot 54-themed-days 3
open_link catalogue 5 && appshot 55-catalogue 2 && tap "Show coverage" && appshot 55-coverage 2
swipe_up; swipe_up; appshot 55-catalogue-list 2; back
open_link "catalogue?group=thrift" 5 && swipe_up && appshot 55-catalogue-thrift 2 && back
open_link "catalogue?group=cafe" 5 && swipe_up && appshot 55-catalogue-cafes 2 && back
open_link "plan?theme=cafes" 4 && unlock && sleep 2 && appshot 56-cafe-plan 2
swipe_up; swipe_up; swipe_up; plan_it && sleep 5
plan_wait
appshot 56-cafe-results 2; swipe_up; appshot 56-cafe-results-2 2
seek "^See the plan" && appshot 56-cafe-outing 6 && swipe_up && appshot 56-cafe-outing-2 2 && back
back
open_link "plan?theme=markets" 4 && unlock && sleep 2
swipe_up; swipe_up; swipe_up; plan_it && sleep 5
plan_wait
appshot 57-markets-results 2
back
# back out of the planner screens to the tabs (relaunching if back left the app)
back; back; adb shell am start -W -n app.roadlesstravelled/.MainActivity > /dev/null; sleep 4

adb shell cmd uimode night yes; sleep 3
to_tabs; tap "^Journeys\|" && appshot 27-journeys-dark 5
open_link stats 5 && appshot 28-passport-dark 3; back; to_tabs
tap "^Discover\|" && appshot 29-discoveries-dark 5
tap "^Home\|" && sleep 1 && tap "^Home\|" && appshot 29-home-dark 5
adb shell cmd uimode night no
# large text (older first-time users): Home, Passport and Discover at 130 % font size
adb shell settings put system font_scale 1.3; sleep 5; to_tabs
tap "^Home\|" && sleep 1 && tap "^Home\|" && appshot 59-large-home 6 && swipe_up && appshot 59-large-home-2 2
open_link stats 5 && appshot 59-large-passport 3; back; to_tabs
tap "^My Pins\|" && appshot 59-large-pins 4
tap "^Discover\|" && appshot 59-large-discover 4
adb shell settings put system font_scale 1.0; sleep 4
# ---- 26 Dec: the floating tab bar on every primary tab; the last card scrolls clear of it ----
end_of_list() { for i in 1 2 3 4 5 6 7 8 9 10; do adb shell input swipe 540 1900 540 500 250; done; sleep 2; }
# each tab opened by its link (the screen before may be a page without the bar), then its own tab tapped
tab97() { open_link "$1" 4; tap "^$2\\|" > /dev/null; sleep 3; }
tab97 feed Feed && appshot 97-nav-feed 1 && end_of_list && appshot 97-nav-feed-end 1
tab97 discoveries Discover && appshot 97-nav-discover 1 && end_of_list && appshot 97-nav-discover-end 1
tab97 boards "My Pins" && appshot 97-nav-pins 1 && end_of_list && appshot 97-nav-pins-end 1
tab97 journeys Journeys && appshot 97-nav-journeys 1
tab97 profile Profile && end_of_list && appshot 97-nav-profile-end 1
tab97 "" Home && appshot 97-nav-home 2
adb shell cmd uimode night yes; sleep 3; tab97 boards "My Pins"; appshot 97-nav-pins-dark 2; tab97 "" Home; appshot 97-nav-home-dark 2; adb shell cmd uimode night no; sleep 2
# the map with its controls while recording (the bar must not cover follow/record buttons or the map credit)
open_link "track?action=start" 10 && appshot 97-nav-recording-map 2 && open_link "track?action=stop" 8
# colour palettes (Profile → Change how I look): the picker, then each palette on Journeys and Home, light and dark; back to Forest
open_link "settings/look" 4; end_of_list; tap "^More colours" || true; end_of_list; seek_up "^Forest colours" ; sleep 1; appshot 98-colours-picker 1
for pal in Coastal Outback Sunset; do
  open_link "settings/look" 4; end_of_list; tap "^More colours" || true; end_of_list; seek_up "^$pal colours" && sleep 1 && appshot "98-colours-$pal-picker" 1
  tab97 journeys Journeys && appshot "98-colours-$pal-journeys" 2
  tab97 "" Home && appshot "98-colours-$pal-home" 2
  adb shell cmd uimode night yes; sleep 3; tab97 journeys Journeys; appshot "98-colours-$pal-journeys-dark" 2; adb shell cmd uimode night no; sleep 2
done
open_link "settings/look" 4; end_of_list; tap "^More colours" || true; end_of_list; seek_up "^Forest colours" && sleep 1 && appshot 98-colours-forest-again 1
# a trip's postcard, made and sent for real: the finished picture itself is checked (99-postcard-check.txt)
. "$DIR/postcard-check.sh"
kill $GEO 2>/dev/null || true

adb logcat -d > "$OUT/logcat-full.txt"
grep -iE "WidgetHost|widget|glance|ReactNativeJS|\[places\]|\[sample\]|AndroidRuntime|FATAL" "$OUT/logcat-full.txt" | tail -400 > "$OUT/logcat.txt" || true
# automatic recording in the background, as on Kara's Samsung (report: auto-report.txt)
. "$DIR/auto-drive.sh"
ls -la "$OUT"
