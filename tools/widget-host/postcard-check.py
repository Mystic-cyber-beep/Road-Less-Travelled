#!/usr/bin/env python3
"""The finished postcard, looked at as a picture: postcard-check.py <folder>.
The folder holds ends.txt (first / last / home, as name|lon|lat), and for each side photo.jpg + photo.json, map.jpg +
map.json (what the app says about where its map is), and kept-photo.jpg. Prints OK or FAIL lines; exits 1 on any FAIL."""
import json, math, os, sys
from PIL import Image, ImageStat
D, bad = sys.argv[1], 0
def say(ok, text):
    global bad
    bad += not ok
    print(('OK: ' if ok else 'FAIL: ') + text)
rgb = lambda h: tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))
near = lambda a, b, d: sum((x - y) ** 2 for x, y in zip(a, b)) <= d * d
def tells(path):
    b = open(path, 'rb').read()
    return [t for t in (b'GPS', b'xmpmeta', b'\xa9xyz', b'12.58') if t in b] + (['GPS block'] if Image.open(path).getexif().get_ifd(0x8825) else [])
ends = [(n, float(x), float(y)) for n, x, y in (l.strip().split('|') for l in open(f'{D}/ends.txt') if l.strip())]
say(len(ends) >= 2, f'checking {", ".join(e[0] for e in ends)}')
if os.path.exists(f'{D}/kept-photo.jpg'):
    own = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../test/fixtures/photos/says-where.jpg')
    say(open(f'{D}/kept-photo.jpg', 'rb').read() == open(own, 'rb').read(), 'the photo already on the phone is exactly as it was, after being sent')
for side in ('photo', 'map'):
    f = next((p for p in (f'{D}/{side}.jpg', f'{D}/{side}.png') if os.path.exists(p)), None)
    if not f: say(False, f'{side} first: no picture was made'); continue
    im = Image.open(f).convert('RGB')
    try: facts = json.load(open(f'{D}/{side}.json'))
    except (OSError, ValueError): facts = {}
    if facts.get('lead') != side: say(False, f'{side} first: a picture, but the app did not say where its map is'); continue
    k = im.width / 1500
    say(im.width == 1500 and abs(im.height - facts['height']) <= 1, f'{side} first: {im.width} x {im.height}, {os.path.getsize(f) // 1024} KB')
    say(not tells(f), f'{side} first: no hidden details in the file')
    if side == 'photo':
        spread = ImageStat.Stat(im.crop((40, 40, 1460, 700))).stddev
        say(max(spread) > 12, 'photo first: the photo is on it')
    if not facts.get('lie'): say(False, f'{side} first: no map on it'); continue
    lie = facts['lie']; v, w, h, sw, sh, z = lie['view'], lie['w'], lie['h'], lie['size']['w'], lie['size']['h'], 2 ** lie['view']['z']
    def spot(lon, lat):
        q = math.sin(math.radians(lat))
        x, y = (lon + 180) / 360 * z, (0.5 - math.log((1 + q) / (1 - q)) / (4 * math.pi)) * z
        px, py, a = (x - v['x']) / v['w'] * sw - sw / 2, (y - v['y']) / v['h'] * sh - sh / 2, math.radians(lie['turn']) # the map may be turned in its window
        return facts['x'] + w / 2 + px * math.cos(a) - py * math.sin(a), facts['y'] + h / 2 + px * math.sin(a) + py * math.cos(a)
    fresh, faint = rgb(facts['fresh']), tuple(round(a * .75 + b * .25) for a, b in zip(rgb(facts['faint']), rgb(facts['land'])))
    warm = (231, 207, 148) # a road driven before, in the lamps' light
    ink = lambda x, y: any(near(im.getpixel((x, y)), c, d) for c, d in ((fresh, 48), (warm, 14) if facts.get('lamps') else (faint, 26)))
    def inked(cx, cy, r): # any of the way's own ink on the map within r of a point
        for y in range(int(max(facts['y'], cy - r)), int(min(facts['y'] + h, cy + r)) + 1):
            for x in range(int(max(facts['x'], cx - r)), int(min(facts['x'] + w, cx + r)) + 1):
                if (x - cx) ** 2 + (y - cy) ** 2 <= r * r and ink(int(x * k), int(y * k)): return x, y
        return None
    # first, that this can find the way at all: where the app says it drew it, there is ink
    on = [p for p in (spot(*q) for q in facts['on']) if inked(*p, 7)]
    say(facts['on'] and len(on) >= len(facts['on']) * .6, f'{side} first: the way is where the map says it is ({len(on)} of {len(facts["on"])} places looked at)')
    for name, lon, lat in ends:
        a, km = spot(lon, lat), math.dist(spot(lon, lat), spot(lon, lat + 1 / 111.32)) # a kilometre there, in dots
        r = km - 10 # the way may end a kilometre off, and the line itself is this thick
        if r < 6: say(False, f'{side} first: the map is too far out to tell, {name} (choose a shorter trip)'); continue
        hit = inked(*a, r)
        say(not hit, f'{side} first: nothing of the way within {r:.0f} dots ({r / km * 1000:.0f} m) of {name}' + (f' (found at {hit[0]}, {hit[1]})' if hit else ''))
sys.exit(1 if bad else 0)
