"""Checks every journey in the app's database copy (emulator test): no overlaps, no zero-minute
or empty journeys, and each journey's times match its own recorded points. Prints a report;
never changes the database."""
import sqlite3, sys

db = sqlite3.connect(sys.argv[1])
rows = db.execute("select id, started_at, ended_at, status, distance_m, title from journeys where status != 'deleted' order by started_at").fetchall()
pts = {j: (n, a, b) for j, n, a, b in db.execute("select journey_id, count(*), min(t), max(t) from points group by journey_id")}
problems = []
print(f"journeys: {len(rows)}")
prev = None
for jid, s, e, status, dist, title in rows:
    n, a, b = pts.get(jid, (0, None, None))
    mins = ((e or s) - s) / 60000
    print(f"- {status:9} {mins:6.1f} min  {dist/1000:6.2f} km  {n:5d} points  {title or ''}")
    if status == 'recording' or status == 'checking':
        pass
    elif n == 0:
        problems.append(f"{jid}: saved with no recorded points")
    elif mins < 1:
        problems.append(f"{jid}: shorter than a minute ({mins:.2f} min)")
    if n and a is not None and (a < s - 60000 or (e and b > e + 60000)):
        problems.append(f"{jid}: points fall outside the journey's own times")
    if prev and e and prev[2] and s < prev[2] - 1000:
        problems.append(f"{jid}: overlaps the journey before it by {(prev[2]-s)/60000:.1f} min")
    prev = (jid, s, e)
print(f"problems: {len(problems)}")
for p in problems:
    print("  " + p)
