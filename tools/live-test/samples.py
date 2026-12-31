#!/usr/bin/env python3
"""Made-up drives for the store pictures, along roads this throwaway phone has already downloaded.
   samples.py <roadlesstravelled.db>     The app then matches them to their roads like any recorded drive."""
import heapq, json, math, random, sqlite3, sys, time, uuid

db = sqlite3.connect(sys.argv[1])
random.seed(20261229)
SPEED = {'motorway': 26, 'trunk': 21, 'primary': 18, 'secondary': 17, 'tertiary': 16, 'unclassified': 14}

def metres(a, b):
    k = math.cos(math.radians((a[1] + b[1]) / 2))
    return math.hypot((a[0] - b[0]) * 111320 * k, (a[1] - b[1]) * 110574)

graph, at = {}, {}
for (data,) in db.execute('SELECT data FROM road_tiles'):
    for w in json.loads(data):
        if w['h'] == 'track' or w.get('fw') or w.get('us'):
            continue
        v = SPEED.get(w['h'], 12)
        for i in range(1, len(w['n'])):
            a, b, pa, pb = w['n'][i - 1], w['n'][i], w['c'][i - 1], w['c'][i]
            at[a], at[b] = pa, pb
            d = metres(pa, pb)
            if w.get('ow') != -1: graph.setdefault(a, {})[b] = (d, v)
            if w.get('ow') != 1: graph.setdefault(b, {})[a] = (d, v)

def way(start, goal):
    best, back, heap = {start: 0}, {}, [(0, start)]
    while heap:
        t, n = heapq.heappop(heap)
        if n == goal:
            path = [n]
            while path[-1] in back: path.append(back[path[-1]])
            return path[::-1]
        if t > best[n]: continue
        for m, (d, v) in graph.get(n, {}).items():
            if t + d / v < best.get(m, 1e18):
                best[m] = t + d / v; back[m] = n; heapq.heappush(heap, (best[m], m))
    return None

me = db.execute('SELECT user_id FROM journeys LIMIT 1').fetchone()
me = me[0] if me else 'local'
old = [r[0] for r in db.execute("SELECT id FROM journeys WHERE activity = 'drive' AND status <> 'complete'")]
nodes, day, now, made = sorted(graph), 86400e3, time.time() * 1000, 0
# the app's own sample trips count hours back from now, so they can land in the night: walks go to the morning, drives to the afternoon
for k, (jid, t, kind) in enumerate( db.execute("SELECT id, started_at, activity FROM journeys").fetchall()):
    local = t + 10.5 * 3600e3
    move = int(local - local % day + ((10.3 if kind == 'walk' else 13.2) + k % 4 * 0.7) * 3600e3 - 10.5 * 3600e3 - t)
    if t + move > now - 3600e3: move -= int(day)
    db.execute("UPDATE journeys SET started_at = started_at + ?, ended_at = ended_at + ?, title = replace(replace(replace(title, 'Night walk', 'Morning walk'), 'Evening walk', 'Morning walk'), 'Afternoon walk', 'Morning walk') WHERE id = ?", (move, move, jid))
    db.execute('UPDATE points SET t = t + ? WHERE journey_id = ?', (move, jid))
midnight = now - now % day - 9.5 * 3600e3  # near enough for Adelaide
PLAN = [(1, 10, 'adventure', 'Stopped at the lookout. Worth going back at sunset.'), (1, 15, 'everyday', None), (2, 9, 'adventure', None), (3, 11, 'adventure', 'Fog in the valley all morning.'),
        (4, 8, 'work', None), (5, 14, 'everyday', None), (7, 10, 'adventure', None), (8, 16, 'everyday', None), (10, 9, 'work', None), (12, 13, 'adventure', 'Found the bakery everyone talks about.'),
        (14, 10, 'adventure', None), (15, 17, 'everyday', None), (18, 9, 'adventure', None), (21, 12, 'everyday', None), (24, 10, 'adventure', None), (27, 15, 'work', None),
        (33, 9, 'adventure', 'Took the long way home.'), (38, 11, 'everyday', None), (45, 10, 'adventure', None), (52, 14, 'adventure', None), (61, 10, 'everyday', None), (70, 9, 'adventure', None)]
for back_days, hour, purpose, note in PLAN:
    path = None
    for _ in range(60):
        a, b = random.sample(nodes, 2)
        if not 4000 < metres(at[a], at[b]) < 14000: continue
        path = way(a, b)
        if path: break
    if not path: continue
    jid, t = str(uuid.uuid4()), midnight - back_days * day + hour * 3600e3 + random.randint(0, 50) * 60e3
    start, pts = t, []
    for a, b in zip(path, path[1:]):
        d, v = graph[a][b]
        steps = max(1, round(d / 25))
        for s in range(steps):
            f = s / steps
            pts.append((t, at[a][1] + (at[b][1] - at[a][1]) * f, at[a][0] + (at[b][0] - at[a][0]) * f, v)); t += d / steps / v * 1000
    db.execute("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, updated_at, synced, purpose, note) VALUES (?, ?, ?, ?, 'pending', 'driver', ?, 1, ?, ?)", (jid, me, int(start), int(t), int(now), purpose, note))
    db.executemany('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed, heading) VALUES (?, 0, ?, ?, ?, 5, ?, NULL)', [(jid, int(p[0]), p[1], p[2], p[3]) for p in pts])
    made += 1
# the test version's boards say "(sample)", and hold things from its made-up Feed: the store version has neither, so neither is in its pictures
if db.execute("SELECT 1 FROM sqlite_master WHERE name = 'pin_boards'").fetchone():
    db.execute("DELETE FROM pins WHERE post_id IS NOT NULL OR route_id IS NOT NULL")
    db.execute("DELETE FROM board_pins WHERE pin_id NOT IN (SELECT id FROM pins)")
    db.execute("UPDATE pin_boards SET name = trim(replace(name, '(sample)', '')), cover_pin = CASE WHEN cover_pin IN (SELECT id FROM pins) THEN cover_pin END")
if made:
    for j in old:
        db.execute('DELETE FROM points WHERE journey_id = ?', (j,)); db.execute('DELETE FROM journeys WHERE id = ?', (j,))
db.commit(); db.execute('PRAGMA wal_checkpoint(TRUNCATE)'); db.close()
print(made)
