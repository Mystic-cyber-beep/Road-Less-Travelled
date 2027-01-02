#!/usr/bin/env python3
"""Live sharing for the named few, one step at a time. The order, and when to stop: docs/LIVE_SWITCH_ON.md.

  pilot.py add    <file.enc> <key file>   adds it, switched off, if the backup was proved, is fresh, and the server hasn't changed since
  pilot.py check                          tries every promise with made-up people, and keeps nothing of it
  pilot.py allow  <private file>          puts the people in that file on the list: one sign-in address a line. It shows
                                          each person on the screen, and asks whether that is them and whether they are 18 or over
  pilot.py drop   <private file>          takes the people in that file off it, and off every map
  pilot.py signins                        has everybody on the list exactly one sign-in, more than an hour old?
  pilot.py on                             for three hours; it then goes off by itself
  pilot.py off | tidy | status            (status: counts only)
  pilot.py more   <how many> <YYYY-MM-DD> <file.enc> <key file>
                                          room for up to 15, with the day Kara said yes to it: later than the test of two
  pilot.py remove <file.enc> <key file>   takes all of it out again, and compares with the backup

On this computer's made-up server: RLT_LOCAL_DB=<database>. On the real one: RLT_REAL_SERVER=<its reference>, and only after
Kara's yes to that day. Without one of the two, nothing happens. Never prints an address, a position or a key.
"""
import http.client, json, os, re, subprocess, sys, time, urllib.error, urllib.request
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
        if r.returncode == 2: unknown('connection lost')
        if r.returncode: raise Refused(' '.join(l for l in r.stderr.splitlines() if 'ERROR' in l) or r.stderr[:200])
        return r.stdout.strip()
    req = urllib.request.Request(f'https://api.supabase.com/v1/projects/{REF}/database/query', json.dumps({'query': sql}).encode(), {'Content-Type': 'application/json', 'Authorization': 'Bearer added-by-network-proxy', 'User-Agent': 'curl/8'})
    try: got = urllib.request.urlopen(req, timeout=120).read().decode(); json.loads(got); return got  # never tried again by itself: the answer may be lost after the work was done
    except urllib.error.HTTPError as e:
        try: why = str(json.loads(e.read().decode())['message'])
        except Exception: why = ''  # a page that something in between sent
        if (400 <= e.code < 500 and e.code != 408) or 'ERROR:' in why: raise Refused(f"{e.code} {why or '(no reason given)'}"[:600])  # the server's own no
        unknown(e.code)
    except (OSError, http.client.HTTPException, ValueError) as e: unknown(type(e).__name__)
def unknown(why): die(f'no answer ({why}): it may or may not have been done. Run "status" before anything else')
def do(sql):
    try: return send(sql)
    except Refused as e: die(re.sub(r'\S+@\S+', '(an address)', re.sub(r'\s+', ' ', str(e)))[:400])
def part(name):
    """A file as one piece: its own begin and commit are left out, so it can be joined to others."""
    return re.sub(r'(?mi)^(begin|commit);.*$', '', open(os.path.join(HERE, name)).read())
def parts(name):
    """A file in its own goes: one for every begin … commit in it."""
    return re.findall(r'(?msi)^begin;(.*?)^commit;', open(os.path.join(HERE, name)).read())
def people(path):
    full = backup.outside(path)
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
    was = lambda x: {k: v for k, v in x.items() if 'live_' not in k}  # (a later copy has live sharing in it)
    same('structure', was(d['shape']), keep(backup.shape(backup.ask)))
    if 'deep' in d: same('structure', was(d['deep']), keep(backup.deep(backup.ask)))
    rows, had = keep(backup.fingerprints(backup.ask)), was(d['prints'])
    return d, [t for t in sorted(set(rows) | set(had)) if rows.get(t) != had.get(t)]
def good(path, key, exact=False):
    """A copy to go back to: put back and compared, fresh, and the server still exactly like it."""
    for p in (path, key): backup.outside(p)
    if not backup.proven(path, key): die('that backup has not been proved: run backup.py prove first')
    d, moved = unchanged(path, key, exact)
    if d.get('left_out'): die('that copy is without the photo files: not for this')
    if time.time() - d['at'] > FRESH: die('that backup is more than half an hour old: take and prove a new one')
    if moved: die('the server has changed since the backup (a phone backed up): take and prove a new one')
def one_piece():
    """Does this server really do all of it or none of it? Tried with one empty table, before anything that depends on it."""
    if backup.ask("select to_regclass('private.live_one_piece') is not null h")[0]['h']: die('the table live_one_piece is there from before: it has to go first')
    try: send("create table private.live_one_piece (id int); do $$ begin raise exception 'RLT undo'; end $$;"); die('the server did not stop at a mistake')
    except Refused as e:
        if 'RLT undo' not in str(e): die('the server refused the harmless test: ' + re.sub(r'\s+', ' ', str(e))[:200])
    if backup.ask("select to_regclass('private.live_one_piece') is not null h")[0]['h']: do('drop table private.live_one_piece'); die('this server keeps half of something that failed. Nothing may be added to it this way')
    print('ok: the server does all of it or none of it')

