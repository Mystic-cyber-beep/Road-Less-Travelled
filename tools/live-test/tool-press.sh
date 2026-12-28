#!/usr/bin/env bash
# Reads one part's lines of touches.txt. Succeeds only if the last press the app was given was cancelled
# AND the phone's own touch service says why: the test tool's pretend touchscreen was unplugged with the
# finger still down. A press cancelled in any other way is the app's or iOS's doing, and stays a failure.
L=$(grep -E 'backboardd.*canceling paths contacts: \[pathIndex|\[rlt-touch\] phone (up|CANCELLED)' | tail -2)
[ "$(grep -c 'backboardd.*canceling paths' <<< "$L")" = 1 ] && [ "$(grep -c 'phone CANCELLED' <<< "$L")" = 1 ] || exit 1
# both within a tenth of a second or so
python3 -I - "$L" <<'P'
import re, sys
t = [int(h) * 3600 + int(m) * 60 + float(s) for h, m, s in re.findall(r'^\S+ (\d\d):(\d\d):([\d.]+)', sys.argv[1], re.M)]
sys.exit(0 if len(t) == 2 and abs(t[0] - t[1]) < 0.25 else 1)
P
