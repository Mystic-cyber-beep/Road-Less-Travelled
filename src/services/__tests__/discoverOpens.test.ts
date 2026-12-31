/** Opening Discover: something to look at before anything is looked up, and never a pause while the rest is worked out. Made-up trips only. */
import { LonLat, encodePolyline, haversine } from '../../core/geo';
import { getDb, kvGet, kvSet } from '../../data/db';
import { store } from '../../state/store';
import { catalogue } from '../catalogue';
import { beenNear, sayBeen } from '../closer';
import { around, boardFor, keepSpots, listed, openWith, spotsFor, viewFor } from '../discoverMap';
import { Closure, closures } from '../closures';
import { longest } from './ownTime';
jest.setTimeout(170_000);
const HERE: LonLat = [138.6007, -34.9285], NOW = Date.UTC(2026, 11, 15, 23), SIZE = { width: 412, height: 330 }, DAY = 86_400_000, HELD = 50;
(globalThis as any).fetch = jest.fn(async () => { throw new Error('nobody should be asked'); });
async function trips(n: number) {
  const db = await getDb(), me = store.get().me.id; let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647 - 0.5;
  await db.execAsync('BEGIN');
  for (let i = 0; i < n; i++) {
    let x = HERE[0] + rnd() * 0.8, y = HERE[1] + rnd() * 0.8; const l: LonLat[] = Array.from({ length: 300 }, () => [(x += rnd() * 0.002), (y += rnd() * 0.002)]);
    await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, activity, distance_m, new_m, route, updated_at) VALUES (?, ?, ?, ?, 'complete', 'driver', ?, 9000, 100, ?, 1)", `t${i}`, me, 1000 * i, 1000 * i + 900, i % 3 ? 'drive' : 'walk', JSON.stringify([encodePolyline(l)]));
    for (let k = 0; k < 40; k++) await db.runAsync('INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 14, 1, 1)', me, `p${i}.${k}`, i, k, l[k][0], l[k][1], l[k + 1][0], l[k + 1][1]);
  }
  await db.execAsync('COMMIT');
}
const ask = { me: HERE, area: null, kind: null, size: SIZE, now: NOW };
const held = async (job: () => Promise<unknown>) => (await longest(job)).most;
beforeAll(async () => { catalogue(); await trips(900); });

