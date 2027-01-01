#!/usr/bin/env python3
"""34-day-drive: did the map do what the fingers said? pinch-check.py <logcat.txt> <pinch.txt>
The app says where its map is about once a second while a trip is recorded (ExploreMap.tsx "map-at", live test only); pinch.sh says when
the fingers were on. After each pinch: at least 1.5 further out, the same height to the end of the next 20 seconds, still following,
close to the car, and turned the way it goes. After the finger has let go and the arrow is pressed: back at that height."""
import json, re, sys
secs = lambda s: sum(float(x) * k for x, k in zip(s.split(':'), (3600, 60, 1)))
said, felt, drags = [], 0, []
for l in open(sys.argv[1], errors='replace'):
    m = re.search(r'(\d\d:\d\d:\d\d\.\d+).*\[rlt\] map-at (\{[^}]*\})', l)
    if m: said.append((secs(m[1]), json.loads(m[2])))
    if 'map-hand {"did":"pinch"' in l: felt += 1
    d = re.search(r'(\d\d:\d\d:\d\d\.\d+).*map-hand \{"did":"drag"', l)
    if d: drags.append(secs(d[1]))
pinches = [(secs(a), secs(b)) for a, b in re.findall(r'^fingers (\S+) to (\S+)', open(sys.argv[2]).read(), re.M)]
bad = []
apart = lambda a, b: abs((a - b + 180) % 360 - 180)
def check(ok, what):
    print(('ok   ' if ok else 'FAIL ') + what)
    if not ok: bad.append(what)
check(len(pinches) == 2, f'two pinches were made ({len(pinches)})')
check(felt >= 2, f'the app felt them as pinches ({felt})')
check(len(said) > 20, f'the app said where its map is ({len(said)} times)')
height = None
for n, (a, b) in enumerate(pinches, 1):
    before, after = [x for t, x in said if a - 10 < t < a], [x for t, x in said if b + 3 < t < b + 24]
    if not before or len(after) < 4: check(False, f'pinch {n}: the map was heard before it and after ({len(before)}, {len(after)})'); continue
    z0, zs = before[-1]['zoom'], [x['zoom'] for x in after]; height = zs[-1]
    check(z0 - max(zs) >= 1.5, f'pinch {n}: from {z0} out to {zs[0]}')
    check(max(zs) - min(zs) < 0.15, f'pinch {n}: and it stays there ({min(zs)} to {max(zs)})')
    check(all(x['follow'] for x in after), f'pinch {n}: still following')
    far = 90 * 156543 * 0.82 / 2 ** (zs[-1] + 1) # ninety points on the screen, in metres
    check(all(x['off'] is not None and x['off'] < far for x in after), f"pinch {n}: the car stays in its place (at most {max(x['off'] or 0 for x in after)} m off)")
    turned = [x for x in after if x['way'] is None or apart(x['turn'], x['way']) > 12]
    check(len(turned) <= 1, f"pinch {n}: turned the way it goes ({after[-1]['way']}): {[x['turn'] for x in after]}")
if len(pinches) == 2 and height is not None:
    let = next((t for t in drags if t > pinches[1][1] + 20), None) # (it lies still after that, and says where it is only when it moves)
    check(let is not None, 'one finger lets go')
    back = [x for t, x in said if let and t > let + 5 and x['follow']][2:]
    check(bool(back) and abs(back[-1]['zoom'] - height) < 0.2, f"the arrow brings it back at their height ({height}): {back[-1]['zoom'] if back else 'it never did'}")
sys.exit(1 if bad else 0)
