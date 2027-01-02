#!/usr/bin/env python3
"""A full copy of the family's server, and proof that it can be put back. Reads only; it cannot change the server.

  backup.py take    <file.enc> <key file>     every table, rule, function and row, encrypted
  backup.py prove   <file.enc> <key file>     puts it back into a throwaway database in memory and compares it,
                                              then rehearses live sharing on that copy and takes it out again
  backup.py compare <file.enc> <key file>     is the live server still exactly as in the copy? (live sharing's own things left out)
  backup.py compare <file.enc> <key file> kept   the same after docs/BACKUP_SWITCH_ON.md: only that step's own new things, each
                                              by its name (KEPT), may be new. All the rest must be as it was, every row too

Asks Supabase's read-only address with a key that can only read this one project. Prints names of tables, counts and
yes/no only: never a row, never a key. Nothing readable is written to disk: the copy is encrypted before it is
written, and the throwaway database lives in memory (/dev/shm) and is deleted at the end.
`prove` leaves a small file beside the copy (.proof) that says this very copy was put back and compared: pilot.py goes by it.
None of these files may be inside the project.
Not in it: photo files (the store must be empty, or this stops), Supabase's own settings (sign-up switches, email), and
sign-in secrets Supabase keeps outside the database. Nothing in the pilot touches those.
"""
import base64, hashlib, hmac, json, os, re, shutil, subprocess, sys, tempfile, time, urllib.request, zlib
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

REF = 'sbskjaijjgebbcnrrhgy'  # Road-Less-Travelled, and no other project
URL = f'https://api.supabase.com/v1/projects/{REF}/database/query/read-only'
HERE = os.path.dirname(os.path.abspath(__file__))
WHERE = "n.nspname in ('auth','public','private','storage','live_door')"
SYSTEM = "('anon','authenticated','public')"

def die(m): print('STOP:', m); sys.exit(1)
def outside(path):
    """Never in this project, or in any other folder that git keeps: one careless "add everything" would publish it."""
    at = full = os.path.realpath(path)
    while True:
        if at == os.path.realpath(os.path.join(HERE, '../..')) or os.path.exists(os.path.join(at, '.git')): die('keep that file outside the project, and outside any folder git looks after')
        up = os.path.dirname(at)
        if up == at: return full
        at = up
LOCAL = os.environ.get('RLT_LOCAL_DB')  # a made-up server on this computer instead (rehearse.sh): the real one is then never spoken to
if LOCAL and not (os.environ.get('PGHOST', '/').startswith('/') or os.environ['PGHOST'] in ('localhost', '127.0.0.1')): die('RLT_LOCAL_DB is for a database on this computer')
def ask(sql):
    if LOCAL:
        r = subprocess.run(['psql', '-XqAt', '-v', 'ON_ERROR_STOP=1', '-d', LOCAL, '-c', f"begin read only; select coalesce(json_agg(row_to_json(z)), '[]') from ({sql}) z; rollback;"], capture_output=True, text=True)
        if r.returncode: die('the local database: ' + r.stderr[:300])
        return json.loads(r.stdout)
    for n in range(4):
        try:
            r = urllib.request.Request(URL, json.dumps({'query': sql}).encode(), {'Content-Type': 'application/json', 'Authorization': 'Bearer added-by-network-proxy', 'User-Agent': 'curl/8'})
            return json.loads(urllib.request.urlopen(r, timeout=120).read())
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and n < 3: time.sleep(5 * (n + 1)); continue
            die(f'the server answered {e.code}: ' + re.sub(r'\s+', ' ', e.read().decode()[:200]))

TABLES = f"select format('%I.%I', n.nspname, c.relname) t from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='r' and {WHERE} order by 1"
def print_of(t): return f"select count(*)::text || ' ' || md5(coalesce(string_agg(x::text, '|' order by x::text collate \"C\"), '')) h from {t} x"
SEQS = f"select format('%I.%I', schemaname, sequencename) s, last_value::text v from pg_sequences n where schemaname in ('auth','public','private','storage') order by 1"

