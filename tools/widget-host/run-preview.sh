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
# Everything pressed or looked for goes through these, with the pattern written out as "…" beside them: a test
# (src/core/__tests__/liveTestFlows.test.ts) reads them and checks each is still in the app. An id ("#tab-feed") beats words.
# how many so far: read from the list, as a miss inside `… | tee` happens in a copy of this shell
missed() { local n; n=$(grep -c '' "$OUT/missed/index.txt" 2>/dev/null); echo "${n:-0}"; }
dump() { rm -f /tmp/ui.xml; adb shell rm -f /sdcard/ui.xml; adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1; adb pull /sdcard/ui.xml /tmp/ui.xml > /dev/null 2>&1; }
at() { python3 "$DIR/ui.py" /tmp/ui.xml "$1" 2>/dev/null; } # where it is in the last look, or nothing
# not on screen: every one is listed at the end; the first 80 with what was there instead, so it can be read without a re-run
miss() {
  local n; n=$(printf '%02d' $(( $(missed) + 1 ))); mkdir -p "$OUT/missed"
  echo "$n: $1 (after $STEP)" | tee -a "$OUT/missed/index.txt"
  if [ "$(missed)" -le 80 ]; then adb exec-out screencap -p > "$OUT/missed/$n.png" 2>/dev/null; cp /tmp/ui.xml "$OUT/missed/$n.xml" 2>/dev/null; fi
  return 1
}
STEP=start; BEGAN=$SECONDS; TOLD=; CRASHED=0
# This app closing by itself, or not answering, as Android's own log says it. The test app beside it (its name ends in .widgethost) and
# Google's apps don't count. Read after every picture, so nothing is lost when the log fills up or is emptied
FELL='Process: app\.roadlesstravelled(:[^,]*)?, PID|>>> app\.roadlesstravelled(:[^ ]*)? <<<' # after "FATAL EXCEPTION", or in Android's own report of a fault in built-in code
STUCK='ANR in app\.roadlesstravelled([^.A-Za-z0-9_]|$)'
adb logcat -G 16M > /dev/null 2>&1 || true
read_log() {
  local f; { cat "$OUT/crashes.txt"; timeout 60 adb logcat -d -e "$FELL|$STUCK" | grep -v "^-----"; for f in logcat-full auto-logcat-full; do grep -hE "$FELL|$STUCK" "$OUT/$f.txt"; done; } 2>/dev/null | tr -d '\r' | awk '!seen[$0]++' > /tmp/crashes.txt
  if [ -s /tmp/crashes.txt ]; then cp /tmp/crashes.txt "$OUT/crashes.txt"; fi
}
# said once before the long part at the end and again when everything is over; a warning only for what is new
tell() {
  local n c a; n=$(missed); read_log; c=$(grep -cE "$FELL" /tmp/crashes.txt); a=$(grep -cE "$STUCK" /tmp/crashes.txt); CRASHED=$c
  echo "---- the tour took $(( (SECONDS - BEGAN) / 60 )) minutes; $n steps missed:"; cat "$OUT/missed/index.txt" 2>/dev/null
  echo "---- the app crashed $c times and stopped answering $a times"
  [ "$TOLD" = "$n $c $a" ] && return 0; TOLD="$n $c $a"
  [ "$n" = 0 ] || echo "::warning::the tour missed $n steps, see missed/index.txt"
  [ "$c" = 0 ] || echo "::error::the app crashed $c times (FATAL EXCEPTION), see crashes.txt"
  [ "$a" = 0 ] || echo "::warning::the app stopped answering $a times (ANR), see crashes.txt"
  return 0
}
# however the script ends: a crash fails it
trap 'code=$?; tell; [ "$CRASHED" = 0 ] || [ $code != 0 ] || code=1; exit $code' EXIT
tap() { # the first element whose text, label or id matches; three looks, then it is a miss
  local k xy; for k in 1 2 3; do dump; if xy=$(at "$1"); then adb shell input tap $xy; return 0; fi; [ $k = 3 ] || sleep 1; done; miss "$1"
}
# tap it if it is there right now; not a miss if it isn't
maybe() { dump; local xy; if xy=$(at "$1"); then adb shell input tap $xy; sleep 1; return 0; fi; return 1; }
has() { dump; at "$1" > /dev/null; }
wait_for() { local end=$(( SECONDS + ${2:-60} )); while :; do has "$1" && return 0; [ $SECONDS -ge $end ] && return 1; sleep 3; done; }
# along the page's edge: a swipe across the middle can move a slider or a row of photos
to_top() { for k in 1 2 3 4 5 6; do adb shell input swipe 24 700 24 2000 150; done; sleep 1; }
swipe_up() { adb shell input swipe 24 1900 24 700 400; sleep 2; }
scroll_for() { # pattern, from y, to y
  local k xy; for k in 1 2 3 4 5 6; do dump; if xy=$(at "$1"); then adb shell input tap $xy; return 0; fi; [ $k = 6 ] || { adb shell input swipe 24 "$2" 24 "$3" 400; sleep 1; }; done; miss "$1"
}
# scroll down until it is there and clear of the floating tab bar, without pressing it
bring() {
  local k xy; for k in $(seq 24); do dump; if xy=$(at "$1") && [ "${xy#* }" -lt 1900 ]; then return 0; fi; adb shell input swipe 24 1800 24 700 400; sleep 1; done; miss "$1"
}
# not where the feed was left, nor from the top down, as far as bring looks: something still there is a miss, and so is a
# page that can't be read or isn't the feed (three looks each), as nothing was seen to be gone
gone_from_feed() {
  local k n; for k in $(seq 25); do
    for n in 1 2 3; do dump; at "#feed-list" > /dev/null && break; [ $n = 3 ] && { miss "the feed, to see that $1 is gone"; return 1; }; sleep 1; done
    at "$1" > /dev/null && { miss "$1 to be gone from the feed"; return 1; }
    if [ $k = 1 ]; then feed; else swipe_up; fi
  done; return 0
}
seek() { scroll_for "$1" 1600 700; }    # further down the page
seek_up() { scroll_for "$1" 700 1600; } # above what is on screen
geo_now() { for k in 1 2 3; do adb emu geo fix "${1:-138.80}" "${2:--35.02}" > /dev/null 2>&1; sleep 2; done; }
# close the keyboard if it is up: a scroll that starts on it types letters into the search box instead
no_keys() { adb shell dumpsys input_method 2>/dev/null | grep -q "mInputShown=true" && { adb shell input keyevent KEYCODE_BACK; sleep 1; }; return 0; }
back() { adb shell input keyevent KEYCODE_BACK; sleep 2; }
# is the app what the phone shows? With the "/": its own pages and sheets, not the test app beside it, and not Android's
# "app.roadlesstravelled keeps stopping"
in_front() { FRONT=$(adb shell dumpsys window 2>/dev/null | grep -m1 mCurrentFocus | tr -d '\r'); case "$FRONT" in *" app.roadlesstravelled/"*) return 0;; esac; return 1; }
# back out of stacked screens until the tab bar shows
to_tabs() { for k in 1 2 3 4 5 6; do in_front || { adb shell am start -W -n app.roadlesstravelled/.MainActivity > /dev/null; sleep 4; }; has "#tab-discover" && return 0; back; done; }
# A picture of the app. If something else is in front (it crashed, and this is the phone's own home screen) that is a miss;
# between two pages nothing is in front for a moment, so it looks again. "away": this picture is meant to show something else
appshot() {
  local ok=; sleep "${2:-3}"; [ "${3:-}" = away ] || in_front || ok=no
  adb exec-out screencap -p > "$OUT/$1.png"; read_log
  if [ "$ok" = no ]; then sleep 1; in_front || { sleep 1; in_front; } || { dump; miss "the app in front, for $1 (instead: ${FRONT#*mCurrentFocus=})"; STEP="$1"; return 1; }; fi
  STEP="$1"
}
open_link() { adb shell am start -W -a android.intent.action.VIEW -d "roadlesstravelled://$1" app.roadlesstravelled > /dev/null; sleep "${2:-4}"; }
type_in() { adb shell input text "$1"; }
night() { adb shell cmd uimode night "$1"; sleep 3; }
to_map() { maybe "#home-map" && sleep 3; }
# choose a search result in a sheet the way a person does; if that first tap only closed the keyboard, say so in the
# report (an app problem to fix) and tap once more so the walkthrough carries on
choose() {
  # inside a pop-up sheet Android slides the whole window up over the keyboard, but the screen layout
  # (what uiautomator and TalkBack read) keeps the unmoved positions, about 750 px lower (build 107,
  # 72-start-search-ui.xml against 72-start-search.png): a tap there lands on the keyboard. Closing
  # the keyboard first puts the sheet back where the layout says it is.
  sleep 2; no_keys
  tap "$1" || return 1; sleep 2
  if has "$2"; then echo "$1: still open after the first tap" >> "$OUT/sheet-taps.txt"; tap "$1"; sleep 2
  else echo "$1: chosen with the first tap" >> "$OUT/sheet-taps.txt"; fi
}
# ---- the planner ----
# a locked Wanderer screen: open the features with the test build's own switch, and come back
# (the switch by its label: the words beside it start the same and do nothing when pressed)
unlock() { if has "Part of Wanderer"; then tap "^See what Wanderer adds"; sleep 4; seek "\|Open every Wanderer feature\$"; sleep 1; back; sleep 1; fi; return 0; }
plan_open() { open_link "plan?minutes=$1${2:-}" 5; unlock; }
# its button, above or below what is on screen ("Plan again" once there are results), then its answer
plan_it() {
  local k; for k in 1 2 3 4; do maybe "#plan-go" && break; adb shell input swipe 24 1600 24 800 400; sleep 1; [ $k = 4 ] && { to_top; seek "#plan-go" || return 1; }; done
  sleep 4; wait_for "Outings worth the trip|Stops on the way|Nothing worthwhile fits|Enough for a quick look|The drive alone is longer|Choose a start above" "${1:-150}" || { miss "the planner's answer"; return 1; }
  if has "Choose a start above"; then miss "the planner's answer (it said it has no start)"; return 1; fi # an error, not an answer
}

