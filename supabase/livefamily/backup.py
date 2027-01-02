#!/usr/bin/env python3
"""A full copy of the family's server, and proof that it can be put back. Reads only; it cannot change the server.

  backup.py take    <file.enc> <key file>     every table, rule, function and row, encrypted
  backup.py take    <…without-photos….enc> <key file> without-photos   the same while there are photo files: they are NOT in it, and it
                                              says so, with how many, each time it is used. The name of the file must say so too
  backup.py prove   <file.enc> <key file>     puts it back into a throwaway database in memory and compares it,
                                              then rehearses live sharing on that copy and takes it out again
  backup.py compare <file.enc> <key file>     is the live server still exactly as in the copy? (live sharing's own things left out)
  backup.py compare <file.enc> <key file> kept         the same after docs/BACKUP_SWITCH_ON.md: what that step makes must be exactly
                                              what its file makes, closed and empty. All the rest must be as it was, every row too
  backup.py compare <file.enc> <key file> kept used    the same days later: rows may have changed since, and it says in which tables

`take` never writes over a copy that is there: each copy gets its own name. `compare` looks at what DEEP below asks for. It can't see
foreign servers, operators, casts, comments, statistics, security labels, MAINTAIN rights, or settings outside the database.

Asks Supabase's read-only address with a key that can only read this one project. Prints names of tables, counts and
yes/no only: never a row, never a key. Nothing readable is written to disk: the copy is encrypted before it is
written, and the throwaway database lives in memory (/dev/shm) and is deleted at the end.
`prove` leaves a small file beside the copy (.proof) that says this very copy was put back and compared: pilot.py goes by it.
None of these files may be inside the project.
Not in it: photo files (the store must be empty, or this stops), Supabase's own settings (sign-up switches, email), and
sign-in secrets Supabase keeps outside the database. Nothing in the pilot touches those.
"""
import base64, glob, hashlib, hmac, http.client, json, os, re, shutil, signal, subprocess, sys, tempfile, time, urllib.request, zlib
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

REF = 'sbskjaijjgebbcnrrhgy'  # Road-Less-Travelled, and no other project
URL = f'https://api.supabase.com/v1/projects/{REF}/database/query/read-only'
HERE = os.path.dirname(os.path.abspath(__file__))
WHERE = "n.nspname in ('auth','public','private','storage','live_door')"
SYSTEM = "('anon','authenticated','public')"

def die(m): print('STOP:', m); sys.exit(1)
PROVEN = (16, 17)  # versions of PostgreSQL that write a rule, a right and a function the way `compare` expects. Another: try kept.sh on it first
def major(version): return int(re.search(r'\d+', version)[0])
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
# a date, a number or a name is written the same way whatever the server or the key is set to. (`offset 0` and p.a: set first, read after)
PINS = {'TimeZone': 'UTC', 'DateStyle': 'ISO, MDY', 'IntervalStyle': 'postgres', 'extra_float_digits': '1', 'bytea_output': 'hex', 'search_path': '"$user", public, extensions', 'quote_all_identifiers': 'off'}
PIN = ' || '.join(f"set_config('{k}', '{v}', true)" for k, v in PINS.items())
def pinned(sql): return f"with p as materialized (select {PIN} a) select z.* from p cross join lateral (select * from ({sql}) q where p.a is not null offset 0) z"
def ask(sql):
    sql = pinned(sql)
    if LOCAL:
        r = subprocess.run(['psql', '-XqAt', '-v', 'ON_ERROR_STOP=1', '-d', LOCAL, '-c', f"begin read only; select coalesce(json_agg(row_to_json(z)), '[]') from ({sql}) z; rollback;"], capture_output=True, text=True)
        if r.returncode: die('the local database: ' + r.stderr[:300])
        return json.loads(r.stdout)
    for n in range(4):
        try:
            r = urllib.request.Request(URL, json.dumps({'query': sql}).encode(), {'Content-Type': 'application/json', 'Authorization': 'Bearer added-by-network-proxy', 'User-Agent': 'curl/8'})
            return json.loads(urllib.request.urlopen(r, timeout=120).read())
        except (OSError, http.client.HTTPException, ValueError) as e: # (an HTTPError is an OSError)
            code = getattr(e, 'code', None)
            if code and code < 500 and code != 429: die(f'the server answered {code}: {said(e)}')
            if n < 3: time.sleep(WAIT * (n + 1)); continue
            die(f"no answer ({code or type(e).__name__}) while only looking. Looking changes nothing; a step asked for just before it may or may not have been done: \"status\" says")
