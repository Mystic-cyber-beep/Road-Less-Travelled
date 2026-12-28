/**
 * Five years of heavy use (synthetic): 3,000 journeys, 1.2 million points, 60,000 explored road
 * pieces. The jobs that run while opening, recording, saving or drawing the widgets must not grow
 * with that history. Limits are for a computer, and generous: they catch work that scans everything.
 */
const g = globalThis as any;
jest.setTimeout(90_000);
g.fetch = jest.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }));
jest.mock('../cloud', () => ({ initCloud: async () => {}, getClient: () => null }));
jest.mock('@maplibre/maplibre-react-native', () => ({ OfflineManager: {} }), { virtual: true });
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: null } }), { virtual: true });
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { addEventListener: () => () => {}, fetch: async () => ({ isConnected: false }) } }), { virtual: true });
const T = require('../tracking') as typeof import('../tracking');
const dbm = require('../../data/db') as typeof import('../../data/db');
const { store } = require('../../state/store') as typeof import('../../state/store');
const JOURNEYS = 3000, FIXES = 400, PIECES = 60_000;
const took: Record<string, number> = {};
async function time<R>(name: string, limit: number, f: () => Promise<R>, once = false): Promise<R> {
  let r!: R;
  // other tests share this computer, so a slow reading of something repeatable is taken again (best of three)
  for (let i = 0; i < (once ? 1 : 3) && (i === 0 || took[name] > limit); i++) {
    const t = performance.now();
    r = await f();
    took[name] = Math.min(took[name] ?? Infinity, Math.round((performance.now() - t) * 10) / 10);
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
});
afterAll(async () => { console.log('large history, ms:', JSON.stringify(took)); await new Promise((r) => setTimeout(r, 12_500)); });

test('opening, recording, saving and the widgets stay quick', async () => {
  await time('open the app', 700, /* can only be timed once, with other tests competing for the computer; alone it takes ~100 */ () => require('../bootstrap').bootstrap(), true);
  await time('home map', 250, () => require('../homeMap').loadHomeMap(null));
  await require('../widgets').widgetProps(null); // the first call also loads code, which isn't what's being timed
  await time('widget text', 100, () => require('../widgets').widgetProps(null));
  await time('start a walk', 400, () => T.startJourney('passenger', 'walk'), true);
  const t0 = Date.now();
  const batch = (n: number, from: number) => Array.from({ length: n }, (_, i) => ({ timestamp: t0 + (from + i) * 1000, coords: { latitude: -35 + (from + i) * 0.00001, longitude: 138.6, accuracy: 6, speed: 1.3, heading: null } }));
  await time('one batch of fixes', 150, () => g.__tasks.get('rlt-location-recording')({ data: { locations: batch(20, 0) }, error: null }), true);
  await g.__tasks.get('rlt-location-recording')({ data: { locations: batch(9000, 20) }, error: null });
  await time('live distance of a 2½ h walk', 300, () => T.refreshLive());
  await time('Finish', 1500, () => T.finishJourney(), true);
  expect(store.get().recording).toBeNull();
});
test('the journal, totals and passport', async () => {
  const db = await dbm.getDb();
  const rows = await time('journal rows', 600, () => db.getAllAsync<any>('SELECT id, started_at, ended_at, status, role, distance_m, new_m, repeat_m, title, error, route, places, purpose, note, activity, steps, photos, moving_ms, est_ms FROM journeys WHERE user_id = ? ORDER BY started_at DESC', 'local'));
  await time('time totals', 100, async () => require('../../core/driveTime').sumDriveTime(rows));
  await time('life totals', 300, async () => require('../../core/lifeMapped').lifeSummary(rows, { start: 0, end: Date.now(), period: 'all' }));
  await time('passport', 1500, () => require('../stats').snapshot());
  await time('one journey’s new roads', 60, () => db.getAllAsync("SELECT * FROM explored WHERE user_id = 'local' AND first_journey = 'j5'"));
});
test('the map’s roads never hold the app up for long, and are made once', async () => {
  const { exploredLayer } = require('../roadLayer') as typeof import('../roadLayer');
  let last = performance.now(), worst = 0;
  const beat = setInterval(() => { const n = performance.now(); worst = Math.max(worst, n - last); last = n; }, 1);
  const a = await exploredLayer({ kind: 'me' }, { id: 'local', color: '#112233' }, [], 1);
  clearInterval(beat);
  took['longest pause for the roads'] = Math.round(worst);
  expect(worst).toBeLessThan(150); // all in one go it is several times this on a phone-speed engine
  expect(await time('the roads again', 100, () => exploredLayer({ kind: 'me' }, { id: 'local', color: '#112233' }, [], 2))).toBe(a);
});
