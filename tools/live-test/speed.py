#!/usr/bin/env python3
"""What speed.sh measured, against tools/live-test/speed-limits.json.
  speed.py <folder> <limits.json>              prints PASS/FAIL 21-speed, writes speed.json
  speed.py --parts <smaps>                     megabytes by the name the phone gives each piece of memory, biggest first
  speed.py --baseline <speed.json> <limits>    a good run becomes what later ones are measured against"""
import json, re, statistics, sys
from pathlib import Path

ROOM = 1.5  # one run of a pretend phone differs a good deal from the next
FLOOR = {'open_ms': 1500, 'tab_first_ms': 700, 'tab_again_ms': 500, 'feed_frame_ms': 30, 'feed_stall_ms': 2000, 'memory_mb': 60, 'memory_growth_mb': 60}

def parts(smaps: str):
    """Private megabytes by name: [anon:scudo:...] is native code and pictures, [anon:dalvik-...] Java, [anon:hermes...] JavaScript."""
    by, name = {}, ''
    for l in smaps.splitlines():
        m = re.match(r'[0-9a-f]+-[0-9a-f]+ \S+ \S+ \S+ \d+\s*(.*)', l)
        if m: name = re.sub(r'\d{3,}|0x[0-9a-f]+', 'N', Path(m[1]).name if m[1].startswith('/') else m[1] or '(no name)')
        elif l.startswith(('Private_Dirty:', 'Private_Clean:')): by[name] = by.get(name, 0) + int(l.split()[1])
    return {k: round(v / 1024, 1) for k, v in sorted(by.items(), key=lambda x: -x[1]) if v >= 1024}

