/** Backup and restore, the awkward cases: trips not matched to roads yet, driving time, a restore after deleting, and part-damaged files. */
import { m as metres } from '../../core/__tests__/helpers';
const g = globalThis as any;
g.fetch = jest.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }));
jest.setTimeout(60_000);

function load(user = 'u-1') {
  jest.resetModules();
  const m = {
    exp: require('../dataExport') as typeof import('../dataExport'),
    imp: require('../dataImport') as typeof import('../dataImport'),
    store: (require('../../state/store') as typeof import('../../state/store')).store,
    db: require('../../data/db') as typeof import('../../data/db'),
  };
  m.store.set({ me: { ...m.store.get().me, id: user } });
  return m;
}
let m: ReturnType<typeof load>;
const fresh = () => { require('expo-sqlite').__resetAll(); m = load(); };
const run = async (sql: string, ...a: any[]) => (await m.db.getDb()).runAsync(sql, ...a);
const one = async (sql: string, ...a: any[]) => (await m.db.getDb()).getFirstAsync<any>(sql, ...a);
const T = 1766300000000;
const trip = (id: string, status: string, more: Record<string, any> = {}) => {
  const j: Record<string, any> = { id, user_id: 'u-1', started_at: T, ended_at: T + 600_000, status, updated_at: T, title: id, ...more };
  return run(`INSERT INTO journeys (${Object.keys(j).join(', ')}) VALUES (${Object.keys(j).map(() => '?').join(', ')})`, ...Object.values(j));
};
const points = async (id: string, n = 100) => {
  for (let i = 0; i < n; i++) { const [lon, lat] = metres(i * 40, 0); await run('INSERT INTO points VALUES (?, 0, ?, ?, ?, 6, 14, 90)', id, T + i * 3000, lat, lon); }
};
const file = async () => JSON.stringify((await m.exp.exportData()).data);
const restore = async (f: string) => m.imp.importBackup(m.imp.parseBackup(f));
beforeEach(fresh);

test.each([['pending', T + 600_000], ['processing', T + 600_000], ['recording', null]])('a trip still "%s" when backed up comes back with its own points, to be finished on the new phone', async (status, ended) => {
  await trip('new', status, { ended_at: ended });
  await points('new');
  await trip('old', 'complete', { distance_m: 5000 });
  await points('old', 5);
  const f = await file();
  fresh();
  expect(await restore(f)).toMatchObject({ journeys: 2 });
  const j = await one("SELECT * FROM journeys WHERE id = 'new'");
  expect(j.status).toBe('pending'); // measured and coloured like any trip saved without reception
  expect(j.ended_at).toBe(ended ?? T + 99 * 3000);
  expect((await one("SELECT COUNT(*) AS n, MIN(t) AS a, MAX(t) AS b FROM points WHERE journey_id = 'new'"))).toEqual({ n: 100, a: T, b: T + 99 * 3000 });
  expect((await one("SELECT status FROM journeys WHERE id = 'old'")).status).toBe('complete');
  // twice, and onto the phone that has it: no second trip, no second copy of its points
  expect(await restore(f)).toMatchObject({ journeys: 0 });
  expect((await one('SELECT COUNT(*) AS n FROM points')).n).toBe(100);
});

test('driving, parked and estimated time come back as measured', async () => {
  await trip('a', 'complete', { moving_ms: 400_000, stopped_ms: 200_000, est_ms: 0, est_m: 0 });
  const f = await file();
  fresh();
  await restore(f);
  expect(await one('SELECT moving_ms, stopped_ms, est_ms, est_m FROM journeys')).toEqual({ moving_ms: 400_000, stopped_ms: 200_000, est_ms: 0, est_m: 0 });
});

test('everything deleted by mistake, then restored: the waiting deletions no longer apply', async () => {
  await trip('a', 'complete');
  await run("INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at, first_journey) VALUES ('u-1', 'p1', 1, 0, 138.6, -34.9, 138.601, -34.9, 50, ?, ?, 'a')", T, T);
  const f = await file();
  await m.exp.deleteAllJourneys();
  await run("INSERT INTO pending_deletes VALUES ('journey', 'someone-else', '|u-2|')"); await run("UPDATE pending_deletes SET owners = '|u-1|u-2|' WHERE id = 'p1'"); // the same road waits for another account too
  expect((await one("SELECT COUNT(*) AS n FROM pending_deletes WHERE kind <> 'held'")).n).toBe(3); // 'held': said with a deletion, none of its own
  await restore(f);
  expect(await (await m.db.getDb()).getAllAsync('SELECT id, owners FROM pending_deletes ORDER BY id')).toEqual([{ id: 'p1', owners: '|u-2|' }, { id: 'someone-else', owners: '|u-2|' }]);
});

test('a file with some damaged rows restores the good ones and invents nothing', async () => {
  const f = JSON.stringify({ app: 'Road Less Travelled', format: 2,
    journeys: [null, 7, { id: 'bad', started_at: 'yesterday' }, { id: 'ok', started_at: T, ended_at: T + 1, title: 'Good' }],
    exploredRoadPieces: [null, { piece_id: 'nowhere', len: 10 }, { piece_id: 'p', way_id: 1, seq: 0, lon1: 138.6, lat1: -34.9, lon2: 138.7, lat2: -34.9, len: 5 }],
    journeyPieces: [null, {}, { journey_id: 'ok', piece_id: 'p' }], unfinishedTrips: [null, { journey_id: 'ok', points: [null, 'x', [0, T, 'n', 138.6]] }] });
  expect(await restore(f)).toMatchObject({ journeys: 1, roadPieces: 1 });
  expect(await one('SELECT (SELECT GROUP_CONCAT(id) FROM journeys) AS j, (SELECT GROUP_CONCAT(piece_id) FROM explored) AS p, (SELECT COUNT(*) FROM journey_pieces) AS l, (SELECT COUNT(*) FROM points) AS n, (SELECT status FROM journeys) AS s')).toEqual({ j: 'ok', p: 'p', l: 1, n: 0, s: 'complete' });
});

test('the phone runs out of space part-way through a restore: nothing is half-restored, and what was here is untouched', async () => {
  await trip('a', 'complete'); await trip('b', 'complete');
  const f = await file();
  fresh();
  await trip('mine', 'complete');
  const db = (await m.db.getDb()) as any, r = db.runAsync.bind(db);
  let n = 0;
  db.runAsync = async (sql: string, ...a: any[]) => { if (/INTO journeys/.test(sql) && ++n === 2) throw new Error('database or disk is full'); return r(sql, ...a); };
  await expect(restore(f)).rejects.toThrow('full');
  db.runAsync = r;
  expect(await (await m.db.getDb()).getAllAsync('SELECT id FROM journeys')).toEqual([{ id: 'mine' }]);
  expect(await restore(f)).toMatchObject({ journeys: 2 });
});
