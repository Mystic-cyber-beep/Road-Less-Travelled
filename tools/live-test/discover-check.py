#!/usr/bin/env python3
"""38-discover-map on Android: did two fingers zoom Discover's map out, and did it stay? discover-check.py <logcat.txt> <pinch-discover.txt>
The app says where that map is whenever it comes to rest (PostcardMap.tsx "map-discover", live test only)."""
import json, re, sys
secs = lambda s: sum(float(x) * k for x, k in zip(s.split(':'), (3600, 60, 1)))
said, bad = [], []
for l in open(sys.argv[1], errors='replace'):
    m = re.search(r'(\d\d:\d\d:\d\d\.\d+).*\[rlt\] map-discover (\{[^}]*\})', l)
    if m: said.append((secs(m[1]), json.loads(m[2])))
try: felt = re.findall(r'^fingers (\S+) to (\S+) \((\w+)', open(sys.argv[2]).read(), re.M)
except OSError: felt = []
def check(ok, what):
    print(('ok   ' if ok else 'FAIL ') + what)
    if not ok: bad.append(what)
check([x[2] for x in felt][-2:] == ['photo', 'down'], f'two pinches were made, the first from on top of a photo ({", ".join(x[2] for x in felt) or "none"})')
for a, b, how in felt[-2:]:
    a, b = secs(a), secs(b)
    before, after = [x for t, x in said if t < a], [x for t, x in said if a <= t < b + 20]
    if not before or not after: check(False, f'{how}: the map {"never moved" if before else "was not heard before it"}'); continue
    z = before[-1]['zoom']; first = next((x for t, x in said if a <= t and x['hand']), None)
    check(bool(first) and z - after[-1]['zoom'] >= 1, f"{how}: from {z} out to {after[-1]['zoom']}, and still there after it")
    check(all(x['hand'] for x in after), f'{how}: nothing but the fingers moved it')
sys.exit(1 if bad else 0)