WAIT = 5
def said(e):
    """What the server itself says, on one line. Never a page that something in between sent."""
    try: return re.sub(r'\s+', ' ', str(json.loads(e.read().decode())['message']))[:300]
    except Exception: return '(no reason given)'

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

# and the rest: what a copy put back can't have, so the server itself is compared with how it was. Names as keys, never a value
ACLS = f"""select 'schema '||n.nspname o, coalesce(n.nspacl, acldefault('n', n.nspowner)) a from pg_namespace n where n.nspname !~ '^(pg_|information_schema)'
  union all select case c.relkind when 'S' then 'sequence ' else 'table ' end||c.oid::regclass, coalesce(c.relacl, acldefault(case c.relkind when 'S' then 's' else 'r' end::"char", c.relowner)) from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p','v','m','f','S') and {WHERE}
  union all select 'column '||c.oid::regclass||'.'||t.attname, t.attacl from pg_attribute t join pg_class c on c.oid=t.attrelid join pg_namespace n on n.oid=c.relnamespace where t.attacl is not null and not t.attisdropped and {WHERE}
  union all select 'function '||p.oid::regprocedure, coalesce(p.proacl, acldefault('f', p.proowner)) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where {WHERE}
  union all select 'type '||t.oid::regtype, coalesce(t.typacl, acldefault('T', t.typowner)) from pg_type t join pg_namespace n on n.oid=t.typnamespace where (t.typtype in ('e','d','r') or exists (select 1 from pg_class c where c.oid=t.typrelid and c.relkind='c')) and {WHERE}
  union all select 'database', coalesce(datacl, acldefault('d', datdba)) from pg_database where datname = current_database()
  union all select 'new '||case defaclobjtype when 'r' then 'tables' when 'S' then 'sequences' when 'f' then 'functions' when 'T' then 'types' else 'schemas' end||' of '||pg_get_userbyid(defaclrole)||coalesce(' in '||nullif(defaclnamespace, 0)::regnamespace, ''), defaclacl from pg_default_acl"""
