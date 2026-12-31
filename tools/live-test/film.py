#!/usr/bin/env python3
"""Blank moments in films of the pretend phone's screen: everything between the status bar and the bottom edge one flat colour.
  film.py <out> <name>...   reads <out>/<name>.mp4, leaves a sheet of pictures beside it (<name>.png)"""
import subprocess, sys, shutil
from pathlib import Path

W, H, FPS, LONGEST = 54, 116, 30, 250  # a moment over a quarter of a second is seen as a flash

def blanks(frames):
    """[(first frame, how many, grey)]"""
    out = []
    for i, f in enumerate(frames):
        mid = f[W * int(H * 0.09):W * int(H * 0.93)]
        lo, hi = min(mid), max(mid)
        if hi - lo > 10: continue
        if out and out[-1][0] + out[-1][1] == i: out[-1][1] += 1
        else: out.append([i, 1, (lo + hi) // 2])
    return out

def main(folder, names):
    bad = 0
    for n in names:
        film = Path(folder) / f'{n}.mp4'
        if not shutil.which('ffmpeg') or not film.exists() or film.stat().st_size < 1000:
            print(f'{n}: NOT CHECKED for blank moments ({"no film" if shutil.which("ffmpeg") else "no ffmpeg"})'); continue
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(film), '-vf', f'fps={FPS},scale={W}:{H}', '-pix_fmt', 'gray', '-f', 'rawvideo', '-'], capture_output=True).stdout
        frames = [raw[i:i + W * H] for i in range(0, len(raw) - W * H + 1, W * H)]
        if len(frames) < FPS: print(f'{n}: NOT CHECKED for blank moments (only {len(frames)} pictures in the film)'); continue
        b = blanks(frames); ms = lambda k: round(k * 1000 / FPS); worst = max((x[1] for x in b), default=0)
        print(f'{n}: {len(frames) / FPS:.0f} s, ' + ('never blank' if not b else 'blank ' + ', '.join(f'{ms(k)} ms at {i / FPS:.1f} s (grey {g} of 255)' for i, k, g in b[:6])))
        if ms(worst) > LONGEST: print(f'FAIL {n}: blank for {ms(worst)} ms'); bad = 1
        step = max(1, len(frames) / FPS / 48)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(film), '-vf', f'fps=1/{step:.3f},scale=200:-1,tile=8x6', '-frames:v', '1', str(film.with_suffix('.png'))])
    return bad

if __name__ == '__main__': sys.exit(main(sys.argv[1], sys.argv[2:]))
