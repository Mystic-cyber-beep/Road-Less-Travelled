#!/usr/bin/env bash
# car.sh on one pretend iPhone after another, until our map is in front in the car: car-versions.sh <App.app> <out>
# Runs 128 and 131 were on iOS 26.5, where Apple's own part that draws the buttons asks one of Apple's own objects a thing it can't answer
# (-[CPSTemplateInstance vehicleSupportsDestinationSharing]) and crashes as the map comes up. Sharing a destination with the car is new in
# iOS 26 (26.1 in Apple's reference, 26.4 in its guide), so the older ones go first: 26.2 and 26.4, which are on GitHub's Mac already. Only if
# neither keeps our map in front is 26.0 fetched (several GB, to that Mac only). Then the others are asked with the barest map there is, to learn
# which iOS has the fault: that isn't counted.
set -u
APP="$1"; OUT="$(mkdir -p "$2" && cd "$2" && pwd)"; HERE="$(cd "$(dirname "$0")" && pwd)"; RESULT=1; MAP=
# a crash of the Simulator's own parts puts a message in the middle of the Mac's screen, where the presses should go
defaults write com.apple.CrashReporter DialogType none
phone() { xcrun simctl list devices available -j | node -e 'const d=JSON.parse(require("fs").readFileSync(0)),v=process.argv[1].replace(".","-");const a=Object.entries(d.devices).filter(([k])=>new RegExp("iOS-"+v+"(-|$)").test(k)).flatMap(([,x])=>x).filter(x=>/^iPhone \d+( Pro)?$/.test(x.name));console.log(a[0]?a[0].udid:"")' "$1"; }
ask() { local sim rc; sim=$(phone "$1"); [ -n "$sim" ] || { echo "iOS $1: no such pretend iPhone on this Mac" | tee -a "$OUT/versions.txt"; return 9; }
  echo "=== iOS $1"; xcrun simctl boot "$sim" && xcrun simctl bootstatus "$sim" -b > /dev/null
  TRIES="$2" bash "$HERE/car.sh" "$APP" "$OUT/ios-$1" "$sim"; rc=$?
  echo "iOS $1 ($2): $(grep '^RESULT' "$OUT/ios-$1/car.txt" | tail -1)" | tee -a "$OUT/versions.txt"
  xcrun simctl shutdown "$sim"; killall Simulator 2> /dev/null; sleep 5; return $rc; }
in_front() { grep -q '^in front, with' "$OUT/ios-$1/car.txt" 2> /dev/null; }

for v in 26.2 26.4; do ask $v "all again buttons bare"; rc=$?; if in_front $v; then MAP=$v; RESULT=$rc; break; fi; done
if [ -z "$MAP" ]; then
  df -h / | tail -1; (cd "$OUT" && { timeout 1500 xcodebuild -downloadPlatform iOS -buildVersion 26.0 || timeout 1500 xcodebuild -downloadPlatform iOS -buildVersion 26.0.1; }) > "$OUT/fetch-26.0.txt" 2>&1; tail -2 "$OUT/fetch-26.0.txt"
  [ -n "$(phone 26.0)" ] || xcrun simctl create "iPhone 17" "iPhone 17" "$(xcrun simctl list runtimes | grep -oE 'com.apple.CoreSimulator.SimRuntime.iOS-26-0[0-9-]*' | head -1)"
  ask 26.0 "all bare"; rc=$?; if in_front 26.0; then MAP=26.0; RESULT=$rc; fi
fi
for v in 26.4 26.5; do [ -d "$OUT/ios-$v" ] || ask $v bare; done
{ echo "Our map was in front in the car on: ${MAP:-none of them}"; } | tee -a "$OUT/versions.txt"
[ -z "${GITHUB_STEP_SUMMARY:-}" ] || { echo '```'; cat "$OUT/versions.txt"; echo '```'; } >> "$GITHUB_STEP_SUMMARY"
exit $RESULT
# Run 131: Apple's own map page crashed on iOS 26.5, so this goes through other versions
