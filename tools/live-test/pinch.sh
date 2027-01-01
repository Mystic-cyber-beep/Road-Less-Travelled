#!/usr/bin/env bash
# Two fingers drawn together on the pretend Android phone's map (Maestro has only one finger), twice: when 34-2-before.png and then
# 34-5-again.png turn up in the flow's pictures. Needs the emulator's root (run.sh sees to it). pinch.sh <the flow's debug folder>
D=$1
# (this phone has eleven touchscreens, for screens it might have one day: only multi_touch_1 is the one you see, and it isn't listed first)
read -r DEV XM YM < <(adb shell getevent -p | tr -d '\r' | awk '
  function max(l){ match(l,/max [0-9]+/); return substr(l,RSTART+4,RLENGTH-4) }
  /^add device/{d=$4; x=""; main=0} /name:/{main=/multi_touch_1"/}
  /0035/{if(x=="") x=max($0)} /0036/{if(x!=""){ if(main){print d, x, max($0); said=1; exit} if(!d1){d1=d; x1=x; y1=max($0)} x="" }}
  END{if(!said && d1) print d1, x1, y1}')
echo "touchscreen $DEV, $XM by $YM"; [ -n "$DEV" ] || { echo "NO TOUCHSCREEN"; exit 1; }
# Both fingers slide a little upward as they close, as real ones do, in about two thirds of a second: the map doesn't take a slower
# pinch for one (MapGestureDetector, minimumGestureSpeed), and one sendevent for each number took seven seconds (1 Jan). So each step is
# a small file of the phone's own input events, written in one go.
P=$(mktemp -d)
python3 - "$XM" "$YM" "$P" <<'Q'
import struct, sys
X, Y, P = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]; out = []; e = lambda t, c, v: struct.pack('<qqHHi', 0, 0, t, c, v)
def both(k, down=False):
    half = .27 - .23 * k; y = .36 - .02 * k; b = b''
    for slot, s in ((0, -1), (1, 1)):
        b += e(3, 47, slot)
        if down: b += e(3, 57, 700 + slot)
        b += e(3, 53, int(X * (.5 + s * half))) + e(3, 54, int(Y * (y + s * half * .2))) + e(3, 58, 50)
    if down: b += e(1, 330, 1)
    out.append(b + e(0, 0, 0))
both(0, True)
for i in range(1, 25): both(i / 24)
out.append(b''.join(e(3, 47, s) + e(3, 57, -1) for s in (0, 1)) + e(1, 330, 0) + e(0, 0, 0))
for i, b in enumerate(out): open(f'{P}/p{i:02}', 'wb').write(b)
Q
echo "exec 3>$DEV; for f in /data/local/tmp/pinch/p*; do cat \$f >&3; sleep 0.015; done" > "$P/go.sh"
adb shell rm -rf /data/local/tmp/pinch; adb push "$P" /data/local/tmp/pinch > /dev/null
for now in 34-2-before 34-5-again; do
  for _ in $(seq 1 600); do find "$D" -name "$now.png" 2>/dev/null | grep -q . && break; sleep 1; done
  A=$(adb shell date +%H:%M:%S.%N | tr -d '\r'); adb shell sh /data/local/tmp/pinch/go.sh && echo "fingers $A to $(adb shell date +%H:%M:%S.%N | tr -d '\r') (after $now)"
done
