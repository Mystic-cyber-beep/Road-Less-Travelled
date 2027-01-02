#!/usr/bin/env python3
"""Step 2 of 2: the sizes the app draws, from big see-through pictures of a lantern. Needs Pillow and numpy.
  python3 tools/lamps/pack.py <folder of pictures> [style,style]      e.g. the OUT of render.cjs

A NEW PICTURE (drawn by anybody, or made in Seedream) goes in the same way. Make a folder <folder>/<style>/ with
  big-night-lit.png  big-night-off.png  big-day-lit.png  big-day-off.png      and the same four named small-*, if there are any for the map
  lamp.json          {"big": {"tip": 0.05, "foot": 0.94, "light": 0.22}}      how far down the picture its tip, its foot and the middle of its light are (0 top, 1 bottom)
The lantern stands straight up in the middle with nothing around it: no ground, glow or background (all of those are added by the app, so they can be
switched on). Only big-night-lit and big-night-off are a must: whatever is missing is made from those. Then put how high the light is, which this
prints, in SHAPE in src/core/lamp.ts, and the style's name in the paths of src/data/lampArt.ts. Only the lantern the app draws is kept in assets/lamps.
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageFilter
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '../../assets/lamps'); SRC = sys.argv[1]
GOLD = {'night': (255, 194, 74), 'day': (255, 196, 0)}  # deeper by day: on a pale map the night's gold can't be told from the ground
# The drawn sizes: a lamp this many dots tall, in a box this wide and tall in parts of that, its foot this far over the bottom (FRAME in src/data/lampArt.ts)
SIZES = {'small': (168, 0.44), 'mid': (192, 0.32), 'big': (400, 0.32)}; OVER, UNDER = 0.02, 0.02
# The map's: 50 x 48 points, 28 tall, its foot 3 over the bottom; the light by itself 78 x 64. Three dots to a point
W, T, H, GW, GT, FOOT = 150, 144, 84, 234, 192, 9

def load(d, size, time, on):
    for s in (size, 'big'):
        for t in (time, 'night'):
            f = os.path.join(d, f'{s}-{t}-{on}.png')
            if os.path.exists(f): return Image.open(f).convert('RGBA'), s
    sys.exit(f'no picture for {d} {size} {time} {on}')
def cut(im, at, tall, w, h, foot):
    """The lamp `tall` dots tall in a w x h picture, its foot `foot` over the bottom. Worked out with the see-through parts weighed in, so no dark or pale edge appears."""
    k = tall / ((at['foot'] - at.get('tip', 0.0536)) * im.height); a = im.convert('RGBa'); cx = im.width / 2; x0 = cx - w / 2 / k; y0 = at['foot'] * im.height - (h - foot) / k
    return a.transform((w * 4, h * 4), Image.AFFINE, (1 / k / 4, 0, x0, 0, 1 / k / 4, y0), Image.BICUBIC).resize((w, h), Image.LANCZOS).convert('RGBA') if k > 0.2 else small(a, w, h, k, x0, y0)
def small(a, w, h, k, x0, y0):
    return a.resize((w, h), Image.LANCZOS, box=(max(0, x0), max(0, y0), min(a.width, x0 + w / k), min(a.height, y0 + h / k))).convert('RGBA') if x0 >= 0 and y0 >= 0 and y0 + h / k <= a.height and x0 + w / k <= a.width else padded(a, w, h, k, x0, y0)
def padded(a, w, h, k, x0, y0):
    p = Image.new('RGBa', (int(w / k) + 2, int(h / k) + 2)); p.paste(a, (round(-x0), round(-y0))); return p.resize((w, h), Image.LANCZOS, box=(0, 0, w / k, h / k)).convert('RGBA')
def glow(w, h, x, y, r, colour, most, ry=None, edge=2.1):
    """One colour all over and only its strength changing: soft right out to nothing, and a small file."""
    Y, X = np.mgrid[0:h, 0:w]; d = np.clip(np.hypot((X + 0.5 - x) / r, (Y + 0.5 - y) / (ry or r)), 0, 1)
    a = most * (0.62 * (1 - d) ** edge + 0.38 * np.exp(-(d / 0.3) ** 2)) * (1 - d ** 4); return a, colour
def paint(layers, w, h):
    a = np.zeros((h, w))
    for l, _ in layers: a = a + l * (1 - a)
    out = np.zeros((h, w, 4), np.uint8); out[..., :3] = layers[0][1]; out[..., 3] = np.round(a * 255); return Image.fromarray(out)
def outline(im, colour, r, most):
    """A hair of light or dark round it, so it stands off any ground."""
    a = im.getchannel('A').filter(ImageFilter.GaussianBlur(r)).point(lambda v: min(255, int(v * 2.1 * most))); o = Image.new('RGBA', im.size, colour + (0,)); o.putalpha(a); return Image.alpha_composite(o, im)
def save(im, f, colours=None):
    os.makedirs(os.path.dirname(f), exist_ok=True)
    a = np.array(im); a[a[..., 3] == 0] = 0; im = Image.fromarray(a)
    im.save(f, optimize=True); return os.path.getsize(f)

styles = sys.argv[2].split(',') if len(sys.argv) > 2 else sorted(s for s in os.listdir(SRC) if os.path.isdir(os.path.join(SRC, s)))
for time, most in (('night', 0.9), ('day', 0.95)): save(paint([glow(192, 192, 96, 96, 96, GOLD[time], most)], 192, 192), f'{OUT}/halo-{time}.png')
for s in styles:
    d = os.path.join(SRC, s); info = json.load(open(os.path.join(d, 'lamp.json'))); o = os.path.join(OUT, s); n = 0
    up = lambda q: (q['foot'] - q['light']) / (q['foot'] - q.get('tip', 0.0536)); sm = info.get('small', info['big'])
    for time in ('night', 'day'):
        ly = T - FOOT - H * up(sm); edge = ((4, 22, 30), 1.3, 0.5) if time == 'night' else ((255, 250, 232), 1.4, 0.75)
        for on in ('off', 'lit'):
            for size, (tall, w) in SIZES.items():
                im, got = load(d, 'small' if size == 'small' else 'big', time, on); n += save(cut(im, info[got], tall, round(tall * w), round(tall * (1 + OVER + UNDER)), round(tall * UNDER)), f'{o}/{size}-{time}-{on}.png')
            im, got = load(d, 'small', time, on); lamp = outline(cut(im, info[got], H, W, T, FOOT), *edge)
            if on == 'off': n += save(lamp, f'{o}/map-{time}-off@3x.png'); continue
            n += save(lamp, f'{o}/map-{time}-on@3x.png')  # lit, without its light round it
            behind = paint([glow(W, T, W / 2, ly, 60, GOLD[time], 1)], W, T); front = paint([glow(W, T, W / 2, ly, 30, (255, 232, 158) if time == 'night' else (255, 226, 96), 0.62 if time == 'night' else 0.5)], W, T); pale = paint([glow(W, T, W / 2, ly, 42, (255, 222, 132) if time == 'night' else (255, 214, 40), 0.8)], W, T)
            n += save(Image.alpha_composite(Image.alpha_composite(Image.alpha_composite(behind, pale), lamp), front), f'{o}/map-{time}-lit@3x.png')
        gy = GT - FOOT - H * up(sm); n += save(paint([glow(GW, GT, GW / 2, gy, 84, GOLD[time], 0.95), glow(GW, GT, GW / 2, GT - 24, 78, GOLD[time], 0.34, 23)], GW, GT), f'{o}/glow-{time}@3x.png')
    print(s, f"light: {up(info['big']):.3f} up it, {up(sm):.3f} on the map. {n // 1024} KB")
