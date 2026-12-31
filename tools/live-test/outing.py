#!/usr/bin/env python3
"""A pretend phone's outing for outing.sh: drives off, parks, walks about, drives home, with GPS that wavers and steps that match.
  outing.py feed <whole|finish> <truth.csv> [<stand-still file>]   moves the emulator, by the clock, and writes where it really was
  outing.py now <n.db> <from ms>                                   what the app is doing: how many trips are being recorded, then in words
  outing.py judge <whole|finish> <n.db> <truth.csv> <from ms>      what was kept, against what was really driven and walked"""
import csv, json, math, os, random, sqlite3, subprocess, sys, time

LAT, LON, DEG = -35.0600, 138.8000, 111320.0
MLON = DEG * math.cos(math.radians(LAT))
APP = 'app.roadlesstravelled'
V, WALK = 14.0, 1.25   # metres a second
# metres east and north of the car: along the shops, round and back to it (about 850 m), standing about at each corner
SHOPS = [(60, 90), (150, 110), (180, 30), (110, -40), (170, -110), (60, -150), (-30, -90), (40, -20), (0, 0)]


def plan(which):
    """(what, seconds or where to, speed, which way). Each `what` is a line's name in truth.csv"""
    drive = lambda n, way: [(n, 6, 5, way), (n, 110, V, way), (n, 30, 0, way), (n, 6, 5, way), (n, 110, V, way), (n, 12, 2, way)]  # with a red light
    if which == 'whole':
        out = [('home', 45, 0, None)] + drive('drive', (0, 1)) + [('car', 20, 0, None)]
        for c in SHOPS: out += [('walk', c, WALK, 'to')] + ([('walk', 28, 0, None)] if c != (0, 0) else [])
        return out + [('back', 20, 0, None)] + drive('drive2', (0, -1)) + [('end', 1200, 0, None)]
    # straight away from the car for 110 m, then round it at that distance: gone, but not yet for long enough to be sure
    ring = [(110 * math.sin(a), 110 * math.cos(a)) for a in [math.pi / 4 + k * math.pi / 9 for k in range(9)]]
    return [('home', 45, 0, None)] + drive('drive', (0, 1)) + [('car', 10, 0, None)] + [('walk', c, WALK, 'to') for c in ring] + [('end', 1200, 0, None)]


def adb(*a, wait=True):
    p = subprocess.Popen(['adb', *a], stdout=subprocess.PIPE if wait else subprocess.DEVNULL, stderr=subprocess.STDOUT, text=True)
    if not wait: return ''
    try: return p.communicate(timeout=8)[0]
    except subprocess.TimeoutExpired: p.kill(); return ''


def tell(kind, n): adb('shell', 'am', 'broadcast', '-a', APP + '.motion.TEST', '-n', f'{APP}/{APP}.motion.MotionReceiver', '--ei', kind, str(n), wait=False)


def feed(which, truth, still=None):
    r, off = random.Random(7), int(adb('shell', 'date', '+%s%3N').strip()) - int(time.time() * 1000)
    f = open(truth, 'w', buffering=1); f.write('t,what,x,y,meters,steps\n')
    x = y = bx = by = meters = 0.0; steps = 7000.0; last = time.time(); said = 0.0; hinted = False; car = (0, 0)
    # does this emulator take a speed with half knots, or only whole ones?
    fine = 'OK' in adb('emu', 'geo', 'fix', str(LON), str(LAT), '0', '10', '2.5')
    print('speeds in', 'tenths of a knot' if fine else 'whole knots', flush=True)
    todo = plan(which)
    while todo:
        name, much, v, way = todo.pop(0); began = last
        if name == 'car': car = (x, y)
        goal = (car[0] + much[0], car[1] + much[1]) if way == 'to' else None
        while True:
            now = time.time(); dt = now - last; last = now; s = 0
            if still and os.path.exists(still): still = None; todo = [('end', 1200, 0, None)]; print('standing still', flush=True); break
            if goal:
                dx, dy = goal[0] - x, goal[1] - y; d = math.hypot(dx, dy); s = min(d, v * dt)
                if d: x += dx / d * s; y += dy / d * s
            elif way: s = v * dt; x += way[0] * s; y += way[1] * s
            meters += s; walking = name == 'walk' and s > 0
            if walking: steps += 1.8 * dt
            if name == 'drive' and now - began > 5 and not hinted: hinted = True; tell('activity', 0)  # a real phone feels the car set off
            if now - said >= (5 if walking else 10): said = now; tell('steps', round(steps))
            bx = bx * 0.9 + r.gauss(0, 1.1); by = by * 0.9 + r.gauss(0, 1.1)  # 2 to 3 m out, drifting, as GPS is
            kn = v * 1.944 if s else 0
            adb('emu', 'geo', 'fix', f'{LON + (x + bx) / MLON:.7f}', f'{LAT + (y + by) / DEG:.7f}', '0', '10', f'{kn:.1f}' if fine else str(round(kn)))
            f.write(f'{int(now * 1000) + off},{name},{x:.1f},{y:.1f},{meters:.1f},{round(steps)}\n')
            if (math.hypot(goal[0] - x, goal[1] - y) < 0.5) if goal else now - began >= much: break
            time.sleep(max(0, 1 - (time.time() - now)))


def rows(db, since):
    d = sqlite3.connect(db); d.row_factory = sqlite3.Row
    return d, d.execute("SELECT * FROM journeys WHERE id NOT LIKE 'sample%' AND started_at >= ? ORDER BY started_at", (since - 60_000,)).fetchall()


