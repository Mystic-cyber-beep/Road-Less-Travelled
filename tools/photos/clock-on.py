"""Home shows the photo right up under the phone's clock. Which clock can be read on each of our own photos, a white one ("light") or a dark one ("dark")?
Written to src/data/clockOn.json by the photo's own page; one left out has neither, and Home then keeps a strip of sky behind the clock.
  python3 -I tools/photos/clock-on.py <folder of photos already fetched, named i + md5 of the address>      (fetches what is missing, slowly; with a second word, nothing is fetched)"""
import json, sys, os, hashlib, urllib.request, time, io, pathlib
from PIL import Image
root = pathlib.Path(__file__).resolve().parents[2]; cache = pathlib.Path(sys.argv[1]); cache.mkdir(exist_ok=True, parents=True)
def lum(p):
    f = lambda c: c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (f(x / 255) for x in p[:3]); return 0.2126 * r + 0.7152 * g + 0.0722 * b
out, missing = {}, []
for e in json.load(open(root / 'src/data/curatedPlaces.json'))['places']:
    if not e.get('reviewed') or not e.get('photo'): continue
    u = e['photo']['thumb']; f = cache / ('i' + hashlib.md5(u.encode()).hexdigest())
    if not f.exists():
        if len(sys.argv) > 2: missing.append((e['id'], 'not fetched')); continue
        try: f.write_bytes(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'photo-check/1.0'}), timeout=20).read()); time.sleep(1.5)
        except Exception as x: missing.append((e['id'], str(x)[:60])); continue
    im = Image.open(io.BytesIO(f.read_bytes())).convert('RGB'); w, h = im.size
    k = 390 / 472; cw, ch = (min(w, h * k), h) if w / h > k else (w, w / k); x0, y0 = (w - cw) / 2, (h - ch) / 2
    l = []
    for a, b in ((0.04, 0.34), (0.66, 0.96)): # the clock's corner, and the battery's
        l += [lum(p) for p in im.crop((int(x0 + cw * a), int(y0), int(x0 + cw * b), int(y0 + ch * 0.09))).resize((40, 12)).get_flattened_data()]
    l.sort(); white, dark = 1.05 / (l[int(len(l) * 0.92)] + 0.05), (l[int(len(l) * 0.08)] + 0.05) / 0.05
    if max(white, dark) >= 3.5: out[e['photo']['page']] = 'light' if white >= dark else 'dark'
    print(e['id'], f'{white:.1f} {dark:.1f}', out.get(e['photo']['page'], 'strip'))
(root / 'src/data/clockOn.json').write_text(json.dumps(out, indent=1, sort_keys=True) + '\n'); print(len(out), 'of them', 'missing', missing)
