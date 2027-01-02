#!/usr/bin/env bash
# The live-sharing walkthrough: the same steps on an Android emulator or an iPhone simulator, against
# the throwaway server. A commit message with [android only] [finish] runs only the replay and the Finish and Save check.
# [new look] is the run for a version of the six everyday pages, and has to pass before that version goes on a real phone. All of it is run again whenever that version changes.
# run.sh android <app.apk> <out>    |    run.sh ios <App.app> <out> <simulator id>
set -u
OS="$1"; APP="$(cd "$(dirname "$2")" && pwd)/$(basename "$2")"; OUT="$(mkdir -p "$3" && cd "$3" && pwd)"; SIM="${4:-}"
HERE="$(cd "$(dirname "$0")" && pwd)"; ID=app.roadlesstravelled
# "[live]": the trial's version of the app, and the trial's own rules on the throwaway server (trial.ts)
[[ " ${ONLY:-} " != *" 03-trial-on "* ]] || export RLT_TRIAL=1
npx tsx "$HERE/server.ts" > "$OUT/server.txt" 2>&1 &
SRV=$!
for i in $(seq 1 40); do grep -q ready "$OUT/server.txt" && break; sleep 1; done
grep -q ready "$OUT/server.txt" || { cat "$OUT/server.txt"; exit 1; }

if [ "$OS" = android ]; then
  SERVER=http://10.0.2.2:8787; WHO=kara-android
  # root, before anything talks to the phone (it drops every connection): for the pinch and the clock in 34 and 35
  [[ " ${ONLY:-} " != *" 34-day-drive "* && " ${ONLY:-} " != *" 38-discover-map "* && " ${ONLY:-} " != *" 16-home "* ]] || { adb root > /dev/null 2>&1; sleep 5; adb wait-for-device; }
  adb install -r -g "$APP"
  adb reverse tcp:8788 tcp:8788 # the made-up driver hears the app over the cable, so with no signal too (22-directions)
  adb logcat -G 8M; adb logcat -c; adb logcat -v time > "$OUT/logcat.txt" 2>/dev/null & LOG=$!
  adb shell cmd location set-location-enabled true || true
  adb shell settings put global window_animation_scale 0
  # the emulator's own home screen sometimes stalls and puts its message over the app; ours is still caught, in app-log.txt
  adb shell settings put global hide_error_dialogs 1
  adb shell settings put secure immersive_mode_confirmations confirmed # Android's own "Viewing full screen", shown once, covers the app
  [ -z "${RLT_TRIAL:-}" ] || adb shell svc power stayon true # minutes of only standing still: the screen stays on, as 51 looks at it after
  adb shell locksettings set-disabled true || true # waking the screen goes straight back to the app
  place() { adb emu geo fix "$2" "$1" 0 10 ${3:-} > /dev/null 2>&1; }
  # the rough network position a real phone also has: all that the app's quick look asks for, and a pretend phone without it has none until something records
  # (runs 105 to 111). As in pictures.sh. Only for the parts about what is near, by themselves
  if [[ " ${ONLY:-} " = *" 38-discover-map "* || " ${ONLY:-} " = *" 16-home "* ]]; then
    net() { adb shell "su shell cmd location providers $*" 2>&1; }
    adb shell appops set com.android.shell android:mock_location allow; net add-test-provider network; net set-test-provider-enabled network true
    place() { adb emu geo fix "$2" "$1" 0 10 ${3:-} > /dev/null 2>&1; net set-test-provider-location network --location "$1,$2" --accuracy 12 > /dev/null; }
  fi
  DEV=()
else
  SERVER=http://localhost:8787; WHO=kara-iphone
  xcrun simctl install "$SIM" "$APP"
  for p in location-always location motion photos; do xcrun simctl privacy "$SIM" grant $p $ID || true; done
  [[ " ${ONLY:-} " != *" 41-ask "* ]] || xcrun simctl privacy "$SIM" grant microphone $ID || true # (Android's is given with the rest, above)
  # who takes a touch back from the app (touch-probe.py)
  # and when the test tool's own pretend touchscreen went wrong instead (flows/warm-up.yaml)
  xcrun simctl spawn "$SIM" log stream --style compact --predicate 'eventMessage CONTAINS "[rlt-touch]" OR eventMessage CONTAINS "canceling paths contacts: [pathIndex"' > "$OUT/touches.txt" 2>/dev/null & LOG=$!
  # what the map lost on the way, and when it came after all (42-weak-signal)
  xcrun simctl spawn "$SIM" log stream --style compact --predicate 'process == "RoadLessTravelled" AND eventMessage CONTAINS "[rlt-map]"' > "$OUT/map-asked.txt" 2>/dev/null & LOG="$LOG $!"
  place() { xcrun simctl location "$SIM" set "$1,$2" > /dev/null 2>&1; }
  DEV=(--device "$SIM")