# the emulator image starts with location switched off
adb shell cmd location set-location-enabled true || adb shell settings put secure location_mode 3 || true
adb shell appops set app.roadlesstravelled android:mock_location allow > /dev/null 2>&1 || true
# keep the emulator's GPS fed (Adelaide Hills) so "where am I" answers quickly
( for i in $(seq 1 150); do adb emu geo fix 138.80 -35.02 > /dev/null 2>&1; sleep 2; done ) &
GEO=$!
adb shell am start -W -n app.roadlesstravelled/.MainActivity > /dev/null
sleep 8
# the help page opened above is still on top of the welcome page: back to it first
for k in 1 2 3; do has "#welcome-go" && break; adb shell input keyevent KEYCODE_BACK; sleep 2; adb shell am start -W -n app.roadlesstravelled/.MainActivity > /dev/null; sleep 4; done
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
# the words on the widgets themselves, as somebody would read them on their home screen
says() { dump; python3 -c 'import sys, xml.etree.ElementTree as E; print(" / ".join(dict.fromkeys(t for n in E.parse("/tmp/ui.xml").iter("node") if (t := (n.get("text") or "").strip()))) or "nothing")' 2>/dev/null || echo "nothing"; }
# what is kept in the storage: state, metres (worked out when the trip ends, so 0 until then) and how many positions. Read on this computer, with its unwritten part (-wal), as the practice phone may have no sqlite3 of its own
rows() { local d=/tmp/rlt-rows; rm -rf $d; mkdir -p $d; for f in "" -wal; do adb pull "/data/data/app.roadlesstravelled/files/SQLite/roadlesstravelled.db$f" "$d/a.db$f" > /dev/null 2>&1; done
  python3 -c 'import sqlite3; print("|".join(map(str, sqlite3.connect("/tmp/rlt-rows/a.db").execute("select status, round(distance_m), (select count(*) from points where journey_id = journeys.id) from journeys order by started_at desc limit 1").fetchone() or ["no trip"])))' 2>&1 | tail -1; }