DEEP = " union all ".join([
 "select 'schema '||n.nspname k, pg_get_userbyid(n.nspowner)::text d from pg_namespace n where n.nspname !~ '^(pg_|information_schema)'",
 f"select case c.relkind when 'S' then 'sequence ' when 'v' then 'view ' when 'm' then 'view ' else 'table ' end||c.oid::regclass, concat_ws('/', c.relkind, pg_get_userbyid(c.relowner), c.relpersistence, c.relrowsecurity, c.relforcerowsecurity, c.reloptions, c.relreplident, case when c.relkind in ('v','m') then pg_get_viewdef(c.oid) end) from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p','v','m','f','S') and {WHERE}",
 f"select 'column '||c.oid::regclass||'.'||a.attname, concat_ws('/', format_type(a.atttypid,a.atttypmod), a.attnotnull, pg_get_expr(d.adbin,d.adrelid), a.attgenerated, a.attidentity, a.attcollation::regcollation) from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace left join pg_attrdef d on d.adrelid=c.oid and d.adnum=a.attnum where c.relkind in ('r','p','v','m','f') and a.attnum>0 and not a.attisdropped and {WHERE}",
 f"select 'constraint '||o.conrelid::regclass||'.'||o.conname, concat_ws('/', pg_get_constraintdef(o.oid), o.convalidated, (select string_agg(t.tgrelid::regclass||' '||t.tgfoid::regproc||' '||t.tgenabled::text, ',' order by t.tgrelid::regclass::text, t.tgfoid::regproc::text) from pg_trigger t where t.tgconstraint=o.oid)) from pg_constraint o join pg_class c on c.oid=o.conrelid join pg_namespace n on n.oid=c.relnamespace where {WHERE}",
 f"select 'index '||i.indexrelid::regclass, pg_get_indexdef(i.indexrelid)||i.indisvalid||i.indisready from pg_index i join pg_class c on c.oid=i.indrelid join pg_namespace n on n.oid=c.relnamespace where {WHERE}",
 f"select 'function '||p.oid::regprocedure, concat_ws('/', p.prokind, pg_get_userbyid(p.proowner), case when p.prokind in ('f','p','w') then pg_get_functiondef(p.oid) end) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where {WHERE}",
 f"select 'trigger '||t.tgrelid::regclass||'.'||t.tgname, pg_get_triggerdef(t.oid)||'/'||t.tgenabled::text from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where not t.tgisinternal and {WHERE}",
 "select 'event trigger '||evtname, concat_ws('/', evtevent, pg_get_userbyid(evtowner), evtfoid::regproc, evtenabled, evttags) from pg_event_trigger",
 "select 'policy '||schemaname||'.'||tablename||'.'||policyname, concat_ws('/', permissive, roles, cmd, coalesce(qual,'-'), coalesce(with_check,'-')) from pg_policies n where " + WHERE.replace('nspname', 'schemaname'),
 f"select 'rule '||r.ev_class::regclass||'.'||r.rulename, pg_get_ruledef(r.oid)||r.ev_enabled::text from pg_rewrite r join pg_class c on c.oid=r.ev_class join pg_namespace n on n.oid=c.relnamespace where r.rulename <> '_RETURN' and {WHERE}",
 f"select 'type '||t.oid::regtype, concat_ws('/', t.typtype, pg_get_userbyid(t.typowner), (select string_agg(enumlabel, ',' order by enumsortorder) from pg_enum where enumtypid=t.oid), format_type(t.typbasetype,t.typtypmod), t.typnotnull, t.typdefault, (select string_agg(pg_get_constraintdef(oid), ',' order by conname) from pg_constraint where contypid=t.oid), (select string_agg(attname||' '||format_type(atttypid,atttypmod), ',' order by attnum) from pg_attribute where attrelid=t.typrelid and attnum>0 and not attisdropped)) from pg_type t join pg_namespace n on n.oid=t.typnamespace where (t.typtype in ('e','d','r') or exists (select 1 from pg_class c where c.oid=t.typrelid and c.relkind='c')) and {WHERE}",
 f"select 'counter settings '||c.oid::regclass, concat_ws('/', s.seqtypid::regtype, s.seqstart, s.seqincrement, s.seqmin, s.seqmax, s.seqcache, s.seqcycle, (select d.refobjid::regclass||'.'||d.refobjsubid from pg_depend d where d.objid=c.oid and d.classid='pg_class'::regclass and d.refclassid='pg_class'::regclass and d.deptype in ('a','i') limit 1)) from pg_sequence s join pg_class c on c.oid=s.seqrelid join pg_namespace n on n.oid=c.relnamespace where {WHERE}",
 "select 'role '||rolname, concat_ws('/', rolsuper, rolinherit, rolcreaterole, rolcreatedb, rolcanlogin, rolreplication, rolbypassrls, rolconnlimit) from pg_roles where rolname !~ '^pg_'",
 "select 'member '||pg_get_userbyid(m.member)||' of '||pg_get_userbyid(m.roleid), string_agg((to_jsonb(m) - 'oid' - 'roleid' - 'member' - 'grantor')::text, ',' order by (to_jsonb(m) - 'oid' - 'roleid' - 'member' - 'grantor')::text) from pg_auth_members m group by 1",
 "select 'setting of '||case when s.setrole=0 then 'everybody' else pg_get_userbyid(s.setrole)::text end||case when s.setdatabase=0 then '' else ' here' end, (select string_agg(c, ',' order by c) from unnest(s.setconfig) c) from pg_db_role_setting s where s.setdatabase in (0, (select oid from pg_database where datname=current_database()))",
 "select 'extension '||extname, concat_ws('/', extversion, extnamespace::regnamespace, pg_get_userbyid(extowner)) from pg_extension",
 "select 'publication '||pubname, concat_ws('/', pg_get_userbyid(pubowner), puballtables, pubinsert, pubupdate, pubdelete, pubtruncate, pubviaroot, (select string_agg(pnnspid::regnamespace::text, ',' order by pnnspid::regnamespace::text) from pg_publication_namespace where pnpubid=b.oid)) from pg_publication b",
 f"select 'publication '||b.pubname||' has '||c.oid::regclass, concat_ws('/', r.prattrs, pg_get_expr(r.prqual, r.prrelid)) from pg_publication_rel r join pg_publication b on b.oid=r.prpubid join pg_class c on c.oid=r.prrelid join pg_namespace n on n.oid=c.relnamespace where {WHERE}",
 f"select 'right to '||o||' for '||case when x.grantee=0 then 'everybody' else pg_get_userbyid(x.grantee)::text end, string_agg(x.privilege_type||x.is_grantable, ',' order by x.privilege_type, x.is_grantable) from ({ACLS}) y cross join lateral aclexplode(y.a) x where x.privilege_type<>'MAINTAIN' group by 1",
])
DEEP = f"select k, md5(coalesce(d, '')) h from ({DEEP}) z order by 1"
# the rights new things get by themselves, to make the same thing in the same place (`made`)
KINDS = {'r': 'tables', 'S': 'sequences', 'f': 'functions', 'T': 'types'}
DEFAULTS = f"""select format('alter default privileges for role %I%s ', pg_get_userbyid(a.defaclrole), ' in schema '||quote_ident(n.nspname)) s, case when n.nspname is null then format('alter default privileges for role %I ', pg_get_userbyid(a.defaclrole)) end g, a.defaclobjtype::text t,
  (select json_agg(json_build_array(x.privilege_type, case when x.grantee=0 then 'public' else quote_ident(pg_get_userbyid(x.grantee)::text) end, x.is_grantable)) from aclexplode(a.defaclacl) x where x.privilege_type<>'MAINTAIN') l, quote_ident(pg_get_userbyid(a.defaclrole)::text) r
  from pg_default_acl a left join pg_namespace n on n.oid=a.defaclnamespace where a.defaclobjtype in ('r','S','f','T') and (n.nspname is null or {WHERE})"""
