#!/usr/bin/env bash
# car.sh on the pretend iPhone that can show a map in a car: car-versions.sh <App.app> <out>
# That is iOS 26.2. On 26.4 and 26.5 Apple's own part that draws the buttons asks one of Apple's own objects a thing it can't answer
# (-[CPSTemplateInstance vehicleSupportsDestinationSharing]) and crashes as any map comes up, even the barest (runs 128 to 136). The newer ones
# take half an hour more, so they are only asked with EVERY=1 ("[car] [every ios]"), with the barest map there is, to see whether Apple has
# mended it. That isn't counted.
set -u
APP="$1"; OUT="$(mkdir -p "$2" && cd "$2" && pwd)"; HERE="$(cd "$(dirname "$0")" && pwd)"
# a crash of the Simulator's own parts puts a message in the middle of the Mac's screen, where the presses should go
defaults write com.apple.CrashReporter DialogType none
phone() { xcrun simctl list devices available -j | node -e 'const d=JSON.parse(require("fs").readFileSync(0)),v=process.argv[1].replace(".","-");const a=Object.entries(d.devices).filter(([k])=>new RegExp("iOS-"+v+"(-|$)").test(k)).flatMap(([,x])=>x).filter(x=>/^iPhone \d+( Pro)?$/.test(x.name));console.log(a[0]?a[0].udid:"")' "$1"; }
ask() { local sim rc; sim=$(phone "$1"); [ -n "$sim" ] || { echo "iOS $1: no such pretend iPhone on this Mac: nothing is known" | tee -a "$OUT/versions.txt"; return 9; }
  echo "=== iOS $1"; xcrun simctl boot "$sim" && xcrun simctl bootstatus "$sim" -b > /dev/null
  TRIES="$2" bash "$HERE/car.sh" "$APP" "$OUT/ios-$1" "$sim"; rc=$?
  echo "iOS $1 ($2): $(grep '^RESULT' "$OUT/ios-$1/car.txt" | tail -1)" | tee -a "$OUT/versions.txt"
  xcrun simctl shutdown "$sim"; killall Simulator 2> /dev/null; sleep 5; return $rc; }

ask 26.2 "all again buttons bare"; RESULT=$?
# the one line car.sh writes only when it has read our map off the picture
ON=; for v in 26.2 26.4 26.5; do [ $v = 26.2 ] || [ "${EVERY:-}" = 1 ] || continue; [ $v = 26.2 ] || ask $v bare; ! grep -q '^in front, with' "$OUT/ios-$v/car.txt" 2> /dev/null || ON="$ON $v"; done
echo "Our map was seen on the car's screen on:${ON:- none of them}" | tee -a "$OUT/versions.txt"
[ -z "${GITHUB_STEP_SUMMARY:-}" ] || { echo '```'; cat "$OUT/versions.txt"; echo '```'; } >> "$GITHUB_STEP_SUMMARY"
exit $RESULT
