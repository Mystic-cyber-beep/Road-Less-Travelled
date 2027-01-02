#!/usr/bin/env python3
"""Where fingers go on Discover's map: pinch-where.py <logcat.txt> <tap|drag|photo|down|spot>
Prints whose mark it is, then x1 y1 x2 y2 in parts of the screen, from what the app last said of its map (PostcardMap.tsx, live test
only: what stands on the map isn't in the list of things on the screen that Android gives the test tool). Nothing, when there is none.
tap: a mark that isn't the open one. drag: from a mark, up. photo: the first finger on a mark, the second across the map from it.
down: one above the other. spot: where there is nothing, as far from every mark as can be."""
import json, math, re, sys
def where(lines, how):
    last = {}
    for l in lines:
        m = re.search(r'\[rlt\] (map-(?:discover|marks|box)) (\{[^}]*\})', l)
        if m: last[m[1]] = json.loads(m[2])
    if len(last) < 3: return None
    at, box = last['map-discover'], last['map-box']
    def xy(lon, lat):
        w = 512 * 2 ** at['zoom']
        return (lon + 180) / 360 * w, (.5 - math.log(math.tan(math.pi / 4 + lat * math.pi / 360)) / (2 * math.pi)) * w
    l, t, w, h = box['x'], box['y'], box['w'], box['h'] - box['foot'] # the place below lies over its foot
    who = '-'
    top = t + box.get('top', 0) + 8 # under what is said about a spot they pressed
    if how == 'down': f = [l + w * .45, t + h * .1, l + w * .55, t + h * .9]
    else:
        cx, cy = xy(at['lon'], at['lat']); on, opened = [], None
        for p in last['map-marks']['where'].split():
            name, lon, lat = p.split(',')
            x, y = xy(float(lon), float(lat))
            x, y = l + w / 2 + x - cx, t + box['h'] / 2 + y - cy
            if name == last['map-marks']['open']: opened = (x, y)
            if l + 24 < x < l + w - 24 and t + 24 < y < t + h - 24: on.append((x, y, name))
        if how == 'spot':
            every = [xy(float(lon), float(lat)) for _, lon, lat in (p.split(',') for p in last['map-marks']['where'].split())]
            every = [(l + w / 2 + x - cx, t + box['h'] / 2 + y - cy) for x, y in every] + [(l + w / 2, t + box['h'] / 2)] # and where they are, in the middle when the button has just been pressed
            free = [(l + w * i / 12, top + (t + h - 40 - top) * k / 8) for i in range(2, 11) for k in range(9)]
            x, y = max(free, key=lambda p: min(math.hypot(p[0] - a, p[1] - b) for a, b in every))
            if min(math.hypot(x - a, y - b) for a, b in every) < 36: return None
            return who, [x / box['W'], y / box['H'], x / box['W'], y / box['H']]
        if how == 'tap': on = [p for p in on if p[2] != last['map-marks']['open']]
        if not on: return None
        if how == 'tap': x, y, who = max(on, key=lambda p: math.hypot(p[0] - opened[0], p[1] - opened[1]) if opened else 0)
        elif how == 'drag': x, y, who = max(on, key=lambda p: p[1]) # the lowest: the most room above it
        else: x, y, who = max(on, key=lambda p: abs(p[0] - l - w / 2)) # the one nearest a side: the most room across
        f = [x, y, x, max(y - 200, 60)] if how in ('tap', 'drag') else [x, y, l + w * (.94 if x < l + w / 2 else .06), min(max(y + h * .1, t + 20), t + h - 20)]
    return who, [f[0] / box['W'], f[1] / box['H'], f[2] / box['W'], f[3] / box['H']]

if __name__ == '__main__':
    r = where(open(sys.argv[1], errors='replace'), sys.argv[2])
    if r: print(r[0], ' '.join(f'{v:.4f}' for v in r[1]))