def deep(run):
    out = {r['k']: r['h'] for r in run(DEEP)}
    if run("select to_regclass('cron.job') is not null h")[0]['h']:  # jobs that run by themselves
        if run("select row_security_active('cron.job') h")[0]['h']: die('this key cannot see all the jobs that run by themselves')
        out.update({f"job {r['k']}": r['h'] for r in run("select coalesce(nullif(to_jsonb(j)->>'jobname', ''), jobid::text) k, md5(string_agg(to_jsonb(j)::text, ',' order by jobid)) h from cron.job j group by 1")})
    return out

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

def take(out, keyfile, without=False):
    for p in (out, out + '.proof'):
        if os.path.exists(p): die('there is a copy by that name already, and a copy is never written over: give this one a new name')
    left_out = {r['b']: r['n'] for r in ask('select bucket_id b, count(*)::int n from storage.objects group by 1 order by 1')}
    if without and 'without-photos' not in os.path.basename(out): die('the name of such a copy has to say it: put "without-photos" in it')
    if left_out and not without: die(f"there are photo files ({', '.join(f'{b}: {n}' for b, n in left_out.items())}), and this copy cannot hold them. docs/BACKUP_SWITCH_ON.md says what then")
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
             'build': {k: [r['q'] for r in ask(q)] for k, q in BUILD}, 'after': {k: [r['q'] for r in ask(q)] for k, q in AFTER}, 'seqs': ask(SEQS), 'rows': rows, 'prints': before, 'shape': shape(ask), 'deep': deep(ask), 'defaults': ask(DEFAULTS), 'left_out': left_out}
        if fingerprints(ask) == before: break
        print('the server changed while it was being copied (a phone backed up): again')
    else: die('the server kept changing')
    seal(base64.b64decode(open(keyfile).read()), d, out)
    print(f"ok: copied {len(before)} tables, {sum(len(r) for r in rows.values())} rows, {len(d['shape'])} columns, rules and functions, all from one unchanged moment; encrypted, {os.path.getsize(out)} bytes. {d['version'].split(',')[0][:40]}")
    incomplete(d)
