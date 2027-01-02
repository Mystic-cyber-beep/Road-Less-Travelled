#!/usr/bin/env python3
"""Saving walks, notes, photos and pins online, one step at a time. The order, and when to stop: docs/BACKUP_SWITCH_ON.md.

  kept.py apply  <file.enc> <key file>             adds it, closed, if the backup was proved, is fresh, and the server hasn't changed
                                                   since. Then looks whether it is exactly what its file makes
  kept.py open | close                             for every account at once. Both are safe to repeat, and read back
  kept.py status                                   counts only
  kept.py remove <file.enc> <key file> [everybody] takes all of it out again, and compares with the backup. If anything of anybody is
                                                   online it stops, unless it says "everybody": those online copies then go

It uses the same one key as backup.py and pilot.py: no database address, no password. On this computer's made-up server:
RLT_LOCAL_DB=<database>. On the real one: RLT_REAL_SERVER=<its reference>, and only after Kara's yes to that day. Without one of
the two, nothing happens. Never prints an address, a key or what anybody has.
"""
import json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import backup, pilot
from backup import HERE, LOCAL, REF, STEP, die
from pilot import do, one_piece

def file(name): return os.path.join(HERE, '../kept', name)
def read(sql):
    """Through the way in that may write, so that what it says is what the server has, and no rule hides a row."""
    r = json.loads(do(f"select row_to_json(z)::text j from ({sql}) z")); return r if LOCAL else json.loads(r[0]['j'])
def status():
    n = read("select (to_regclass('private.kept_settings') is not null)::int + (to_regclass('public.kept_things') is not null)::int + (to_regclass('private.kept_people') is not null)::int n")['n']
    if not n: return {'there': False, 'open': False}
    if n < 3: die('only part of it is there')
    return {'there': True, **read("select (select open from private.kept_settings) as open, (select count(*) from public.kept_things where data is not null) as things, (select count(*) from public.kept_things where data is null) as \"only that it is deleted\", (select count(distinct user_id) from public.kept_things) as people, (select count(*) from storage.objects where bucket_id = 'kept') as photos")}

def apply(path, key):
    if status()['there']: die('it is already there')
    if not backup.proven(path, key): die('that backup has not been proved: run backup.py prove first')
    d = backup.unseal(path, key)
    if time.time() - d['at'] > pilot.FRESH: die('that backup is more than half an hour old: take and prove a new one, with a new name')
    backup.check_kept(path, key); one_piece()
    do(open(STEP).read())
    if not backup.check_kept(path, key): die('it is not there')
    print('ok: added, closed')
def turn(to):
    s = status()
    if not s['there']:
        if to: die('it is not there')
        print('ok: it is not there, so nothing can go in'); return
    do(open(file('open.sql' if to else 'close.sql')).read())
    if status()['open'] is not to: die('the server says it is still ' + ('closed' if to else 'OPEN'))
    print('ok: OPEN, for every account' if to else 'ok: CLOSED. Nothing new goes in; what is there stays')
def remove(path, key, word=None):
    s = status()
    if word not in (None, 'everybody'): sys.exit(__doc__)
    if not s['there']: die('it is not there')
    if s['photos']: die(f"there are {s['photos']} photos in the store: empty it first (dashboard, Storage, kept)")
    if s['things'] and not word: die(f"{s['things']} things of {s['people']} people are online, and would go. Only if Kara says so: the same with \"everybody\" behind it")
    backup.unseal(path, key)  # a copy to compare with, before anything goes
    do('update private.kept_settings set open = false')
    for piece in pilot.parts('../kept/remove.sql'): do(piece)
    if status()['there']: die('it is still there')
    backup.check_kept(path, key, used=True, gone=True); print('ok: taken out')

STEPS = {'apply': (apply, (2,)), 'open': (lambda: turn(True), (0,)), 'close': (lambda: turn(False), (0,)), 'status': (lambda: print(json.dumps(status())), (0,)), 'remove': (remove, (2, 3))}
if __name__ == '__main__':
    a, REAL = sys.argv[1:], os.environ.get('RLT_REAL_SERVER')
    if not a or a[0] not in STEPS or len(a) - 1 not in STEPS[a[0]][1]: sys.exit(__doc__)
    if bool(LOCAL) == bool(REAL): die('say which server: RLT_LOCAL_DB or RLT_REAL_SERVER, and not both')
    if REAL and REAL != REF: die('that is not the Road Less Travelled server')
    for p in a[1:3]: backup.outside(p)
    STEPS[a[0]][0](*a[1:])
