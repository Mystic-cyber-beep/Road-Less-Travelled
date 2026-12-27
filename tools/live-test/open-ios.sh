#!/usr/bin/env bash
# Does the iPhone app open? Launches it twice (a new install, then again) and keeps its own log, what
# each thread is doing, and any crash report.   open-ios.sh <App.app> <out> <simulator id>
set -u
APP="$1"; OUT="$(mkdir -p "$2" && cd "$2" && pwd)"; SIM="$3"; ID=app.roadlesstravelled
xcrun simctl install "$SIM" "$APP"
plutil -p "$APP/Info.plist" | grep -iE "group|main|jsbundle|NewArch|SceneManifest" > "$OUT/open-info.txt"; ls -la "$APP" | head -80 >> "$OUT/open-info.txt"
xcrun simctl spawn "$SIM" log stream --level debug --style compact --predicate 'process == "RoadLessTravelled"' > "$OUT/open-log-all.txt" 2>/dev/null & L=$!
sleep 2
for n in 1 2; do
  xcrun simctl launch --terminate-running-process --stdout="$OUT/open-$n-out.txt" --stderr="$OUT/open-$n-err.txt" "$SIM" $ID | tee -a "$OUT/open-info.txt"
  for s in 5 15 45; do sleep $(( s == 5 ? 5 : s == 15 ? 10 : 30 )); xcrun simctl io "$SIM" screenshot "$OUT/00-open-$n-${s}s.png" > /dev/null 2>&1; done
  P=$(pgrep -f "RoadLessTravelled.app/RoadLessTravelled" | head -1)
  if [ -n "$P" ]; then echo "launch $n: running as $P" >> "$OUT/open-info.txt"; sample "$P" 3 -file "$OUT/open-$n-threads.txt" > /dev/null 2>&1; else echo "launch $n: NOT running" >> "$OUT/open-info.txt"; fi
done
kill $L 2>/dev/null
grep -iE "react|javascript|hermes|expo|error|fault|exception" "$OUT/open-log-all.txt" | grep -v "CFNetwork\|UIKitCore\|CoreUI" | cut -c1-600 | head -400 > "$OUT/open-log.txt"
tail -c 3000000 "$OUT/open-log-all.txt" > "$OUT/x" && mv "$OUT/x" "$OUT/open-log-all.txt"
find ~/Library/Logs/DiagnosticReports -name "RoadLess*" -mmin -30 -exec cp {} "$OUT/" \; 2>/dev/null
cat "$OUT/open-info.txt" | tail -4; head -60 "$OUT/open-log.txt"
exit 0
