#!/usr/bin/env bash
# Two fingers drawn together on the pretend Android phone's map (Maestro has only one finger), twice: when 34-2-before.png and then
# 34-5-again.png turn up in the flow's pictures. Needs the emulator's root (run.sh sees to it). pinch.sh <the flow's debug folder>
D=$1
read -r DEV XM YM < <(adb shell getevent -p | tr -d '\r' | awk '/^add device/{d=$4; x=""} /0035/{match($0,/max [0-9]+/); if(!x) x=substr($0,RSTART+4,RLENGTH-4)} /0036/{match($0,/max [0-9]+/); if(x){print d, x, substr($0,RSTART+4,RLENGTH-4); exit}}')
echo "touchscreen $DEV, $XM by $YM"; [ -n "$DEV" ] || { echo "NO TOUCHSCREEN"; exit 1; }
# both fingers slide a little upward as they close, as real ones do
python3 - "$DEV" "$XM" "$YM" > /tmp/pinch-go.sh <<'P'
import sys
d, X, Y = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); e = lambda *a: print('sendevent', d, *a)
def both(k, down=False):
    half = .17 - .13 * k; y = .36 - .02 * k
    for slot, s in ((0, -1), (1, 1)):
        e(3, 47, slot)
        if down: e(3, 57, 700 + slot)
        e(3, 53, int(X * (.5 + s * half))); e(3, 54, int(Y * (y + s * half * .5))); e(3, 58, 50)
    if down: e(1, 330, 1)
    e(0, 0, 0)
both(0, True)
for i in range(1, 15): both(i / 14); print('sleep 0.02')
for slot in (0, 1): e(3, 47, slot); e(3, 57, 4294967295)
e(1, 330, 0); e(0, 0, 0)
P
adb push /tmp/pinch-go.sh /data/local/tmp/pinch-go.sh > /dev/null
for now in 34-2-before 34-5-again; do
  for _ in $(seq 1 600); do find "$D" -name "$now.png" 2>/dev/null | grep -q . && break; sleep 1; done
  adb shell sh /data/local/tmp/pinch-go.sh && echo "pinched after $now"
done
