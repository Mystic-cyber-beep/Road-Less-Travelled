/**
 * Five years of heavy use (synthetic): 3,000 journeys, 1.2 million points, 60,000 explored road
 * pieces. The jobs that run while opening, recording, saving or drawing the widgets must not grow
 * with that history. Limits are for a computer, and generous: they catch work that scans everything.
 * They are for the work done, not the clock, so other programs on the computer don't count (`worked`).
 */
const g = globalThis as any;
jest.setTimeout(90_000);
g.fetch = jest.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }));
jest.mock('../cloud', () => ({ initCloud: async () => {}, getClient: () => null }));
jest.mock('@maplibre/maplibre-react-native', () => ({ OfflineManager: {} }), { virtual: true });
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: null } }), { virtual: true });
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { addEventListener: () => () => {}, fetch: async () => ({ isConnected: false }) } }), { virtual: true });
import { longestStep, worked } from '../../core/__tests__/helpers';
const T = require('../tracking') as typeof import('../tracking');
const dbm = require('../../data/db') as typeof import('../../data/db');
const { store } = require('../../state/store') as typeof import('../../state/store');
const JOURNEYS = 3000, FIXES = 400, PIECES = 60_000;
const took: Record<string, number> = {};
/** What the job running now has asked of the database: how much came back, the work of finding it, and every table it read from end to end. */
let asked = { rows: 0, ms: 0, scans: new Set<string>() };
const BIG = ['points', 'explored', 'journeys', 'journey_pieces'];
/** The big tables a question goes right through: with no index at all, or only by whose they are, which is everything here. */
const wholeOf = (sql: string, plan: { detail: string }[]) => plan.flatMap(({ detail }) => {
  if (/TEMP B-TREE FOR ORDER BY/.test(detail)) return ['sorting']; // everything is gathered before the first is known
  const x = /^SCAN (\w+)/.exec(detail) ?? /^SEARCH (\w+) .*\(user_id=\?\)$/.exec(detail);
  const table = x && (new RegExp(`(\\w+)\\s+(?:AS\\s+)?${x[1]}\\b`, 'i').exec(sql)?.[1] ?? '');
  return x ? BIG.filter((t) => t === x[1] || t === table) : [];
});
function countAll(raw: any) {
  const prepare = raw.prepare.bind(raw), plans = new Map<string, string[]>();
  raw.prepare = (sql: string) => {
    const st = prepare(sql);
    if (!plans.has(sql)) plans.set(sql, /^\s*(SELECT|UPDATE|DELETE|INSERT|WITH)/i.test(sql) ? wholeOf(sql, prepare(`EXPLAIN QUERY PLAN ${sql}`).all()) : []);
    for (const t of plans.get(sql)!) asked.scans.add(t);
    const does = (how: 'run' | 'get' | 'all') => (...x: any[]) => { const t = worked(), r = st[how](...x); asked.ms += worked() - t; asked.rows += how === 'all' ? r.length : how === 'get' ? 1 : 0; return r; };
    return { run: does('run'), get: does('get'), all: does('all') };
  };
}
/**
 * `limit`: ms of work, the best of a few tries, because the first also loads code and the computer has its bad moments.
 * Something that can't be done twice (`again` is null) is timed in the database only: loading its code isn't the history.
 * What it asks of the database is counted, and is the same however busy the computer is.
 */
async function time<R>(name: string, limit: number, most: { rows: number; scans?: string[] }, f: () => Promise<R>, again: null | (() => Promise<unknown>) = async () => {}): Promise<R> {
  let r!: R;
  for (let i = 0; i < 5 && (i === 0 || (again && took[name] > limit)); i++) {
    if (i) await again!();
    asked = { rows: 0, ms: 0, scans: new Set() };
    const t = worked();
    r = await f();
    took[name] = Math.min(took[name] ?? Infinity, Math.round((again ? worked() - t : asked.ms) * 10) / 10);
    expect({ name, tooMany: asked.rows > most.rows ? asked.rows : false, wholeTables: [...asked.scans].filter((x) => !most.scans?.includes(x)) }).toEqual({ name, tooMany: false, wholeTables: [] });
  }
  expect({ name, slow: took[name] > limit ? took[name] : false }).toEqual({ name, slow: false });
  return r;
}

