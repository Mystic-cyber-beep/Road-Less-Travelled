/** expo-sqlite's async API implemented on Node's built-in SQLite, for tests. */
import { DatabaseSync } from 'node:sqlite';

const g = globalThis as any;
g.__sqliteDbs ??= new Map<string, DatabaseSync>();

type Params = any[];
function norm(params: any[]): Params | Record<string, any> {
  if (params.length === 1 && Array.isArray(params[0])) return params[0];
  if (params.length === 1 && params[0] && typeof params[0] === 'object') return params[0];
  return params;
}
function bind(stmt: any, params: any[]) {
  const p = norm(params);
  // positional parameters are spread as arguments; named parameters are passed as one object
  return Array.isArray(p) ? p.map((v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v)) : [p];
}

class Db {
  constructor(private db: DatabaseSync) {}
  async execAsync(sql: string) { this.db.exec(sql); }
  async runAsync(sql: string, ...params: any[]) {
    const st = this.db.prepare(sql);
    const r = st.run(...(bind(st, params) as [any]));
    return { lastInsertRowId: Number(r.lastInsertRowid), changes: Number(r.changes) };
  }
  async getFirstAsync<T>(sql: string, ...params: any[]): Promise<T | null> {
    const st = this.db.prepare(sql);
    return ((st.get(...(bind(st, params) as [any])) as T) ?? null);
  }
  async getAllAsync<T>(sql: string, ...params: any[]): Promise<T[]> {
    const st = this.db.prepare(sql);
    return st.all(...(bind(st, params) as [any])) as T[];
  }
  async withTransactionAsync(fn: () => Promise<void>) {
    this.db.exec('BEGIN');
    try { await fn(); this.db.exec('COMMIT'); } catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
}

export async function openDatabaseAsync(name: string) {
  let d = g.__sqliteDbs.get(name);
  if (!d) { d = new DatabaseSync(':memory:'); g.__sqliteDbs.set(name, d); }
  return new Db(d);
}
export type SQLiteDatabase = Db;
/** test helper: forget all databases (fresh install) */
export function __resetAll() { g.__sqliteDbs.clear(); }
