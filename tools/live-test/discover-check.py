#!/usr/bin/env python3
"""38-discover-map on Android: did Discover's map do what the fingers said? discover-check.py <logcat.txt> <pinch-discover.txt>
The app says where that map is whenever it comes to rest, and which photo was opened (PostcardMap.tsx, live test only); pinch.sh says
when the fingers were on. In order: a tap on a photo, a pinch from on top of one, a drag up from one, a pinch one finger above the other."""
import json, math, re, sys
from urllib.parse import unquote
secs = lambda s: sum(float(x) * k for x, k in zip(s.split(':'), (3600, 60, 1)))
said, picks, bad = [], [], []
for l in open(sys.argv[1], errors='replace'):
    m = re.search(r'(\d\d:\d\d:\d\d\.\d+).*\[rlt\] map-(discover|pick) (\{[^}]*\})', l)
    if m: (said if m[2] == 'discover' else picks).append((secs(m[1]), json.loads(m[3])))
try: felt = re.findall(r'^fingers (\S+) to (\S+) \((\w+) (\S+):', open(sys.argv[2]).read(), re.M)
except OSError: felt = []
def check(ok, what):
    print(('ok   ' if ok else 'FAIL ') + what)
    if not ok: bad.append(what)
def far(a, b, z): # points on the screen between two middles of the map
    w = 512 * 2 ** z; y = lambda p: math.log(math.tan(math.pi / 4 + p['lat'] * math.pi / 360)) / (2 * math.pi) * w
    return (b['lon'] - a['lon']) / 360 * w, y(b) - y(a)
check([x[2] for x in felt] == ['tap', 'photo', 'drag', 'down'], f'the fingers did all four ({", ".join(x[2] for x in felt) or "nothing"})')
start = None
for a, b, how, who in felt:
    a, b = secs(a), secs(b)
    before, after, opened = [x for t, x in said if t < a], [x for t, x in said if a <= t < b + 12], [x for t, x in picks if a <= t < b + 12]
    if not before: check(False, f'{how}: the map was not heard before it'); continue
    was = before[-1]; start = start or was
    if how == 'tap':
        check(was['zoom'] > 6 and abs(was['lat'] + 34.97) < 1.5 and abs(was['lon'] - 138.72) < 1.5, f"the map is of the places near them (zoom {was['zoom']}, {was['lat']}, {was['lon']})")
        check(len(opened) == 1 and opened[0]['id'] == unquote(who) != opened[0]['was'], f"tap: opened {[x['id'] for x in opened]}, pressed {unquote(who)}")
        check(not [x for x in after if x['hand']], 'tap: the map stayed where it was'); continue
    check(not opened, f'{how}: no photo opened by it')
    if not [x for x in after if x['hand']]: check(False, f'{how}: the map never moved'); continue
    now = after[-1]
    if how == 'drag':
        dx, dy = far(was, now, was['zoom']); check(dy < -80, f'drag: the map went {-dy:.0f} points up with the finger'); check(abs(now['zoom'] - was['zoom']) < .2, 'drag: at the same height')
    else: check(was['zoom'] - now['zoom'] >= 1, f"{how}: from {was['zoom']} out to {now['zoom']}, and still there after it")
    # said again in the same place is no move: only the map's height changed, with the words under it
    hand = [i for i, x in enumerate(after) if x['hand']]; rest = [(after[i - 1], x) for i, x in enumerate(after) if i and not x['hand'] and i > hand[0]]
    check(hand[0] == 0 and all(math.hypot(*far(p, x, p['zoom'])) < 20 and abs(x['zoom'] - p['zoom']) < .1 for p, x in rest), f'{how}: nothing but the fingers moved it')
if felt and start:
    end = said[-1][1]; dx, dy = far(start, end, start['zoom'])
    check(said[-1][0] > secs(felt[-1][1]) + 12 and not end['hand'] and abs(end['zoom'] - start['zoom']) < 2 and math.hypot(dx, dy) < 300, f"the button brought it back: zoom {end['zoom']}, {math.hypot(dx, dy):.0f} points from where it began")
sys.exit(1 if bad else 0)
