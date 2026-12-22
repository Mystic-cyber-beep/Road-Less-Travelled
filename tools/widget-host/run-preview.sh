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

# recording: press Start the way the widget does
adb shell cmd uimode night no
adb shell am start -W -a android.intent.action.VIEW -d "roadlesstravelled://track?action=start" app.roadlesstravelled > /dev/null
sleep 12
adb shell input keyevent KEYCODE_HOME
sleep 6
shot 4-recording-small "$SMALL"
shot 4-recording-large "$LARGE"
adb shell am start -W -a android.intent.action.VIEW -d "roadlesstravelled://track?action=stop" app.roadlesstravelled > /dev/null
sleep 8

adb logcat -d > "$OUT/logcat-full.txt"
grep -iE "WidgetHost|widget|glance|ReactNativeJS|AndroidRuntime|FATAL" "$OUT/logcat-full.txt" | tail -400 > "$OUT/logcat.txt" || true
ls -la "$OUT"
