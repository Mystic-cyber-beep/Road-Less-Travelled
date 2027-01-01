#!/usr/bin/env python3
"""Where two fingers go on Discover's map: pinch-where.py <logcat.txt> <photo|down>
Prints x1 y1 x2 y2 in parts of the screen, from what the app last said of its map (PostcardMap.tsx, live test only; the phone's own
list of what is on the screen can't be asked while the test tool is using it). photo: the first finger on a photo, the second across
the map from it. down: one above the other."""
import json, math, re, sys
last = {}
for l in open(sys.argv[1], errors='replace'):
    m = re.search(r'\[rlt\] (map-(?:discover|photos|box)) (\{[^}]*\})', l)
    if m: last[m[1]] = json.loads(m[2])
if len(last) < 3: sys.exit(0)
at, box = last['map-discover'], last['map-box']
def xy(lon, lat):
    w = 512 * 2 ** at['zoom']
    return (lon + 180) / 360 * w, (.5 - math.log(math.tan(math.pi / 4 + lat * math.pi / 360)) / (2 * math.pi)) * w
l, t, w, h = box['x'], box['y'], box['w'], box['h'] - box['foot'] # the place below lies over its foot
if sys.argv[2] == 'down': f = [l + w * .45, t + h * .1, l + w * .55, t + h * .9]
else:
    cx, cy = xy(at['lon'], at['lat']); on = []
    for p in last['map-photos']['where'].split():
        x, y = xy(*map(float, p.split(',')))
        x, y = l + w / 2 + x - cx, t + box['h'] / 2 + y - cy - 42 # the middle of the photo, which stands on its place
        if l + 24 < x < l + w - 24 and t + 24 < y < t + h - 24: on.append((x, y))
    if not on: sys.exit(0)
    x, y = max(on, key=lambda p: abs(p[0] - l - w / 2)) # the one nearest a side: the most room across
    f = [x, y, l + w * (.94 if x < l + w / 2 else .06), min(max(y + h * .1, t + 20), t + h - 20)]
print(' '.join(f'{v:.4f}' for v in (f[0] / box['W'], f[1] / box['H'], f[2] / box['W'], f[3] / box['H'])))
