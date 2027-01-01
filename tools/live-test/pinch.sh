#!/usr/bin/env bash
# Two fingers drawn together on the pretend Android phone's map (Maestro has only one finger), twice: when 34-2-before.png and then
# 34-5-again.png turn up in the flow's pictures. Needs the emulator's root (run.sh sees to it). pinch.sh <the flow's debug folder>
# pinch.sh discover <photo|down> <logcat.txt>: once, now, on Discover's map (38-discover-map): the first finger on a photo, or the two above each other, as the page under the map moves
D=$1
# (this phone has eleven touchscreens, for screens it might have one day: only multi_touch_1 is the one you see, and it isn't listed first)
read -r DEV XM YM < <(adb shell getevent -p | tr -d '\r' | awk '
  function max(l){ match(l,/max [0-9]+/); return substr(l,RSTART+4,RLENGTH-4) }
  /^add device/{d=$4; x=""; main=0} /name:/{main=/multi_touch_1"/}
  /0035/{if(x=="") x=max($0)} /0036/{if(x!=""){ if(main){print d, x, max($0); said=1; exit} if(!d1){d1=d; x1=x; y1=max($0)} x="" }}
  END{if(!said && d1) print d1, x1, y1}')
echo "touchscreen $DEV, $XM by $YM"; [ -n "$DEV" ] || { echo "NO TOUCHSCREEN"; exit 1; }
# Both fingers slide a little upward as they close, in a third of a second. The map only takes a pinch for one if it is quick for a
# moment (MapGestureDetector: 0.6 points a millisecond), and one sendevent for each number took seven seconds (1 Jan): so a small program.
gcc -static -O1 -o /tmp/rlt-pinch "$(dirname "$0")/pinch.c" && adb push /tmp/rlt-pinch /data/local/tmp/rlt-pinch > /dev/null && adb shell chmod 755 /data/local/tmp/rlt-pinch || { echo "NO PINCH"; exit 1; }
if [ "$D" = discover ]; then
  read -r AT < <(python3 "$(dirname "$0")/pinch-where.py" "$3" "$2"); [ -n "$AT" ] || { echo "NO PHOTO ON THE MAP"; exit 1; }
  A=$(adb shell date +%H:%M:%S.%N | tr -d '\r'); adb shell /data/local/tmp/rlt-pinch $DEV $XM $YM 300 $AT && echo "fingers $A to $(adb shell date +%H:%M:%S.%N | tr -d '\r') ($2: $AT)"
  exit
fi
for now in 34-2-before 34-5-again; do
  for _ in $(seq 1 600); do find "$D" -name "$now.png" 2>/dev/null | grep -q . && break; sleep 1; done
  A=$(adb shell date +%H:%M:%S.%N | tr -d '\r'); adb shell /data/local/tmp/rlt-pinch $DEV $XM $YM && echo "fingers $A to $(adb shell date +%H:%M:%S.%N | tr -d '\r') (after $now)"
done