adb shell am start -W -a android.intent.action.VIEW -d "roadlesstravelled://track?action=start" app.roadlesstravelled > /dev/null
appshot 4-recording-app 15
adb shell input keyevent KEYCODE_HOME; sleep 6
shot 4-recording-small "$SMALL"; echo "at first, the small widgets say: $(says)" > "$OUT/4-widgets-say.txt"; shot 4-recording-large "$LARGE"; echo "at first, the large ones say: $(says)" >> "$OUT/4-widgets-say.txt"
echo "at first: $(rows)" > "$OUT/4-widgets.txt"
sleep 100; adb shell cmd uimode night yes; sleep 3
shot 4-recording-later-small "$SMALL"; echo "two minutes on, the small widgets say (the distance should have moved): $(says)" >> "$OUT/4-widgets-say.txt"
shot 4-recording-later-large "$LARGE"; echo "two minutes on, the large ones say (the distance should have moved): $(says)" >> "$OUT/4-widgets-say.txt"
echo "two minutes on, more positions kept (the metres stay 0 until the end): $(rows)" >> "$OUT/4-widgets.txt"; cat "$OUT/4-widgets-say.txt" >> "$OUT/4-widgets.txt"; rm "$OUT/4-widgets-say.txt"
adb shell cmd uimode night no; sleep 3; shot 4-recording-stop "RoadTracker:260x90"
if tap "^Stop"; then sleep 12; adb exec-out screencap -p > "$OUT/4-recording-stopped-app.png"; echo "after the widget's own Stop: $(rows)" >> "$OUT/4-widgets.txt"; else echo "NO STOP on the widget" >> "$OUT/4-widgets.txt"; fi
kill $MOVE 2>/dev/null || true; adb shell input keyevent KEYCODE_HOME; sleep 6
shot 4-recording-over "$SMALL"; cat "$OUT/4-widgets.txt"
[ "${WIDGETS_ONLY:-}" = true ] && { adb logcat -d | grep -iE "widget|glance|ReactNativeJS|AndroidRuntime|FATAL" | tail -600 > "$OUT/logcat.txt"
  # a trip that never started, or a Stop that did nothing, is a failure, not a set of pictures
  grep -q "^at first: recording|" "$OUT/4-widgets.txt" && grep -q "^two minutes on.*: recording|" "$OUT/4-widgets.txt" && grep -q "own Stop: [a-z]" "$OUT/4-widgets.txt" && ! grep -q "own Stop: recording|" "$OUT/4-widgets.txt" && exit 0
  echo "FAIL: the widgets were not seen through a whole trip"; exit 1; }
( for i in $(seq 1 150); do adb emu geo fix 138.80 -35.02 > /dev/null 2>&1; sleep 2; done ) &
GEO=$!
adb shell am start -W -n app.roadlesstravelled/.MainActivity > /dev/null; sleep 5
# Home: the parked, cold-launch page (the photo of the week, your map, Take me there)
appshot 4-home 20
adb shell input swipe 540 1700 540 500 600; sleep 2; appshot 4-home-2 2
adb shell input swipe 540 700 540 1900 300; sleep 1
tap "^Photo of the week" && appshot 7-place 5 && tap "^Close" && sleep 1
to_map
appshot 5-explore-start 8
# bring the map in close the way a person would: search a real place (Morialta, Adelaide foothills)
if tap "Search a place or address"; then
  sleep 2; type_in "Morialta%sConservation%sPark"; sleep 6
  appshot 5-search 0
  no_keys; tap "^Go to Morialta" && appshot 5-destination 10
  tap "Clear destination"; sleep 4
fi
appshot 5-explore-local 10
wander_on() { tap "^What the map shows" && sleep 1 && tap "^Wander" && sleep 2; }
wander_on && appshot 6-wander 30
tap "^Stop wandering" && sleep 3
# Back on the map goes Home; back on Home leaves the app (never reopens first-time setup)
back; appshot 8-back-home 1
back; appshot 8-after-back 1 away
adb shell am start -W -n app.roadlesstravelled/.MainActivity > /dev/null; sleep 6
night yes
appshot 9-home-dark 8
to_map
appshot 9-explore-dark 10
wander_on && appshot 9-wander-dark 10 && tap "^Stop wandering"
night no

# ---- The rest of the app, with the emulator build's sample journeys and places ----
open_link brand 4 && appshot 4-brand 2 && swipe_up && appshot 4-brand-2 1; back
# sample journeys need their roads downloaded and matched first (logged when ready)
for i in $(seq 1 36); do adb logcat -d | grep -q "\[sample\] sample journeys ready" && break; sleep 5; done
to_tabs; tap "#tab-home"; sleep 2; to_map
tap "^What the map shows" && appshot 10-explore-layers 3 && tap "^What the map shows"
tap "^More ways to explore" && appshot 11-more-ways 2 && back
to_tabs; tap "#tab-journeys" && appshot 12-journeys 6
swipe_up; appshot 12-journeys-more 2; to_top
# a day: its card, what it opens to, one of its trips, and what a trip was for
if seek "#day-open"; then
  sleep 2; appshot 14-day-sheet 1
  tap "^Purpose: " && appshot 13-purpose-sheet 3 && back
fi
to_tabs; to_top; if seek "#day-open"; then sleep 2; seek "^[A-Z][^|]*, [0-9]{1,2}:[0-9]{2}" && appshot 14-journey-detail 8 && swipe_up && appshot 14-journey-detail-2 2; fi
# the map of one day, month or all time
to_tabs; to_top; if tap "#journeys-more"; then
  sleep 1; appshot 85-journeys-more-sheet 1
  seek "^Pick a day" && sleep 2 && appshot 86-journeys-calendar 1
  tap "^Show This month" && sleep 1; maybe "^Show on the map|^Done$"; sleep 4; to_tabs; tap "#tab-home"; sleep 2; to_map; appshot 85-map-month 3