# every statement needed to build it again, read from the server's own catalogue
BUILD = [
 ('type', f"select format('create type %I.%I as enum (%s)', n.nspname, t.typname, string_agg(quote_literal(e.enumlabel), ',' order by e.enumsortorder)) q from pg_type t join pg_namespace n on n.oid=t.typnamespace join pg_enum e on e.enumtypid=t.oid where {WHERE} group by n.nspname, t.typname order by 1"),
 ('sequence', f"select format('create sequence %I.%I as %s increment %s minvalue %s maxvalue %s start %s cache %s', schemaname, sequencename, data_type, increment_by, min_value, max_value, start_value, cache_size) q from pg_sequences where schemaname in ('auth','public','private','storage') order by 1"),
 ('function', f"select pg_get_functiondef(p.oid) q from pg_proc p join pg_namespace n on n.oid=p.pronamespace where {WHERE} and p.prokind in ('f','p') and not exists (select 1 from pg_depend d where d.objid=p.oid and d.deptype='e') order by p.oid"),
 ('table', f"""select format('create table %I.%I (%s)', n.nspname, c.relname, string_agg(format('%I %s%s%s%s', a.attname, format_type(a.atttypid,a.atttypmod),
     case when a.attcollation <> 0 and a.attcollation <> (select typcollation from pg_type where oid=a.atttypid) then ' collate '||a.attcollation::regcollation else '' end,
     case when a.attgenerated='s' then ' generated always as ('||pg_get_expr(d.adbin,d.adrelid)||') stored' when a.attidentity<>'' then ' generated by default as identity' when d.adbin is not null then ' default '||pg_get_expr(d.adbin,d.adrelid) else '' end,
     case when a.attnotnull then ' not null' else '' end), ', ' order by a.attnum)) q
   from pg_class c join pg_namespace n on n.oid=c.relnamespace join pg_attribute a on a.attrelid=c.oid and a.attnum>0 and not a.attisdropped left join pg_attrdef d on d.adrelid=c.oid and d.adnum=a.attnum where c.relkind='r' and {WHERE} group by n.nspname, c.relname order by 1"""),
]
AFTER = [
 ('constraint', f"select format('alter table %s add constraint %I %s', o.conrelid::regclass, o.conname, pg_get_constraintdef(o.oid)) q from pg_constraint o join pg_class c on c.oid=o.conrelid join pg_namespace n on n.oid=c.relnamespace where {WHERE} and o.contype in ('p','u','c','x','f') order by position(o.contype::text in 'pucxf'), 1"),
 ('index', f"select pg_get_indexdef(i.indexrelid) q from pg_index i join pg_class c on c.oid=i.indrelid join pg_namespace n on n.oid=c.relnamespace where {WHERE} and not exists (select 1 from pg_constraint o where o.conindid=i.indexrelid and o.contype in ('p','u','x')) order by 1"),
 ('trigger', f"select pg_get_triggerdef(t.oid) q from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where {WHERE} and not t.tgisinternal order by 1"),
 ('rls', f"select format('alter table %I.%I enable row level security%s', n.nspname, c.relname, case when c.relforcerowsecurity then ', force row level security' else '' end) q from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='r' and c.relrowsecurity and {WHERE} order by 1"),
 ('policy', f"select format('create policy %I on %I.%I as %s for %s to %s%s%s', policyname, schemaname, tablename, permissive, cmd, array_to_string(roles, ','), coalesce(' using ('||qual||')',''), coalesce(' with check ('||with_check||')','')) q from pg_policies n where schemaname in ('auth','public','private','storage') order by 1"),
 ('revoke', f"select format('revoke all on function %s from public', p.oid::regprocedure) q from pg_proc p join pg_namespace n on n.oid=p.pronamespace where {WHERE} and p.proacl is not null and not exists (select 1 from aclexplode(p.proacl) x where x.grantee=0) and not exists (select 1 from pg_depend d where d.objid=p.oid and d.deptype='e') order by 1"),
 ('grant', f"""select format('grant %s on function %s to %s', x.privilege_type, p.oid::regprocedure, coalesce(quote_ident(r.rolname),'public')) q from pg_proc p join pg_namespace n on n.oid=p.pronamespace cross join lateral aclexplode(p.proacl) x left join pg_roles r on r.oid=x.grantee where {WHERE} and coalesce(r.rolname,'public') in {SYSTEM} and not exists (select 1 from pg_depend d where d.objid=p.oid and d.deptype='e')
   union all select format('grant %s on %I.%I to %s', x.privilege_type, n.nspname, c.relname, coalesce(quote_ident(r.rolname),'public')) from pg_class c join pg_namespace n on n.oid=c.relnamespace cross join lateral aclexplode(c.relacl) x left join pg_roles r on r.oid=x.grantee where {WHERE} and c.relkind='r' and coalesce(r.rolname,'public') in {SYSTEM} and x.privilege_type <> 'MAINTAIN'
   union all select format('grant usage on schema %I to %I', n.nspname, r.rolname) from pg_namespace n, pg_roles r where {WHERE} and r.rolname in ('anon','authenticated') and has_schema_privilege(r.rolname, n.nspname, 'usage') order by 1"""),
]
# what "the same" means for everything that isn't a row
SHAPE = " union all ".join([
 f"select 'column '||n.nspname||'.'||c.relname||'.'||a.attname k, format_type(a.atttypid,a.atttypmod)||a.attnotnull||coalesce(pg_get_expr(d.adbin,d.adrelid),'')||a.attgenerated::text d from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace left join pg_attrdef d on d.adrelid=c.oid and d.adnum=a.attnum where c.relkind='r' and a.attnum>0 and not a.attisdropped and {WHERE}",
 f"select 'constraint '||o.conrelid::regclass||'.'||o.conname, pg_get_constraintdef(o.oid) from pg_constraint o join pg_class c on c.oid=o.conrelid join pg_namespace n on n.oid=c.relnamespace where {WHERE} and o.contype in ('p','u','c','x','f')",
 f"select 'index '||i.indexrelid::regclass, pg_get_indexdef(i.indexrelid) from pg_index i join pg_class c on c.oid=i.indrelid join pg_namespace n on n.oid=c.relnamespace where {WHERE}",
 f"select 'function '||p.oid::regprocedure, pg_get_functiondef(p.oid)||coalesce((select string_agg(coalesce(r.rolname,'public'), ',' order by coalesce(r.rolname,'public')) from aclexplode(coalesce(p.proacl, acldefault('f',p.proowner))) x left join pg_roles r on r.oid=x.grantee where coalesce(r.rolname,'public') in {SYSTEM}),'') from pg_proc p join pg_namespace n on n.oid=p.pronamespace where {WHERE} and p.prokind in ('f','p') and not exists (select 1 from pg_depend e where e.objid=p.oid and e.deptype='e')",
 f"select 'trigger '||t.tgrelid::regclass||'.'||t.tgname, pg_get_triggerdef(t.oid) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where {WHERE} and not t.tgisinternal",
 f"select 'rls '||c.oid::regclass, c.relrowsecurity::text||c.relforcerowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='r' and {WHERE}",
 "select 'policy '||schemaname||'.'||tablename||'.'||policyname, permissive||roles::text||cmd||coalesce(qual,'')||'/'||coalesce(with_check,'') from pg_policies where schemaname in ('auth','public','private','storage')",
 f"select 'grant '||c.oid::regclass||' '||coalesce(r.rolname,'public'), string_agg(x.privilege_type, ',' order by x.privilege_type) from pg_class c join pg_namespace n on n.oid=c.relnamespace cross join lateral aclexplode(c.relacl) x left join pg_roles r on r.oid=x.grantee where c.relkind='r' and {WHERE} and x.privilege_type<>'MAINTAIN' and coalesce(r.rolname,'public') in {SYSTEM} group by 1",
 f"select 'schema '||n.nspname||' '||r.rolname, has_schema_privilege(r.rolname,n.nspname,'usage')::text from pg_namespace n, pg_roles r where {WHERE} and r.rolname in ('anon','authenticated')",
])
SHAPE = f"select k, md5(d) h from ({SHAPE}) z order by 1"

