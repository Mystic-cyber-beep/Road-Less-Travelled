/**
 * A small local stand-in for a Supabase project, for testing the app's backup and family
 * sharing code end to end without network access:
 *
 *  - a real PostgreSQL database with supabase/schema.sql installed (row-level security,
 *    grants, family functions and storage policies are the real ones);
 *  - the subset of the PostgREST API the app uses (select with filters/order/paging/count,
 *    upsert, delete, rpc), every request run as the signed-in user's database role, so the
 *    real security rules decide what each person can read and write;
 *  - email/password sign-up and sign-in (like Supabase Auth with confirmation off, or on);
 *  - photo storage (metadata in storage.objects under its real policies, bytes in memory).
 *
 * Like PostgREST, unknown columns are rejected, so a mismatch between the app and the
 * schema fails the tests.
 */
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import * as http from 'node:http';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client, Pool } from 'pg';

const ROOT = join(__dirname, '..');

export interface FakeSupabase {
  file(name: string, store?: string): Buffer | undefined;
  url: string;
  anonKey: string;
  pool: Pool;
  /** Require email confirmation on sign-up (as a fresh Supabase project does). */
  setConfirmEmail(on: boolean): void;
  close(): Promise<void>;
}

const b64u = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (claims: object) => `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u(claims)}.fake-signature`;
const claimsOf = (token: string | undefined) => {
  try {
    return JSON.parse(Buffer.from(String(token).split('.')[1], 'base64url').toString());
  } catch {
    return null;
  }
};
const ident = (s: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw httpError(400, 'PGRST100', `bad identifier ${s}`);
  return `"${s}"`;
};
function httpError(status: number, code: string, message: string) {
  return Object.assign(new Error(message), { status, code });
}