test('the first time: the nearest good photos at once, with no location, no signal and nothing worked out', async () => {
  let o!: Awaited<ReturnType<typeof openWith>>; expect(await held(async () => { o = await openWith(HERE, SIZE, NOW); })).toBeLessThan(HELD);
  expect(o.spots.length).toBeGreaterThan(2); for (const s of o.spots) { expect(s.photo).toBeTruthy(); expect(s.photo!.unseen).toBeFalsy(); expect(s.how).toBeTruthy(); expect(haversine(s.lonlat, HERE)).toBeLessThan(110_000); }
  expect((await openWith(null, SIZE, NOW)).spots.length).toBeGreaterThan(2);
  expect((await openWith([2.35, 48.85], SIZE, NOW)).spots.length).toBeGreaterThan(0);
});
test('with 900 trips the rest is worked out without a pause, and what they are looking at stays', async () => {
  const o = await openWith(HERE, SIZE, NOW); let near!: Awaited<ReturnType<typeof around>>, l!: typeof o.spots;
  expect(await held(async () => { near = await around(HERE, NOW); })).toBeLessThan(HELD);
  expect(await held(async () => { l = await spotsFor({ ...ask, near, stay: o.stay, seen: viewFor(o.spots.map((s) => s.lonlat), SIZE) }); })).toBeLessThan(HELD);
  // the list under the map too: worked out, then the next few of it
  for (const kind of [null, 'beach', 'dirt'] as const) { let b!: Awaited<ReturnType<typeof boardFor>>; expect(await held(async () => { b = await boardFor({ ...ask, near, kind }); })).toBeLessThan(HELD); expect(await held(() => listed(b.list!, 0, 6))).toBeLessThan(HELD); }
  // all but what the trips turn out to have been past, which nothing knew when it opened
  const been = await beenNear(HERE, o.spots.map((s) => s.place!)), stay = o.stay.filter((id) => !been(o.spots.find((s) => s.id === id)!.place!)); expect(stay.length).toBeGreaterThan(2);
  expect(l.map((s) => s.id)).toEqual(expect.arrayContaining(stay)); expect(l[0].id).toBe(o.stay[0]);
  const open = l[1].id, seen = viewFor(o.spots.map((s) => s.lonlat), SIZE), again = await spotsFor({ ...ask, near, seen, stay: [open, ...l.map((s) => s.id).filter((x) => x !== open)] });
  expect(again[0].id).toBe(open); expect(new Set(again.map((s) => s.id))).toEqual(new Set(l.map((s) => s.id)));
  await sayBeen(open); // it is on their map now, so it goes
  expect((await spotsFor({ ...ask, seen, near: await around(HERE, NOW), stay: [open] })).map((s) => s.id)).not.toContain(open);
});
test('opened again: what it showed last is there at once; tomorrow another of them leads; far away it is not used', async () => {
  const l = await spotsFor({ ...ask, near: await around(HERE, NOW) });
  await keepSpots(HERE, l.map((s, i) => (i ? s : { ...s, how: `${s.how}. Sun’s up at 6:04 am`, why: 'Sunset’s at 8:20 pm. Leave by 7:10 pm to catch it.' })), NOW);
  const o = await openWith(HERE, SIZE, NOW + 60_000), want = l.filter((s) => !s.shut).map((s) => s.id);
  expect(o.spots.map((s) => s.id)).toEqual(want); expect(o.stay).toEqual(want); expect(o.spots[0].how).toBe(l[0].how); expect(o.spots[0].why).not.toMatch(/^Sunset/);
  const next = await openWith(HERE, SIZE, NOW + DAY); expect(next.spots[0].id).toBe(want[1]); expect(next.stay).toEqual([want[1]]);
  expect((await openWith([115.26, -8.5], SIZE, NOW)).spots.every((s) => haversine(s.lonlat, [115.26, -8.5]) < 110_000)).toBe(true);
  expect(JSON.stringify(await kvGet('discover:last', null)).length).toBeLessThan(60_000);
});
/** The app opened again: nothing is in its memory, only what was saved. */
const reopened = () => { let m!: typeof import('../discoverMap'); jest.isolateModules(() => { m = require('../discoverMap'); }); return m; };
test('one reported since then, or closed since then, never comes back, today or tomorrow; and it opens as quickly', async () => {
  const l = (await spotsFor({ ...ask, near: await around(HERE, NOW) })).filter((s) => !s.shut), [bad, shut, ...rest] = l; expect(rest.length).toBeGreaterThan(0);
  await keepSpots(HERE, l, NOW);
  await kvSet('places:reports:v1', [{ id: 'rep:1', placeIds: [bad.id], name: bad.name, kind: bad.place!.kind, lonlat: bad.lonlat, source: 'osm', reason: 'no-access', at: NOW, status: 'pending' }]);
  const now: Closure = { id: 'made-up', name: shut.name, ids: [shut.id], state: 'closed', reason: 'A made-up closure.', page: 'https://example.org', checked: '2026-12-30' };
  closures().push(now);
  try {
    for (const at of [NOW, NOW + DAY]) {
      const m = reopened(), o = await m.openWith(HERE, SIZE, at); const ids = o.spots.map((s) => s.id);
      expect(ids).not.toContain(bad.id); expect(ids).not.toContain(shut.id); expect(o.stay).not.toContain(bad.id); expect(new Set(ids)).toEqual(new Set(rest.map((s) => s.id))); expect(ids).toContain(o.stay[0]);
      expect(await held(() => m.openWith(HERE, SIZE, at))).toBeLessThan(HELD);
    }
    // all of them gone: the nearest others, and still neither of those
    await keepSpots(HERE, [bad, shut], NOW); const ids = (await reopened().openWith(HERE, SIZE, NOW)).spots.map((s) => s.id);
    expect(ids.length).toBeGreaterThan(0); expect(ids).not.toContain(bad.id); expect(ids).not.toContain(shut.id);
  } finally { closures().splice(closures().indexOf(now), 1); await kvSet('places:reports:v1', null); }
});