fi
tap "^Change the time shown" && sleep 2 && appshot 85-range-sheet 1 && tap "^Show Yesterday" && sleep 4 && appshot 85-map-yesterday 1
tap "^Change the time shown" && sleep 2 && tap "^Show All time" && sleep 4 && appshot 85-map-all-time 2
# each day, week, month and year as a picture
open_link life 5 && appshot 12-life 3 && tap "^Month$" && appshot 12-life-month 4 && tap "^Year$" && appshot 12-life-year 4 && swipe_up && appshot 12-life-year-2 2
# Discover: its front, then everything near you (the first download for an area can take a minute on the free server)
to_tabs; tap "#tab-discover" && appshot 15-discover 6
tap "#discover-more" && appshot 15-discover-more 2 && back
tap "#discover-below" && appshot 15-discover-list 3; tap "#tab-discover"
tap "#discover/dirt" && appshot 15-discover-dirt 5 && tap "#discover-below" && appshot 15-discover-dirt-list 5; tap "#discover/dirt"
browse_all() { to_tabs; tap "#tab-discover"; sleep 2; to_top; maybe "#discover-front"; tap "#discover-more"; sleep 1; tap "#discover-browse" && sleep 3; }
browse_all && wait_for "^Take me there" 60
appshot 15-discoveries-nearby 3; swipe_up; appshot 15-discoveries-nearby-2 2
open_link "discoveries?tab=wish" 4 && appshot 16-want-to-go 2
open_link "discoveries?tab=been" 4 && appshot 17-been-there 2
open_link "discoveries?tab=community" 6 && appshot 43-inspiration 3 && swipe_up && appshot 43-inspiration-2 3 && seek_up "^Adelaide Hills" && appshot 43-inspiration-hills 3
# the Passport
open_link stats 6 && appshot 18-passport 4
swipe_up; appshot 19-passport-2 2; swipe_up; appshot 19-passport-3 2
seek "^See all stamps" && sleep 2; seek "Collected$|Not yet collected$" && appshot 20-patch-detail 3 && tap "^Close" && sleep 1
back; open_link insights 5 && appshot 21-insights-locked 2 && unlock && appshot 22-insights 4 && swipe_up && appshot 22-insights-2 2
back
# the planner: a bigger budget, and hills chosen behind More
plan_open 240 && appshot 23-plan 2 && tap "^More time" && sleep 1 && appshot 23-plan-budget 1
swipe_up; appshot 23-plan-2 1
tap "#plan-more" && sleep 1 && seek "^Hills & mountains" && sleep 1 && appshot 23-plan-3 1; seek_up "#plan-more"
if plan_it; then
  appshot 24-plan-results 2; swipe_up; appshot 24-plan-results-2 2
  seek "^See the plan" && appshot 24-outing 6 && swipe_up && appshot 24-outing-2 2 && swipe_up && appshot 24-outing-3 2 && back
fi
# the saved sample outings (built from real places), under "Days you've planned": the stops to tick off
saved_day() { plan_open 240; for k in 1 2 3 4; do swipe_up; done; }
saved_day; if seek "Mount Lofty Botanic Garden"; then appshot 24-saved-outing 6; swipe_up; appshot 24-saved-outing-2 2; fi
saved_day; if seek "Second Falls, Waterfall Gully"; then appshot 44-hills-outing 6; swipe_up; appshot 44-hills-outing-2 2; swipe_up; appshot 44-hills-outing-3 2; fi
# themed day: an op-shop day on Saturday (real OpenStreetMap places near the emulator's location)
plan_open 240 "\\&theme=thrift"; appshot 47-thrift-interests 1
seek "#plan-more" && sleep 1 && seek "^Saturday" && appshot 47-thrift-plan 2; seek_up "#plan-more"
if plan_it; then appshot 47-thrift-results 2; swipe_up; appshot 47-thrift-results-2 2; seek "^See the plan" && appshot 47-thrift-outing 6 && swipe_up && appshot 47-thrift-outing-2 2; fi
# shared adventures: the editorial sample route and its directions
open_link "route/adv:hills-summit-loop" 6 && appshot 45-shared-adventure 2 && swipe_up && appshot 45-shared-adventure-2 2 && swipe_up && appshot 45-shared-adventure-3 2
to_tabs; tap "#tab-profile" && appshot 25-profile 4
open_link settings/look 4 && appshot 25-my-look 1 && back
open_link wanderer 4 && appshot 26-wanderer 4 && swipe_up && appshot 26-wanderer-2 2 && back
# ---- Purposes, walks, adventures, memories and recap, Hidden Gems ----
to_tabs; tap "#tab-home"; sleep 2; to_map
tap "#map-start" && appshot 30-start-sheet 3 && back
open_link purposes && appshot 31-purposes 1 && swipe_up && swipe_up && appshot 31-purposes-2 1 && seek "^Show my roads by purpose" && appshot 32-purpose-map 12
to_tabs; tap "#tab-journeys"; sleep 2; to_top
tap "#journeys-more" && sleep 1 && seek "^Walks$" && appshot 33-walks 3 && seek "#day-open" && sleep 2 && seek "^[A-Z][^|]*, [0-9]{1,2}:[0-9]{2}" && appshot 34-walk-detail 8
to_tabs; to_top; maybe "Show everything$"
open_link adventures 6 && appshot 35-adventures 2 && swipe_up && appshot 35-adventures-2 2 && back
open_link challenge-new && appshot 36-custom-challenge 2 && back
open_link memories 6 && appshot 37-memories 2 && swipe_up && appshot 37-memories-2 2; to_top
seek " recap$" && appshot 38-recap 4 && adb shell input swipe 950 1200 120 1200 250 && appshot 38-recap-2 2 && adb shell input swipe 950 1200 120 1200 250 && appshot 38-recap-3 2 && back
back
open_link gems && appshot 39-gems 2 && tap "^Review queue" && appshot 40-gems-review 2 && back
open_link auto-recording && appshot 41-auto-recording 2 && back
open_link "discoveries?tab=been" 4 && seek "Morialta Falls" && appshot 42-discovery-gem-button 3 && swipe_up && appshot 42-discovery-2 2

# ---- My Pins: the photos, the boards, one board (places, map, days), planning from it, saving to a board ----
# Sample boards (named "(sample)") come from sampleData.ts in this emulator build only.
boards() { open_link boards 4; to_top; } # the boards are the paper labels along the top
open_link boards 5 && appshot 60-pins 3
boards && appshot 60-pins-boards 1
seek "Adelaide Hills escapes" && appshot 61-board 5 && swipe_up && appshot 61-board-2 2 && to_top
tap "^More for this board" && sleep 1 && tap "^Its days" && appshot 62-board-days 2; to_top; tap "^Back to the board"
if tap "^More for this board" && sleep 1 && tap "^Plan a day out"; then
  sleep 6; appshot 63-board-plan-page 1
  seek "#board-plan" && sleep 5 && appshot 63-board-plan 2 && swipe_up && appshot 63-board-plan-2 2
  seek "#board-plan-save" && appshot 63-board-outing 5
