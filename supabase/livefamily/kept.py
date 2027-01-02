#!/usr/bin/env python3
"""Saving walks, notes, photos and pins online, one step at a time. The order, and when to stop: docs/BACKUP_SWITCH_ON.md.

  kept.py apply  <file.enc> <key file>             adds it, closed, if the backup was proved, is fresh, and the server hasn't changed
                                                   since. Then looks whether it is exactly what its file makes
  kept.py open | close                             for every account at once. Both are safe to repeat, and read back
  kept.py status                                   counts only, and the server's version of PostgreSQL
  kept.py made    <private file>                   the two test accounts, just made: their numbers (User UID), one a line. Are they there?
  kept.py cleared <private file>                   the same two, deleted: is any photo of theirs left, in either store? It only counts.
                                                   Anybody else's photos are never touched, by this or by hand
  kept.py remove <file.enc> <key file> [everybody] takes all of it out again, and compares with the backup. If anything of anybody is
                                                   online it stops, unless it says "everybody": those online copies then go

It uses the same one key as backup.py and pilot.py: no database address, no password. On this computer's made-up server:
RLT_LOCAL_DB=<database>. On the real one: RLT_REAL_SERVER=<its reference>, and only after Kara's yes to that day. Without one of
the two, nothing happens. Never prints an address, a key or what anybody has.
"""
import hashlib, json, os, re, signal, sys, time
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
    server = {'PostgreSQL': read("select current_setting('server_version_num')::int / 10000 v")['v']}
    if not n: return {**server, 'there': False, 'open': False}
    if n < 3: die('only part of it is there')
    return {**server, 'there': True, **read("select (select open from private.kept_settings) as open, (select count(*) from public.kept_things where data is not null) as things, (select count(*) from public.kept_things where data is null) as \"only that it is deleted\", (select count(distinct user_id) from public.kept_things) as people, (select count(*) from storage.objects where bucket_id = 'kept') as photos")}

def apply(path, key):
    s = status()
    if s['there']: die('it is already there')
    if s['PostgreSQL'] not in backup.PROVEN: die(f"the server has PostgreSQL {s['PostgreSQL']}: not tried with that one")
    if not backup.proven(path, key): die('that backup has not been proved: run backup.py prove first')
    d = backup.unseal(path, key)
    if time.time() - d['at'] > pilot.FRESH: die('that backup is more than half an hour old: take and prove a new one, with a new name')
    backup.check_kept(path, key); one_piece()
    do(open(STEP).read())
    if not backup.check_kept(path, key): die('it is not there')
    print('ok: added, closed')
CLOSE = "do $$ begin if to_regclass('private.kept_settings') is not null then update private.kept_settings set open = false; end if; end $$"
def close():
    do(CLOSE)  # first of all, before any question
    s = status()
    if s['open']: die('the server says it is still OPEN: run this again until it says CLOSED')
    print('ok: CLOSED. Nothing new goes in; what is there stays' if s['there'] else 'ok: CLOSED: it is not there, so nothing can go in')
def open_():
    if not status()['there']: die('it is not there')
    do(open(file('open.sql')).read())
    if not status()['open']: die('the server says it is still closed')
    print('ok: OPEN, for every account')
def remove(path, key, word=None):
    if word not in (None, 'everybody'): sys.exit(__doc__)
    backup.unseal(path, key)  # a copy to compare with, before anything goes
    do(CLOSE); s = status()  # closed first, so that what is counted is all there is
    if not s['there']: die('it is not there')
    if s['photos']: die(f"closed, and nothing taken out: there are {s['photos']} photos in the store. Whose are they? (docs/BACKUP_SWITCH_ON.md, Undoing it)")
    if s['things'] and not word: die(f"closed, and nothing taken out: {s['things']} things of {s['people']} people are online, and would go. Only if Kara says so: the same with \"everybody\" behind it")
    # and once more in the same go: one that was on its way in when it closed
    guard = '' if word else "lock table public.kept_things in access exclusive mode; do $$ begin if exists (select 1 from public.kept_things where data is not null) then raise exception 'something came in just now: nothing was taken out'; end if; end $$;"
    for piece in pilot.parts('../kept/remove.sql'): do(guard + piece)
    if status()['there']: die('it is still there')
    backup.check_kept(path, key, used=True, gone=True); print('ok: taken out')

