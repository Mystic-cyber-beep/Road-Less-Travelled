#!/usr/bin/env python3
"""The video the app made itself (flows/28-replay-film.yaml): can it be played from beginning to end, is it upright, about as long as the
page said, and is there something moving in it? Leaves a picture from its middle and a sheet of the whole of it beside it.
  film-made.py <video.mp4> <seconds the page said>"""
import json, shutil, subprocess, sys
from pathlib import Path

W, H = 54, 96

def judge(info, frames, planned, errors=""):
    """What is wrong with it, in words. `frames`: small grey pictures of all of it."""
    v = next((s for s in info.get("streams", []) if s.get("codec_type") == "video"), None)
    if not v: return ["there is no picture in it"]
    wrong, secs, w, h = [], float(info.get("format", {}).get("duration") or 0), v.get("width", 0), v.get("height", 0)
    if v.get("codec_name") != "h264": wrong.append(f"it is {v.get('codec_name')}, not h264: other phones may not play it")
    if h <= w: wrong.append(f"it isn't upright ({w} by {h})")
    if errors.strip(): wrong.append("part of it can't be played: " + errors.strip().splitlines()[0][:120])
    if planned and abs(secs - planned) > max(2, planned * 0.1): wrong.append(f"it is {secs:.1f} s long, and the page said about {planned:.0f} s")
    if not planned: wrong.append("the page never said how long it would be")
    rate = v.get("avg_frame_rate", "0/1").split("/"); fps = float(rate[0]) / float(rate[1]) if len(rate) == 2 and float(rate[1]) else 0
    if fps and len(frames) < secs * fps * 0.95: wrong.append(f"only {len(frames)} of about {secs * fps:.0f} pictures could be read")
    if not frames: return wrong + ["no picture could be read"]
    mid = frames[len(frames) // 2]
    if max(mid) - min(mid) < 40: wrong.append("the picture in its middle is blank")
    a, b = frames[len(frames) // 3], frames[len(frames) // 2]
    if sum(abs(x - y) for x, y in zip(a, b)) / len(a) < 0.5: wrong.append("nothing moves in it")
    return wrong

def main(file, planned):
    f = Path(file)
    if not f.exists() or f.stat().st_size < 1000: print("FAIL film: no video came out of the phone"); return 1
    if not shutil.which("ffprobe"): print("FAIL film: NOT CHECKED, no ffmpeg on this computer"); return 1
    run = lambda *a: subprocess.run(a, capture_output=True)
    try: info = json.loads(run("ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(f)).stdout or b"{}")
    except ValueError: info = {}
    r = run("ffmpeg", "-v", "error", "-i", str(f), "-vf", f"scale={W}:{H}", "-pix_fmt", "gray", "-f", "rawvideo", "-")
    frames = [r.stdout[i:i + W * H] for i in range(0, len(r.stdout) - W * H + 1, W * H)]
    secs = float(info.get("format", {}).get("duration") or 0)
    run("ffmpeg", "-v", "error", "-y", "-ss", f"{secs / 2:.2f}", "-i", str(f), "-frames:v", "1", str(f.with_name(f.stem + "-middle.png")))
    run("ffmpeg", "-v", "error", "-y", "-i", str(f), "-vf", f"fps={12 / max(secs, 1):.4f},scale=240:-1,tile=6x2", "-frames:v", "1", str(f.with_name(f.stem + "-sheet.png")))
    wrong = judge(info, frames, planned, r.stderr.decode(errors="replace"))
    print(f"film: {secs:.1f} s (the page said about {planned:.0f} s), {len(frames)} pictures, {f.stat().st_size / 1e6:.1f} MB" + ("" if wrong else ", plays from beginning to end"))
    for w in wrong: print("FAIL film: " + w)
    return 1 if wrong else 0

if __name__ == "__main__": sys.exit(main(sys.argv[1], float(sys.argv[2] or 0)))