def incomplete(d):
    if d.get('left_out'): print(f"NOT COMPLETE: {sum(d['left_out'].values())} photo files are NOT in this copy ({', '.join(f'{b}: {n}' for b, n in d['left_out'].items())}), only that they were there. It can't bring a photo back")

def started(pid):
    """When that program was started, so that another with the same number isn't taken for it. None: it isn't there."""
    try: return open(f'/proc/{pid}/stat').read().rsplit(')', 1)[1].split()[19]
    except OSError: return None
def clear_leftovers():
    """A readable copy left in memory by a run that was killed: stopped and deleted. Only one this tool made, and only when that run is over."""
    for d in glob.glob('/dev/shm/rlt-restore-*'):
        try:
            if os.path.islink(d) or os.lstat(d + '/owner').st_uid != 0: raise OSError
            pid, at = open(d + '/owner').read().split()
        except (OSError, ValueError): print(f'look at {d}: it may be a readable copy, and does not say whose it is. Left alone'); continue
        if started(pid) == at: continue  # still at work
        b = sorted(os.listdir('/usr/lib/postgresql'))[-1]
        if os.path.exists(d + '/d/postmaster.pid'): subprocess.run(['su', 'postgres', '-c', f'/usr/lib/postgresql/{b}/bin/pg_ctl -w -m immediate -D {d}/d stop'], capture_output=True)
        shutil.rmtree(d, ignore_errors=True)
        if os.path.exists(d): die(f'a readable copy from a run that was stopped could not be deleted: {d}')
        print('ok: a readable copy, left in memory by a run that was stopped, is deleted')

class Throwaway:
    """PostgreSQL in memory, reachable only through a socket in its own folder."""
    def __enter__(self):
        clear_leftovers()
        self.bin = sorted(d for d in os.listdir('/usr/lib/postgresql'))[-1]; self.bin = f'/usr/lib/postgresql/{self.bin}/bin'
        self.dir = tempfile.mkdtemp(prefix='rlt-restore-', dir='/dev/shm'); shutil.chown(self.dir, 'postgres'); os.chmod(self.dir, 0o700)
        with open(self.dir + '/owner', 'w') as f: f.write(f'{os.getpid()} {started(os.getpid())}')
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
        code, out, err = self.psql(f"select coalesce(json_agg(row_to_json(z)), '[]') from ({pinned(q)}) z")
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
    d = unseal(path, keyfile); print('ok: the encrypted file opens with its key'); incomplete(d)
    if major(d['version']) not in PROVEN: die(f"the server has PostgreSQL {major(d['version'])}, and this was only tried with {' and '.join(map(str, PROVEN))}. Nothing may be added to it until it is tried with that one")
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

STEP = os.path.join(HERE, '../migrations/20270102_kept_online.sql')
OWN = ('public.kept_things', 'private.kept_people', 'private.kept_settings')
BUCKET = "select to_jsonb(b) - 'created_at' - 'updated_at' b from storage.buckets b where id = 'kept'"
SET = 'select to_jsonb(s) s from private.kept_settings s'