def read(d: Path):
    text = lambda n: (d / n).read_text(errors='replace') if (d / n).exists() else ''
    marks = [(float(a), b) for a, b in (l.split(' ', 1) for l in text('marks.txt').splitlines() if ' ' in l)]
    log = []
    for l in text('log.txt').splitlines():
        m = re.match(r'\s*(\d+\.\d+).*?\[rlt\] ([\w-]+) (\{.*\})', l)
        if m: log.append((float(m[1]), m[2], json.loads(m[3])))
    if re.search(r'FATAL EXCEPTION', text('log.txt')): raise ValueError('the app crashed')
    end = lambda i: marks[i + 1][0] if i + 1 < len(marks) else float('inf')
    opened, first, again, out = [], {}, {}, {}
    for i, (t, w) in enumerate(marks):
        here = [x for x in log if t <= x[0] < end(i)]
        if w.startswith('open ') and w != 'open 1':
            shown = next((x[0] for x in here if x[1] == 'home-shown'), None)
            if shown is None: raise ValueError(f'Home never came up ({w})')
            ready = shown # usable: Home is there, and the app hasn't stopped answering for a second and a half
            for at, what, more in here:
                if what == 'stall' and at > ready and at - more['ms'] / 1000 - ready < 1.5: ready = at
            opened.append((ready - t) * 1000)
        if w.startswith('tab '):
            _, turn, tab = w.split()
            ms = next((x[2]['ms'] for x in here if x[1] == 'tab-shown'), None)
            if ms is None and turn == 'first': # made only now, so it wasn't listening yet: until the app stopped being busy with it
                press = next((x[0] for x in here if x[1] == 'touch-up'), None)
                if press is not None: ms = round(max([x[0] for x in here if x[1] == 'stall' and x[0] - press < 5] + [press]) * 1000 - press * 1000)
            if ms is None: raise ValueError(f'{tab} never opened')
            (first if turn == 'first' else again)[tab] = ms
        if w == 'scroll': out['feed_stall_ms'] = sum(x[2]['ms'] for x in here if x[1] == 'stall')
    out['open_ms'] = round(statistics.median(opened)); out['tab_first_ms'] = max(first.values()); out['tab_again_ms'] = max(again.values())
    f = text('frames-feed.txt'); p = re.search(r'90th percentile: (\d+)ms', f); n = re.search(r'Total frames rendered: (\d+)', f); j = re.search(r'Janky frames: (\d+) \(([\d.]+)%\)', f)
    if not p or not n or int(n[1]) < 50: raise ValueError(f"the Feed didn't scroll ({n[1] if n else 0} frames)")
    out['feed_frame_ms'] = int(p[1])
    pss = lambda n: round(int(re.search(r'TOTAL PSS:\s*(\d+)', text(n)[:20000] or '')[1]) / 1024)
    early, late = pss('memory-early.txt'), pss('memory-late.txt')
    out['memory_mb'] = late; out['memory_growth_mb'] = max(0, late - early)
    more = {'opened': [round(x) for x in opened], 'first': first, 'again': again, 'feed_frames': int(n[1]), 'feed_late_frames': f'{j[1]} ({j[2]}%)' if j else None, 'memory_early_mb': early}
    # never judged: they say whether memory is still climbing, and how much of it was only waiting to be cleared up
    def kept(n):
        t = text(n); m = re.search(r'TOTAL PSS:\s*(\d+)', t); part = lambda w: re.search(rf'^\s*{w}\s+(\d+)', t, re.M)
        return {'all': round(int(m[1]) / 1024), **{k: round(int(x[1]) / 1024) for k, w in (('native', 'Native Heap'), ('java', 'Dalvik Heap'), ('unknown', 'Unknown')) if (x := part(w))}} if m else None
    tabs = sorted(d.glob('memory-tab-*.txt'), key=lambda f: int(f.stem.split('-')[2])); before = {}; more['memory_tabs'] = {}
    for f in tabs: # in the order they were opened, with how much more there is than after the one before it (left out when that one is missing)
        k = kept(f.name); n, name = f.stem.split('-')[2:4]; n = int(n)
        if k: more['memory_tabs'][name] = {**k, **({'more': k['all'] - before[n - 1]} if n - 1 in before else {})}; before[n] = k['all']
    rounds = sorted(d.glob('memory-round-*.txt'), key=lambda f: int(re.search(r'(\d+)', f.stem)[1]))
    more['memory_rounds'] = [kept(f.name) for f in rounds]; more['memory_tidied'] = kept('memory-tidied.txt'); more['really_tidied'] = bool(re.search(r'SIGUSR1|GC freed', text('tidy.txt')))
    if text('process.txt').strip() != 'same': raise ValueError('the app was closed and started again during the ten minutes')
    return out, more

if sys.argv[1] == '--parts':
    print('\n'.join(f'{v:8} MB  {k}' for k, v in parts(Path(sys.argv[2]).read_text(errors='replace')).items())); sys.exit(0)
if sys.argv[1] == '--baseline':
    got, lim = json.loads(Path(sys.argv[2]).read_text())['measured'], json.loads(Path(sys.argv[3]).read_text())
    lim['baseline'] = got; lim['limits'] = {k: round(max(v * ROOM, v + FLOOR[k])) for k, v in got.items()}
    Path(sys.argv[3]).write_text(json.dumps(lim, indent=2) + '\n'); sys.exit(0)

d = Path(sys.argv[1]); lim = json.loads(Path(sys.argv[2]).read_text())
try: got, more = read(d)
except (ValueError, TypeError, statistics.StatisticsError) as e: print(f'FAIL 21-speed ({e})'); sys.exit(1)
(d / 'speed.json').write_text(json.dumps({'measured': got, 'more': more}, indent=2) + '\n')
over = [f'{k} {got[k]}, limit {v}' for k, v in lim['limits'].items() if got[k] > v]
said = ', '.join(f'{k} {v}' for k, v in got.items()) + ('' if lim['baseline'] else '; first limits, no baseline yet')
print(f"FAIL 21-speed ({'; '.join(over)}; all: {said})" if over else f'PASS 21-speed ({said})')
print('  ' + json.dumps(more)); sys.exit(1 if over else 0)