fi
boards; if seek "Bali [0-9]{4}"; then
  sleep 3; tap "^More for this board" && sleep 1 && tap "^Its days" && appshot 64-bali-days 3; to_top; tap "^Back to the board"
  # the board as days: the board's own days, a split from one base, then a road trip
  tap "^More for this board" && sleep 1 && appshot 64-board-more 1 && tap "^Plan it as days" && sleep 6 && appshot 95-plan-board-mydays 1
  seek "^My days" && sleep 1; seek "#board-plan" && sleep 5 && appshot 95-plan-board-mydays-result 2 && swipe_up && appshot 95-plan-board-mydays-result-2 2; to_top
  tap "^A few days" && sleep 1 && appshot 95-plan-board-split 1
  seek "^Move on each day" && sleep 1; seek "#board-plan" && sleep 5 && appshot 95-plan-board-roadtrip 2 && swipe_up && appshot 95-plan-board-roadtrip-2 2; to_top
  seek "^Stay in one place" && sleep 1; seek "#board-plan" && sleep 5 && appshot 95-plan-board-split-result 2 && swipe_up && appshot 95-plan-board-split-result-2 2
  # put the split on the board: the sample board already has days, so it asks first (never left up for the steps after this)
  seek "#board-days-save" && sleep 2 && tap "^Arrange$" && sleep 4 && appshot 95-plan-board-days-saved 2; has "^Arrange the board" && back
fi
# save a nearby place from Discover to a board
browse_all && seek "^Save$" && appshot 65-pin-picker 2; maybe "^(Done|Not now)$"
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
seek "Adelaide Hills escapes" && appshot 70-recording-board 4 && back
to_tabs; tap "#tab-home"; sleep 2 && appshot 70-recording-back 1
echo "after My Pins and back: $(rec_line)" >> "$OUT/70-recording-report.txt"
plan_open 240; appshot 70-recording-plan 2; back
echo "after the planner and back: $(rec_line)" >> "$OUT/70-recording-report.txt"
to_tabs; tap "#tab-feed" ; sleep 4; appshot 71-feed-my-pins 2; tap "#tab-pins" && appshot 71-feed-to-pins 3
tap "#tab-home" ; sleep 3; appshot 70-recording-still 2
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
to_tabs; tap "#tab-home" ; sleep 2; to_map
if tap "#map-start"; then
  sleep 2; tap "#start-walk"; sleep 45; appshot 72-walk-recording 1
  echo "recording: $(wq "select activity, status, (select count(*) from points where journey_id=id) from journeys where status='recording'")" >> "$W"
  # Android closes the app mid-walk; it must open again on the walk, not a blank screen
  adb shell input keyevent KEYCODE_HOME; sleep 2
  adb shell "kill -9 \$(pidof app.roadlesstravelled)" > /dev/null 2>&1; sleep 2
  adb shell am start -W -n app.roadlesstravelled/.MainActivity | grep -E "TotalTime" >> "$W"; appshot 72-walk-reopened-3s 3; appshot 72-walk-reopened 6
  tap "#rec-finish" && appshot 72-walk-confirm 1
  tap "#rec-save-walk" && appshot 72-walk-saved-1s 1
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
# 2. One way from the Fleurieu (Goolwa) to Adelaide in 2 h with Hills & mountains. The ends are chosen behind More
ends() { to_top; seek "#plan-more" && sleep 1; }  # opens More, or closes it again
start_from() { seek "^Start: " && sleep 2 && tap "Search a town or place" && for w in $1; do type_in "$w"; done; sleep 7; }
finish_at() { seek "^Finish: " && sleep 2 && tap "Search a town or place" && for w in $1; do type_in "$w"; done; sleep 7; }
plan_open 120; ends
start_from Goolwa && appshot 72-start-search 1 && choose "^Choose Goolwa" "Where do you start"; appshot 72-start-chosen 1
finish_at Adelaide && choose "^Choose Adelaide, .*South Australia" "Where do you finish"
appshot 72-ends 1
seek "^Hills & mountains" && sleep 1 && appshot 72-hills-chip 1; ends
if plan_it; then
  appshot 73-oneway-results 2; swipe_up; appshot 73-oneway-results-2 2
  if seek "^See the plan"; then
    appshot 73-oneway-outing 6; swipe_up; appshot 73-oneway-outing-2 2; swipe_up; appshot 73-oneway-outing-3 2
    seek_up "^Save it for later" && sleep 2; saved_day; appshot 74-saved-oneway 2 # it keeps its start and finish
  fi
fi
# 3. The same trip in 45 min: the drive alone is longer, said plainly
plan_open 45; plan_it 90 && appshot 75-too-long 2
# 4. A future base in Bali (Ubud), finishing in Seminyak
plan_open 480; ends
start_from Ubud && appshot 76-bali-start-search 1 && choose "^Choose Ubud, .*Bali" "Where do you start"
finish_at Seminyak && choose "^Choose Seminyak" "Where do you finish"
appshot 76-bali-ends 1; ends
plan_it && appshot 76-bali-results 2 && swipe_up && appshot 76-bali-results-2 2
# 5. An unfamiliar start typed in: Lorne on the Great Ocean Road, there and back, 45 min then half a day
plan_open 45; ends
seek "^Finish: " && sleep 2 && tap "^Choose Back to the start" && sleep 1
seek_up "^Start: " && sleep 2 && tap "Search a town or place" && type_in Lorne && sleep 7 && appshot 95-plan-lorne-search 1 && choose "^Choose Lorne" "Where do you start"; ends
plan_it 90 && appshot 95-plan-lorne-45 2
plan_open 240; if plan_it; then appshot 95-plan-lorne-half 2; swipe_up; appshot 95-plan-lorne-half-2 2; seek "^See the plan" && appshot 95-plan-lorne-outing 6; fi
# back to the defaults (your location, round trip) for the rest of the walkthrough
plan_open 240; ends; seek "^Start: " && sleep 2 && tap "^Choose Your location" && sleep 1 && appshot 77-roundtrip-again 1

