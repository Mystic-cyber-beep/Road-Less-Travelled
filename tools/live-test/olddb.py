"""An app update must keep everything. Makes the database of the first released version (its own
schema, version 1) with made-up trips, and afterwards checks nothing in it was lost.
olddb.py make <file> | olddb.py check <file> <file.json> [the app's folder now]"""
import json, os, re, sqlite3, sys, time
what, path = sys.argv[1:3]
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../src/data/db.ts')).read()
steps = re.findall(r'^  `\n(.*?)^  `,', src.split('const MIGRATIONS')[1].split('\n];')[0], re.S | re.M)
# a step can also be a name for words kept in another file (the trips' tables): counted too, or every new one looks like a fault
last = len(re.findall(r'^  (?:`\n.*?^  `|[A-Z][A-Z_]+|\.\.\.\w+),', src.split('const MIGRATIONS')[1].split('\n];')[0], re.S | re.M))
SUMS = {
    'trips': "SELECT COUNT(*), ROUND(TOTAL(distance_m)), TOTAL(started_at), GROUP_CONCAT(title) FROM (SELECT * FROM journeys WHERE id LIKE 'old%' ORDER BY id)",
    'points': "SELECT COUNT(*), ROUND(TOTAL(lat), 3), ROUND(TOTAL(lon), 3) FROM points WHERE journey_id LIKE 'old%'",
    'roads': "SELECT COUNT(*), TOTAL(len), TOTAL(times) FROM explored WHERE user_id = 'local' AND piece_id LIKE 'old%'",
    # the drive that was being recorded when the new version was put on; new positions may follow
    'open drive': "SELECT COUNT(*), ROUND(TOTAL(lat), 3) FROM points WHERE journey_id = 'busy' AND speed = 14 AND EXISTS (SELECT 1 FROM journeys WHERE id = 'busy')",
    'discoveries': "SELECT COUNT(*), GROUP_CONCAT(title) FROM discoveries WHERE id LIKE 'old%'",
}
if what == 'make':
    for x in ('', '-wal', '-shm'):
        if os.path.exists(path + x): os.remove(path + x)
    db = sqlite3.connect(path)
    db.executescript(steps[0])
    t0 = 1760000000000
    for i in range(120):
        at = t0 + i * 86400000
        db.execute("INSERT INTO journeys (id, user_id, started_at, ended_at, status, distance_m, new_m, title, places, route, updated_at) VALUES (?, 'local', ?, ?, 'complete', ?, 300, ?, '[\"Here\",\"There\"]', '[]', ?)", (f'old{i:03}', at, at + 1500000, 9000 + i, f'Trip {i}', at))
        db.executemany("INSERT INTO points VALUES (?, 0, ?, ?, ?, 8, 14, 90)", [(f'old{i:03}', at + k * 5000, -35 + k * 0.0004, 138.6 + i * 0.001) for k in range(300)])
        db.executemany("INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at, first_journey) VALUES ('local', ?, ?, ?, ?, ?, ?, ?, 45, ?, ?, ?)", [(f'old{i}:{k}', i, k, 138.6 + i * 0.001, -35 + k * 0.0004, 138.6 + i * 0.001, -35 + (k + 1) * 0.0004, at, at, f'old{i:03}') for k in range(50)])
    # saved where an iPhone kept the app before its last update moved the folder
    photo = json.dumps([{'local': 'file:///var/mobile/Containers/Data/Application/OLD/Documents/photos/a.jpg'}])
    for i in range(6):
        db.execute("INSERT INTO discoveries (id, user_id, title, category, lat, lon, visited_at, photos, created_at, updated_at) VALUES (?, 'local', ?, 'other', -35, 138.6, ?, ?, ?, ?)", (f'old{i}', f'Found {i}', t0, photo, t0, t0))
    now = int(time.time() * 1000)
    db.execute("INSERT INTO journeys (id, user_id, started_at, status, role, distance_m, new_m, places, route, updated_at) VALUES ('busy', 'local', ?, 'recording', 'driver', 0, 0, '[]', '[]', ?)", (now - 600000, now))
    db.executemany("INSERT INTO points VALUES ('busy', 0, ?, ?, 138.6, 8, 14, 0)", [(now - 600000 + k * 5000, -35 + k * 0.0006) for k in range(100)])
    db.execute("INSERT INTO kv VALUES ('recording', ?)", (json.dumps({'journeyId': 'busy', 'state': 'recording', 'seg': 0, 'startedAt': now - 600000, 'role': 'driver'}),))
    db.execute("INSERT INTO kv VALUES ('onboarded', 'true')")
    db.execute('PRAGMA user_version = 1')
    db.commit()
    json.dump({k: db.execute(q).fetchone() for k, q in SUMS.items()}, open(path + '.json', 'w'))
else:
    before = json.load(open(sys.argv[3])); db = sqlite3.connect(path); bad = []
    v = db.execute('PRAGMA user_version').fetchone()[0]
    if v != last: bad.append(f'database version {v}, expected {last}')
    if db.execute('PRAGMA integrity_check').fetchone()[0] != 'ok': bad.append('integrity check failed')
    for k, q in SUMS.items():
        now = list(db.execute(q).fetchone())
        if now != before[k]: bad.append(f'{k} changed: {str(before[k])[:80]} -> {str(now)[:80]}')
    if len(sys.argv) > 4:
        lost = db.execute("SELECT COUNT(*) FROM discoveries WHERE id LIKE 'old%' AND instr(photos, ?) = 0", (sys.argv[4] + '/Documents/photos/a.jpg',)).fetchone()[0]
        if lost: bad.append(f'{lost} photos still point at the old folder')
    print('; '.join(bad) or f'version 1 -> {v}: {before["trips"][0]} trips, {before["points"][0]} points, {before["roads"][0]} roads, the drive being recorded ({before["open drive"][0]} points) and {before["discoveries"][0]} discoveries all kept')
    sys.exit(1 if bad else 0)
