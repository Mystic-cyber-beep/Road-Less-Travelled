/** Their roads from far up, gathered into pools of light: right, kept, and never in the way with years of roads. Made-up roads. */
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { IS_TOWN, NOT_TOWN, POOLS, POOLS_TO, TOWNS, TOWNS_TO, gathering, together } from '../../core/farLights';
import { encodePolyline } from '../../core/geo';
import { getDb } from '../../data/db';
import { store } from '../../state/store';
import { NO_ROADS, exploredLayer, farLights, walksLayer } from '../roadLayer';
import { longest, notOurs } from './ownTime';

jest.setTimeout(120_000);
const spots = (s: string) => (JSON.parse(s).features as any[]).map((f) => ({ m: f.properties.m as number, town: !!f.properties.town, at: f.geometry.coordinates as [number, number] }));
const row = (lon1: number, lat1: number, lon2: number, lat2: number) => ({ lon1, lat1, lon2, lat2 });

test('every metre is in one pool, and each pool is where the road is', () => {
  const g = gathering(); for (let i = 0; i < 1000; i++) g.add(row(20 + i * 0.001, -30, 20 + (i + 1) * 0.001, -30));
  const all = spots(g.done()), pools = all.filter((p) => !p.town), long = 111_320 * Math.cos((30 * Math.PI) / 180);
  expect(pools.reduce((s, p) => s + p.m, 0) / long).toBeCloseTo(1, 2);
  for (const p of all) { expect(p.at[1]).toBeCloseTo(-30, 3); expect(p.at[0]).toBeGreaterThanOrEqual(20); expect(p.at[0]).toBeLessThanOrEqual(21); }
  expect(pools.length).toBeGreaterThan(20); expect(pools.length).toBeLessThan(30);
});
test('a town somebody drove round once can be found from the height of the world; the towns next to a bigger one don’t crowd it', () => {
  const g = gathering();
  for (let i = 0; i < 500; i++) g.add(row(20 + (i % 20) * 0.002, -30, 20.002 + (i % 20) * 0.002, -30));
  g.add(row(21, -30.2, 21.01, -30.2)); // next door
  g.add(row(60, 10, 60.01, 10)); // a day on the other side of the world
  const t = spots(g.done()).filter((p) => p.town).map((p) => p.at[0]); expect(t).toHaveLength(2); expect(t[0]).toBeCloseTo(20.02, 1); expect(t[1]).toBeCloseTo(60, 1);
});
test('a road over the date line puts no light in the middle of the world, and nothing at all gives nothing', () => {
  const g = gathering(); g.add(row(179.99, 0, -179.99, 0)); g.add(row(5, 5, 5, 5)); expect(g.done()).toBe(NO_ROADS);
  const a = gathering(); a.add(row(1, 1, 1.01, 1)); const b = gathering(); b.add(row(2, 2, 2.01, 2));
  expect(spots(together(a.done(), b.done()))).toHaveLength(4); expect(together(a.done(), NO_ROADS)).toBe(a.done()); expect(together(NO_ROADS, b.done())).toBe(b.done());
});
test('a real map takes it, and it is gone before the streets can be told apart', () => {
  const s = { version: 8, sources: { p: { type: 'geojson', data: JSON.parse(NO_ROADS) } }, layers: [{ id: 'a', type: 'heatmap', source: 'p', maxzoom: POOLS_TO, filter: NOT_TOWN, paint: POOLS }, { id: 'b', type: 'circle', source: 'p', maxzoom: TOWNS_TO, filter: IS_TOWN, paint: TOWNS }] };
  expect(validateStyleMin(s as any)).toEqual([]);
  for (const [o, to] of [[POOLS['heatmap-opacity'], POOLS_TO], [TOWNS['circle-opacity'], TOWNS_TO]] as const) { expect(o.at(-1)).toBe(0); expect(o.at(-2)).toBeLessThanOrEqual(to); }
});
test('years of roads and walks: made with the roads, never holding the app up, and not again until the roads change', async () => {
  const db = await getDb(), me = store.get().me;
  for (const m of ['getAllAsync', 'getFirstAsync'] as const) { const was = (db as any)[m].bind(db); (db as any)[m] = async (...a: unknown[]) => { const r = await was(...a); notOurs(); return r; }; }
  await db.execAsync('BEGIN');
  for (let w = 0; w < 1200; w++) { // 120,000 pieces over half a country
    const x = 20 + (w % 40) * 0.25, y = -30 + Math.floor(w / 40) * 0.25;
    await db.runAsync(`INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at) VALUES ${Array(100).fill('(?,?,?,?,?,?,?,?,45,1,1)').join(',')}`, ...Array.from({ length: 100 }, (_, i) => [me.id, `${w}:${i}`, w, i, x + i * 0.003, y, x + (i + 1) * 0.003, y]).flat());
  }
  await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, activity, distance_m, new_m, route, updated_at) VALUES ('w', ?, 1, 2, 'complete', 'driver', 'walk', 3000, 1, ?, 1)", me.id, JSON.stringify([encodePolyline(Array.from({ length: 50 }, (_, i) => [5 + i * 0.001, 50]))]));
  await db.execAsync('COMMIT');
  let roads = '', walks = ''; const t = await longest(async () => { roads = await exploredLayer({ kind: 'me' }, me, [], 1); walks = await walksLayer(me.id); });
  const far = farLights(roads, walks), again = await longest(async () => { farLights(await exploredLayer({ kind: 'me' }, me, [], 2), await walksLayer(me.id)); });
  if (process.env.LONG_NOTE) console.log('roads and lights', t, 'asked again', again, 'kb', Math.round(far.length / 1024), 'of', Math.round(roads.length / 1024));
  expect(far.length).toBeLessThan(roads.length / 2); expect(spots(far).some((p) => p.town && Math.abs(p.at[0] - 5) < 0.1)).toBe(true); // the walk's town too
  expect(again.most).toBeLessThan(50); expect(farLights(roads, walks)).toBe(farLights(roads, walks));
  expect(farLights('last time’s sketch of them', NO_ROADS)).toBe(NO_ROADS);
  const g = gathering(), rows = Array.from({ length: 1000 }, (_, i) => row(20 + i * 0.003, -30, 20.003 + i * 0.003, -30));
  expect((await longest(async () => { for (const r of rows) g.add(r); g.done(); })).most).toBeLessThan(10); // what it adds to a page of roads
});
