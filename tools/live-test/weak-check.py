#!/usr/bin/env python3
"""42-weak-signal: did the map come once the signal was back? weak-check.py <out>   reads 42-1-no-signal.png and 42-2-signal-back.png.
It also says when the signal was back (directions/done.txt) and, on an iPhone, what the map lost and when it came (map-asked.txt, MLRNAskAgain.m)"""
import re, subprocess, sys
from pathlib import Path

def drawn(raw, w):
    """how much of a grey picture is the edge of something, in hundredths: streets and names are, empty land isn't"""
    n = edge = 0
    for y in range(0, len(raw) // w * w, w):
        row = raw[y:y + w]; n += w - 1; edge += sum(1 for a, b in zip(row, row[1:]) if abs(a - b) > 5)
    return 100 * edge / max(n, 1)

def look(png):
    # the middle of the map, clear of the buttons round it
    return drawn(subprocess.run(['ffmpeg', '-v', 'error', '-i', str(png), '-vf', 'crop=iw*0.6:ih*0.3:iw*0.1:ih*0.25,scale=400:-2', '-pix_fmt', 'gray', '-f', 'rawvideo', '-'], capture_output=True).stdout, 400)

def judge(before, after):
    # in a browser on 2 Jan: 7.5 with only their own roads and the pins, 28.8 with the map under them
    return None if after >= 12 and after >= before * 1.6 else 'the map never came, or was there all along'

def asked(lines):
    """what the iPhone's map said of its requests, in a few words"""
    at = lambda l: (re.search(r'\d\d:\d\d:\d\d', l) or ['?'])[0]
    lost = [l for l in lines if '[rlt-map] lost (' in l]; came = [l for l in lines if '[rlt-map] came (' in l]
    codes = ', '.join(sorted({re.search(r'lost \((-?\d+)\)', l)[1] for l in lost}))
    return ([f'lost {len(lost)} times, {at(lost[0])} to {at(lost[-1])} (code {codes})'] if lost else ['nothing was said to be lost']) + [f'came after all {len(came)}' + (f', {at(came[0])} to {at(came[-1])}' if came else '')]

if __name__ == '__main__':
    out = Path(sys.argv[1]); read = lambda f: (out / f).read_text(errors='replace').splitlines() if (out / f).exists() else []
    for l in [l for l in read('directions/done.txt') if re.search('map server|signal o', l)] + (['asked: ' + x for x in asked(read('map-asked.txt'))] if (out / 'map-asked.txt').exists() else []): print(l)
    at = [next(iter(sorted(Path(sys.argv[1]).rglob(n))), None) for n in ('42-1-no-signal.png', '42-2-signal-back.png')]
    if not all(at): print('FAIL map: no pictures of it'); sys.exit(1)
    a, b = map(look, at); bad = judge(a, b)
    print(f"{'FAIL' if bad else 'ok  '} map: {a:.1f} of it drawn without a signal, {b:.1f} a minute after it came back{': ' + bad if bad else ''}"); sys.exit(1 if bad else 0)
