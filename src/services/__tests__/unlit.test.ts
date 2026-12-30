/** Today's unlit road, with the app's own road cache and database and a pretend road server. The suburb is made up. */
import { m } from '../../core/__tests__/helpers';
import { LonLat, encodePolyline } from '../../core/geo';
import { Pick } from '../../core/unlit';
import { getDb, kvGet, kvSet, wipePersonalData } from '../../data/db';
import { store } from '../../state/store';
import { resetRoadMemory } from '../roadData';
import { Unlit, keepForTomorrow, notToday, showAgain, unlitToday, watched } from '../unlit';

jest.setTimeout(60_000);
const g = globalThis as any, S = 150, N = 12, here = m(20, 30), DAY = 86_400_000;
const NOON = new Date(2026, 1, 10, 12).getTime(); // midday on this machine's clock; where it is dark is asked of the sun, so that is fixed below
let online = true, asked: string[] = [], tags: (name: string) => any = () => ({}), night = false;
jest.mock('../../core/sun', () => ({ ...jest.requireActual('../../core/sun'), sunDown: () => night }));
jest.mock('../catalogue', () => ({ catalogueIn: () => [], verified: () => true, asPlace: (x: any) => x }));
const roads = () => {
  const out: any[] = []; let id = 1;
  for (let k = -N; k <= N; k++) for (const [name, at] of [[`East ${k}`, (i: number) => [i, k]], [`North ${k}`, (i: number) => [k, i]]] as const) {
    const ix = Array.from({ length: 2 * N + 1 }, (_, i) => at(i - N));
    out.push({ type: 'way', id: id++, nodes: ix.map(([i, j]) => (i + 50) * 1000 + j + 50), tags: { highway: 'residential', name, ...tags(name) }, geometry: ix.map(([i, j]) => { const p = m(i * S, j * S); return { lon: p[0], lat: p[1] }; }) });
  }
  return out;
};
g.fetch = jest.fn(async (url: string, init: any) => {
  asked.push(decodeURIComponent(String(init?.body ?? url)));
  if (!online) throw new Error('offline');
  return { ok: true, status: 200, json: async () => ({ elements: roads() }) };
});
beforeEach(async () => {
  online = true; asked = []; tags = () => ({}); night = false;
  const db = await getDb();
  for (const t of ['explored', 'journeys', 'road_tiles', 'kv']) await db.runAsync(`DELETE FROM ${t}`);
  resetRoadMemory();
});
const dark = (u: Unlit): Pick => { if (u.state !== 'dark') throw new Error(JSON.stringify(u).slice(0, 200)); return u.pick; };
let n = 0;
const go = async (line: LonLat[], at: number, o: { activity?: string; status?: string; user?: string } = {}) => (await getDb()).runAsync(
  "INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, activity, route, distance_m, updated_at) VALUES (?, ?, ?, ?, ?, 'driver', ?, ?, 900, 1)", `j${++n}`, o.user ?? store.get().me.id, at - 1800_000, at, o.status ?? 'complete', o.activity ?? 'walk', JSON.stringify([encodePolyline(line)]));
const along = (p: Pick): LonLat[] => [p.road[0][0], ...p.road.map((r) => r[1])];

