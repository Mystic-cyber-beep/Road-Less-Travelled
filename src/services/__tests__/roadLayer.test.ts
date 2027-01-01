/** The map's road data: the same lines as before, made in slices, once, and only again when the roads change. */
const g = globalThis as any;
g.fetch = jest.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }));
jest.mock('@maplibre/maplibre-react-native', () => ({ OfflineManager: {} }), { virtual: true });
import { mergeToLines } from '../../core/explore';
const dbm = require('../../data/db') as typeof import('../../data/db');
const { exploredLayer, lightLayer, walksLayer, NO_ROADS } = require('../roadLayer') as typeof import('../roadLayer');
const { rowToPiece } = require('../stats') as typeof import('../stats');
const { encodePolyline } = require('../../core/geo') as typeof import('../../core/geo');
const me = { id: 'local', color: '#112233' }, sam = { userId: 'sam', name: 'Sam', color: '#445566', sharing: true } as any;
const ME = { kind: 'me' } as const;
const raw = () => g.__sqliteDbs.get('roadlesstravelled.db');
const road = (user: string, way: number, seq: number, flip = false) => {
  const a = [138 + way * 0.001 + seq * 0.0001, -35], b = [138 + way * 0.001 + (seq + 1) * 0.0001, -35], [p, q] = flip ? [b, a] : [a, b];
  raw().prepare("INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 9, 1, 1)").run(user, `${way}:${seq}`, way, seq, p[0], p[1], q[0], q[1]);
};
const round = (l: number[][]) => l.map((p) => p.map((x) => Math.round(x * 1e6) / 1e6));
const lines = (text: string) => JSON.parse(text).features.map((f: any) => f.geometry.coordinates).sort((a: any, b: any) => a[0][0] - b[0][0]);

beforeAll(async () => {
  await dbm.getDb();
  raw().exec('BEGIN');
  // 300 roads of 9 pieces (so pages cut through roads), some with a gap, some pieces stored backwards
  for (let w = 0; w < 300; w++) for (let s = 0; s < 9; s++) if (!(w % 7 === 0 && s === 4)) road('local', w, s, w % 5 === 0 && s % 2 === 1);
  for (let s = 0; s < 3; s++) road('sam', 5, s);
  raw().exec('COMMIT');
});