# ---- Start-up responsiveness (Samsung freeze report, 24 Dec): with the sample journeys and explored
# roads loaded, reopen the app from cold and from the background and tap straight into each tab.
# Every tab must answer within a few seconds; the times go into the log and the help screen trace.
tab_ms() { # tap a tab right away, report how long until its screen shows the given text (and, third, words to put before it)
  local t0=$(date +%s%N) ms=0 hit=; tap "$1" >&2 && hit=1
  while [ $ms -lt 15000 ]; do
    has "$2" && { ms=$(( ($(date +%s%N) - t0) / 1000000 )); echo "${3:-}$1 answered in $ms ms"; return 0; }
    ms=$(( ($(date +%s%N) - t0) / 1000000 ))
  done
  [ -z "$hit" ] || miss "$2, 15 s after pressing $1" >&2 # its own miss is listed already if it couldn't be pressed
  echo "::warning::${3:-}$1 did not answer within 15 s after start-up"; return 1 # "::warning::" first, or GitHub doesn't see it
}
# Discover may be at its front or at the full list, wherever it was left
adb shell am force-stop app.roadlesstravelled
adb shell am start -n app.roadlesstravelled/.MainActivity > /dev/null; sleep 3
tab_ms "#tab-discover" "Search any place in the world|Everything near you" | tee -a "$OUT/startup-check.txt"
tab_ms "#tab-journeys" "Watch it again" | tee -a "$OUT/startup-check.txt"
tab_ms "#tab-home" "Open the map|What the map shows" | tee -a "$OUT/startup-check.txt"
appshot 58-cold-start-home 2
adb shell input keyevent KEYCODE_HOME; sleep 20
adb shell am start -n app.roadlesstravelled/.MainActivity > /dev/null; sleep 1
tab_ms "#tab-discover" "Search any place in the world|Everything near you" | tee -a "$OUT/startup-check.txt"
tab_ms "#tab-home" "Open the map|What the map shows" | tee -a "$OUT/startup-check.txt"
appshot 58-resume-home 3
open_link tracking-help 6; to_top; appshot 58-preflight 1; maybe "^Show [0-9]+ that" && appshot 58-preflight-all 1
seek "^Show problem report"; appshot 58-problem-report 3
adb exec-out uiautomator dump /dev/tty 2>/dev/null | grep -o 'text="Launch [^"]*"' | head -3 | sed 's/&#10;/\n/g' >> "$OUT/startup-check.txt" || true

# zoomed right out (Kara's 1.0.66 video: whole-world view, nothing tappable): search a country, then tap away
map_search() { to_tabs; tap "#tab-home"; sleep 2; to_map; tap "Search a place or address" && sleep 2 && type_in "$1" && sleep 8 && no_keys; }
if map_search Australia && tap "^Go to Australia"; then
  sleep 6; appshot 58-zoomed-out 1
  tab_ms "#tab-discover" "Search any place in the world|Everything near you" "zoomed out: " | tee -a "$OUT/startup-check.txt"
  tab_ms "#tab-home" "Open the map|What the map shows" "zoomed out: " | tee -a "$OUT/startup-check.txt"
fi

# ---- The Feed: the made-up posts, one place at a time, tips, reporting one, and the moderator who looks at it ----
feed() { to_tabs; tap "#tab-feed"; sleep 3; no_keys; to_top; maybe "^Show everything$"; }
show() { feed; tap "^Search and choose what to show" && sleep 2; } # the sheet: where from, My Pins, my posts, and the test tools
feed; appshot 50-feed 3; swipe_up; appshot 50-feed-2 2
show && tap "^Search every photo" && sleep 3 && appshot 50-feed-explore 2 && tap "^Close Explore"
show && appshot 59-feed-what-to-show 1; back
# The first page: report the made-up post by somebody else, with the phone's own box, and take down the one of your own (the two
# posts only the practice build has: services/sampleData.ts). Each must be gone where it was, and from the top down
adb shell settings put system font_scale 2.0; sleep 5; feed; bring "^More about Semaphore Jetty$" && appshot 54-first-page-largest-text 1
adb shell settings put system font_scale 1.0; sleep 5
feed; bring "^More about Semaphore Jetty$" && appshot 54-first-page-post 1 && tap "^More about Semaphore Jetty$" && sleep 2 && appshot 54-first-page-sheet 1
if tap "^Report or block"; then sleep 2; appshot 54-report-or-block 1; tap "^Report this post" && sleep 1 && appshot 54-report-why 1 && tap "^Not this place" && sleep 2 && appshot 54-reported-gone 1 && gone_from_feed "^More about Semaphore Jetty$"; fi
feed; bring "^More about Granite Island$" && tap "^More about Granite Island$" && sleep 2 && appshot 54-own-sheet 1
if tap "^Take this post down"; then sleep 2; appshot 54-take-down 1; tap "^Withdraw$" && sleep 2 && appshot 54-own-gone 1 && gone_from_feed "^More about Granite Island$"; fi
feed; tap "^Post a photo$" && appshot 51-post-start 4 && back
show && tap "^Test tools" && sleep 1 && appshot 51-test-tools 1 && seek "^Maya$" && sleep 2
feed; seek "^Save .* to your pins$" && sleep 2 && appshot 53-saved-note 1
show && tap "^My posts" && appshot 51-my-posts 2
show && tap "^My Pins$" && sleep 2 && appshot 53-my-pins 2 # what was just saved is there: the one place for pins
# any place in the world, searched for directly
fsearch() { local w; show; tap "Search any place, city or country" && for w in $1; do type_in "$w"; sleep 1; done; sleep 9; }
fsearch "Victor %sHarbour" && appshot 78-feed-search-victor 1 && choose "^Show posts from Victor Harbo" "Clear search" && appshot 78-feed-victor 2
fsearch Florence && appshot 79-feed-search-florence 1 && choose "^Show posts from Florence, .*Italy" "Clear search" && appshot 79-feed-florence 2
fsearch Tuscany && choose "^Show posts from Tuscany" "Clear search" && appshot 79-feed-tuscany 2
fsearch Kyoto && choose "^Show posts from Kyoto" "Clear search" && appshot 80-feed-kyoto 2
fsearch Peru && choose "^Show posts from Peru" "Clear search" && appshot 80-feed-peru-empty 2
fsearch Hahndorf && choose "^Show posts from Hahndorf" "Clear search" && appshot 80-feed-hahndorf-empty 2 && swipe_up && appshot 80-feed-hahndorf-empty-2 1
fsearch Ubud && choose "^Show posts from Ubud" "Clear search" && appshot 59-feed-bali 2 && swipe_up && appshot 59-feed-bali-2 2
# the last chip of a row that slides sideways: countries and regions
show; for k in 1 2 3 4 5; do maybe "^A state or region" && break; xy=$(at "^Nearby$|^Recent: ") || break; set -- $xy; adb shell input swipe 950 "$2" 250 "$2" 400; sleep 1; done
sleep 1; appshot 59-feed-picker 1; tap "^Close place picker"; sleep 1; back
fsearch "Second %sValley" && choose "^Show posts from Second Valley" "Clear search"; seek "^[0-9]+ comments? |^Comment on " && sleep 3 && appshot 60-tips-thread 1
tap "Add a useful tip" && type_in "Test%stip:%sthe%sbest%slight%sis%searly%smorning." && sleep 1 && tap "^Send" && sleep 2 && appshot 60-tips-added 1
# report that post, then look at it as the moderator and put it back.
no_keys; back; seek "^More about " && sleep 2 && appshot 53-post-menu 1
if tap "^Report or block"; then sleep 2; tap "^Report this post" && sleep 1 && tap "^Not this place" && sleep 2 && appshot 53-reported 2; fi
show && tap "^Test tools" && sleep 1 && seek "^Moderator" && appshot 52-review-reported 4 && swipe_up && appshot 52-review-reported-2 2; seek "^Keep$" && appshot 52-kept 2
to_top; tap "^Test tools" && sleep 2 && tap "^Test tools" ; sleep 1; seek "^Maya$" && sleep 2

