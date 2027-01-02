#!/usr/bin/env bash
# What flows/22-directions.yaml needs the computer to do to the pretend phone, and what is checked afterwards.
#   directions.sh <sleep|wake|signal-off|signal-on|map-forget|gps-off|gps-on|frames|frames-done|film-*|film-done|cool-sheet|cool-open|cool-text|cool-copy|kill|discover-tap|discover-drag|discover-photo|discover-down|discover-spot> <android|ios> <out> [simulator id]
#   directions.sh check <android|ios> <out> [simulator id] <PASS|FAIL>
set -u
DO="$1"; OS="$2"; D="$3/directions"; SIM="${4:-}"; ID=app.roadlesstravelled; HERE="$(cd "$(dirname "$0")" && pwd)"; mkdir -p "$D"
say() { echo "$(date +%H:%M:%S) $*" >> "$D/done.txt"; }
tell() { curl -s "http://127.0.0.1:8788/nav-signal?on=$1" > /dev/null; }
ROADS="overpass-api.de overpass.private.coffee tiles.openfreemap.org"
case "$DO-$OS" in
  sleep-android) adb shell input keyevent KEYCODE_SLEEP; sleep 1; say "screen off: $(adb shell dumpsys power | grep -o 'mWakefulness=[A-Za-z]*' | tr -d '\r')" ;;
  wake-android) adb shell input keyevent KEYCODE_WAKEUP; adb shell wm dismiss-keyguard; sleep 1; say "screen on: $(adb shell dumpsys power | grep -o 'mWakefulness=[A-Za-z]*' | tr -d '\r')" ;;
  signal-off-android) adb shell cmd connectivity airplane-mode enable; sleep 3
    if adb shell ping -c 1 -W 2 10.0.2.2 > /dev/null 2>&1; then say "signal NOT off"; else say "signal off"; tell 0; fi ;;
  signal-on-android) adb shell cmd connectivity airplane-mode disable; tell 1; say "signal on"; (for i in 1 2 3 4 5 6 7 8 9 10; do adb shell ping -c 1 -W 2 tiles.openfreemap.org < /dev/null > /dev/null 2>&1 && { say "the phone reaches the map server"; break; }; sleep 2; done) & ;;
  # a simulator uses the Mac's own connection: the road and map servers are put out of its reach instead
  signal-off-ios) for h in $ROADS; do echo "127.0.0.1 $h # rlt-walkthrough"; echo "::1 $h # rlt-walkthrough"; done | sudo tee -a /etc/hosts > /dev/null; sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder; sleep 1
    if curl -s -m 5 -o /dev/null "https://${ROADS%% *}"; then say "road server NOT out of reach"; else say "road and map servers out of reach"; tell 0; fi ;;
  signal-on-ios) sudo sed -i.bak '/rlt-walkthrough/d' /etc/hosts; sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder; tell 1; say "road and map servers back; the map server says $(curl -s -m 10 -o /dev/null -w '%{http_code}' "https://tiles.openfreemap.org/planet/20261227_080001_pt/0/0/0.pbf")" ;;
  # 42-weak-signal.yaml: the pieces of the map this phone has kept, thrown away (the app is closed), as on a phone that never was here. Only the map's own store
  map-forget-android) adb shell "su 0 sh -c 'rm -f /data/data/$ID/files/mbgl-offline.db*'"; say "map forgotten: $(adb shell "su 0 sh -c 'ls /data/data/$ID/files/ | grep -c mbgl'" | tr -d '\r') left" ;;
  map-forget-ios) find "$(xcrun simctl get_app_container "$SIM" $ID data)/Library/Application Support" -name 'cache.db*' -print -delete >> "$D/done.txt" 2>&1; say "map forgotten" ;;
  gps-off-android) adb shell cmd location set-location-enabled false; say "positions stopped: location $(adb shell cmd location is-location-enabled | tr -d '\r')" ;;
  gps-on-android) adb shell cmd location set-location-enabled true; say "positions back" ;;
  gps-off-ios) xcrun simctl location "$SIM" clear; say "positions stopped" ;;
  gps-on-ios) say "positions back" ;;
  frames-android) adb shell dumpsys gfxinfo $ID reset > /dev/null; say "counting frames" ;;
  frames-done-android) adb shell dumpsys gfxinfo $ID > "$D/frames.txt"; adb shell dumpsys activity services > "$D/services.txt"; adb shell dumpsys audio > "$D/audio.txt"; say "frames counted" ;;
  # 27-light-up.yaml: a finger near the top of the screen about once a second for ten seconds, in the background: the walkthrough's own press can come after the five seconds are over
  taps-android) S=$(adb shell wm size | tail -1 | grep -o '[0-9]*x[0-9]*'); X=$(( ${S%x*} / 2 )); Y=$(( ${S#*x} / 5 )); say "pressing at $X,$Y"
    nohup sh -c "for i in 1 2 3 4 5 6 7 8 9 10; do adb shell input tap $X $Y; sleep 0.7; done" > /dev/null 2>&1 & ;;
  # a film of the screen, to look for blank moments in (film.py). In the background: positions have to keep coming
  film-done-android) adb shell pkill -INT screenrecord; sleep 2; N=$(cat "$D/filming"); adb pull /sdcard/rlt-film.mp4 "$3/$N.mp4" > /dev/null 2>&1; adb shell rm -f /sdcard/rlt-film.mp4; say "filmed $N" ;;
  film-done-ios) kill -INT "$(cat "$D/film.pid")"; sleep 2; say "filmed $(cat "$D/filming")" ;;
  film-*-android) echo "${DO#film-}" > "$D/filming"; nohup adb shell screenrecord --time-limit 120 --bit-rate 8000000 /sdcard/rlt-film.mp4 > /dev/null 2>&1 & ;;
  film-*-ios) echo "${DO#film-}" > "$D/filming"; nohup xcrun simctl io "$SIM" recordVideo --codec h264 --force "$3/${DO#film-}.mp4" > /dev/null 2>&1 & echo $! > "$D/film.pid" ;;
  # 54-trial-closed.yaml: the app closed by the phone itself, with no goodbye: nothing of it is asked first. (An iPhone simulator has no such thing to
  # do by itself: its process is ended the same way, from the Mac)
  kill-android) P=$(adb shell pidof $ID | tr -d '\r'); [ -n "$P" ] && adb shell "su 0 kill -9 $P"; sleep 1; N=$(adb shell pidof $ID | tr -d '\r'); say "closed $P, now '$N'"
    [ -n "$P" ] && [ "$N" != "$P" ] && curl -s "http://127.0.0.1:8788/trial-killed?was=process" > /dev/null ;;
  kill-ios) P=$(pgrep -f "RoadLessTravelled.app/RoadLessTravelled" | head -1); [ -n "$P" ] && kill -9 "$P"; sleep 1; say "closed $P"
    [ -n "$P" ] && ! kill -0 "$P" 2> /dev/null && curl -s "http://127.0.0.1:8788/trial-killed?was=process" > /dev/null ;;
  # 37-cool-drive.yaml: is it the phone's own share sheet that is up; and the very link, or the whole message, as another app hands it over
  cool-sheet-android) adb shell dumpsys activity activities | tr -d '\r' | grep -E 'ResumedActivity' > "$D/sheet.txt"; say "in front: $(head -1 "$D/sheet.txt")"
    grep -qiE 'chooser|resolver|sharesheet' "$D/sheet.txt" && curl -s "http://127.0.0.1:8788/cool?sheet=up" > /dev/null ;;
  cool-open-android|cool-text-android) W=$([ "$DO" = cool-open ] && echo link || echo message)
    Q=$(curl -s http://127.0.0.1:8788/cool | python3 -c "import json, shlex, sys; print(shlex.quote(json.load(sys.stdin)['$W']))")
    if [ "$DO" = cool-open ]; then adb shell "am start -W -a android.intent.action.VIEW -d $Q $ID" > "$D/$DO.txt" 2>&1
    else adb shell "am start -W -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT $Q -n $ID/.MainActivity" > "$D/$DO.txt" 2>&1; fi; say "$DO: $(tr '\n' ' ' < "$D/$DO.txt" | cut -c1-200)" ;;
  cool-copy-ios) curl -s http://127.0.0.1:8788/cool | python3 -c "import json, sys; sys.stdout.buffer.write(json.load(sys.stdin)['message'].encode())" | LC_ALL=en_US.UTF-8 xcrun simctl pbcopy "$SIM"; say "the message is copied" ;;
  # 38-discover-map.yaml: one finger, and two, on Discover's map
  discover-*-android) bash "$HERE/pinch.sh" discover "${DO#discover-}" "$3/logcat.txt" >> "$3/pinch-discover.txt" 2>&1; say "$DO: $(tail -1 "$3/pinch-discover.txt")" ;;
  check-*)
    curl -s http://127.0.0.1:8788/nav > "$D/drive.json"; curl -s http://127.0.0.1:8788/nav-lines > "$D/said.json"
    if [ "$OS" = android ]; then
      adb shell dumpsys audio > "$D/audio-end.txt"; adb shell pm list packages -U > "$D/packages.txt"; adb shell pidof $ID > "$D/pid.txt"
      grep -E "TextToSpeech|TTS|tts" "$3/logcat.txt" | tail -400 > "$D/speech-log.txt"
    fi
    python3 "$HERE/directions.py" "$OS" "$D" "${5:-FAIL}"; exit $? ;;
esac
exit 0
