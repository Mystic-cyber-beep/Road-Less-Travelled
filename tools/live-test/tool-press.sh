#!/usr/bin/env bash
# Reads one part's lines of touches.txt. Succeeds only if the app was given a press that was cancelled,
# AND for every such press the phone's own touch service says why: the test tool's pretend touchscreen was
# unplugged with the finger still down. That attempt didn't do what it says it did, so it proves nothing.
# One press cancelled in any other way is the app's or iOS's doing, and the part stays a failure.
python3 -I -c '
import re, sys
tool, app = [], []
for l in sys.stdin:
    m = re.match(r"\S+ (\d\d):(\d\d):([\d.]+)", l)
    if not m: continue
    t = int(m[1]) * 3600 + int(m[2]) * 60 + float(m[3])
    if "backboardd" in l and "canceling paths contacts: [pathIndex" in l: tool.append(t)
    elif "[rlt-touch] phone CANCELLED" in l:
        late = re.search(r"late (\d+) ms", l)  # heard by the app that much after it happened
        app.append(t - (int(late[1]) / 1000 if late else 0))
sys.exit(0 if app and all(any(abs(a - t) < 0.25 for t in tool) for a in app) else 1)'