def fingerprints(run): return {t: run(print_of(t))[0]['h'] for t in (r['t'] for r in run(TABLES))}
def shape(run): return {r['k']: r['h'] for r in run(SHAPE)}

def seal(key, d, out):
    n = os.urandom(12); fd = os.open(out + '.part', os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, 'wb') as f: f.write(b'RLT1' + n + AESGCM(key).encrypt(n, zlib.compress(json.dumps(d).encode(), 9), b'rlt-backup'))
    os.replace(out + '.part', out)
def unseal(path, keyfile):
    b = open(path, 'rb').read(); key = base64.b64decode(open(keyfile).read())
    return json.loads(zlib.decompress(AESGCM(key).decrypt(b[4:16], b[16:], b'rlt-backup')))

def proof(path, keyfile): return hmac.new(base64.b64decode(open(keyfile).read()), b'proved' + hashlib.sha256(open(path, 'rb').read()).digest(), 'sha256').hexdigest()
def proven(path, keyfile):
    """Was this very copy put back and compared, with this key?"""
    return os.path.exists(path + '.proof') and hmac.compare_digest(open(path + '.proof').read().strip(), proof(path, keyfile))

def take(out, keyfile):
    if ask('select count(*)::int n from storage.objects')[0]['n']: die('there are photo files, and this copy cannot hold them')
    if any(r['n'] for r in ask("select count(*)::int n from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','private') and c.relkind in ('v','m','p','f')")): die('there is a view or partition this copy does not know')
    if ask('select count(*)::int n from vault.secrets')[0]['n']: die('there are vault secrets, and this copy cannot hold them')
    if not os.path.exists(keyfile):
        with os.fdopen(os.open(keyfile, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'w') as f: f.write(base64.b64encode(AESGCM.generate_key(256)).decode())
    for attempt in range(4):
        before = fingerprints(ask); rows = {}
        for t, h in before.items():
            n, got = int(h.split()[0]), []
            while len(got) < n:
                part = ask(f"select coalesce(json_agg(row_to_json(x)), '[]')::text j from (select * from {t} x order by x::text collate \"C\" offset {len(got)} limit 2000) x")[0]['j']
                part = json.loads(part)
                if not part: break
                got += part
            rows[t] = got
        d = {'at': int(time.time()), 'version': ask('select version() v')[0]['v'], 'roles': [r['r'] for r in ask("select rolname r from pg_roles where rolname !~ '^pg_' order by 1")],
             'build': {k: [r['q'] for r in ask(q)] for k, q in BUILD}, 'after': {k: [r['q'] for r in ask(q)] for k, q in AFTER}, 'seqs': ask(SEQS), 'rows': rows, 'prints': before, 'shape': shape(ask)}
        if fingerprints(ask) == before: break
        print('the server changed while it was being copied (a phone backed up): again')
    else: die('the server kept changing')
    seal(base64.b64decode(open(keyfile).read()), d, out)
    print(f"ok: copied {len(before)} tables, {sum(len(r) for r in rows.values())} rows, {len(d['shape'])} columns, rules and functions, all from one unchanged moment; encrypted, {os.path.getsize(out)} bytes")

class Throwaway:
    """PostgreSQL in memory, reachable only through a socket in its own folder."""
    def __enter__(self):
        self.bin = sorted(d for d in os.listdir('/usr/lib/postgresql'))[-1]; self.bin = f'/usr/lib/postgresql/{self.bin}/bin'
        self.dir = tempfile.mkdtemp(prefix='rlt-restore-', dir='/dev/shm'); shutil.chown(self.dir, 'postgres'); os.chmod(self.dir, 0o700)
        self.su(f"{self.bin}/initdb -D {self.dir}/d -A trust -E UTF8 --locale=C.UTF-8 > /dev/null")
        self.su(f"{self.bin}/pg_ctl -w -D {self.dir}/d -l /dev/null -o \"-k {self.dir} -p 5432 -c listen_addresses='' -c fsync=off -c log_statement=none -c TimeZone=UTC\" start > /dev/null")
        return self
    def su(self, c): subprocess.run(['su', 'postgres', '-c', c], check=True)
    def __exit__(self, *_):
        subprocess.run(['su', 'postgres', '-c', f'{self.bin}/pg_ctl -m immediate -D {self.dir}/d stop > /dev/null']); shutil.rmtree(self.dir)
    def env(self): return {**os.environ, 'PGHOST': self.dir, 'PGUSER': 'postgres', 'PGDATABASE': 'postgres', 'PGPORT': '5432'}
    def psql(self, sql, stop=True):
        r = subprocess.run(['psql', '-XqAt', '-v', f'ON_ERROR_STOP={int(stop)}'], input=sql, capture_output=True, text=True, env=self.env()); return r.returncode, r.stdout, r.stderr
    def run(self, q):
        code, out, err = self.psql(f"select coalesce(json_agg(row_to_json(z)), '[]') from ({q}) z")
        if code: die('restored copy: ' + safe(err))
        return json.loads(out)
def safe(err): return re.sub(r'\s+', ' ', next((l for l in err.splitlines() if 'ERROR' in l), 'failed'))[:220]  # never DETAIL: it can hold a row

def put_back(db, d):
    db.psql(''.join(f'create role "{r}";' for r in d['roles'] if r != 'postgres'), stop=False)
    code, _, err = db.psql('create schema extensions; create extension pgcrypto schema extensions; create extension "uuid-ossp" schema extensions;' + ''.join(f'create schema if not exists {s};' for s in ('auth', 'private', 'storage', *(['live_door'] if any('live_door.' in k for k in d['shape']) else []))))
    if code: die(safe(err))
    def build(groups):
        todo = [(k, q) for k, qs in groups.items() for q in qs]
        while todo:  # some need others first: go round until nothing is left
            left, why = [], ''
            for k, q in todo:
                code, _, err = db.psql('set check_function_bodies = off;' + q)
                if code: left.append((k, q)); why = f'{k}: {safe(err)}'
            if len(left) == len(todo): die(f'{len(left)} could not be put back, such as {why}')
            todo = left
    build(d['build'])
    # rows before their rules, as every restore does it
    for t, rows in d['rows'].items():
        if not rows: continue
        s, n = [x.strip('"') for x in t.split('.')]
        cols = ', '.join(r['c'] for r in db.run(f"select quote_ident(attname) c from pg_attribute where attrelid='{t}'::regclass and attnum>0 and not attisdropped and attgenerated='' order by attnum"))
        j = json.dumps(rows); tag = '$r' + hashlib.md5(j.encode()).hexdigest()[:8] + '$'
        code, _, err = db.psql(f'insert into {t} ({cols}) select {cols} from json_populate_recordset(null::{t}, {tag}{j}{tag})')
        if code: die(f'{t}: {safe(err)}')
    for s in d['seqs']:
        if s['v']: db.psql(f"select setval('{s['s']}', {s['v']})")
    build(d['after'])

def same(name, a, b):
    bad = sorted(k for k in set(a) | set(b) if a.get(k) != b.get(k))
    if bad: die(f"{name}: {len(bad)} differ: {', '.join(bad)}")

def prove(path, keyfile):
    d = unseal(path, keyfile); print('ok: the encrypted file opens with its key')
    try: AESGCM(os.urandom(32)).decrypt(open(path, 'rb').read()[4:16], open(path, 'rb').read()[16:], b'rlt-backup'); die('it opens with the wrong key')
    except Exception as e:
        if isinstance(e, SystemExit): raise
    with Throwaway() as db:
        put_back(db, d)
        same('rows', d['prints'], fingerprints(db.run)); print(f"ok: put back, and every row of all {len(d['prints'])} tables is identical")
        same('structure', d['shape'], shape(db.run)); print(f"ok: every column, rule, permission and function is identical ({len(d['shape'])})")
        same('counters', {s['s']: s['v'] for s in d['seqs']}, {s['s']: s['v'] for s in db.run(SEQS)})
        # representative records, through the app's own rules, as each person who has them
        n = db.run("select count(*)::int n from auth.users u where exists (select 1 from public.journeys j where j.user_id=u.id)")[0]['n']
        code, out, err = db.psql("""do $$ declare u record; seen int; mine int; begin
          for u in select id from auth.users loop select count(*) into mine from public.journeys where user_id=u.id;
            perform set_config('request.jwt.claim.sub', u.id::text, true); perform set_config('request.jwt.claims', json_build_object('sub', u.id, 'role', 'authenticated')::text, true); set local role authenticated;
            select count(*) into seen from public.journeys; reset role; if seen <> mine then raise exception 'sees the wrong journeys'; end if; end loop;
          set local role anon; begin select count(*) into seen from public.journeys; if seen > 0 then raise exception 'a stranger sees journeys'; end if; exception when insufficient_privilege then null; end; end $$""")
        if code: die('restored copy: ' + safe(err))
        print(f'ok: through the app\'s own rules, each person ({n} with journeys) sees exactly their own journeys, and a stranger none')
        rehearse(db, d)
    with open(path + '.proof', 'w') as f: f.write(proof(path, keyfile))

def rehearse(db, d):
    def f(p, undo=False):
        q = re.sub(r'(?m)^\\(?!set|echo).*$', '', open(os.path.join(HERE, p)).read())
        code, out, err = db.psql(f'begin;\n{q}\nrollback;' if undo else q)
        if code: die(f'{os.path.basename(p)}: {safe(err)}')
        return out + err
    old = lambda x: {k: v for k, v in x.items() if 'live_' not in k}
    def promises():
        code, _, err = db.psql('begin;\n' + open(os.path.join(HERE, 'check.sql')).read()); said = re.search(r'ERROR:  PASSED: (\d+) checks', err)
        if not said: die('check.sql: ' + safe(err))
        print(f'ok: {said[1]} promises of the trial kept on the real copy, with made-up people')
    if old(d['shape']) != d['shape']:  # live sharing is already in the copy (a later one, before more people are let in)
        promises(); same('rows after the promises', d['prints'], fingerprints(db.run)); same('structure after the promises', d['shape'], shape(db.run))
        f('remove.sql'); same('rows after removing it', old(d['prints']), fingerprints(db.run)); same('structure after removing it', old(d['shape']), {k: v for k, v in shape(db.run).items() if 'live_door' not in k})
        print('ok: taken out again on the copy: everything else is identical'); return
    f('../migrations/20261228_live_sharing.sql')
    for p in ('../tests/rls_live_test.sql', '../tests/rls_test.sql'):  # made-up people, on the real structure
        said = f(p, undo='rls_test' in p); n = len(re.findall(r'ok: ', said))
        if 'FAILED' in said or n < 10: die(f'{p}: only {n} checks')
        print(f"ok: {n} privacy checks with made-up people pass on the real copy ({os.path.basename(p)})")
    same('rows after the checks', d['prints'], {k: v for k, v in fingerprints(db.run).items() if 'live_' not in k})
    f('trial.sql')
    same('rows after adding live sharing', d['prints'], old(fingerprints(db.run))); same('structure after adding it', d['shape'], old(shape(db.run)))
    if db.run('select enabled e from private.live_settings')[0]['e'] or db.run('select count(*)::int n from private.live_allowed')[0]['n']: die('it came switched on, or with someone let in')
    promises()
    same('rows after the promises', d['prints'], old(fingerprints(db.run)))
    print('ok: rehearsed on the real copy: live sharing goes in switched off with nobody allowed, and nothing existing changes')
    f('remove.sql'); same('rows after removing it', d['prints'], fingerprints(db.run)); same('structure after removing it', d['shape'], shape(db.run))
    print('ok: taken out again: identical to the copy')

# all that supabase/migrations/20270102_kept_online.sql makes, and nothing else. It changes nothing that was there. kept.sh checks this list
KEPT = {
 'table': 'public.kept_things private.kept_people private.kept_settings',
 'column': 'public.kept_things.user_id public.kept_things.kind public.kept_things.id public.kept_things.data public.kept_things.held public.kept_things.rev public.kept_things.size public.kept_things.updated_at '
  'private.kept_people.user_id private.kept_people.things private.kept_people.roads private.kept_people.photos private.kept_people.gone private.kept_people.bytes private.kept_people.road_bytes private.kept_people.trimmed '
  'private.kept_settings.one private.kept_settings.open private.kept_settings.things_each private.kept_settings.bytes_each private.kept_settings.roads_each private.kept_settings.road_bytes_each private.kept_settings.bytes_all '
  'private.kept_settings.photos_each private.kept_settings.photo_bytes_each private.kept_settings.photo_bytes_all',
 'constraint': 'public.kept_things.kept_things_pkey public.kept_things.kept_things_user_id_fkey public.kept_things.kept_things_id_check public.kept_things.kept_things_kind_check public.kept_things.kept_things_size_check '
  'private.kept_people.kept_people_pkey private.kept_people.kept_people_user_id_fkey private.kept_settings.kept_settings_pkey private.kept_settings.kept_settings_one_check',
 'index': 'public.kept_things_pkey private.kept_people_pkey private.kept_settings_pkey',
 'rls': 'public.kept_things private.kept_people private.kept_settings',
 'policy': 'public.kept_things.kept_read public.kept_things.kept_add public.kept_things.kept_change public.kept_things.kept_remove storage.objects.kept_photos_read storage.objects.kept_photos_add storage.objects.kept_photos_remove',
 'trigger': 'public.kept_things.kept_stamp public.kept_things.kept_in public.kept_things.kept_changed public.kept_things.kept_out private.kept_people.kept_person_gone '
  'public.journeys.kept_trip_gone',  # the one on a table that was there before
 'function': 'public.kept_state() public.kept_photos(text[]) public.kept_roads() public.kept_ordinary(text[],text[]) public.kept_forget(text[],text[],timestamp_with_time_zone) '
  'private.kept_state() private.kept_photos(text[]) private.kept_roads() private.kept_ordinary(text[],text[]) private.kept_drives() private.kept_open() private.kept_room() private.kept_stamp() private.kept_count() private.kept_trip_gone() private.kept_person_gone()',
 'grant': 'public.kept_things/authenticated',
}
plain = lambda k: k.replace('public.', '')  # the server leaves that out of some names
KEPT = {plain(f"{kind} {n.replace('_with_time_zone', ' with time zone').replace('/', ' ')}") for kind, l in KEPT.items() for n in l.split()}
STORE = 'store kept'  # the row of the new photo store, in a table that was there before

def others(run):
    """What `shape` doesn't look at, and a copy has none of or only the names."""
    out = {'view ' + r['v']: '' for r in run("select format('%I.%I', n.nspname, c.relname) v from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','private') and c.relkind in ('v','m','p','f')")}
    return {**out, **{'sequence ' + s['s']: '' for s in run(SEQS)}, **types(r['q'] for r in run(dict(BUILD)['type']))}
def types(l): return {'type ' + q.split(' ')[2]: q for q in l}

def compare_kept(path, keyfile):
    d = unseal(path, keyfile); was = {**d['shape'], **{'sequence ' + s['s']: '' for s in d['seqs']}, **types(d['build']['type']), **{'table ' + t: h for t, h in d['prints'].items()}}
    prints = fingerprints(ask); store = ask("select count(*)::int n from storage.buckets where id = 'kept'")[0]['n']
    if store and all(r['id'] != 'kept' for r in d['rows']['storage.buckets']): prints['storage.buckets'] = ask(print_of("(select * from storage.buckets where id <> 'kept')"))[0]['h']
    now = {**shape(ask), **others(ask), **{'table ' + t: h for t, h in prints.items()}}
    own = {k for k in now if k not in was and plain(k) in KEPT}; found = {plain(k) for k in own}
    bad = [f"{'new' if k not in was else 'gone' if k not in now else 'changed'}: {k}" + (f" ({was[k].split()[0]} → {now[k].split()[0]} rows)" if k in was and k in now and k.startswith('table ') else '')
           for k in sorted((set(was) | set(now)) - own) if was.get(k) != now.get(k)]
    if found: bad += [f'missing from the step: {k}' for k in sorted(KEPT - found - {plain(k) for k in was})] + ([] if store else ['missing from the step: ' + STORE])
    for b in bad: print(' ', b)
    if bad: die(f'{len(bad)} not as they should be: the list is above')
    print(f"ok: of this step all {len(found)} new things are there, and its photo store" if found else 'ok: nothing of this step is there' + (', but its empty photo store: delete "kept" in the dashboard' if store else ''))
    print(f"ok: all {len(was)} that were there before are as they were: columns, rules, functions, and every row of {len(d['prints'])} tables")

def compare(path, keyfile):
    d = unseal(path, keyfile); keep = lambda x: {k: v for k, v in x.items() if 'live_' not in k}
    a, b = d['prints'], keep(fingerprints(ask)); same('structure', d['shape'], keep(shape(ask)))
    moved = [t for t in a if a[t] != b.get(t)]
    print('ok: structure identical;', 'every row identical' if not moved else 'changed since the copy: ' + ', '.join(f"{t} ({a[t].split()[0]} → {b[t].split()[0]} rows)" for t in moved))

if __name__ == '__main__':
    kept = sys.argv[1:2] == ['compare'] and sys.argv[4:] == ['kept']
    if (len(sys.argv) != 4 and not kept) or sys.argv[1] not in ('take', 'prove', 'compare'): sys.exit(__doc__)
    for p in sys.argv[2:4]: outside(p)
    {'take': take, 'prove': prove, 'compare': compare_kept if kept else compare}[sys.argv[1]](sys.argv[2], sys.argv[3]); print('PASSED')