def now(db, since):
    d, j = rows(db, since); k = d.execute("SELECT v FROM kv WHERE k = 'recording'").fetchone(); rec = json.loads(k[0]) if k and k[0] else None
    a = (rec or {}).get('auto') or {}
    print(sum(x['status'] == 'recording' for x in j), 'trips: ' + (', '.join((x['activity'] or 'drive') + ('' if x['ended_at'] else ' (going)') for x in j) or 'none'),
          '| recording: ' + (f"{rec.get('activity') or 'drive'}, {a.get('phase', 'by hand')}{', parked?' if a.get('parkedAt') else ''}" if rec else 'no'))


def judge(which, db, truth, since):
    T = [(int(r['t']), r['what'], float(r['x']), float(r['y']), float(r['meters']), int(r['steps'])) for r in csv.DictReader(open(truth)) if r['steps']]
    leg = lambda n: [q for q in T if q[1] == n]
    at = lambda t: min(T, key=lambda q: abs(q[0] - t))
    d, j = rows(db, since); bad = []
    own = lambda i: d.execute('SELECT t, lat, lon, speed, acc FROM points WHERE journey_id = ? AND t >= ? AND t <= ? ORDER BY t', (i['id'], i['own_from'] or 0, i['own_to'] or 9e15)).fetchall()

    def check(ok, text):
        print(('  PASS ' if ok else '  FAIL ') + text)
        if not ok: bad.append(text)
    legs = ['drive', 'walk', 'drive2'] if which == 'whole' else ['drive', 'walk']; want = [x.rstrip('2') for x in legs]
    got = [x['activity'] or 'drive' for x in j]; right = got == want
    check(right, f"kept as {', '.join(got) or 'nothing'} (it was {', '.join(want)})")
    check(not any(x['status'] == 'recording' or not x['ended_at'] for x in j), 'nothing is still being recorded')
    over = sum(max(0, (a['ended_at'] or 9e15) - b['started_at']) for a, b in zip(j, j[1:])) / 1000
    twice = d.execute('SELECT COUNT(*) FROM (SELECT t FROM points WHERE t >= ? GROUP BY t HAVING COUNT(DISTINCT journey_id) > 1)', (since,)).fetchone()[0]
    check(not over and not twice, f'no moment is in two trips (they overlap by {over:.0f} s, {twice} places are in two)')
    hav = lambda a, b: math.hypot((a['lat'] - b['lat']) * DEG, (a['lon'] - b['lon']) * MLON)
    for n, x in enumerate(j):
        p = own(x); by = sum(hav(a, b) for a, b in zip(p, p[1:])); s, e = at(x['started_at']), at(x['ended_at'] or T[-1][0]); km = x['distance_m'] or by
        print(f"  trip {n + 1}: {got[n]}, {x['status']}, {(x['distance_m'] or 0) / 1000:.2f} km saved ({by / 1000:.2f} from place to place, {len(p)} places), {x['steps'] if x['steps'] is not None else 'no'} steps, {(e[0] - s[0]) / 60000:.1f} min")
        if right:
            g = leg(legs[n]); last = g[-1] if which == 'whole' or n == 0 else e; true = last[4] - g[0][4]; late = max(0, s[4] - g[0][4])
            check(abs(km - true) <= max(0.12 * true, 60), f'{got[n]} {n + 1}: {km / 1000:.2f} km saved, {true / 1000:.2f} km really gone ({(km / true - 1) * 100 if true else 0:+.0f} %); it began {late:.0f} m late')
            # what the app counts from here is Android's own counter, which a pretend phone hasn't got: said, not judged
            if got[n] == 'walk': print(f"  (steps: {x['steps'] if x['steps'] is not None else 'none'} saved, {last[5] - g[0][5]} taken)")
    if got[:2] == ['drive', 'walk'] and leg('car') and leg('walk'):
        car, walk = leg('car')[0], leg('walk')[0]; e, s = own(j[0]), own(j[1])
        off = lambda q: math.hypot((q['lon'] - LON) * MLON - car[2], (q['lat'] - LAT) * DEG - car[3])
        if e and s:
            check(off(e[-1]) <= 40, f"the drive ends {off(e[-1]):.0f} m from the car, {((j[0]['ended_at'] or 0) - car[0]) / 1000:+.0f} s from when it stopped")
            check(off(s[0]) <= 60, f"the walk begins {off(s[0]):.0f} m from the car, {(j[1]['started_at'] - walk[0]) / 1000:+.0f} s from the first step")
        if which == 'whole' and right and leg('drive2'):
            late = (j[2]['started_at'] - leg('drive2')[0][0]) / 1000; check(abs(late) <= 60, f'the drive home begins {late:+.0f} s from when the car moved off')
    p = own(j[0]) if j else []; speeds = [q['speed'] for q in p if q['speed'] is not None]
    print(f"  really: {', '.join(f'{(leg(n)[-1][4] - leg(n)[0][4]) / 1000:.2f} km' for n in legs if leg(n))}. The phone gave speeds up to {max(speeds, default=0):.0f} m/s, and places it called right to {max([q['acc'] or 0 for q in p], default=0):.0f} m at worst")
    lg = d.execute("SELECT v FROM kv WHERE k = 'auto:log'").fetchone()
    print('  the app wrote down, in minutes from the start: ' + ', '.join(f"{x['e']} {(x['t'] - T[0][0]) / 60000:.1f}" for x in (json.loads(lg[0]) if lg else []) if x['t'] >= since))
    return bad


if __name__ == '__main__':
    a = sys.argv
    if a[1] == 'feed': feed(*a[2:5])
    elif a[1] == 'now': now(a[2], int(a[3]))
    else: sys.exit(1 if judge(a[2], a[3], a[4], int(a[5])) else 0)
