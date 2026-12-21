#!/usr/bin/env python3
"""Generates the Road Less Travelled icon artwork as SVG (rendered to PNGs by render.js).

Earthy palette: warm cream sky and low sun, layered sage mountains with a touch of snow,
forest hills with pines, and a cream road winding up into the trees.
"""
import math, sys, os

OUT = sys.argv[1] if len(sys.argv) > 1 else '.'

def bez(p0, p1, p2, p3, t):
    u = 1 - t
    return tuple(u**3*a + 3*u*u*t*b + 3*u*t*t*c + t**3*d for a, b, c, d in zip(p0, p1, p2, p3))

def road_polygon(width_bottom=300, width_top=8, steps=700):
    # centreline: from below the bottom edge, sweeping left then right, up to the hill crest
    segs = [((640, 1130), (560, 990), (300, 930), (440, 830)),
            ((440, 830), (560, 750), (720, 760), (600, 690))]
    pts = []
    for si, s in enumerate(segs):
        for i in range(steps + 1):
            if si and i == 0: continue
            t = i / steps
            pts.append(bez(*s, t))
    n = len(pts)
    left, right, centre = [], [], []
    for i, p in enumerate(pts):
        f = i / (n - 1)
        # perspective: width shrinks quickly towards the distance
        w = width_top + (width_bottom - width_top) * (1 - f) ** 2.2
        a = pts[max(0, i - 1)]; b = pts[min(n - 1, i + 1)]
        dx, dy = b[0] - a[0], b[1] - a[1]
        L = math.hypot(dx, dy) or 1
        nx, ny = -dy / L, dx / L
        left.append((p[0] + nx * w / 2, p[1] + ny * w / 2))
        right.append((p[0] - nx * w / 2, p[1] - ny * w / 2))
        centre.append((p, w))
    # the road surface as overlapping discs along the centreline: tight bends can't fold over
    d = ' '.join(
        f'M{p[0]-w/2:.1f},{p[1]:.1f} a{w/2:.1f},{w/2:.1f} 0 1,0 {w:.1f},0 a{w/2:.1f},{w/2:.1f} 0 1,0 {-w:.1f},0Z'
        for p, w in centre)
    # dashed centre line: short quads that shrink with distance
    dashes = []
    for i in range(0, n - 30, 40):
        (p, w), (q, w2) = centre[i], centre[min(n - 1, i + 20)]
        lw = max(1.2, w * 0.035)
        dx, dy = q[0] - p[0], q[1] - p[1]; L = math.hypot(dx, dy) or 1
        nx, ny = -dy / L * lw / 2, dx / L * lw / 2
        dashes.append(f'M{p[0]+nx:.1f},{p[1]+ny:.1f} L{q[0]+nx:.1f},{q[1]+ny:.1f} L{q[0]-nx:.1f},{q[1]-ny:.1f} L{p[0]-nx:.1f},{p[1]-ny:.1f}Z')
    return d, ' '.join(dashes)

def pine(x, base, h, color):
    w = h * 0.42
    return (f'<path d="M{x:.1f},{base-h:.1f} L{x+w*0.5:.1f},{base-h*0.45:.1f} L{x+w*0.3:.1f},{base-h*0.45:.1f} '
            f'L{x+w*0.62:.1f},{base:.1f} L{x-w*0.62:.1f},{base:.1f} L{x-w*0.3:.1f},{base-h*0.45:.1f} L{x-w*0.5:.1f},{base-h*0.45:.1f}Z" fill="{color}"/>')

def hill_y(x):
    # the forest hill's ridge (matches the path below), used to stand pines on it
    return 690 - 70 * math.sin((x + 120) / 1500 * math.pi) - 25 * math.sin(x / 210)