# ---- Release blocker (25 Dec 15:31): verified-only recommendations, hidden gem nearby, report wrong place ----
geo_now; open_link gem-nearby 6 && appshot 81-gem-nearby 3 && swipe_up && appshot 81-gem-nearby-2 1
to_top; tap "#time-240" && sleep 4 && appshot 81-gem-halfday 1
seek "^Show me something different" && sleep 3 && to_top && appshot 81-gem-different 1
seek "^Report wrong place: " && sleep 2 && appshot 82-report-sheet 1 && tap "^Not what it says" && sleep 1 && tap "^Report and hide it" && sleep 3 && appshot 82-report-hidden 1
browse_all; to_top; appshot 83-discover-verified 4 && swipe_up && appshot 83-discover-verified-2 1
to_top; seek "^Also show [0-9]+ unverified" && sleep 2 && appshot 83-discover-unverified 1 && swipe_up && swipe_up && appshot 83-discover-unverified-2 1 && to_top && seek "^Hide unverified map places"
to_top; seek "^Lookouts$" && sleep 2 && appshot 83-discover-lookouts 1 && tap "^Everything$"
open_link place-reports 4 && appshot 82-review-queue 1 && back
# the same screen from several regions (fixes the emulator's location for each), then home again
gem_at() { geo_now $1 $2; open_link gem-nearby 8; appshot "84-gem-$3" 2; back; }
gem_at 138.6178 -35.5520 victor-harbor; gem_at 137.2100 -35.7700 kangaroo-island; gem_at 140.7400 -34.1800 riverland; gem_at 115.2625 -8.5069 ubud; gem_at 133.88 -23.70 alice-springs
# 18:50 QA: the whole outing (drive both ways, walk both ways, time there); half day; 4WD; and from a browsed
# map area (north Bali) while the phone is in Adelaide: the origin is chosen, never silently swapped
geo_now 138.6007 -34.9285
open_link gem-nearby 8; tap "#time-240" && sleep 4 && appshot 84-gem-fit-halfday 1; tap "^Ordinary car" && sleep 4 && appshot 84-gem-4wd 1
map_search Munduk && tap "^Go to Munduk" && sleep 8
open_link gem-nearby 8; tap "^This map area" && sleep 6 && appshot 84-gem-from-map-bali 1; back
geo_now

# ---- My Pins as a tab, saving from a link (pasted, and from Android's share sheet), world view ----
to_tabs; tap "#tab-pins" && appshot 87-pins-tab 4 && swipe_up && appshot 87-pins-tab-2 1; to_top
tap "^See them on the map" && appshot 87-pins-map 7; tap "^Back to the photos"
to_top; tap "^Add a pin" && sleep 1 && appshot 87-pins-add 1 && tap "^Paste a link"; sleep 3
tap "Link or place to add" && sleep 1 && type_in "https://www.google.com/maps/place/Tegenungan+Waterfall/@-8.5752,115.2878,17z/data=!3m1!4b1!3d-8.5753556!4d115.2899169" && sleep 1 && appshot 88-add-link-paste 1
no_keys; tap "^Continue" && sleep 6 && appshot 88-add-link-place 1 && swipe_up && appshot 88-add-link-board 1
seek "^Board Bali" ; seek "^Save Tegenungan" && sleep 4 && appshot 88-add-link-saved 2
# the real share sheet route: another app sends text/plain to Road Less Travelled
shared() { adb shell am start -W -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT "'$1'" -n app.roadlesstravelled/.MainActivity > /dev/null; sleep "${2:-6}"; }
shared "https://www.instagram.com/reel/C1abcDEF/?igsh=abc"; appshot 89-share-instagram 1
tap "^Place, town or landmark" && type_in Tegenungan && sleep 9 && appshot 89-share-search 1
no_keys; tap "^Choose Tegenungan" ; sleep 3; appshot 89-share-after 2
shared "Piazzale Michelangelo https://maps.app.goo.gl/AbCdEf123" 8; appshot 89-share-maps-text 1
map_search Australia && tap "^Go to Australia" && sleep 8 && appshot 90-world-australia 3
adb shell input tap 707 1051 ; sleep 6; # a marker drawn on the map has no text to look for
 appshot 90-world-region-tap 2