def add(path, key):
    if here(): die('it is already there')
    good(path, key, exact=True); one_piece()
    do(part('../migrations/20261228_live_sharing.sql') + part('trial.sql'))
    expect(on=False, people=0, room=2, running=0, positions=0)
    _, moved = unchanged(path, key)
    print('ok: added, switched off, nobody on the list. Every table, rule and function that was there is the same;', 'and every row' if not moved else 'rows changed since, by a phone backing up: ' + ', '.join(moved))
def check():
    expect(on=False); one_piece(); before = status()
    try: send(open(os.path.join(HERE, 'check.sql')).read()); die('the checks did not end as they should: run "off", then "remove"')
    except Refused as e:
        said = re.search(r'PASSED: (\d+) checks', str(e))
        if not said: die('a promise was not kept: ' + re.sub(r'\s+', ' ', str(e))[:300])
    if status() != before or backup.ask("select count(*)::int n from auth.users where email like 'pilot-check-%' or email like 'pilot-more-%'")[0]['n']: die('the checks left something behind')
    print(f'ok: {said[1]} promises kept, with made-up people, and nothing of them is left')
def asked(path):
    """Each person, on the screen only (never in what this prints, which may be kept): is it them, and are they 18 or over?"""
    got = people(path)
    try: tty = open('/dev/tty', 'r+b', buffering=0)
    except OSError: die('this has to be answered by a person, at a keyboard')
    def yes(q):
        tty.write(f'{q} Type yes or no: '.encode()); return tty.readline().strip().lower() == b'yes'
    all_ = []
    for i, a in enumerate(got, 1):
        r = json.loads(do(f"select private.live_look('{a}') r")); r = r if LOCAL else r[0]['r']
        name, at = a.split('@')
        tty.write(f"\n{i} of {len(got)}: {r['name'] or '(no name yet)'} · {name[0]}…{name[-1]}@{at} · account since {r['since'] or '?'} · {r['trips']} trips backed up\n".encode())
        if not yes('Is that the person meant?'): die(f'number {i} is not the person meant. Nobody was added')
        if not yes('Do you know that they are 18 or over, and did they say yes to this themselves?'): die(f'number {i} may not be on the list. Nobody was added')
        all_.append((a, r['id']))
    do(';'.join(f"select private.live_allow('{a}', true, '{u}')" for a, u in all_)) # all of them, or none
    s = status(); print(f"ok: {len(got)} named. {s['people']} of {s['room']} on the list")
def listed(path, sql, what):
    got = people(path); do(';'.join(f"select private.{sql.format(a)}" for a in got)) # all of them, or none
    s = status(); print(f"ok: {len(got)} {what}. {s['people']} of {s['room']} on the list")
def signins(): do('select private.live_signins()'); print('ok: everybody named has one sign-in, more than an hour old')
def on(): do('select private.live_signins(); select private.live_on()'); s = expect(on=True, positions=0, running=0, kept=0); print(f"ok: ON, for {s['people']} named people, for {s['minutes left']} minutes")
def off(): do('select private.live_off()'); expect(on=False, running=0, positions=0, kept=0); print('ok: OFF. Nobody can be seen, and no position, name or time is kept')
def tidy(): do('select private.live_time_up(); select private.live_purge()'); print('ok:', json.dumps(status()))
def more(n, day, path, key):
    if not re.fullmatch(r'\d{1,2}', n) or not re.fullmatch(r'\d{4}-\d\d-\d\d', day): sys.exit(__doc__)
    expect(on=False); good(path, key); check()
    do(f"select private.live_people({n}, '{day}')"); print(f"ok: room for {expect(on=False)['room']}")
def remove(path, key):
    if not here(): die('it is not there')
    do('select private.live_off()')
    for piece in parts('remove.sql'): do(piece)
    _, moved = unchanged(path, key, exact=True)
    print('ok: taken out. Every table, rule and function is as in the backup;', 'and every row' if not moved else 'rows changed since, by a phone backing up: ' + ', '.join(moved))

STEPS = {'add': (add, 2), 'check': (check, 0), 'allow': (asked, 1), 'drop': (lambda p: listed(p, "live_disallow('{}')", 'taken off'), 1),
         'signins': (signins, 0), 'on': (on, 0), 'off': (off, 0), 'tidy': (tidy, 0), 'status': (lambda: print(json.dumps(status())), 0), 'more': (more, 4), 'remove': (remove, 2)}
if __name__ == '__main__':
    a = sys.argv[1:]
    if not a or a[0] not in STEPS or len(a) - 1 != STEPS[a[0]][1]: sys.exit(__doc__)
    if bool(LOCAL) == bool(REAL): die('say which server: RLT_LOCAL_DB or RLT_REAL_SERVER, and not both')
    if REAL and REAL != REF: die('that is not the Road Less Travelled server')
    STEPS[a[0]][0](*a[1:])
