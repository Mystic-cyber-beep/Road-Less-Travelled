#!/usr/bin/env python3
"""Live sharing for the named few, one step at a time. The order, and when to stop: docs/LIVE_SWITCH_ON.md.

  pilot.py add    <file.enc> <key file>   adds it, switched off, if the backup is fresh and the server hasn't changed since
  pilot.py check                          tries every promise with made-up people, and keeps nothing of it
  pilot.py allow  <private file>          puts the people in that file on the list: one sign-in address a line, adults only
  pilot.py drop   <private file>          takes the people in that file off it: gone from every map at once
  pilot.py on | off | tidy | status       (status: counts only)
  pilot.py more   <how many> <YYYY-MM-DD> room for up to 15, with the day Kara said yes to more people
  pilot.py remove <file.enc> <key file>   takes all of it out again, and compares with the backup

On this computer's made-up server: RLT_LOCAL_DB=<database>. On the real one: RLT_REAL_SERVER=<its reference>, and only after
Kara's yes to that day. Without one of the two, nothing happens. Never prints an address, a position or a key.
"""
import json, os, re, subprocess, sys, time, urllib.error, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import backup
from backup import HERE, LOCAL, REF, die, same

REAL = os.environ.get('RLT_REAL_SERVER')
FRESH = 30 * 60  # a backup older than this is taken again first

class Refused(Exception): pass
def send(sql):
    """All of it or none of it: several statements sent as one piece are one transaction."""
    if LOCAL:
        r = subprocess.run(['psql', '-XqAt', '-v', 'ON_ERROR_STOP=1', '-d', LOCAL, '-c', sql], capture_output=True, text=True)
        if r.returncode: raise Refused(' '.join(l for l in r.stderr.splitlines() if 'ERROR' in l) or r.stderr[:200])
        return r.stdout.strip()
    req = urllib.request.Request(f'https://api.supabase.com/v1/projects/{REF}/database/query', json.dumps({'query': sql}).encode(), {'Content-Type': 'application/json', 'Authorization': 'Bearer added-by-network-proxy', 'User-Agent': 'curl/8'})
    try: return urllib.request.urlopen(req, timeout=120).read().decode()  # never tried again by itself: the answer may be lost after the work was done
    except urllib.error.HTTPError as e: raise Refused(f'{e.code} ' + e.read().decode()[:600])
    except OSError as e: die(f'no answer ({type(e).__name__}): it may or may not have been done. Run "status" before anything else')
def do(sql):
    try: return send(sql)
    except Refused as e: die(re.sub(r'\S+@\S+', '(an address)', re.sub(r'\s+', ' ', str(e)))[:400])
def part(name):
    """A file as one piece: its own begin and commit are left out, so it can be joined to others."""
    return re.sub(r'(?mi)^(begin|commit);.*$', '', open(os.path.join(HERE, name)).read())
def people(path):
    full = os.path.realpath(path)
    if full.startswith(os.path.realpath(os.path.join(HERE, '../..')) + os.sep): die('keep that file outside the project: addresses never go in it')
    got = [l.strip() for l in open(full) if l.strip()]
    if not got or any(not re.fullmatch(r"[^\s@'\\]+@[^\s@'\\]+", a) for a in got): die('one sign-in address a line, and nothing else')
    return got
def status():
    s = json.loads(do('select private.live_status() s')); return s if LOCAL else s[0]['s'] # (the read-only way in may not call it)
def expect(**want):
    s = status(); bad = {k: s[k] for k, v in want.items() if s[k] != v}
    if bad: die(f'the server says {bad}')
    return s
def here(): return bool(backup.ask("select to_regclass('private.live_settings') is not null h")[0]['h'])
def unchanged(path, key, exact=False):
    """Everything that was there before live sharing, against the backup. `exact`: and nothing of live sharing is left."""
    d = backup.unseal(path, key); keep = (lambda x: x) if exact else (lambda x: {k: v for k, v in x.items() if 'live_' not in k})
    same('structure', d['shape'], keep(backup.shape(backup.ask)))
    rows = keep(backup.fingerprints(backup.ask))
    return d, [t for t in sorted(set(rows) | set(d['prints'])) if rows.get(t) != d['prints'].get(t)]

def add(path, key):
    if here(): die('it is already there')
    d, moved = unchanged(path, key, exact=True)
    if time.time() - d['at'] > FRESH: die('that backup is more than half an hour old: take and prove a new one')
    if moved: die('the server has changed since the backup (a phone backed up): take and prove a new one')
    do(part('../migrations/20261228_live_sharing.sql') + part('trial.sql'))
    expect(on=False, people=0, room=2, running=0, positions=0)
    _, moved = unchanged(path, key)
    print('ok: added, switched off, nobody on the list. Every table, rule and function that was there is the same;', 'and every row' if not moved else 'rows changed since, by a phone backing up: ' + ', '.join(moved))
def check():
    expect(on=False); before = status()
    try: send(open(os.path.join(HERE, 'check.sql')).read()); die('the checks did not end as they should: run "off", then "remove"')
    except Refused as e:
        said = re.search(r'PASSED: (\d+) checks', str(e))
        if not said: die('a promise was not kept: ' + re.sub(r'\s+', ' ', str(e))[:300])
    if status() != before or backup.ask("select count(*)::int n from auth.users where email like 'pilot-check-%' or email like 'pilot-more-%'")[0]['n']: die('the checks left something behind')
    print(f'ok: {said[1]} promises kept, with made-up people, and nothing of them is left')
def listed(path, sql, what):
    got = people(path); do(';'.join(f"select private.{sql.format(a)}" for a in got)) # all of them, or none
    s = status(); print(f"ok: {len(got)} {what}. {s['people']} of {s['room']} on the list")
def on(): do('select private.live_on()'); s = expect(on=True, positions=0, running=0); print(f"ok: ON, for {s['people']} named people")
def off(): do('select private.live_off()'); expect(on=False, running=0, positions=0); print('ok: OFF. Nobody can be seen, and no position is kept')
def tidy(): do('select private.live_purge()'); print('ok:', json.dumps(status()))
def more(n, day):
    if not re.fullmatch(r'\d{1,2}', n) or not re.fullmatch(r'\d{4}-\d\d-\d\d', day): sys.exit(__doc__)
    do(f"select private.live_people({n}, '{day}')"); print(f"ok: room for {expect(on=False)['room']}")
def remove(path, key):
    if not here(): die('it is not there')
    do('select private.live_off()'); do(part('remove.sql'))
    _, moved = unchanged(path, key, exact=True)
    print('ok: taken out. Every table, rule and function is as in the backup;', 'and every row' if not moved else 'rows changed since, by a phone backing up: ' + ', '.join(moved))

STEPS = {'add': (add, 2), 'check': (check, 0), 'allow': (lambda p: listed(p, "live_allow('{}', true)", 'named'), 1), 'drop': (lambda p: listed(p, "live_disallow('{}')", 'taken off'), 1),
         'on': (on, 0), 'off': (off, 0), 'tidy': (tidy, 0), 'status': (lambda: print(json.dumps(status())), 0), 'more': (more, 2), 'remove': (remove, 2)}
if __name__ == '__main__':
    a = sys.argv[1:]
    if not a or a[0] not in STEPS or len(a) - 1 != STEPS[a[0]][1]: sys.exit(__doc__)
    if bool(LOCAL) == bool(REAL): die('say which server: RLT_LOCAL_DB or RLT_REAL_SERVER, and not both')
    if REAL and REAL != REF: die('that is not the Road Less Travelled server')
    STEPS[a[0]][0](*a[1:])