# ---- 19:23 Samsung test: Instagram share -> Morialta -> board -> the original post -> swipe the photos; keyboard; Mount Barker ----
shared "https://www.instagram.com/share/reel/BAabc123XYZ?igsh=xyz"
tap "^Place, town or landmark" && sleep 2 && appshot 91-keyboard-search 1 && type_in Morialta && sleep 8 && appshot 91-search-morialta 1
no_keys; seek "^Choose Morialta Conservation Park" ; sleep 2; appshot 91-chosen 1
seek "New board name" && sleep 2 && type_in "Hills%sweekend" && sleep 1 && appshot 91-keyboard-newboard 1
no_keys; seek "Your note" && sleep 2 && type_in "Go%searly" && sleep 1 && appshot 91-keyboard-note 1
no_keys; seek "^Save Morialta" ; sleep 5; appshot 91-board-with-source 2
boards; seek "Hills weekend" && sleep 3 && appshot 91-new-board 1
# press one of its photos: what the pin holds, and the way back to the post it came from
swipe_up; if seek "Morialta Conservation Park"; then sleep 2; appshot 91-pin-sheet 1; tap "^Open Instagram post" && sleep 5 && appshot 91-open-instagram 1 away; fi
open_link add-link 5; tap "Link or place to add"; type_in "Mount%sBarker%sSummit"; no_keys; tap "^Continue" ; sleep 9; appshot 93-mount-barker-search 1; back
open_link scenic-drives 5 && appshot 94-scenic-drives 1 && swipe_up && appshot 94-scenic-drives-2 1
to_top; tap "^Coast$" ; sleep 1; seek "^Time: 45 min$" ; sleep 1; appshot 94-scenic-coast-45 1
# ---- one drive, and its photos: double-tap in, drag around, double-tap out, then swipe on ----
# both taps in one adb shell so they land inside the double-tap window; the counter must not move while zoomed
gcount() { adb exec-out uiautomator dump /dev/tty 2>/dev/null | grep -o 'text="[0-9]* / [0-9]*"' | head -1; }
dtap() { adb shell "input tap $1 $2; input tap $1 $2"; sleep 2; }
open_link scenic-drives 5; if seek "Open this drive$"; then
  sleep 3; appshot 94-drive 1
  if seek "^See all .* photos|^Photo of "; then
    sleep 4; appshot 96-gallery-normal 1; echo "before zoom: $(gcount)" > "$OUT/gallery-zoom-check.txt"
    dtap 540 700; appshot 96-gallery-zoomed 1
    adb shell input swipe 700 700 300 760 400; sleep 2; appshot 96-gallery-zoomed-drag 1; echo "zoomed, after a drag: $(gcount)" >> "$OUT/gallery-zoom-check.txt"
    dtap 540 700; appshot 96-gallery-zoomed-out 1
    adb shell input swipe 900 700 150 700 300; sleep 2; appshot 96-gallery-next-after-zoom 1; echo "after zoom out and a swipe: $(gcount)" >> "$OUT/gallery-zoom-check.txt"
  fi
fi

# ---- Themed days and the discovery catalogue ----
browse_all; to_top; appshot 54-themed-days 3
open_link catalogue 5 && appshot 55-catalogue 2 && seek "^Where these [0-9]+ places come from" && appshot 55-coverage 2
swipe_up; appshot 55-catalogue-list 2; back
open_link "catalogue?group=thrift" 5 && swipe_up && appshot 55-catalogue-thrift 2 && back
open_link "catalogue?group=cafe" 5 && swipe_up && appshot 55-catalogue-cafes 2 && back
plan_open 240 "\\&theme=cafes"; appshot 56-cafe-plan 2
if plan_it; then appshot 56-cafe-results 2; swipe_up; appshot 56-cafe-results-2 2; seek "^See the plan" && appshot 56-cafe-outing 6 && swipe_up && appshot 56-cafe-outing-2 2; fi
plan_open 240 "\\&theme=markets"; plan_it && appshot 57-markets-results 2

night yes
to_tabs; tap "#tab-journeys" && appshot 27-journeys-dark 5
open_link stats 5 && appshot 28-passport-dark 3; to_tabs
tap "#tab-discover" && appshot 29-discoveries-dark 5
tap "#tab-home" && sleep 1 && tap "#tab-home" && appshot 29-home-dark 5
night no
# large text (older first-time users): Home, Passport and Discover at 130 % font size
adb shell settings put system font_scale 1.3; sleep 5; to_tabs
tap "#tab-home" && sleep 1 && tap "#tab-home" && appshot 59-large-home 6 && swipe_up && appshot 59-large-home-2 2
open_link stats 5 && appshot 59-large-passport 3; to_tabs
tap "#tab-pins" && appshot 59-large-pins 4
tap "#tab-discover" && appshot 59-large-discover 4
adb shell settings put system font_scale 1.0; sleep 4
# ---- the floating tab bar on every primary tab; the last card scrolls clear of it ----
end_of_list() { for i in 1 2 3 4 5 6 7 8 9 10; do adb shell input swipe 540 1900 540 500 250; done; sleep 2; }
to_tabs; tap "#tab-feed" && appshot 97-nav-feed 4 && end_of_list && appshot 97-nav-feed-end 1
tap "#tab-discover" && appshot 97-nav-discover 4 && end_of_list && appshot 97-nav-discover-end 1
tap "#tab-pins" && appshot 97-nav-pins 4 && end_of_list && appshot 97-nav-pins-end 1
tap "#tab-journeys" && appshot 97-nav-journeys 4
tap "#tab-profile" && sleep 3 && end_of_list && appshot 97-nav-profile-end 1
tap "#tab-home" && appshot 97-nav-home 5
night yes; tap "#tab-pins" && appshot 97-nav-pins-dark 4; tap "#tab-home" && appshot 97-nav-home-dark 4; night no
# the map with its controls while recording (the bar must not cover follow/record buttons or the map credit)
open_link "track?action=start" 10 && appshot 97-nav-recording-map 2 && open_link "track?action=stop" 8
# colours (Profile, My look): each on Journeys and Home, light and dark; back to Forest
colours() { local k; open_link settings/look 4; for k in 1 2 3 4; do maybe "#colours-more" && break; adb shell input swipe 24 1600 24 900 400; sleep 1; done; } # already open once one of them is chosen
paint() { appshot "98-colours-$1-picker" 1; to_tabs; tap "#tab-journeys" && appshot "98-colours-$1-journeys" 4; tap "#tab-home" && appshot "98-colours-$1-home" 4; night yes; tap "#tab-journeys" && appshot "98-colours-$1-journeys-dark" 4; night no; }
colours; seek "#colours-coastal" && sleep 1 && paint coastal
colours; seek "#colours-outback" && sleep 1 && paint outback
colours; seek "#colours-sunset" && sleep 1 && paint sunset
colours; seek_up "#colours-forest" && sleep 1 && appshot 98-colours-forest-again 1
# a trip's postcard, made and sent for real: the finished picture itself is checked (99-postcard-check.txt)
. "$DIR/postcard-check.sh"
kill $GEO 2>/dev/null || true

adb logcat -d > "$OUT/logcat-full.txt"
grep -iE "WidgetHost|widget|glance|ReactNativeJS|\[places\]|\[sample\]|AndroidRuntime|FATAL" "$OUT/logcat-full.txt" | tail -400 > "$OUT/logcat.txt" || true
tell # before the long part that follows, so it is there even if that is cut off; the whole list again at the very end
# automatic recording in the background, as on Kara's Samsung (report: auto-report.txt)
. "$DIR/auto-drive.sh"
ls -la "$OUT"
