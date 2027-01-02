#!/usr/bin/env python3
"""What was learned from flows/22-directions.yaml: times, frames, and (Android) whether the phone was really asked to speak.
  directions.py <android|ios> <folder> <PASS|FAIL of the walkthrough itself>"""
import json, re, shutil, subprocess, sys
from pathlib import Path

def speech(d: Path, app='app.roadlesstravelled'):
    """From Android's own records, not the app's: it joined the phone's voice, and the voice played something."""
    text = lambda n: (d / n).read_text(errors='replace') if (d / n).exists() else ''
    log = text('speech-log.txt')
    joined = re.search(r'TextToSpeech.*?(?:[Ss]ucc?essfully bound to|Connected to TTS engine)\s*([\w.]*)', log)
    # the voice's own service, with this app among those holding on to it
    held = any(app in b for b in re.split(r'\n\s*\* ServiceRecord', text('services.txt')) if re.match(r'\{[^\n]*(tts|TextToSpeech)', b, re.I))
    engines = {m[2]: m[1] for m in re.finditer(r'package:(\S*tts\S*) uid:(\d+)', text('packages.txt'))}
    played = 0
    for name in ('audio.txt', 'audio-end.txt'):
        a = text(name)
        ids = {m[1] for m in re.finditer(r'piid:(\d+) (?:u(?:id)?/pid):(\d+)/', a) if m[2] in engines}
        played = max(played, sum(1 for m in re.finditer(r'piid:(\d+) (?:event|state):started', a) if m[1] in ids))
    return {'joined_voice': bool(joined) or held, 'held_open': held, 'engine': sorted(engines.values()), 'times_heard_playing': played}

def drawn(png: Path, top: float, bottom: float):
    """How much of a picture between two heights isn't black, in hundredths. None: it can't be looked at."""
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(png), '-vf', f'crop=iw:ih*{bottom - top:.3f}:0:ih*{top},scale=90:-1', '-pix_fmt', 'gray', '-f', 'rawvideo', '-'], capture_output=True).stdout
    return round(100 * sum(v > 24 for v in raw) / len(raw), 1) if len(raw) > 500 else None

def unlocked(out: Path):
    """The guide after the phone was locked: its words at the top and its map below are both there. What is wrong, or None."""
    if not shutil.which('ffmpeg'): return None
    p = next(iter(sorted(out.rglob('22-unlocked.png'), key=lambda q: -q.stat().st_mtime)), None)
    if not p: return 'there is no picture of it after unlocking'
    sky, land = drawn(p, 0.06, 0.28), drawn(p, 0.35, 0.85)
    return None if sky is not None and land is not None and min(sky, land) > 25 else f'after unlocking it was black (words {sky}%, map {land}% drawn)'