def made(d):
    """What the step's own file makes on a server built like the copy: the file itself is run, in memory, and looked at. So nothing here
    has to be kept in step with it."""
    with Throwaway() as db:
        put_back(db, {**d, 'seqs': [], 'rows': {'storage.buckets': [r for r in d['rows']['storage.buckets'] if r['id'] != 'kept']}})
        for a in d['defaults']:
            head, kind = a['g'] or a['s'], KINDS[a['t']]
            q = f"{head} revoke all on {kind} from public, {a['r']};" if a['g'] else ''  # (one for a schema only adds)
            code, _, err = db.psql(q + ''.join(f"{head} grant {p} on {kind} to {who}{' with grant option' if g else ''};" for p, who, g in a['l'] or []))
            if code: die('the rights new things get could not be repeated: ' + safe(err))
        if 'table kept_things' in d['deep']:
            code, _, err = db.psql(open(os.path.join(HERE, '../kept/remove.sql')).read())
            if code: die('taking it out in memory: ' + safe(err))
        was = deep(db.run); code, _, err = db.psql('begin;' + open(STEP).read() + ';commit;')
        if code: die('the step itself, in memory: ' + safe(err))
        now = deep(db.run); touched = sorted(k for k in was if now.get(k) != was[k])
        if touched: die('the step changes what is there: ' + ', '.join(touched))
        return {k: h for k, h in now.items() if k not in was}, db.run(SET)[0]['s'], db.run(BUCKET)[0]['b']

def rows_of(run, t):
    """Each row by what it is called (its key; without one, all that is in it), and what is in it. Both as a print, never the thing itself."""
    key = run(f"select string_agg(format('x.%I::text', a.attname), ', ' order by a.attnum) k from pg_index i join pg_attribute a on a.attrelid=i.indrelid and a.attnum=any(i.indkey) where i.indrelid='{t}'::regclass and i.indisprimary")[0]['k']
    out, name = {}, f"md5(array[{key}]::text)" if key else f"md5(x::text)||' '||row_number() over (partition by x::text)"
    while True:
        part = run(f"select {name} k, md5(x::text) h from {t} x order by 1 offset {len(out)} limit 5000")
        out.update({r['k']: r['h'] for r in part})
        if len(part) < 5000: return out