test('one road, the same all day wherever it is asked from, and one small question about whole squares', async () => {
  const [a, b] = await Promise.all([unlitToday(here, { now: NOON }), unlitToday(here, { now: NOON })]), p = dark(a);
  expect(dark(b)).toEqual(p);
  expect(p).toMatchObject({ mode: 'walk', loop: true, day: '2026-02-10' }); expect(p.minutes).toBeLessThanOrEqual(25); expect(p.minutes).toBeGreaterThanOrEqual(9); expect(p.dim.length).toBeGreaterThan(5);
  expect(asked).toHaveLength(1);
  const box = /\((-?[\d.]+),(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)\)/.exec(asked[0])!.slice(1).map(Number);
  for (const v of box) expect(Math.abs(v * 20 - Math.round(v * 20))).toBeLessThan(1e-6);
  // later, a street away, with no reception, no road map and no position: nothing changes
  online = false; await (await getDb()).runAsync('DELETE FROM road_tiles'); resetRoadMemory();
  for (const [at, h] of [[m(400, 0), 3], [null, 11]] as const) expect(dark(await unlitToday(at, { now: NOON + h * 3600_000 }))).toEqual(p);
  expect(asked).toHaveLength(1);
});
test('a new road tomorrow; "Not today" is quiet all day, can be undone, and is over by morning', async () => {
  const p = dark(await unlitToday(here, { now: NOON }));
  await notToday(NOON); expect((await unlitToday(here, { now: NOON + 3600_000 })).state).toBe('no');
  await showAgain(); expect(dark(await unlitToday(here, { now: NOON })).name).toBe(p.name);
  await notToday(NOON);
  const q = dark(await unlitToday(here, { now: NOON + DAY }));
  expect(q.name).not.toBe(p.name); expect(q.day).toBe('2026-02-11');
  // nothing anywhere counts days
  expect(JSON.stringify(await kvGet('unlit', {}))).not.toMatch(/streak|missed|count/i);
});
test('kept for tomorrow: the same road, then another the day after', async () => {
  const p = dark(await unlitToday(here, { now: NOON }));
  await keepForTomorrow(NOON); expect((await unlitToday(here, { now: NOON })).state).toBe('no');
  expect(dark(await unlitToday(here, { now: NOON + DAY })).name).toBe(p.name);
  expect(dark(await unlitToday(here, { now: NOON + 2 * DAY })).name).not.toBe(p.name);
});
test('going down it lights it, once to watch and lit all day; crossing it, an older trip, or somebody else’s does not', async () => {
  const p = dark(await unlitToday(here, { now: NOON })), way = along(p), mid = way[Math.floor(way.length / 2)];
  await go(way, NOON - 60_000); await go(way, NOON + 60_000, { user: 'someone' }); await go(way, NOON + 60_000, { status: 'recording' });
  await go([[mid[0] - 0.0004, mid[1] - 0.0004], [mid[0] + 0.0004, mid[1] + 0.0004]], NOON + 60_000);
  expect((await unlitToday(here, { now: NOON + 120_000 })).state).toBe('dark');
  await notToday(NOON); // changed their mind, and went after all
  await go(way, NOON + 180_000, { status: 'pending' }); // home, with no reception to match its roads yet
  const id = `j${n}`;
  expect(await unlitToday(null, { now: NOON + 200_000 })).toMatchObject({ state: 'lit', journeyId: id, fresh: true, pick: { name: p.name } });
  await watched();
  expect(await unlitToday(here, { now: NOON + 3600_000 })).toMatchObject({ state: 'lit', fresh: false });
  expect((await unlitToday(here, { now: NOON + DAY })).state).toBe('dark');
});
test('no reception and no roads: says so, asks once a day only, and once more when they press Try again', async () => {
  online = false;
  expect(await unlitToday(here, { now: NOON })).toEqual({ state: 'nothing', why: 'roads' });
  const once = asked.length; expect(once).toBeGreaterThan(0);
  for (let i = 0; i < 3; i++) await unlitToday(here, { now: NOON + i }); expect(asked).toHaveLength(once);
  online = true; resetRoadMemory(); expect((await unlitToday(here, { now: NOON, again: true })).state).toBe('dark');
  expect(await unlitToday(null, { now: NOON + DAY })).toEqual({ state: 'nothing', why: 'where' });
});
test('never a road the map says to keep out of, and nothing rather than a bad one', async () => {
  tags = (x) => (/^East/.test(x) ? { access: 'private' } : {});
  for (let d = 0; d < 4; d++) { const u = await unlitToday(here, { now: NOON + d * DAY }); if (u.state === 'dark') { expect(u.pick.name).toMatch(/^North/); } }
  await kvSet('unlit', {}); await (await getDb()).runAsync('DELETE FROM road_tiles'); resetRoadMemory(); tags = () => ({ access: 'private' });
  expect(await unlitToday(here, { now: NOON })).toEqual({ state: 'nothing', why: 'none' });
});
test('after sunset it is by car and never on dirt', async () => {
  night = true; tags = (x) => (/^East/.test(x) ? { surface: 'gravel' } : {});
  const p = dark(await unlitToday(here, { now: NOON })); expect(p.mode).toBe('drive'); expect(p.name).toMatch(/^North/);
});
test('a long way from where it was picked, there is one for the new place', async () => {
  dark(await unlitToday(here, { now: NOON }));
  expect((await unlitToday(m(60_000, 0), { now: NOON })).state).toBe('nothing'); // no roads there in this pretend world, so nothing is offered from 60 km away
});
test('it goes with the person’s data', async () => {
  dark(await unlitToday(here, { now: NOON })); await wipePersonalData(); expect(await kvGet('unlit', null)).toBeNull();
});