def waits(out: Path):
    """Android: every wait over 0.3 s in the app's own log, and in how many of them its own long work took at least half. The small sum beside each says how slow the phone was just then."""
    f = next((x for x in (out / 'logcat.txt', out / 'app-log.txt') if x.exists()), None)
    got = [json.loads(m[1]) for m in re.finditer(r'\[rlt\] stall (\{.*?\})', f.read_text(errors='replace'))] if f else []
    got = [x for x in got if 'work' in x]
    if not got: return None
    sums = sorted(x['sum'] for x in got)
    return {'over_300_ms': len(got), 'mostly_our_work': sum(x['work'] * 2 >= x['ms'] for x in got), 'most_work_in_one_ms': max(x['work'] for x in got), 'same_sum_then_ms': sums[len(sums) // 2]}

def frames(d: Path):
    f = (d / 'frames.txt').read_text(errors='replace') if (d / 'frames.txt').exists() else ''
    n, j, p = re.search(r'Total frames rendered: (\d+)', f), re.search(r'Janky frames: (\d+) \(([\d.]+)%\)', f), re.search(r'90th percentile: (\d+)ms', f)
    return {'frames': int(n[1]), 'late': f'{j[2]}%' if j else None, 'p90_ms': int(p[1]) if p else None} if n else None

def fallback(os_: str, drive: dict, flow: str):
    """No route, but the right thing done about it: said within about a minute, because the road servers were slow, with other
    maps apps offered. None if there was a route or nothing was offered; otherwise what was wrong with it, which may be nothing."""
    told = drive.get('noRoute') or []
    if drive.get('routes') or any(not t['again'] for t in drive['timings']) or not told: return None
    wrong, want = [], {'waze', 'google'} | ({'apple'} if os_ == 'ios' else set())
    for n in told:
        if n['why'] != 'slow': wrong.append(f"it said there was no route because: {n['why']}")
        if n['waited'] > 75_000: wrong.append(f"it took {round(n['waited'] / 1000)} s to say so")
        if set(n['offered']) != want: wrong.append(f"it offered {', '.join(n['offered']) or 'nothing'}")
    # every question answered, and quickly: then a route was owed
    answers = told[-1].get('answers') or []
    if answers and all(a['said'] == 'ok' and a['ms'] < 30_000 for a in answers) and told[-1]['got'] >= told[-1]['of']: wrong.append('the road servers had answered, so there should have been a route')
    if flow != 'PASS': wrong.append('the walkthrough itself failed')
    return list(dict.fromkeys(wrong))

def main():
    os_, d, flow = sys.argv[1], Path(sys.argv[2]), sys.argv[3]
    try: drive = json.loads((d / 'drive.json').read_text())
    except (OSError, ValueError): print('FAIL 22-directions-measured (nothing was measured)'); return 1
    away = fallback(os_, drive, flow)
    if away is not None:
        told = drive['noRoute']
        got = {'route': None, 'times_offered_another_app': len(told), 'told_after_s': [round(n['waited'] / 1000) for n in told], 'squares': f"{told[-1]['got']} of {told[-1]['of']}", 'servers': [f"{a['said']} after {round(a['ms'] / 1000)} s" for a in told[-1].get('answers', [])]}
        (d / 'measured.json').write_text(json.dumps({'fallback': got, 'wrong': away}, indent=2) + '\n')
        print(f"{'FAIL' if away else 'FALLBACK'} 22-directions-measured ({'; '.join(away) + '; ' if away else ''}no route was worked out, so directions themselves were NOT checked; {json.dumps(got)})")
        return 1 if away else 0
    lines, first = json.loads((d / 'said.json').read_text() or '[]'), next((t for t in drive['timings'] if not t['again']), None)
    again, wrong = [t for t in drive['timings'] if t['again']], []
    got = {'first_route_s': round((first['download'] + first['work']) / 1000, 1) if first else None, 'of_that_downloading_s': round(first['download'] / 1000, 1) if first else None, 'worked_out_ms': first['work'] if first else None,
           'new_route_ms': max((t['work'] for t in again), default=None), 'wrong_turn_to_new_route_s': drive['newAfter'], 'km': first['km'] if first else None, 'steps': drive['steps'],
           'fps': drive['fps'], 'fps_low': drive['fpsLow'], 'longest_wait_ms': drive['longestStall'], 'said': len(lines), 'said_locked': drive['saidHidden'], 'followed_locked_m': drive['hiddenMoved']}
    if not first: wrong.append('no route was worked out')
    elif first['work'] > 30_000: wrong.append('working out the first route took over 30 s')
    if again and got['new_route_ms'] > 20_000: wrong.append('a new route took over 20 s')
    if not lines: wrong.append('nothing was said')
    # the same guide on every phone: leaning back behind the car, with the street lights coming on (run 115's Samsung was flat and dark: its animations were off)
    if drive.get('lean') is False: wrong.append('the map lay flat instead of leaning back behind the car')
    if drive.get('lamps') == 0: wrong.append('no street light came on behind the car')
    got['same_sum_ms'] = {'drawing_the_map': drive.get('sumDrawn'), 'locked_nothing_drawn': drive.get('sumLocked')}
    if os_ == 'android':
        got['waits'] = waits(d.parent)
        s, f = speech(d), frames(d)
        got['speech'] = s; got['drawn'] = f
        if not s['joined_voice']: wrong.append('Android has no record of the app asking for its voice' + ('' if s['engine'] else ' (this pretend phone has no voice installed)'))
    if flow != 'PASS': wrong.append('the walkthrough itself failed')
    if flow == 'PASS' and (black := unlocked(d.parent)): wrong.append(black)
    (d / 'measured.json').write_text(json.dumps({'measured': got, 'wrong': wrong}, indent=2) + '\n')
    print(f"{'FAIL' if wrong else 'PASS'} 22-directions-measured ({'; '.join(wrong) + '; ' if wrong else ''}{json.dumps(got)})")
    return 1 if wrong else 0

if __name__ == '__main__': sys.exit(main())