test('the same lines as joining everything at once, across every page', async () => {
  const want = mergeToLines((await (await dbm.getDb()).getAllAsync<import('../stats').ExploredRow>("SELECT * FROM explored WHERE user_id = 'local'")).map(rowToPiece)).map(round).sort((a, b) => a[0][0] - b[0][0]);
  expect(want.length).toBeGreaterThan(300);
  const text = await exploredLayer(ME, me, [], 1);
  expect(lines(text)).toEqual(want);
  expect(JSON.parse(text).features[0].properties).toEqual({ color: '#112233', slot: 0, user: 'local', hot: 2 }); // all from the newest day
});
test('made once: other changes and other copies of the map reuse it; a new road redraws it', async () => {
  const a = await exploredLayer(ME, me, [], 1);
  expect(await exploredLayer(ME, me, [], 2)).toBe(a);
  road('local', 900, 0);
  const [b, c] = await Promise.all([exploredLayer(ME, me, [], 3), exploredLayer(ME, me, [], 3)]);
  expect(b).toBe(c);
  expect(lines(b)).toHaveLength(lines(a).length + 1);
  raw().prepare("DELETE FROM explored WHERE way_id = 900").run();
  expect(await exploredLayer(ME, me, [], 4)).toBe(a);
  expect(await exploredLayer(ME, { ...me, color: '#ff0000' }, [], 4)).toContain('#ff0000');
});
test('family: a stripe each, and nobody who isn’t sharing; hidden roads are empty', async () => {
  const f = JSON.parse(await exploredLayer({ kind: 'family' }, me, [sam], 1)).features;
  expect(new Set(f.map((x: any) => `${x.properties.user}${x.properties.slot}`))).toEqual(new Set(['local-0.5', 'sam0.5']));
  expect(await exploredLayer({ kind: 'family' }, me, [{ ...sam, sharing: false }], 1)).not.toContain('sam');
  expect(await exploredLayer({ kind: 'none' }, me, [sam], 1)).toBe(NO_ROADS);
});
test('by purpose: only the chosen ones, and it follows a changed purpose', async () => {
  const all = { kind: 'purpose', show: ['other', 'none', 'work', 'scenic', 'unset'] } as any;
  expect(await exploredLayer({ kind: 'purpose', show: [] } as any, me, [], 1)).toBe(NO_ROADS);
  await expect(exploredLayer(all, me, [], 2)).resolves.toContain('FeatureCollection');
});
test('walks: finished ones, drives never', async () => {
  const route = JSON.stringify([encodePolyline([[138, -35], [138.01, -35.01]])]);
  const add = (id: string, activity: string) => raw().prepare("INSERT INTO journeys (id, user_id, started_at, status, role, updated_at, route, activity) VALUES (?, 'local', 1, 'complete', 'passenger', 0, ?, ?)").run(id, route, activity);
  add('d', 'drive');
  expect(await walksLayer('local')).toBe(NO_ROADS);
  for (let i = 0; i < 60; i++) add(`w${i}`, 'walk');
  expect(JSON.parse(await walksLayer('local')).features).toHaveLength(1); // the same way sixty times is one way to draw
});
test('roads that change while they are being made: the old ones stop there, and everybody gets the new ones', async () => {
  const db: any = await dbm.getDb(), was = db.getAllAsync, view = { ...me, color: '#0B0B0B' };
  let pages = 0, made = 0, halfway!: () => void; const first = new Promise<void>((r) => { halfway = r; });
  // counted: how many pages of roads are read. The first making is held at its first page until the roads have changed
  let go!: () => void; const changed = new Promise<void>((r) => { go = r; });
  db.getAllAsync = async (sql: string, ...a: any[]) => {
    const r = await was.call(db, sql, ...a);
    if (/^SELECT user_id, way_id/.test(sql)) { pages++; if (++made === 1) { halfway(); await changed; } }
    return r;
  };
  try {
    const old = exploredLayer(ME, view, [], 60); await first;
    road('local', 902, 0);
    const now = exploredLayer(ME, view, [], 61);
    while (made < 2) await new Promise((r) => setTimeout(r, 1));
    go();
    const [a, b] = await Promise.all([old, now]);
    expect(a === b).toBe(true); expect(JSON.stringify(lines(b)).includes('138.902')).toBe(true);
    expect(pages).toBe(1 + 3); // one page of the old, all three of the new; it was all six
    expect((await exploredLayer(ME, view, [], 62)) === b).toBe(true); expect(pages).toBe(4); // and kept
    // somebody else's way of looking at them stops nothing: both are wanted
    made = 1; road('local', 903, 0); pages = 0;
    const [mine, theirs] = await Promise.all([exploredLayer(ME, view, [], 63), exploredLayer({ kind: 'family' }, view, [sam], 63)]);
    expect(theirs).toContain('sam'); expect(mine).not.toContain('sam'); expect(pages).toBe(3 + 3 + 1);
  } finally { db.getAllAsync = was; raw().prepare('DELETE FROM explored WHERE way_id IN (902, 903)').run(); }
});
test('last time’s roads are there at once, never somebody else’s and never after a trip was deleted', async () => {
  await exploredLayer(ME, { ...me, color: '#0A0A0A' }, [], 50);
  const d = await lightLayer(ME, me);
  expect(JSON.parse(d!).features[0]).toMatchObject({ properties: { color: '#112233', user: 'local', hot: 2 }, geometry: { type: 'MultiLineString' } });
  expect(d).not.toContain('sam');
  expect(await lightLayer(ME, { id: 'sam', color: '#1' })).toBeNull();
  expect(await lightLayer({ kind: 'family' }, me)).toBeNull();
  road('local', 901, 0);
  expect(await lightLayer(ME, me)).toBe(d); // a new road since: the old ones are still true
  raw().prepare('DELETE FROM explored WHERE way_id IN (901, 1)').run();
  expect(await lightLayer(ME, me)).toBeNull();
});