def scene():
    road, dashes = road_polygon()
    hill = 'M' + ' L'.join(f'{x},{hill_y(x):.1f}' for x in range(-500, 1530, 20)) + ' L1530,1600 L-500,1600Z'
    trees_back = ''.join(pine(x, hill_y(x) + 16, 70 + 34 * ((x * 37) % 7) / 7, '#24513C') for x in range(-470, 1520, 84) if not 500 < x < 680)
    trees_front = ''.join(pine(x, y, h, '#1D4332') for x, y, h in [
        (500, 728, 110), (452, 744, 84), (668, 722, 118), (716, 742, 86),
        (150, 880, 230), (70, 905, 170), (900, 870, 250), (975, 900, 190)])
    return f'''
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#F7F0E0"/><stop offset="0.55" stop-color="#F3E3C2"/><stop offset="1" stop-color="#EBCF9E"/>
    </linearGradient>
    <radialGradient id="sun" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#FBE3B0"/><stop offset="0.6" stop-color="#F6CF8C" stop-opacity="0.9"/><stop offset="1" stop-color="#F6CF8C" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="meadow" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3F7A58"/><stop offset="1" stop-color="#1F4A37"/>
    </linearGradient>
    <linearGradient id="road" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#E9D8B4"/><stop offset="1" stop-color="#F6EBD3"/>
    </linearGradient>
    <linearGradient id="haze" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#F3E3C2" stop-opacity="0"/><stop offset="1" stop-color="#F3E3C2" stop-opacity="0.55"/>
    </linearGradient>
  </defs>
  <rect x="-500" y="-500" width="2030" height="2100" fill="url(#sky)"/>
  <circle cx="655" cy="372" r="190" fill="url(#sun)"/>
  <circle cx="655" cy="372" r="92" fill="#F7D79C"/>
  <path d="M-500,600 L-180,470 L40,395 L170,450 L300,360 L430,248 L560,375 L680,322 L790,410 L960,300 L1120,420 L1530,360 L1530,760 L-500,760Z" fill="#B7C7AA"/>
  <path d="M430,248 L478,290 L452,286 L430,304 L404,292 L386,286Z M960,300 L1000,330 L978,330 L958,342 L940,330 L926,326Z" fill="#F8F1E1"/>
  <rect x="-500" y="420" width="2030" height="340" fill="url(#haze)"/>
  <path d="M-500,680 L-80,560 L120,600 L300,520 L470,610 L620,540 L780,600 L960,510 L1150,600 L1530,540 L1530,800 L-500,800Z" fill="#7C9E80"/>
  <path d="{hill}" fill="#3B6F52"/>
  {trees_back}
  <path d="M-500,900 C-100,810 250,830 520,860 C780,890 1050,820 1530,860 L1530,1600 L-500,1600Z" fill="url(#meadow)"/>
  <path d="{road}" fill="#EFDFBE" fill-rule="nonzero"/>
  <path d="{dashes}" fill="#E2A84E"/>
  {trees_front}
'''

def svg(view, body, bg=None, clip=None):
    x, y, w, h = view
    defs = ''
    if clip:
        defs = f'<clipPath id="r"><rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{clip}"/></clipPath>'
        body = f'<g clip-path="url(#r)">{body}</g>'
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x} {y} {w} {h}" width="1024" height="1024"><defs>{defs}</defs>{body}</svg>'

def mono(color='#FFFFFF'):
    # single-colour silhouette for Android themed icons and notifications: peaks + road
    road, _ = road_polygon(width_bottom=300, width_top=8)
    return f'''
  <path d="M120,700 L330,420 L430,520 L560,330 L770,610 L840,540 L920,700Z" fill="{color}"/>
  <g transform="translate(-40,-60)"><path d="{road}" fill="{color}"/></g>'''

os.makedirs(OUT, exist_ok=True)
S = scene()
open(f'{OUT}/icon.svg', 'w').write(svg((0, 0, 1024, 1024), S))
# Android adaptive background: same scene zoomed out so the visible centre (2/3) is the icon
open(f'{OUT}/adaptive-background.svg', 'w').write(svg((-256, -256, 1536, 1536), S))
open(f'{OUT}/adaptive-foreground.svg', 'w').write(svg((0, 0, 1024, 1024), ''))
open(f'{OUT}/monochrome.svg', 'w').write(svg((-256, -256, 1536, 1536), mono()))
open(f'{OUT}/notification.svg', 'w').write(svg((40, 180, 960, 960), mono()))
# splash / store-style tile: rounded square on transparent
open(f'{OUT}/splash.svg', 'w').write(svg((0, 0, 1024, 1024), S, clip=230))
print('ok')