def check_kept(path, keyfile, used=False, gone=False):
    """Every difference, by name. `used`: rows may have changed since, and drives may have been deleted. `gone`: none of it may be there. Says whether it is there."""
    d = unseal(path, keyfile); incomplete(d)
    if 'deep' not in d: die('this copy is from before the tool looked this closely: take and prove a new one')
    own, settings, bucket = made(d); rest = {k: h for k, h in d['deep'].items() if k not in own}; now = deep(ask)
    there = not gone and any(k in own for k in now); want = {**rest, **own} if there else rest
    bad = [f"{'missing from the step' if k in own and k not in now else 'not as the step makes it' if k in own and there else 'new' if k not in want else 'gone' if k not in now else 'changed'}: {k}"
           for k in sorted(set(want) | set(now)) if want.get(k) != now.get(k)]
    store = ask(BUCKET)
    if there:
        if all(f'table {t}'.replace('public.', '') in now for t in OWN):
            if ask('select ' + ' or '.join(f"row_security_active('{t}')" for t in OWN) + ' h')[0]['h']: die('this key cannot see every row of the new tables')
            got = ask(SET); got = got[0]['s'] if len(got) == 1 else {}
            bad += [f'not as the step makes it: the setting {k}' for k in sorted(set(settings) | set(got)) if k != 'open' and settings.get(k) != got.get(k)]
            if got.get('open') is not False: bad.append('not closed: the setting open')
            for t, real in zip(OWN, ('data is not null', 'things + roads + photos > 0')):  # from the step on, the numbers of drives anybody deletes: days later those are there
                if ask(f"select count(*)::int n from {t} {'where ' + real if used else ''}")[0]['n']: bad.append(f'not empty: {t}')
            if ask("select count(*)::int n from storage.objects where bucket_id = 'kept'")[0]['n']: bad.append('not empty: the photo store kept')
        if not store: bad.append('missing from the step: the photo store kept')
    if store and store[0]['b'] != bucket: bad += [f'not as the step makes it: the photo store kept, {k}' for k in sorted(set(bucket) | set(store[0]['b'])) if bucket.get(k) != store[0]['b'].get(k)]
    others = lambda p: {t: h for t, h in p.items() if t not in OWN}
    was, prints = others(d['prints']), others(fingerprints(ask)); but = print_of("(select * from storage.buckets where id <> 'kept')")
    if store: prints['storage.buckets'] = ask(but)[0]['h']
    had_store = any(r['id'] == 'kept' for r in d['rows']['storage.buckets']); moved = []
    other = [t for t in sorted(was) if t in prints and was[t] != prints[t]]
    if other or had_store:
        with Throwaway() as db:
            put_back(db, d)
            if had_store: was['storage.buckets'] = db.run(but)[0]['h'] # the copy has it too: both without it
            for t in other:
                if was[t] == prints[t]: continue
                n = [was[t].split()[0], prints[t].split()[0]]; then, at = rows_of(db.run, t), rows_of(ask, t)
                if t == 'storage.buckets' and not had_store: at.pop(next((k for k in at if k not in then and store), None), None)
                moved.append(f"table {t} ({n[0]} → {n[1]} rows: of those in the copy {sum(k not in at for k in then)} gone, {sum(k in at and at[k] != h for k, h in then.items())} changed)")
    counters = lambda l: {s['s']: s['v'] for s in l}
    was_at, at = counters(d['seqs']), counters(ask(SEQS)); moved += [f'the counter {k}' for k in sorted(set(was_at) & set(at)) if was_at[k] != at[k]]
    bad += ['changed: ' + m for m in moved if not used or m.startswith('table storage.buckets ')]  # how the photo stores are set never changes by use
    for b in bad: print(' ', b)
    if bad: die(f'{len(bad)} not as they should be: the list is above')
    if there: print(f"ok: closed, {'nothing of anybody in it' if used else 'empty'}, and all {len(own)} things of this step are exactly what its file makes: rules, rights, functions, limits, kept_trip_gone switched on, and the photo store private")
    else: print('ok: nothing of this step is there' + (', but its empty photo store: delete "kept" in the dashboard' if store else ''))
    print(f"ok: the {len(rest)} things looked at that were there before are as they were;", f"and every row of {len(was)} tables" if not moved else 'changed since the copy: ' + ', '.join(moved))
    return there

def compare(path, keyfile):
    d = unseal(path, keyfile); keep = lambda x: {k: v for k, v in x.items() if 'live_' not in k}
    a, b = d['prints'], keep(fingerprints(ask)); same('structure', d['shape'], keep(shape(ask)))
    if 'deep' in d: same('structure', d['deep'], keep(deep(ask)))
    else: print('(a copy from before 3 January: rights of other roles, owners, jobs and whether triggers are on were not compared)')
    moved = [t for t in a if a[t] != b.get(t)]
    print('ok: structure identical;', 'every row identical' if not moved else 'changed since the copy: ' + ', '.join(f"{t} ({a[t].split()[0]} → {b[t].split()[0]} rows)" for t in moved))

if __name__ == '__main__':
    for s in (signal.SIGTERM, signal.SIGHUP): signal.signal(s, lambda *_: sys.exit(1))  # stopped from outside: the copy in memory still goes
    mode = sys.argv[4:]
    if len(sys.argv) < 4 or sys.argv[1] not in ('take', 'prove', 'compare') or mode not in {'take': ([], ['without-photos']), 'prove': ([],), 'compare': ([], ['kept'], ['kept', 'used'])}[sys.argv[1]]: sys.exit(__doc__)
    for p in sys.argv[2:4]: outside(p)
    if mode == ['without-photos']: take(*sys.argv[2:4], without=True)
    elif mode: check_kept(*sys.argv[2:4], used='used' in mode)
    else: {'take': take, 'prove': prove, 'compare': compare}[sys.argv[1]](*sys.argv[2:4])
    print('PASSED')