beforeAll(async () => {
  await dbm.getDb();
  const raw = g.__sqliteDbs.get('roadlesstravelled.db');
  const start = Date.now() - 5 * 365 * 86_400_000;
  raw.exec('BEGIN');
  const j = raw.prepare("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, new_m, updated_at, route, places, moving_ms) VALUES (?, 'local', ?, ?, 'complete', 'driver', 12000, 300, 0, ?, '[\"Here\",\"There\"]', 1)");
  const p = raw.prepare('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES (?, 0, ?, ?, ?, 8, 14)');
  const e = raw.prepare("INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at, first_journey) VALUES ('local', ?, ?, 0, ?, ?, ?, ?, 90, ?, ?, ?)");
  const route = JSON.stringify(['a'.repeat(900)]);
  for (let i = 0; i < JOURNEYS; i++) {
    const at = start + i * 14 * 3600_000;
    j.run(`j${i}`, at, at + 1_600_000, route);
    for (let k = 0; k < FIXES; k++) p.run(`j${i}`, at + k * 4000, -35 + (i % 100) * 0.003 + k * 0.0004, 138.6 + k * 0.0004);
  }
  for (let i = 0; i < PIECES; i++) { const la = -35.5 + (i % 300) * 0.004, lo = 138.2 + Math.floor(i / 300) * 0.005; e.run(`w${i}`, i, lo, la, lo + 0.001, la, start + i, start + i, `j${i % JOURNEYS}`); }
  raw.exec('COMMIT');
  await dbm.kvSet('onboarded', true);
  countAll(raw);
});
afterAll(async () => { console.log('large history, ms of work:', JSON.stringify(took)); await new Promise((r) => setTimeout(r, 12_500)); });

test('opening, recording, saving and the widgets stay quick', async () => {
  await time('open the app', 200, { rows: 100, scans: ['explored'] }, () => require('../bootstrap').bootstrap(), null);
  await time('home map', 250, { rows: 4000, scans: ['explored', 'journeys'] }, () => require('../homeMap').loadHomeMap(null));
  await require('../widgets').widgetProps(null); // the first call also loads code, which isn't what's being timed
  await time('widget text', 100, { rows: 200, scans: ['explored', 'journeys', 'sorting'] }, () => require('../widgets').widgetProps(null));
  await time('the last place', 60, { rows: 1, scans: ['journeys'] }, () => dbm.latestPoint('local'));
  await time('start a walk', 400, { rows: 20 }, () => T.startJourney('passenger', 'walk'), () => T.discardJourney());
  const t0 = Date.now();
  const batch = (n: number, from: number) => Array.from({ length: n }, (_, i) => ({ timestamp: t0 + (from + i) * 1000, coords: { latitude: -35 + (from + i) * 0.00001, longitude: 138.6, accuracy: 6, speed: 1.3, heading: null } }));
  let sent = 0;
  const walkOn = (n: number) => { const locations = batch(n, sent); sent += n; return g.__tasks.get('rlt-location-recording')({ data: { locations }, error: null }); };
  await time('one batch of fixes', 150, { rows: 20 }, () => walkOn(20));
  await walkOn(9000);
  await time('live distance of a 2½ h walk', 300, { rows: 9200 }, () => T.refreshLive());
  await time('Finish', 1500, { rows: 100 }, () => T.finishJourney(), async () => { await T.startJourney('passenger', 'walk'); await walkOn(500); });
  expect(store.get().recording).toBeNull();
});
test('the journal, totals and passport', async () => {
  const db = await dbm.getDb();
  const rows = await time('journal rows', 600, { rows: 3100, scans: ['journeys'] }, () => db.getAllAsync<any>('SELECT id, started_at, ended_at, status, role, distance_m, new_m, repeat_m, title, error, route, places, purpose, note, activity, steps, photos, moving_ms, est_ms FROM journeys WHERE user_id = ? ORDER BY started_at DESC', 'local'));
  await time('time totals', 100, { rows: 0 }, async () => require('../../core/driveTime').sumDriveTime(rows));
  await time('life totals', 300, { rows: 0 }, async () => require('../../core/lifeMapped').lifeSummary(rows, { start: 0, end: Date.now(), period: 'all' }));
  await time('passport', 1500, { rows: 70_000, scans: ['explored', 'journeys'] }, () => require('../stats').snapshot());
  await time('one journey’s new roads', 60, { rows: 30 }, () => db.getAllAsync("SELECT * FROM explored WHERE user_id = 'local' AND first_journey = 'j5'"));
});
test('the map’s roads never hold the app up for long, and are made once', async () => {
  const { exploredLayer } = require('../roadLayer') as typeof import('../roadLayer');
  let a = '', part = 1;
  for (const color of ['#445566', '#334455', '#112233']) { // the best of three: made afresh for each colour
    const { longest, total, steps, result } = await longestStep(() => exploredLayer({ kind: 'me' }, { id: 'local', color }, [], 1));
    Object.assign(took, { 'longest pause for the roads': Math.round(longest), 'all of the roads': Math.round(total), 'in pieces': steps });
    a = result; part = Math.min(part, longest / total);
  }
  // a part of the whole job, so a slow or busy computer makes no difference; in one go it would be all of it
  expect(part).toBeLessThan(0.2);
  expect(await time('the roads again', 100, { rows: 5, scans: ['explored'] }, () => exploredLayer({ kind: 'me' }, { id: 'local', color: '#112233' }, [], 2))).toBe(a);
});
