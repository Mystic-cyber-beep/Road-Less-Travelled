#!/usr/bin/env python3
"""What was learned from flows/22-directions.yaml: times, frames, and (Android) whether the phone was really asked to speak.
  directions.py <android|ios> <folder> <PASS|FAIL of the walkthrough itself>"""
import json, re, sys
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

def frames(d: Path):
    f = (d / 'frames.txt').read_text(errors='replace') if (d / 'frames.txt').exists() else ''
    n, j, p = re.search(r'Total frames rendered: (\d+)', f), re.search(r'Janky frames: (\d+) \(([\d.]+)%\)', f), re.search(r'90th percentile: (\d+)ms', f)
    return {'frames': int(n[1]), 'late': f'{j[2]}%' if j else None, 'p90_ms': int(p[1]) if p else None} if n else None

def main():
    os_, d, flow = sys.argv[1], Path(sys.argv[2]), sys.argv[3]
    try: drive = json.loads((d / 'drive.json').read_text())
    except (OSError, ValueError): print('FAIL 22-directions-measured (nothing was measured)'); return 1
    lines, first = json.loads((d / 'said.json').read_text() or '[]'), next((t for t in drive['timings'] if not t['again']), None)
    again, wrong = [t for t in drive['timings'] if t['again']], []
    got = {'first_route_s': round((first['download'] + first['work']) / 1000, 1) if first else None, 'of_that_downloading_s': round(first['download'] / 1000, 1) if first else None, 'worked_out_ms': first['work'] if first else None,
           'new_route_ms': max((t['work'] for t in again), default=None), 'wrong_turn_to_new_route_s': drive['newAfter'], 'km': first['km'] if first else None, 'steps': drive['steps'],
           'fps': drive['fps'], 'fps_low': drive['fpsLow'], 'longest_wait_ms': drive['longestStall'], 'said': len(lines), 'said_locked': drive['saidHidden'], 'followed_locked_m': drive['hiddenMoved']}
    if not first: wrong.append('no route was worked out')
    elif first['work'] > 30_000: wrong.append('working out the first route took over 30 s')
    if again and got['new_route_ms'] > 20_000: wrong.append('a new route took over 20 s')
    if not lines: wrong.append('nothing was said')
    if os_ == 'android':
        s, f = speech(d), frames(d)
        got['speech'] = s; got['drawn'] = f
        if not s['joined_voice']: wrong.append('Android has no record of the app asking for its voice' + ('' if s['engine'] else ' (this pretend phone has no voice installed)'))
    if flow != 'PASS': wrong.append('the walkthrough itself failed')
    (d / 'measured.json').write_text(json.dumps({'measured': got, 'wrong': wrong}, indent=2) + '\n')
    print(f"{'FAIL' if wrong else 'PASS'} 22-directions-measured ({'; '.join(wrong) + '; ' if wrong else ''}{json.dumps(got)})")
    return 1 if wrong else 0

if __name__ == '__main__': sys.exit(main())
