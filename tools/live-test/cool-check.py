#!/usr/bin/env python3
"""37-cool-drive: did its maps look right? cool-check.py <out>   reads the flow's pictures (37-….png).
On the share page the map is light by day and dark by night, each time it turns, and by night the street is golden. On the main map what
is still to come, ahead of the car, is golden by day and by night. Where nothing can be looked at, it says so."""
import shutil, subprocess, sys
from pathlib import Path

def look(png, top, bottom):
    """(how light, 0 to 255; how much of it is golden, in hundredths) of the part of a picture between two heights"""
    crop = f'crop=iw*0.84:ih*{bottom - top:.3f}:iw*0.08:ih*{top}'
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(png), '-vf', crop, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], capture_output=True).stdout
    n = len(raw) // 3
    if n < 1000: return None
    light = gold = 0
    for i in range(0, n * 3, 3):
        r, g, b = raw[i], raw[i + 1], raw[i + 2]
        light += r + g + b
        if r > 225 and 165 < g < 222 and b < 125: gold += 1 # #FFC24A, and a little either side
    return light / 3 / n, 100 * gold / n

def main(out):
    bad = 0
    def check(ok, what):
        nonlocal bad
        print(('ok   ' if ok else 'FAIL ') + what); bad |= not ok
    if not shutil.which('ffmpeg'): print('pictures NOT CHECKED (no ffmpeg)'); return 0
    def read(name, top, bottom):
        p = next((q for q in sorted(Path(out).rglob(f'37-{name}.png')) if '37-cool-drive' in str(q)), None); x = look(p, top, bottom) if p else None # the tool keeps them some folders down
        if x is None: check(False, f'{name}: no picture to look at')
        return x
    day, night, again, night2 = (read(n, 0.18, 0.46) for n in ('1-share-day', '2-share-night', '3-share-day-again', '4-share-night-again'))
    if all((day, night, again, night2)):
        check(day[0] - night[0] > 60, f'share page: light by day ({day[0]:.0f}), dark by night ({night[0]:.0f})')
        check(abs(again[0] - day[0]) < 25 and abs(night2[0] - night[0]) < 25, f'and the same each time it turns ({again[0]:.0f}, {night2[0]:.0f})')
        check(min(night[1], night2[1]) > 0.2, f'the street is golden by night ({night[1]:.2f}% and {night2[1]:.2f}% of the map)')
        print(f'     by day, where only its lamps are ({day[1]:.2f}%, {again[1]:.2f}%): too near to tell the two apart by, so look')
    for n in ('8-follow-day', 'b-follow-night'):
        x = read(n, 0.28, 0.55)
        if x: check(x[1] > 0.3, f'{n}: golden ahead of the car ({x[1]:.2f}%), how light {x[0]:.0f}')
    return int(bad)

if __name__ == '__main__': sys.exit(main(sys.argv[1]))
