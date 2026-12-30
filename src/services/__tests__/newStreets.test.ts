/** "New street" with the app's own road cache and database, and a pretend road server. The suburb is made up. */
import { m } from '../../core/__tests__/helpers';
import { RoadNetwork } from '../../core/roads';
import { getDb } from '../../data/db';
import { newStreetsNear } from '../newStreets';
import { ensureTiles, loadNetwork, resetRoadMemory, tilesAround } from '../roadData';

jest.setTimeout(60_000);
let here: [number, number] | null = null;
jest.mock('../exploreActions', () => ({ getHere: async () => here, noLocationReason: async () => 'Location isn’t allowed for this app.' }));
const g = globalThis as any, S = 150, N = 12;
let online = true, asked: string[] = [], tags: (name: string) => any = () => ({});
const roads = () => {
  const out: any[] = []; let id = 1;
  for (let k = -N; k <= N; k++) for (const [name, at] of [[`East ${k}`, (i: number) => [i, k]], [`North ${k}`, (i: number) => [k, i]]] as const) {
    const ix = Array.from({ length: 2 * N + 1 }, (_, i) => at(i - N));
    out.push({ type: 'way', id: id++, nodes: ix.map(([i, j]) => (i + 50) * 1000 + j + 50), tags: { highway: 'residential', name, ...tags(name) }, geometry: ix.map(([i, j]) => { const p = m(i * S, j * S); return { lon: p[0], lat: p[1] }; }) });
  }
  return out;
};
g.fetch = jest.fn(async (url: string, init: any) => {
  asked.push(`${url} ${decodeURIComponent(String(init?.body ?? ''))}`);
  if (!online) throw new Error('offline');
  return { ok: true, status: 200, json: async () => ({ elements: roads() }) };
});
beforeEach(async () => {
  here = m(20, 30); online = true; asked = []; tags = () => ({});
  const db = await getDb();
  for (const t of ['explored', 'journeys', 'road_tiles']) await db.runAsync(`DELETE FROM ${t}`);
  resetRoadMemory();
});
const mine = async (net: RoadNetwork, names: string[], who = 'local') => {
  const db = await getDb();
  for (const p of net.pieces) if (names.includes(p.name!)) await db.runAsync('INSERT OR IGNORE INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)', who, p.id, p.wayId, p.seq, p.a[0], p.a[1], p.b[0], p.b[1], p.len);
};
const ok = async (mode: 'walk' | 'drive' = 'walk') => { const a = await newStreetsNear(mode); if (!a?.ok) throw new Error(JSON.stringify(a)); return a; };

test('a brand new person: the nearest street, a loop, and a fresh start', async () => {
  const a = await ok();
  expect(a.streets[0].name).toBe('North 0'); expect(a.loops.length).toBeGreaterThan(0);
  expect(a.around).toMatchObject({ doneM: 0, name: null }); expect(a.partial).toBe(false);
});
test('only whole squares of the road map are asked for, never the point', async () => {
  await ok();
  expect(asked.length).toBeGreaterThan(0);
  for (const q of asked) {
    expect(q).toMatch(/^https:\/\/overpass/);
    const box = /\((-?[\d.]+),(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)\)/.exec(q)!.slice(1).map(Number);
    for (const v of box) expect(Math.abs(v * 20 - Math.round(v * 20))).toBeLessThan(1e-6);
  }
  asked = []; await ok(); expect(asked).toEqual([]); // and only once
});
test('their own roads are left out; somebody else’s make no difference', async () => {
  const net = (await ok()).net;
  await mine(net, ['North 0'], 'someone'); expect((await ok()).streets[0].name).toBe('North 0');
  await mine(net, ['North 0', 'East 0']);
  const a = await ok();
  expect(a.streets.map((s) => s.name)).not.toContain('North 0'); expect(a.around!.doneM).toBeGreaterThan(0);
  expect(a.loops[0].fresh.map((s) => s.name)).not.toContain('North 0');
});
test('with no reception and no roads saved it says so; with them saved it works', async () => {
  online = false; expect(await newStreetsNear('walk')).toMatchObject({ ok: false, why: 'offline' });
  online = true; await ok(); online = false; resetRoadMemory(); expect((await ok()).loops.length).toBeGreaterThan(0);
}, 60_000);
test('roads saved by an older version are fetched again first, and kept but not suggested if that fails', async () => {
  const keys = tilesAround(here!, 1700); await ensureTiles(keys);
  const db = await getDb();
  for (const r of await db.getAllAsync<{ key: string; data: string }>('SELECT key, data FROM road_tiles')) await db.runAsync('UPDATE road_tiles SET data = ? WHERE key = ?', JSON.stringify(JSON.parse(r.data).map(({ cr, ...w }: any) => w)), r.key);
  resetRoadMemory(); online = false;
  const a = await ok(); expect(a).toMatchObject({ streets: [], loops: [], partial: true });
  expect((await loadNetwork(keys)).pieces.length).toBeGreaterThan(0);
  online = true; tags = (n) => (n === 'North 0' ? { foot: 'no' } : n === 'East 0' ? { access: 'private' } : {});
  const b = await ok(), names = [...b.streets.map((s) => s.name), ...b.loops.flatMap((l) => l.names)];
  expect(b.partial).toBe(false); expect(names).not.toContain('North 0'); expect(names).not.toContain('East 0');
}, 60_000);
test('no location: says why and asks nobody anything', async () => {
  here = null; expect(await newStreetsNear('walk')).toMatchObject({ ok: false, why: 'nowhere' }); expect(asked).toEqual([]);
});