export async function startFakeSupabase(conn: { host: string; port: number; user: string }, opts: { migrations?: boolean; /** only these of the prepared ones */ only?: string[]; /** the private live-test server instead: only what supabase/livetest/order.sh sets up */ livetest?: boolean; port?: number; host?: string; onRpc?: (fn: string, sub: string | undefined, result: any) => void; reachable?: (req: http.IncomingMessage) => boolean } = {}): Promise<FakeSupabase> {
  const dbName = `rlt_cloud_${process.pid}_${Date.now() % 100000}`;
  const admin = new Client({ ...conn, database: 'postgres' });
  await admin.connect();
  await admin.query(`create database ${dbName}`);
  await admin.end();
  const pool = new Pool({ ...conn, database: dbName, max: 4 });
  pool.on('error', () => {}); // a client dropped while the test database is being removed
  await pool.query(readFileSync(join(ROOT, 'supabase/tests/stubs.sql'), 'utf8'));
  if (opts.livetest) await pool.query(execFileSync('bash', [join(ROOT, 'supabase/livetest/order.sh')], { encoding: 'utf8' }));
  else await pool.query(readFileSync(join(ROOT, 'supabase/schema.sql'), 'utf8'));
  // prepared migrations (not yet applied to the live server), when a test asks for them
  if (opts.migrations || opts.only) {
    for (const f of readdirSync(join(ROOT, 'supabase/migrations')).filter((x) => x.endsWith('.sql') && (!opts.only || opts.only.includes(x))).sort()) {
      await pool.query(readFileSync(join(ROOT, 'supabase/migrations', f), 'utf8'));
    }
  }

  const columns = new Map<string, Set<string>>();
  const pk = new Map<string, string[]>();
  /** What tables there are: again when the server was changed (`notify pgrst`). */
  const readTables = async () => {
  columns.clear(); pk.clear();
  for (const r of (await pool.query(`select table_name, column_name from information_schema.columns where table_schema = 'public'`)).rows) {
    if (!columns.has(r.table_name)) columns.set(r.table_name, new Set());
    columns.get(r.table_name)!.add(r.column_name);
  }
  for (const r of (await pool.query(`
    select tc.table_name, array_agg(kcu.column_name::text order by kcu.ordinal_position) cols
    from information_schema.table_constraints tc join information_schema.key_column_usage kcu
      on kcu.constraint_name = tc.constraint_name and kcu.table_schema = tc.table_schema
    where tc.table_schema = 'public' and tc.constraint_type = 'PRIMARY KEY' group by 1`)).rows) pk.set(r.table_name, r.cols);
  };
  await readTables();

  const users = new Map<string, { id: string; password: string }>();
  const resetting = new Set<string>();
  /** each renewal token works once, as the real server's do */
  const renewals = new Map<string, { id: string; email: string }>();
  let confirmEmail = false;
  const photos = new Map<string, Buffer>();
  const anonKey = jwt({ role: 'anon', iss: 'fake' });

  /** Run `fn` in a transaction as the request's database role, like PostgREST does. */
  async function asRequester<T>(auth: string | undefined, fn: (c: import('pg').PoolClient) => Promise<T>, asked: http.IncomingHttpHeaders = {}, readOnly = false): Promise<T> {
    const claims = claimsOf(auth?.replace(/^Bearer /, ''));
    const role = claims?.role === 'authenticated' ? 'authenticated' : 'anon';
    const c = await pool.connect();
    c.setTypeParser(1184, (v: string) => `${v.replace(' ', 'T')}:00`); // to the microsecond, as the real server answers
    try {
      await c.query(readOnly ? 'begin read only' : 'begin');
      await c.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true), set_config('request.headers', $3, true)`, [claims?.sub ?? '', JSON.stringify(claims ?? {}), JSON.stringify(asked)]);
      await c.query(`set local role ${role}`);
      const out = await fn(c);
      await c.query('commit');
      return out;
    } catch (e) {
      await c.query('rollback').catch(() => {});
      throw e;
    } finally {
      c.release();
    }
  }

  function session(id: string, email: string) {
    const exp = Math.floor(Date.now() / 1000) + 3600, renewal = randomUUID();
    renewals.set(renewal, { id, email });
    return {
      access_token: jwt({ sub: id, role: 'authenticated', email, exp, aud: 'authenticated' }),
      token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: renewal,
      user: { id, email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
    };
  }

  async function auth(req: http.IncomingMessage, path: string, q: URLSearchParams, body: any) {
    if (path === '/signup') {
      const email = String(body.email).toLowerCase();
      if (users.has(email)) throw httpError(422, 'user_already_exists', 'User already registered');
      if (String(body.password).length < 8) throw httpError(422, 'weak_password', 'Password should be at least 8 characters.');
      const id = randomUUID();
      await pool.query('insert into auth.users (id, email) values ($1, $2)', [id, email]);
      users.set(email, { id, password: body.password });
      if (confirmEmail) return { id, email, aud: 'authenticated', role: 'authenticated', confirmation_sent_at: new Date().toISOString(), app_metadata: {}, user_metadata: {} };
      return session(id, email);
    }
    if (path === '/token' && q.get('grant_type') === 'password') {
      const email = String(body.email).toLowerCase();
      const u = users.get(email);
      if (!u || u.password !== body.password) throw httpError(400, 'invalid_credentials', 'Invalid login credentials');
      return session(u.id, email);
    }
    if (path === '/token' && q.get('grant_type') === 'refresh_token') {
      const r = renewals.get(body.refresh_token);
      if (!r) throw httpError(400, 'refresh_token_not_found', 'Invalid Refresh Token: Refresh Token Not Found');
      renewals.delete(body.refresh_token);
      return session(r.id, r.email);
    }
    if (path === '/user') {
      const c = claimsOf(String(req.headers.authorization).replace(/^Bearer /, ''));
      if (!c?.sub) throw httpError(401, 'no_authorization', 'not signed in');
      if (body?.password) {
        if (String(body.password).length < 8) throw httpError(422, 'weak_password', 'Password should be at least 8 characters.');
        users.get(c.email)!.password = body.password;
      }
      return session(c.sub, c.email).user;
    }
    // the emailed code is always 123456 for an account that asked, and works once
    if (path === '/recover') { const u = users.get(String(body.email).toLowerCase()); if (u) resetting.add(String(body.email).toLowerCase()); return {}; }
    if (path === '/verify' && body.type === 'recovery') {
      const email = String(body.email).toLowerCase();
      if (body.token !== '123456' || !resetting.delete(email)) throw httpError(403, 'otp_expired', 'Token has expired or is invalid');
      return session(users.get(email)!.id, email);
    }
    if (path === '/logout') return null;
    throw httpError(404, 'not_found', `auth ${path}`);
  }

  function where(table: string, q: URLSearchParams, params: unknown[]) {
    const cols = columns.get(table)!;
    const parts: string[] = [];
    for (const [k, v] of q) {
      if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k)) continue;
      if (!cols.has(k)) throw httpError(400, '42703', `column ${table}.${k} does not exist`);
      const m = /^(eq|neq|gt|gte|lt|lte|in|is)\.(.*)$/s.exec(v);
      if (!m) throw httpError(400, 'PGRST100', `unsupported filter ${k}=${v}`);
      const [, op, raw] = m;
      if (op === 'in') {
        const items = raw.replace(/^\(|\)$/g, '').split(',').map((s) => s.replace(/^"|"$/g, ''));
        params.push(items);
        parts.push(`${ident(k)}::text = any($${params.length}::text[])`);
      } else if (op === 'is') {
        parts.push(`${ident(k)} is ${raw === 'null' ? 'null' : raw === 'true' ? 'true' : 'false'}`);
      } else {
        params.push(raw);
        const sym = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' }[op as 'eq'];
        parts.push(`${ident(k)} ${sym} $${params.length}`);
      }
    }
    return parts.length ? ` where ${parts.join(' and ')}` : '';
  }

  /** the rows that were written, when they were asked for */
  const wanted = (q: URLSearchParams, prefer: string) => (/return=representation/.test(prefer) ? ` returning ${(q.get('select') ?? '*').split(',').map((s) => (s.trim() === '*' ? '*' : ident(s.trim()))).join(', ')}` : '');
  function answer(req: http.IncomingMessage, res: http.ServerResponse, status: number, q: URLSearchParams, done: { rows: any[] }) {
    if (!/return=representation/.test(String(req.headers.prefer ?? ''))) return send(res, status, null);
    if (!String(req.headers.accept).includes('vnd.pgrst.object')) return send(res, status === 204 ? 200 : status, done.rows);
    if (done.rows.length !== 1) throw httpError(406, 'PGRST116', `JSON object requested, multiple (or no) rows returned (${done.rows.length})`);
    return send(res, status === 204 ? 200 : status, done.rows[0]);
  }

  async function rest(req: http.IncomingMessage, res: http.ServerResponse, path: string, q: URLSearchParams, body: any) {
    const prefer = String(req.headers.prefer ?? '');
    const authz = req.headers.authorization;
    const rpc = /^\/rpc\/([a-z_]+)$/.exec(path);
    if (rpc) {
      const fn = rpc[1];
      const info = (await pool.query(
        `select proargnames, array(select format_type(t, null) from unnest(proargtypes) t) as types, prorettype = 'void'::regtype as void, provolatile <> 'v' as quiet
         from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace`, [fn])).rows[0];
      if (!info) throw httpError(404, 'PGRST202', `function ${fn} not found`);
      const names: string[] = info.proargnames ?? [];
      const params = names.map((n) => body?.[n]);
      const args = names.map((n, i) => `${ident(n)} => $${i + 1}::${info.types[i]}`).join(', ');
      const out = await asRequester(authz, (c) =>
        c.query(info.void ? `select public.${ident(fn)}(${args})` : `select to_jsonb(public.${ident(fn)}(${args})) as r`, params),
        req.headers, info.quiet); // as PostgREST does: the function can read the headers, and one that says it changes nothing can't
      opts.onRpc?.(fn, claimsOf(authz?.replace(/^Bearer /, ''))?.sub, info.void ? null : out.rows[0].r);
      if (info.void) return send(res, 204, null);
      if (out.rows[0].r === null) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('null'); return; } // as PostgREST answers
      return send(res, 200, out.rows[0].r);
    }
    const table = path.replace(/^\//, '');
    if (!columns.has(table)) await readTables();
    if (!columns.has(table)) throw httpError(404, '42P01', `relation public.${table} does not exist`);
    const cols = columns.get(table)!;

    if (req.method === 'GET' || req.method === 'HEAD') {
      const params: unknown[] = [];
      const sel = (q.get('select') ?? '*').split(',').map((s) => s.trim());
      const selSql = sel.includes('*') ? '*' : sel.map(ident).join(', ');
      let sql = `select ${selSql} from public.${ident(table)}${where(table, q, params)}`;
      const countSql = `select count(*)::int n from public.${ident(table)}${where(table, q, [])}`;
      if (q.get('order')) sql += ' order by ' + q.get('order')!.split(',').map((o) => { const [c, d] = o.split('.'); return `${ident(c)} ${d === 'desc' ? 'desc' : 'asc'}`; }).join(', ');
      if (q.get('limit')) sql += ` limit ${Number(q.get('limit'))}`;
      if (q.get('offset')) sql += ` offset ${Number(q.get('offset'))}`;
      const { rows, count } = await asRequester(authz, async (c) => ({
        rows: (await c.query(`select to_jsonb(t) as r from (${sql}) t`, params)).rows.map((x: any) => x.r), // as PostgREST does: times to the microsecond
        count: /count=exact/.test(prefer) ? (await c.query(countSql, params)).rows[0].n : null,
      }));
      const headers: Record<string, string> = {};
      if (count != null) headers['Content-Range'] = `${rows.length ? `0-${rows.length - 1}` : '*'}/${count}`;
      if (String(req.headers.accept).includes('vnd.pgrst.object')) {
        if (rows.length !== 1) throw httpError(406, 'PGRST116', `JSON object requested, multiple (or no) rows returned (${rows.length})`);
        return send(res, 200, rows[0], headers);
      }
      return send(res, req.method === 'HEAD' ? 200 : 200, req.method === 'HEAD' ? null : rows, headers);
    }

    if (req.method === 'POST') {
      const rows: any[] = Array.isArray(body) ? body : [body];
      const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))];
      for (const k of keys) if (!cols.has(k)) throw httpError(400, 'PGRST204', `Could not find the '${k}' column of '${table}' in the schema cache`);
      const conflict = q.get('on_conflict')?.split(',') ?? pk.get(table)!;
      const list = keys.map(ident).join(', ');
      let sql = `insert into public.${ident(table)} (${list}) select ${list} from json_populate_recordset(null::public.${ident(table)}, $1::json)`;
      if (/resolution=merge-duplicates/.test(prefer)) {
        const upd = keys.filter((k) => !conflict.includes(k));
        sql += ` on conflict (${conflict.map(ident).join(', ')}) do ${upd.length ? `update set ${upd.map((k) => `${ident(k)} = excluded.${ident(k)}`).join(', ')}` : 'nothing'}`;
      } else if (/resolution=ignore-duplicates/.test(prefer)) sql += ' on conflict do nothing';
      return answer(req, res, 201, q, await asRequester(authz, (c) => c.query(sql + wanted(q, prefer), [JSON.stringify(rows)])));
    }

    if (req.method === 'DELETE') {
      const params: unknown[] = [];
      const w = where(table, q, params);
      if (!w) throw httpError(400, '21000', 'DELETE requires a WHERE clause');
      return answer(req, res, 204, q, await asRequester(authz, (c) => c.query(`delete from public.${ident(table)}${w}${wanted(q, prefer)}`, params)));
    }

    if (req.method === 'PATCH') {
      const params: unknown[] = [JSON.stringify(body)], w = where(table, q, params), keys = Object.keys(body);
      for (const k of keys) if (!cols.has(k)) throw httpError(400, 'PGRST204', `Could not find the '${k}' column of '${table}' in the schema cache`);
      const set = keys.map((k) => `${ident(k)} = (select ${ident(k)} from json_populate_record(null::public.${ident(table)}, $1::json))`).join(', ');
      return answer(req, res, 204, q, await asRequester(authz, (c) => c.query(`update public.${ident(table)} set ${set}${w}${wanted(q, prefer)}`, params)));
    }
    throw httpError(405, 'PGRST000', `method ${req.method}`);
  }

  async function storage(req: http.IncomingMessage, res: http.ServerResponse, path: string, raw: Buffer, body: any) {
    const authz = req.headers.authorization;
    let m: RegExpExecArray | null;
    if (req.method === 'POST' && (m = /^\/object\/list\/([a-z]+)$/.exec(path))) {
      const prefix = String(body.prefix ?? '').replace(/\/?$/, '/');
      const names = await asRequester(authz, (c) => c.query('select name from storage.objects where bucket_id = $1 and name like $2', [m![1], prefix + '%']));
      // a page at a time, as the real one: a folder has no id, a file has
      const next = new Map<string, boolean>(names.rows.map((r: any) => { const [name, ...deeper] = r.name.slice(prefix.length).split('/'); return [name, !deeper.length]; }));
      const from = Number(body.offset ?? 0), page = [...next].sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(from, from + Number(body.limit ?? 100));
      return send(res, 200, page.map(([name, file]) => ({ name, id: file ? `id-${name}` : null })));
    }
    if (req.method === 'POST' && (m = /^\/object\/sign\/([a-z]+)\/(.+)$/.exec(path))) {
      const found = await asRequester(authz, (c) => c.query('select 1 from storage.objects where bucket_id = $1 and name = $2', [m![1], decodeURIComponent(m![2])]));
      if (!found.rowCount) throw httpError(400, 'not_found', 'Object not found');
      return send(res, 200, { signedURL: `/object/sign/${m[1]}/${m[2]}?token=fake` });
    }
    if (req.method === 'GET' && (m = /^\/object\/sign\/([a-z]+)\/(.+)$/.exec(path))) { // a signed link: whoever holds it may read the file
      const file = photos.get(`${m[1]}/${decodeURIComponent(m[2])}`);
      if (!file) throw httpError(404, 'not_found', 'Object not found');
      res.writeHead(200, { 'Content-Type': 'image/jpeg' });
      return void res.end(file);
    }
    if (req.method === 'POST' && (m = /^\/object\/([a-z]+)\/(.+)$/.exec(path))) {
      const name = decodeURIComponent(m[2]), rules = (await pool.query('select file_size_limit, allowed_mime_types from storage.buckets where id = $1', [m[1]])).rows[0];
      if (rules?.file_size_limit && raw.length > Number(rules.file_size_limit)) throw httpError(413, 'Payload too large', 'The object exceeded the maximum allowed size');
      if (rules?.allowed_mime_types && !rules.allowed_mime_types.includes(req.headers['content-type'])) throw httpError(415, 'invalid_mime_type', 'mime type not supported');
      await asRequester(authz, async (c) => {
        const upsert = String(req.headers['x-upsert']) === 'true';
        await c.query(
          `insert into storage.objects (bucket_id, name, owner) values ($1, $2, auth.uid())` +
            (upsert ? '' : ''),
          [m![1], name],
        );
      }).catch((e) => {
        if (/unique|duplicate/.test(e.message)) { if (String(req.headers['x-upsert']) === 'true') return; throw httpError(409, 'Duplicate', 'The resource already exists'); }
        throw httpError(403, 'Unauthorized', `new row violates row-level security policy (${e.message})`);
      });
      photos.set(`${m[1]}/${name}`, raw);
      await pool.query('update storage.objects set metadata = $3 where bucket_id = $1 and name = $2', [m[1], name, { size: raw.length }]); // set once the file is in, as the real one does
      return send(res, 200, { Key: `${m[1]}/${name}` });
    }
    if (req.method === 'DELETE' && (m = /^\/object\/([a-z]+)$/.exec(path))) {
      const names: string[] = body.prefixes ?? [];
      const del = await asRequester(authz, async (c) => {
        await c.query(`select set_config('storage.allow_delete_query', 'true', true)`);
        return c.query('delete from storage.objects where bucket_id = $1 and name = any($2::text[]) returning name', [m![1], names]);
      });
      for (const r of del.rows) photos.delete(`${m[1]}/${r.name}`);
      return send(res, 200, del.rows.map((r: any) => ({ name: r.name })));
    }
    throw httpError(404, 'not_found', `storage ${req.method} ${path}`);
  }

  function send(res: http.ServerResponse, status: number, data: unknown, headers: Record<string, string> = {}) {
    res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
    res.end(data == null ? '' : JSON.stringify(data));
  }

  const server = http.createServer(async (req, res) => {
    if (opts.reachable && !opts.reachable(req)) { req.socket.destroy(); return; } // as with no reception
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const raw = Buffer.concat(chunks);
    let body: any = null;
    try {
      body = raw.length && !String(req.headers['content-type']).startsWith('image/') ? JSON.parse(raw.toString()) : null;
    } catch {}
    const u = new URL(req.url!, 'http://x');
    try {
      if (!req.headers.apikey && !(req.method === 'GET' && u.pathname.startsWith('/storage/v1/object/sign/'))) throw httpError(401, 'no_api_key', 'No API key found in request');
      if (u.pathname.startsWith('/auth/v1')) return send(res, 200, await auth(req, u.pathname.slice(8), u.searchParams, body));
      if (u.pathname.startsWith('/rest/v1')) return await rest(req, res, u.pathname.slice(8), u.searchParams, body);
      if (u.pathname.startsWith('/storage/v1')) return await storage(req, res, u.pathname.slice(11), raw, body);
      throw httpError(404, 'not_found', u.pathname);
    } catch (e: any) {
      const pgPermission = e.code === '42501' || /row-level security|permission denied/.test(e.message);
      const status = e.status ?? (pgPermission ? 403 : e.code === '23505' ? 409 : 400);
      send(res, status, { code: e.code ?? 'error', message: e.message, details: e.detail ?? null, hint: e.hint ?? null, error: e.code, error_description: e.message, msg: e.message });
    }
  });
  await new Promise<void>((r) => server.listen(opts.port ?? 0, opts.host ?? '127.0.0.1', () => r()));
  const port = (server.address() as any).port;

  return {
    url: `http://127.0.0.1:${port}`,
    anonKey,
    pool,
    /** a stored file's bytes, by its path in the photos bucket */
    file: (name, store = 'photos') => photos.get(`${store}/${name}`),
    setConfirmEmail: (on) => (confirmEmail = on),
    async close() {
      await new Promise((r) => server.close(r));
      await pool.end();
      const a = new Client({ ...conn, database: 'postgres' });
      await a.connect();
      await a.query(`drop database if exists ${dbName} with (force)`);
      await a.end();
    },
  };
}