def numbers(path):
    full = backup.outside(path); got = [l.strip().lower() for l in open(full) if l.strip()]
    if len(got) != 2 or len(set(got)) != 2 or any(not re.fullmatch(r'[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}', x) for x in got): die("the two test accounts' numbers (User UID), one a line, and nothing else")
    return got, full + '.made', hashlib.sha256(' '.join(got).encode()).hexdigest()
def account(x): return read(f"select exists (select 1 from auth.users where id = '{x}') as there, (select count(*) from storage.objects where bucket_id = 'kept' and split_part(name, '/', 1) = '{x}') as kept, (select count(*) from storage.objects where bucket_id = 'photos' and split_part(name, '/', 1) = '{x}') as photos, (select count(*) from public.journeys where user_id = '{x}') as drives")
def made(path):
    got, beside, mark = numbers(path)
    for i, x in enumerate(got, 1):
        a = account(x)
        if not a['there']: die(f'number {i} is not an account')
        if a['drives'] or a['photos'] or a['kept']: die(f'number {i} has drives or photos already: is that a new test account?')
    with open(beside, 'w') as f: f.write(mark)
    print('ok: both are accounts, new and empty. Keep that file')
def cleared(path):
    got, beside, mark = numbers(path); bad = []
    if not os.path.exists(beside) or open(beside).read() != mark: die('these are not the two that "made" looked at')
    left = {'kept': 0, 'photos': 0}
    for i, x in enumerate(got, 1):
        a = account(x); print(f"  test account {i}: {'STILL THERE' if a['there'] else 'deleted'}, kept {a['kept']}, photos {a['photos']}")
        left = {k: n + a[k] for k, n in left.items()}
        if a['there']: bad.append(f'test account {i} is still there: delete it in the app')
        elif a['kept'] or a['photos']: bad.append(f"test account {i} left photos: in the dashboard, only the folder named by line {i} of that file")
    every = read("select count(*) filter (where bucket_id = 'kept') as kept, count(*) filter (where bucket_id <> 'kept') as photos from storage.objects")
    print(f"  everybody else: kept {every['kept'] - left['kept']}, photos {every['photos'] - left['photos']}. Those stay, whoever's they are")
    if every['kept'] - left['kept']: bad.append("somebody else has photos in kept, which only a test phone could send: leave them, and ask whose they are")
    for b in bad: print(' ', b)
    if bad: die('not cleared')
    print('ok: nothing of the test accounts is left in either store')

STEPS = {'apply': (apply, (2,)), 'open': (open_, (0,)), 'close': (close, (0,)), 'made': (made, (1,)), 'cleared': (cleared, (1,)), 'status': (lambda: print(json.dumps(status())), (0,)), 'remove': (remove, (2, 3))}
if __name__ == '__main__':
    for s in (signal.SIGTERM, signal.SIGHUP): signal.signal(s, lambda *_: sys.exit(1))  # the copy in memory still goes
    a, REAL = sys.argv[1:], os.environ.get('RLT_REAL_SERVER')
    if not a or a[0] not in STEPS or len(a) - 1 not in STEPS[a[0]][1]: sys.exit(__doc__)
    if bool(LOCAL) == bool(REAL): die('say which server: RLT_LOCAL_DB or RLT_REAL_SERVER, and not both')
    if REAL and REAL != REF: die('that is not the Road Less Travelled server')
    for p in a[1:3]: backup.outside(p)
    STEPS[a[0]][0](*a[1:])