fi
( while kill -0 $SRV 2>/dev/null; do W=$(curl -s http://127.0.0.1:8788/where); place "$(echo "$W" | sed 's/.*"lat":\([-0-9.]*\).*/\1/')" "$(echo "$W" | sed 's/.*"lon":\([-0-9.]*\).*/\1/')" $(echo "$W" | sed -n 's/.*"knots":\([0-9]*\).*/\1/p')
  D=$(echo "$W" | sed -n 's/.*"do":"\([a-z0-9-]*\)".*/\1/p')
  # an iPhone's signal takes the Mac about 14 seconds to turn round: meanwhile the car must not stand still for the phone (run 115)
  case "$D" in "") ;; signal-*) bash "$HERE/directions.sh" "$D" "$OS" "$OUT" "$SIM" & [ "$OS" = ios ] || wait $! ;; *) bash "$HERE/directions.sh" "$D" "$OS" "$OUT" "$SIM" ;; esac
  sleep 1; done ) &
FEED=$!

cd "$OUT"
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true MAESTRO_DRIVER_STARTUP_TIMEOUT=240000
BAD=0
# The pretend Android phone itself can stop (its own graphics give way, taking the whole phone with it). Then
# nothing more can be learned from it: say where it stopped and end at once, instead of waiting for it for ever.
# live-test.yml starts a new one, which sets the app up again and carries on from there (out/stopped-at).
gone() { [ "$OS" = android ] && ! timeout 60 adb shell true > /dev/null 2>&1 && ! { sleep 20; timeout 60 adb shell true > /dev/null 2>&1; }; }
FROM=$(cat "$OUT/stopped-at" 2>/dev/null); rm -f "$OUT/stopped-at"
stopped() { echo "The pretend phone itself stopped during $1${FROM:+, for the second time}" | tee -a "$OUT/results.txt"; [ -n "$FROM" ] || echo "$1" > "$OUT/stopped-at"; kill $FEED $SRV $LOG 2>/dev/null; exit 1; }
# Its own error screen ("This screen had a problem"), or no app running at all.
crashed() {
  timeout 120 maestro "${DEV[@]}" test -e WHAT="$1" --debug-output "$OUT/debug/$1-crashed" "$HERE/flows/crashed.yaml" > "$1-crashed.txt" 2>&1
  { grep -hoE "CRASH in $1\. .*" "$1-crashed.txt" || grep -rhoE "CRASH in $1\. .*" "$OUT/debug/$1-crashed"; } 2>/dev/null | head -1 | sed 's/^/  /' | grep . && return
  if [ "$OS" = android ]; then adb shell pidof $ID > /dev/null 2>&1; else xcrun simctl spawn "$SIM" launchctl list 2>/dev/null | grep -q "UIKitApplication:$ID"; fi || echo "  CRASH in $1. The app was no longer running"
}
STORE=$(ls -d "$(dirname "$APP")"/store/*.a[p][pk]* 2>/dev/null | head -1)
# ONLY=pictures: just the store pictures, without the whole walkthrough. ONLY=store: just the version for the stores.
# ONLY='16-home 19-trips': just those parts, after setting the app up
if [ "${ONLY:-}" != pictures ]; then
for f in "$HERE"/flows/[0-9]*.yaml; do
  n=$(basename "$f" .yaml)
  [ "${ONLY:-}" = store ] && break
  { [ "$n" = 34-day-drive ] || [ "$n" = 35-after-sunset ]; } && [[ " ${ONLY:-} " != *" $n "* ]] && continue
  [ "$n" = 37-cool-drive ] && [[ " ${ONLY:-} " != *" $n "* ]] && continue # "[cool]"
  [ "$n" = 38-discover-map ] && [[ " ${ONLY:-} " != *" $n "* ]] && continue # "[discover map]"
  [ "$n" = 40-where-to-eat ] && [[ " ${ONLY:-} " != *" $n "* ]] && continue # "[eat]": it asks the free map servers
  [ "$n" = 41-ask ] && [[ " ${ONLY:-} " != *" $n "* ]] && continue # "[ask]": no other copy of the app has the button
  [ "$n" = 42-weak-signal ] && [[ " ${ONLY:-} " != *" $n "* ]] && continue # "[weak signal]"
  [ "$n" = 32-map-again ] && [[ " ${ONLY:-} " != *" $n "* ]] && continue # only when asked for
  [ "$n" = 30-deleted ] && [[ " ${ONLY:-} " != *" $n "* ]] && continue # it empties the phone, and speed.sh needs it filled: only when asked for
  { [ "$n" = 03-trial-on ] || [[ "$n" = 5[1-7]-trial-* ]]; } && [[ " ${ONLY:-} " != *" $n "* ]] && continue # "[live]": with the trial's version of the app only
  [[ "${ONLY:-}" = [0-9]* ]] && [ "$n" != 00-setup ] && [[ " $ONLY " != *" $n "* ]] && continue
  [ -n "$FROM" ] && [ "$n" != 00-setup ] && [ "$n" != 03-trial-on ] && { [ "$FROM" = 17-update ] || [[ "$n" < "$FROM" ]]; } && continue # passed or failed on the first phone
  # My Trips is far the longest part (8 minutes on Android before videos were added; an iPhone takes about three times as long)
  LIMIT=900; { [ "$n" = 32-map-again ] || [ "$n" = 19-trips ] || [ "$n" = 22-directions ] || [ "$n" = 28-replay-film ] || [ "$n" = 29-pins-stay ]; } && LIMIT=2700; { [ "$n" = 25-finish-busy ] || [ "$n" = 30-deleted ]; } && LIMIT=4800; { [ "$n" = 26-unlit-road ] || [ "$n" = 27-light-up ] || [ "$n" = 37-cool-drive ]; } && LIMIT=3600
  [[ "$n" = 5[1-7]-trial-* ]] && LIMIT=2700 # five minutes are really waited for in three of them, and an iPhone is slower
  T0=$(date +%s); AGAIN=
  # the road lighting up (26): only when the phone isn't asking for less movement, which "no animations" on a pretend Android phone means
  ENV=(); [ "$n" = 26-unlit-road ] && { grep -rqs --exclude=UnlitCard.tsx '<UnlitCard' "$HERE"/../../src/app/\(tabs\) "$HERE"/../../src/components && ENV=(-e ROW=1); [ "$OS" = ios ] || adb shell settings put global transition_animation_scale 1; }
  # with this at 0 Android tells apps that less movement is wanted, and the guide lies flat: not what anybody else sees (run 115)
  { [ "$n$OS" = 22-directionsandroid ] || [ "$n$OS" = 39-directions-stopandroid ]; } && adb shell settings put global transition_animation_scale 1
  { [ "$n$OS" = 27-light-upandroid ] || [ "$n$OS" = 28-replay-filmandroid ] || [ "$n$OS" = 36-eveningandroid ]; } && adb shell settings put global transition_animation_scale 1
  # a trip at two hundred times is over before a picture can be taken of it: the screen is filmed all along (a minute at a time), and looked at after
  FILM=; [ "$n$OS" = 36-eveningandroid ] && { (i=10; while :; do adb shell screenrecord --bit-rate 4000000 --time-limit 60 /sdcard/seen-$i.mp4 < /dev/null; echo "$i ended $?"; i=$((i + 1)); sleep 1; done) > "$OUT/filming.txt" 2>&1 & FILM=$!; }
  [ "$OS$n" = android20-poster-map ] && adb shell dumpsys gfxinfo $ID reset > /dev/null 2>&1
  # two fingers on the map while it follows the car: the test tool has one finger, so the phone is told of both itself, once the flow's picture says "now"
  PINCH=; [ "$OS$n" = android34-day-drive ] && { bash "$HERE/pinch.sh" "$OUT/debug/$n" > "$OUT/pinch.txt" 2>&1 & PINCH=$!; }
  # the map after sunset: the phone's own clock put to half past ten at night in Adelaide, and back again after
  [ "$OS$n" = android35-after-sunset ] && { adb shell settings put global auto_time 0; adb shell "date -u $(date -u +%m%d)1200$(date -u +%Y).00" | sed 's/^/  the phone now says /' | tee -a "$OUT/results.txt"; }
  for try in 1 2; do
  SEEN=$(cat "$OUT/touches.txt" 2>/dev/null | wc -l)
  if timeout $LIMIT maestro "${DEV[@]}" test -e SERVER="$SERVER" -e WHO="$WHO" ${ENV[@]+"${ENV[@]}"} --debug-output "$OUT/debug/$n" "$f" > "$n.txt" 2>&1; then R=PASS; break; fi
  R=FAIL
  # only when the test tool itself went wrong (the log says so), never because of what the app did
  [ $try = 1 ] || break
  if grep -rqE "Transport unreachable|Device unreachable|Simulator device failed to open" "$OUT/debug/$n"; then W="the test tool lost the phone"
  elif [ "$OS" = ios ] && [ "$n" != 00-setup ] && sleep 3 && tail -n "+$((SEEN + 1))" "$OUT/touches.txt" | bash "$HERE/tool-press.sh"; then W="the test tool's own touchscreen cancelled its press"
  else break; fi
  AGAIN=" (second try: $W the first time)"; mv "$n.txt" "$n-try1.txt"; mv "$OUT/debug/$n" "$OUT/debug/$n-try1"; sleep 10
  done
  [ -z "$FILM" ] || { kill $FILM 2>/dev/null; adb shell pkill -INT screenrecord; sleep 3; mkdir -p "$OUT/seen"; adb shell ls -la /sdcard/ >> "$OUT/filming.txt" 2>&1; for v in $(adb shell ls /sdcard/ | tr -d '\r' | grep "^seen-"); do adb pull "/sdcard/$v" "$OUT/seen/$v" >> "$OUT/filming.txt" 2>&1 < /dev/null; adb shell rm "/sdcard/$v"; done; }
  [ -z "$PINCH" ] || { kill $PINCH 2>/dev/null; sed 's/^/  pinch: /' "$OUT/pinch.txt" | tail -5 | tee -a "$OUT/results.txt"; }
  [ "$OS$n" != android34-day-drive ] || { python3 "$HERE/pinch-check.py" "$OUT/logcat.txt" "$OUT/pinch.txt" 2>&1 | sed 's/^/  pinch: /' | tee -a "$OUT/results.txt"; [ "${PIPESTATUS[0]}" = 0 ] || { R=FAIL; echo "  FAIL pinch" | tee -a "$OUT/results.txt"; }; }
  # Discover's map under one finger and two (38): what it said of itself (and, for the pinches, when the fingers were on)
  [ "$n$R" != 38-discover-mapPASS ] || { [ "$OS" = ios ] || python3 "$HERE/discover-check.py" "$OUT/logcat.txt" "$OUT/pinch-discover.txt" 2>&1 | sed 's/^/  map: /' | tee -a "$OUT/results.txt"; [ "${PIPESTATUS[0]}" = 0 ] || { R=FAIL; echo "  FAIL pinch on Discover" | tee -a "$OUT/results.txt"; }; }
  [ "$OS$n" = android35-after-sunset ] && { adb shell "date -u $(date -u +%m%d%H%M%Y.%S)" > /dev/null; adb shell settings put global auto_time 1; }
  [ $R = PASS ] || ! gone || stopped "$n"
  [ $R = PASS ] || BAD=1
  # the trial: how soon one saw the other move, and stop
  [ -z "${RLT_TRIAL:-}" ] || curl -s http://127.0.0.1:8788/trial-report | python3 -c 'import json, sys; [print("  " + l) for l in json.load(sys.stdin).get("lines", [])]' > "$OUT/measured.txt" 2>/dev/null
  # directions with no route, because the free road servers were slow: the offer of another app is right, but it isn't a pass
  L=$R; [ "$R$n" = PASS22-directions ] && curl -s http://127.0.0.1:8788/nav | grep -q '"routes":0' && L="FALLBACK (no route)"
  echo "$L $n ($(( $(date +%s) - T0 )) s)$AGAIN" | tee -a "$OUT/results.txt"
  [ -z "${RLT_TRIAL:-}" ] || tee -a "$OUT/results.txt" < "$OUT/measured.txt"
  # asking out loud (41): what the phone's own ears did, under the question typed for it
  [ "$n" != 41-ask ] || sed -n 's/^\/ask-heard said: /  ears: /p' "$OUT/server.txt" | sort | uniq -c | tee -a "$OUT/results.txt"
  # a drive passed on and followed (37): what its maps looked like, by day and by night
  if [ "$n" = 37-cool-drive ] && [ $R = PASS ]; then python3 "$HERE/cool-check.py" "$OUT" | sed 's/^/  /' | tee -a "$OUT/results.txt"; [ "${PIPESTATUS[0]}" = 0 ] || BAD=1; fi
  # how smoothly the drive played on the poster map: what the map itself drew, and (Android) what the app's window did
  if [ "$n" = 20-poster-map ]; then
    { grep -hoE 'map-frames [^}]*}' "$n.txt" || grep -rhoE 'map-frames [^}]*}' "$OUT/debug/$n"; } 2>/dev/null | sort -u | sed 's/^/  /' | tee -a "$OUT/results.txt"
    [ "$OS" = android ] && adb shell dumpsys gfxinfo $ID 2>/dev/null | grep -E 'Total frames|Janky frames:|(50|90|95)th percentile' | sed 's/^/  window: /' | tee -a "$OUT/results.txt"
  fi
  if [ "$n" = 26-unlit-road ]; then
    { grep -hoE 'Unlit: .*' "$n.txt" || grep -rhoE 'Unlit: .*' "$OUT/debug/$n"; } 2>/dev/null | awk '!s[$0]++' | sed 's/^/  /' | tee -a "$OUT/results.txt"
    [ "$OS" = android ] && { grep -E 'Total frames|Janky frames:|(50|90|95)th percentile' "$OUT/directions/frames.txt" 2>/dev/null | sed 's/^ */  window, lighting up: /' | tee -a "$OUT/results.txt"; adb shell settings put global transition_animation_scale 0; }
    python3 "$HERE/film.py" "$OUT" 26-film-opening 26-film-lighting | sed 's/^/  /' | tee -a "$OUT/results.txt"; [ "${PIPESTATUS[0]}" = 0 ] || BAD=1
  fi
  # a trip lighting up (27): what its page showed, and how evenly
  if [ "$n" = 27-light-up ]; then
    { grep -hoE 'Lit: .*' "$n.txt" || grep -rhoE 'Lit: .*' "$OUT/debug/$n"; } 2>/dev/null | awk '!s[$0]++' | sed 's/^/  /' | tee -a "$OUT/results.txt"
    [ "$OS" = android ] && { [ $R = PASS ] && grep -E 'Total frames|Janky frames:|(50|90|95)th percentile' "$OUT/directions/frames.txt" 2>/dev/null | sed 's/^ */  window, a walk lighting up: /' | tee -a "$OUT/results.txt"; adb shell settings put global transition_animation_scale 0; }
  fi
  # a replay at fifty times, and the video the phone makes of it (28)
  if [ "$n$OS" = 28-replay-filmandroid ]; then
    adb shell settings put global transition_animation_scale 0
    # the map leaves out a layer it can't read, and says so only here: the few names of a replay depend on it
    M=$(grep Mbgl "$OUT/logcat.txt" 2>/dev/null | grep -E "within|ParseStyle.*filter" | sort -u | head -3); [ -z "$M" ] || { echo "  FAIL replay names: the map couldn't read them: $M" | tee -a "$OUT/results.txt"; BAD=1; }
    if [ $R = PASS ]; then
      SAID=$({ grep -hoE 'Film planned: About [0-9]+' "$n.txt" || grep -rhoE 'Film planned: About [0-9]+' "$OUT/debug/$n"; } 2>/dev/null | head -1 | grep -oE '[0-9]+$')
      MADE=$(adb shell "ls -t '/sdcard/Movies/Road Less Travelled/'*.mp4" 2>/dev/null | head -1 | tr -d '\r')
      [ -z "$MADE" ] || adb pull "$MADE" "$OUT/28-film.mp4" > /dev/null 2>&1
      python3 "$HERE/film-made.py" "$OUT/28-film.mp4" "${SAID:-0}" | sed 's/^/  /' | tee -a "$OUT/results.txt"; [ "${PIPESTATUS[0]}" = 0 ] || BAD=1
    fi
  fi
  # while the map follows a trip: how often it said it had come to rest, and how often and how long the places in view were gathered
  { cat "$n.txt"; grep -rhoE 'map-gather [^}]*}' "$OUT/debug/$n"; } 2>/dev/null | grep -oE 'map-gather [^}]*"following":true[^}]*}' | sort -u | awk '{ match($0,/"waiting":[0-9]+/); w=substr($0,RSTART+10,RLENGTH-10); match($0,/"after":[0-9]+/); a=substr($0,RSTART+8,RLENGTH-8); match($0,/"ms":[0-9]+/); m=substr($0,RSTART+5,RLENGTH-5); if (a > 0 && a < 60000) { W+=w; A+=a; G++; if (w*1000/a > P) P=w*1000/a; if (m+0 > M) M=m+0 } } END { if (G) printf "  map while following: at rest %.1f times a second (most %.0f), places gathered %d times in %d s, the longest %d ms\n", W*1000/A, P, G, A/1000, M }' | tee -a "$OUT/results.txt"
  # and that it really kept to the car: how far the middle of the map was from the trip's newest position, and the furthest out it was seen from
  { cat "$n.txt"; grep -rhoE 'map-gather [^}]*}' "$OUT/debug/$n"; } 2>/dev/null | grep -oE 'map-gather [^}]*"following":true[^}]*}' | sort -u | awk '{ if (!match($0,/"off":[0-9]+/)) next; o=substr($0,RSTART+6,RLENGTH-6)+0; match($0,/"zoom":[0-9]+/); z=substr($0,RSTART+7,RLENGTH-7)+0; N++; if (o>O) O=o; if (N==1||z<Z) Z=z } END { if (N) printf "  map while following: at most %d m from the newest position, never further out than zoom %d (%d looks)\n", O, Z, N }' | tee -a "$OUT/results.txt"
  [ $R = PASS ] || { tail -30 "$n.txt"; if [ "$OS" = android ]; then { adb logcat -b crash -d -t 400; adb logcat -b events -d | grep -E 'am_crash|am_kill|am_proc_died|am_low_memory' | tail -12; } > "$n-why.txt" 2>&1; grep -aE 'signal [0-9]+|Abort message|Cause:|FATAL|#[01][0-9] pc|am_(crash|kill|proc_died).*roadless' "$n-why.txt" | cut -c1-230 | head -40 | sed 's/^/  why: /'; adb exec-out screencap -p > "fail-$n.png"; else xcrun simctl io "$SIM" screenshot "fail-$n.png"; fi
    # the app going down is named as that, apart from a step that only didn't find something; asked before anything else is opened
    crashed "$n" | tee -a "$OUT/results.txt"
    timeout 200 maestro "${DEV[@]}" test -e WHAT="$n" --debug-output "$OUT/debug/$n-report" "$HERE/flows/report.yaml" > "$n-report.txt" 2>&1; grep -h "after $n" "$n-report.txt" || grep -rhoE "after $n Timings.*" "$OUT/debug/$n-report" | head -1; }
  [ "$R$n" = FAIL00-setup ] && { echo "The app didn't open: nothing else can be checked." | tee -a "$OUT/results.txt"; break; }
  # what the phone's own logs say about it, and the signal back on whatever happened
  # what the voice really did, counted: the lines themselves are in server.txt
  if [ "$n" = 39-directions-stop ]; then grep -h '^voice ' "$OUT/server.txt" | cut -d'|' -f1-4 | sort | uniq -c | sed 's/^ */  voice, times: /' | tee -a "$OUT/results.txt"; grep -h '^voice ' "$OUT/server.txt" | head -1 | sed 's/^/  the first: /' | tee -a "$OUT/results.txt"; fi
  if [ "$n" = 22-directions ]; then bash "$HERE/directions.sh" signal-on "$OS" "$OUT" "$SIM"; bash "$HERE/directions.sh" check "$OS" "$OUT" "$SIM" "$R" | tee -a "$OUT/results.txt"; [ "${PIPESTATUS[0]}" = 0 ] || BAD=1; fi
  { [ "$n$OS" = 22-directionsandroid ] || [ "$n$OS" = 39-directions-stopandroid ]; } && adb shell settings put global transition_animation_scale 0
  # the map that had no signal (42): the signal back whatever happened, and did the map come?
  if [ "$n" = 42-weak-signal ]; then bash "$HERE/directions.sh" signal-on "$OS" "$OUT" "$SIM"; python3 "$HERE/weak-check.py" "$OUT" | sed 's/^/  /' | tee -a "$OUT/results.txt"; [ "${PIPESTATUS[0]}" = 0 ] || BAD=1; fi
  # every part starts from the same place, whatever the one before it did
  curl -s "http://127.0.0.1:8788/reception?on=1" > /dev/null; curl -s "http://127.0.0.1:8788/sway?on=0" > /dev/null; curl -s "http://127.0.0.1:8788/walls?on=0" > /dev/null
  if [ "$n" = 25-finish-busy ]; then
    { grep -hoE 'Answers \([^)]*\) .*' "$n.txt" || grep -rhoE 'Answers \([^)]*\) .*' "$OUT/debug/$n"; } 2>/dev/null | sort -u | sed 's/^/  /' | tee -a "$OUT/results.txt"
    for d in signal-on gps-on; do bash "$HERE/directions.sh" $d "$OS" "$OUT" "$SIM"; done; curl -s "http://127.0.0.1:8788/positions?on=1" > /dev/null
  fi
done
# how quick it is, on the phone the walkthrough has filled (Android only: the iPhone simulator runs on the Mac's own speed)
if [ "$OS" = android ] && { [ -z "${ONLY:-}" ] || [[ " $ONLY " = *" speed "* ]]; } && [ "$FROM" != 17-update ] && ! gone; then bash "$HERE/speed.sh" "$OUT" | tee -a "$OUT/results.txt"; [ "${PIPESTATUS[0]}" = 0 ] || BAD=1; fi
gone && stopped 17-update
# "[today]": a few parts, and the new version over an old one
if [[ "${ONLY:-}" = [0-9]*" update" ]] && ! gone; then bash "$HERE/update.sh" "$OS" "$APP" "$OUT" $SIM | tee -a "$OUT/results.txt"; [ "${PIPESTATUS[0]}" = 0 ] || BAD=1; fi
if [[ "${ONLY:-}" != [0-9]* ]]; then
# a new version over an old one, last: it replaces this phone's made-up data
[ "${ONLY:-}" = store ] || { bash "$HERE/update.sh" "$OS" "$APP" "$OUT" $SIM | tee -a "$OUT/results.txt"; [ "${PIPESTATUS[0]}" = 0 ] || BAD=1; }
# moving to the permanent signing key, then the version for the stores on a new phone
if [ "$OS" = android ] && [ "${ONLY:-}" != store ]; then bash "$HERE/new-key.sh" "$APP" "$OUT" | tee -a "$OUT/results.txt"; [ "${PIPESTATUS[0]}" = 0 ] || BAD=1; fi
[ -n "$STORE" ] || { echo "FAIL 18-store (no store copy was built)" | tee -a "$OUT/results.txt"; BAD=1; }
[ -z "$STORE" ] || { bash "$HERE/store.sh" "$OS" "$STORE" "$OUT" $SIM | tee -a "$OUT/results.txt"; [ "${PIPESTATUS[0]}" = 0 ] || BAD=1; }
# "[android store]": and do trips begin by themselves in it, with nothing running in between. It moves the phone itself: left going, the walkthrough's own
# hand put the phone back 4 km away every second (run 117: a "drive" with nobody moving, and a zone that nobody could be said to leave)
[ "$OS" != android ] || [ "${ONLY:-}" != store ] || { kill $FEED; wait $FEED; } 2>/dev/null
[ -z "$STORE" ] || [ "$OS" != android ] || [ "${ONLY:-}" != store ] || { bash "$HERE/store-auto.sh" "$STORE" "$OUT" | tee -a "$OUT/results.txt"; [ "${PIPESTATUS[0]}" = 0 ] || BAD=1; }
fi
fi
if [ "${ONLY:-}" = pictures ]; then
  kill $FEED 2>/dev/null; bash "$HERE/pictures.sh" "$OS" "$APP" "$STORE" "$OUT" $SIM | tee -a "$OUT/results.txt"; [ "${PIPESTATUS[0]}" = 0 ] || BAD=1
fi
if [ "$OS" = android ]; then kill $LOG; grep -E "ReactNativeJS|AndroidRuntime|FATAL|ANR in|not responding|Input dispatching" logcat.txt > app-log.txt; rm -f logcat.txt; fi
[ "$OS" = ios ] && kill $LOG
kill $FEED $SRV 2>/dev/null
echo "---"; cat results.txt
exit $BAD
