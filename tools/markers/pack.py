"""
The two people (figures/ from "render.cjs <repo> figures") into assets/figures/<a|b><what they carry>.zip.
Each picture has few colours, listed skin first, then hair, then the rest: how many of each is in its name
("3-1.s14h12.png"), so the phone can colour a person by changing that list alone. Stored, not squeezed: PNGs already are.
"""
import glob, io, os, re, sys, zipfile
import imagequant
import numpy as np
from PIL import Image
out = os.path.join(sys.argv[1], 'assets/figures'); os.makedirs(out, exist_ok=True)

def flat(px, keep, colours):
    """those pixels as few colours: (index per pixel, palette)"""
    if not keep.any(): return np.zeros(keep.shape, int), np.zeros((0, 4), np.uint8)
    im = px.copy(); im[~keep] = 0
    q = imagequant.quantize_pil_image(Image.fromarray(im, 'RGBA'), dithering_level=.6, max_colors=colours)
    rgba = np.asarray(q.convert('RGBA')); pal, idx = np.unique(rgba[keep], axis=0, return_inverse=True)
    full = np.zeros(keep.shape, int); full[keep] = idx.ravel()
    return full, pal

def picture(f, big):
    px, m = np.asarray(Image.open(f).convert('RGBA')).copy(), np.asarray(Image.open(f[:-4] + '+.png').convert('RGBA')).astype(int)
    px[px[..., 3] == 0] = 0
    on = (px[..., 3] > 90) & (m[..., 3] > 90)
    skin, hair = on & (m[..., 0] > 127), on & (m[..., 1] > 127) & (m[..., 0] <= 127)
    sets = [flat(px, k, n) for k, n in ((skin, 26 if big else 14), (hair, 22 if big else 12), (~(skin | hair), 130 if big else 70))]
    idx, at = np.zeros(skin.shape, int), 0
    for (i, pal), k in zip(sets, (skin, hair, ~(skin | hair))): idx[k] = i[k] + at; at += len(pal)
    pal = np.concatenate([s[1] for s in sets]); assert len(pal) <= 256
    im = Image.fromarray(idx.astype(np.uint8), 'P'); im.putpalette(pal[:, :3].tobytes())
    b = io.BytesIO(); im.save(b, 'PNG', optimize=False, compress_level=9, transparency=bytes(pal[:, 3].tolist()))
    return b.getvalue(), len(sets[0][1]), len(sets[1][1])

total = 0
for who in sorted({re.match(r'[a-z]+', os.path.basename(f))[0] for f in glob.glob('figures/*.png')}):
    z = zipfile.ZipFile(os.path.join(out, who + '.zip'), 'w', zipfile.ZIP_STORED)
    # the map's 24 (all eight ways standing, then left foot, then right foot), then the three big ones
    for name in [f'{i}-{s}' for s in range(3) for i in range(8)] + [f'big-{s}' for s in range(3)]:
        data, s, h = picture(f'figures/{who}-{name}.png', name.startswith('big'))
        z.writestr(zipfile.ZipInfo(f'{name}.s{s}h{h}.png', (2026, 1, 1, 0, 0, 0)), data)
    z.close(); n = os.path.getsize(z.filename); total += n; print(who, n)
print('together', total)
