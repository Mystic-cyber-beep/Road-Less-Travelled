/** What stands on Discover's map. Public places and made-up positions only. */
import { LonLat, haversine } from '../../core/geo';
import { getDb } from '../../data/db';
import { sayBeen } from '../closer';
import { closureFor } from '../closures';
import { setUnits } from '../../core/units';
import { DIRT_ROADS, dirtLine } from '../../data/dirtRoads';
import { Area, Ask, CREDIT_ROOM, KINDS, MOST, Spot, areaOf, around, boardFor, inSight, listed, pickAt, spotArea, spotsFor, spread, thinned, viewFor } from '../discoverMap';

const ADELAIDE: LonLat = [138.6007, -34.9285], REMOTE: LonLat = [134.755, -29.013], SIZE = { width: 412, height: 330 };
const NOW = Date.UTC(2026, 11, 15, 23); // half past nine on a December morning in Adelaide
const none = { near: null, me: null, area: null, kind: null, size: SIZE, now: NOW };
(globalThis as any).fetch = jest.fn(async () => { throw new Error('nobody should be asked'); });
beforeEach(async () => { await (await getDb()).runAsync("DELETE FROM kv WHERE k IN ('closer:been', 'discover:dealt')"); });
const apart = (l: Spot[]) => new Set(l.map((s) => s.id)).size === l.length;

test('near them: open first, each with a photo, how far, and a reason; and a place they have been to is gone', async () => {
  const near = await around(ADELAIDE, NOW), l = await spotsFor({ ...none, near, me: ADELAIDE });
  expect(l.length).toBeGreaterThan(3); expect(l.length).toBeLessThanOrEqual(MOST); expect(apart(l)).toBe(true);
  expect(l[0].shut).toBeNull(); expect(l[0].photo).toBeTruthy(); expect(l[0].photo!.unseen).toBeFalsy(); expect(l[0].how).toMatch(/^\d+ min (away|walk)$/);
  for (const s of l) { expect(s.why).toBeTruthy(); if (!s.shut) expect(closureFor(s.place!)?.hold).toBeFalsy(); }
  await sayBeen(l[0].id);
  expect((await spotsFor({ ...none, near: await around(ADELAIDE, NOW), me: ADELAIDE })).map((s) => s.id)).not.toContain(l[0].id);
});
test('every kind has somewhere, however far, and only that kind', async () => {
  const near = await around(ADELAIDE, NOW);
  for (const k of KINDS) { const l = await spotsFor({ ...none, near, me: ADELAIDE, kind: k.id }); expect([k.id, l.length > 0]).toEqual([k.id, true]); for (const s of l) expect(k.fits(s.place!)).toBe(true); }
  const dirt = await spotsFor({ ...none, near, me: ADELAIDE, kind: 'dirt' }); // near Adelaide now, with how far and how long
  for (const s of dirt) { expect(s.how).toMatch(/^\d+ min away, \d+ (km|mi) long$/); expect(dirtLine(s.id)!.length).toBeGreaterThan(20); }
});
const minutes = (s: Spot) => Number(/^(\d+) min/.exec(s.how)?.[1] ?? 999);
test('the list under the map: the same places, those with a photo first, each nearest first, none twice', async () => {
  const near = await around(ADELAIDE, NOW);
  for (const kind of [null, ...KINDS.map((k) => k.id)]) {
    const { spots, list } = await boardFor({ ...none, near, me: ADELAIDE, kind }), all = await listed(list!, 0, 200), ids = all.map((s) => s.id);
    expect(spots.length).toBeLessThanOrEqual(MOST); expect(new Set(ids).size).toBe(ids.length); expect(ids).not.toContain(spots[0].id); // the first is on the page already
    for (const s of spots.slice(1)) if (list!.rows.length < 90) expect([kind, s.name, ids.includes(s.id)]).toEqual([kind, s.name, true]);
    for (const s of all) { expect(s.how).toBeTruthy(); expect(s.why).toBeTruthy(); expect(s.place).toBeTruthy(); if (kind) expect(KINDS.find((k) => k.id === kind)!.fits(s.place!)).toBe(true); }
    const open = all.slice(0, list!.far < 0 ? undefined : list!.far).filter((s) => !s.shut && !s.foot), photos = open.filter((s) => s.photo);
    const mins = photos.map(minutes).filter((m) => m < 999); for (let i = 1; i < mins.length; i++) expect(mins[i]).toBeGreaterThanOrEqual(mins[i - 1] - 5); // nearest as the crow flies; the minutes go to its car park, in fives
    const keys = all.filter((s) => s.photo).map((s) => s.photo!.key); expect(new Set(keys).size).toBe(keys.length); // never one photo for two places
  }
});
test('a few at a time, and they join up', async () => {
  const { list } = await boardFor({ ...none, near: await around(ADELAIDE, NOW), me: ADELAIDE, kind: 'beach' }), a = await listed(list!, 0, 6), b = await listed(list!, 6, 6);
  expect(a).toHaveLength(6); expect([...a, ...b].map((s) => s.id)).toEqual((await listed(list!, 0, 12)).map((s) => s.id)); expect(await listed(list!, 5000, 6)).toEqual([]);
});
test('dirt roads: every one near Adelaide is there, and how many is said as it is', async () => {
  const { spots, list } = await boardFor({ ...none, near: await around(ADELAIDE, NOW), me: ADELAIDE, kind: 'dirt' }), all = [spots[0], ...(await listed(list!, 0, 200))];
  expect(all.map((s) => s.id).sort()).toEqual(DIRT_ROADS.map((d) => `scenic:${d.id}`).sort()); expect(list!.near).toBe(DIRT_ROADS.length); expect(list!.far).toBe(-1);
});
test('nothing of a kind near: a few further off, and it says none are close', async () => {
  const { list } = await boardFor({ ...none, near: await around(REMOTE, NOW), me: REMOTE, kind: 'beach' });
  expect(list!.near).toBe(0); expect(list!.far).toBe(0);
});
test('closed ones are in the list with why, after the open ones, and are not counted as open', async () => {
  const { spots, list } = await boardFor({ ...none, near: await around(ADELAIDE, NOW), me: ADELAIDE, kind: 'park' }), all = await listed(list!, 0, 200), shut = all.filter((s) => s.shut), first = all.findIndex((s) => s.shut);
  expect(shut.length).toBeGreaterThan(0); for (const s of shut) { expect(s.shut!.label).toBeTruthy(); expect(s.why.length).toBeGreaterThan(10); expect(closureFor(s.place!)?.hold).toBe(true); }
  expect(all.slice(first, list!.far < 0 ? undefined : list!.far).every((s) => s.shut)).toBe(true); expect(spots[0].shut).toBeNull(); expect(list!.near).toBe(all.length - shut.length + 1);
});
test('few places near: the nearest there are, said to be far', async () => {
  const l = await spotsFor({ ...none, near: await around(REMOTE, NOW), me: REMOTE });
  expect(l.length).toBeGreaterThan(0); for (const s of l) expect(s.how).toMatch(/away$/);
});
test('anywhere in the world: a town, a country, a place of ours by name, and somewhere we know nothing about', async () => {
  const ubud: Area = { name: 'Ubud', lonlat: [115.2625, -8.5069] }, l = await spotsFor({ ...none, me: ADELAIDE, near: await around(ADELAIDE, NOW), area: ubud });
  expect(l.length).toBeGreaterThan(1); for (const s of l) { expect(haversine(s.lonlat, ubud.lonlat)).toBeLessThan(110_000); expect(s.how).toMatch(/Ubud$/); }
  const italy = await spotsFor({ ...none, area: { name: 'Italy', lonlat: [12.57, 42.64], bbox: [6.6, 35.3, 18.8, 47.1] } });
  expect(italy.length).toBeGreaterThan(1); for (const s of italy) expect(s.lonlat[0]).toBeGreaterThan(6);
  const nowhere = await spotsFor({ ...none, me: ADELAIDE, area: { name: 'Ulaanbaatar', lonlat: [106.92, 47.92] } });
  expect(nowhere).toMatchObject([{ name: 'Ulaanbaatar', place: null, photo: null }]);
  const beach = l.find((s) => s.place)!, one = await spotsFor({ ...none, area: areaOf({ id: beach.id, ours: true, name: beach.name, detail: '', lonlat: beach.lonlat, kind: beach.place!.kind, close: false, distance: null }) });
  expect(one[0].id).toBe(beach.id);
});
test('a closed place asked for by name keeps its reason', async () => {
  const l = await spotsFor({ ...none, area: areaOf({ id: 'x', name: 'Talisker Conservation Park', detail: '', lonlat: [138.15508, -35.62289], kind: 'reserve', close: false, distance: null }) });
  expect(l[0].shut?.label).toBeTruthy(); expect(l[0].why.length).toBeGreaterThan(10);
});
test('knowing nowhere: the best around the world, each saying where it is', async () => {
  const l = await spotsFor(none);
  expect(l.length).toBeGreaterThan(2); for (const s of l) { expect(s.photo).toBeTruthy(); expect(s.how).toBeTruthy(); }
});
test('on every size of map, nothing stands behind the names of its makers or over the top', async () => {
  const near = await around(ADELAIDE, NOW), y = (lat: number, z: number) => (0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI)) * 512 * 2 ** z;
  for (const height of [90, 110, 150, 204, 230, 330]) for (const kind of [null, ...KINDS.map((k) => k.id)]) {
    const size = { width: 360, height }, l = await spotsFor({ ...none, near, me: ADELAIDE, kind, size }), v = viewFor(l, size)!; expect(l.length).toBeGreaterThan(0);
    for (const s of l) { const down = v.y + y(s.lonlat[1], v.zoom) - y(v.center[1], v.zoom); expect([height, kind, s.name, down <= height - CREDIT_ROOM + 0.5]).toEqual([height, kind, s.name, true]); expect(down).toBeGreaterThan(height < 140 ? 9 : 17); }
  }
});
const made = (id: string, lonlat: LonLat) => ({ id, name: id, lonlat, photo: { key: id, uri: '', credit: '', short: '' }, place: null, how: '', why: '', foot: false, shut: null }) as Spot;
test('no mark on the map covers another', () => {
  const on = spread([made('a', [138.6, -34.9]), made('b', [138.6001, -34.9]), made('c', [138.5, -35.3])], SIZE, 7);
  expect(on.map((x) => x.id)).toEqual(['a', 'c']); expect(viewFor(on, SIZE)!.zoom).toBeLessThan(12.5);
});
test('zoomed out as far as it goes, the marks never pile up, and the open one is always there', async () => {
  const l = await spotsFor({ ...none, near: await around(ADELAIDE, NOW), me: ADELAIDE });
  for (const zoom of [0.5, 2, 3.2, 5, 7]) for (const open of [l[0].id, l[l.length - 1].id]) {
    const on = thinned(l, open, zoom), world = 512 * 2 ** zoom; expect(on.map((s) => s.id)).toContain(open);
    for (const a of on) for (const b of on) if (a !== b) expect(Math.max(Math.abs(a.lonlat[0] - b.lonlat[0]) / 360, Math.abs(a.lonlat[1] - b.lonlat[1]) / 290) * world).toBeGreaterThan(20); // a mark is 16 across
  }
  expect(thinned(l, null, 3.2)).toHaveLength(1); // the whole of Australia: Kara's picture
  expect(thinned(l, null, viewFor(l, SIZE)!.zoom)).toHaveLength(l.length);
});
describe('a tap on the map finds the mark under the finger', () => {
  const at = (id: string, lonlat: LonLat) => ({ id, lonlat }), P: LonLat = [138.6, -34.9], Z = 10;
  /** so many points right of P, and above it */
  const from = (right: number, up: number, p = P): LonLat => { const world = 512 * 2 ** Z, k = Math.PI / 180, y = Math.log(Math.tan(Math.PI / 4 + (p[1] * k) / 2)) + (up / world) * 2 * Math.PI; return [p[0] + (right / world) * 360, (2 * Math.atan(Math.exp(y)) - Math.PI / 2) / k]; };
  test('48 by 48 round the place, and nothing outside it', () => {
    const hit = (r: number, u: number) => pickAt([at('a', P)], Z, from(r, u));
    expect([hit(0, 0), hit(23, 23), hit(-23, -23), hit(25, 0), hit(0, 25), hit(0, -25)]).toEqual(['a', 'a', 'a', null, null, null]);
  });
  test('where two are, the nearer one; round the far side of the world too', () => {
    const l = [at('a', P), at('b', from(40, 0))];
    expect([pickAt(l, Z, from(18, 0)), pickAt(l, Z, from(22, 0))]).toEqual(['a', 'b']);
    expect(pickAt([at('e', [179.999, 0])], 4, [-179.999, 0.01])).toBe('e'); expect(pickAt([], Z, P)).toBeNull();
  });
});
describe('a spot pressed on the map', () => {
  beforeAll(() => setUnits('km')); afterAll(() => setUnits('auto'));
  const PORT: LonLat = [138.46, -35.27], km = (s: Spot, p: LonLat) => haversine(s.lonlat, p) / 1000;
  const board = async (p: LonLat, kind: Ask['kind'] = null, x = {}) => { const b = await boardFor({ ...none, near: await around(ADELAIDE, NOW), me: ADELAIDE, area: spotArea(p), kind, ...x }); return { ...b, rows: b.list ? await listed(b.list, 0, 200) : [] }; };
  test('the nearest to it first, in the cards and in the list, each with how far from the spot; the kind still counts', async () => {
    for (const kind of [null, 'beach', 'walk', 'lookout'] as const) {
      const { spots, list, rows } = await board(PORT, kind), far = spots.map((s) => km(s, PORT)); expect(spots.length).toBeGreaterThan(2); expect(spots.length).toBeLessThanOrEqual(MOST);
      expect(far).toEqual([...far].sort((a, b) => a - b)); expect(apart(spots)).toBe(true);
      for (const s of [...spots, ...rows]) { expect(s.how).toMatch(/^[\d.,]+ km from your spot(, \d+ km long)?$/); expect(Math.abs(parseFloat(s.how) - km(s, PORT))).toBeLessThan(0.6); if (kind) expect(KINDS.find((k) => k.id === kind)!.fits(s.place!)).toBe(true); }
      const open = rows.slice(0, list!.far < 0 ? undefined : list!.far).filter((s) => !s.shut).map((s) => km(s, PORT)); expect(open).toEqual([...open].sort((a, b) => a - b));
      expect(open[0]).toBeGreaterThanOrEqual(far[0]); // nothing nearer was left out of the cards
      const keys = spots.filter((s) => s.photo).map((s) => s.photo!.key); expect(new Set(keys).size).toBe(keys.length);
    }
  });
  test('whatever the time of day at home: a place near the spot isn’t gone because it shuts before they could be there', async () => {
    const night = NOW + 13 * 3600_000, a = (await board(PORT)).spots.map((s) => s.id);
    expect((await board(PORT, null, { near: await around(ADELAIDE, night), now: night })).spots.map((s) => s.id)).toEqual(a);
  });
  test('nothing near: it says so, and the nearest there are come with how far', async () => {
    const { spots, list, rows } = await board(REMOTE, 'beach'); expect(list!.near).toBe(0); expect(spots).toHaveLength(3);
    for (const s of [...spots, ...rows]) expect(km(s, REMOTE)).toBeGreaterThan(80); expect(km(spots[0], REMOTE)).toBeLessThanOrEqual(km(spots[1], REMOTE));
    for (const p of [[0, 84], [-120, -60], [179.99, 0]] as LonLat[]) expect((await board(p)).spots.length).toBeGreaterThan(0); // out at sea, and at the top of the world
  });
  test('far round the world on a map drawn twice, it is the same spot', () => { expect(spotArea([498.6, -34.9]).lonlat[0]).toBeCloseTo(138.6); expect(spotArea([-540, 89]).lonlat).toEqual([-180, 85]); });
  test('pressed ten times quickly: all but the last give up', async () => {
    const near = await around(ADELAIDE, NOW); let last = 0; const t = Date.now();
    const all = await Promise.all(Array.from({ length: 10 }, (_, i) => { last = i; return boardFor({ ...none, near, me: ADELAIDE, area: spotArea([138.4 + i / 50, -35]) }, () => i !== last); }));
    expect(all.slice(0, 9).every((b) => !b.spots.length)).toBe(true); expect(all[9].spots.length).toBeGreaterThan(2); expect(Date.now() - t).toBeLessThan(4000);
  });
  test('the map keeps still when all of it can be seen where it is, and not when it is one heap or out of sight', () => {
    const l = [{ lonlat: PORT }, { lonlat: [138.5, -35.2] as LonLat }], size = { width: 390, height: 350, foot: 24 }, v = viewFor(l, { width: 390, height: 326 }, 56)!;
    const seen = (zoom: number, lon = v.center[0]) => inSight(l, { center: [lon, v.center[1]], zoom }, size, 56);
    expect([seen(v.zoom - 1), seen(v.zoom - 3), seen(v.zoom + 2), seen(v.zoom - 1, 140)]).toEqual([true, false, false, false]);
  });
});
/** The page took the finger from Android's map, which only holds on to it where `dragPan` is said; and the box the library puts round each photo must never keep a touch. */
test('what stands on the map lets it have every touch, on both phones; and no photo is on it', () => {
  const fs = require('fs'), path = require('path'), root = path.resolve(__dirname, '../../..'), read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8') as string;
  const map = read('src/components/discover/PostcardMap.tsx'), patch = read('patches/@maplibre+maplibre-react-native+11.5.2.patch');
  expect(map).not.toMatch(/Pressable/); expect(map.match(/<Marker [^]*?pointerEvents="none"/g)).toHaveLength(3); expect(map).not.toMatch(/expo-image|\.photo/); expect(map).toMatch(/\n\s+dragPan touchZoom /);
  expect(patch).toMatch(/^\+\s+override fun dispatchTouchEvent/m); expect(patch).toMatch(/PointerEvents\.NONE/);
  expect(require(path.join(root, 'node_modules/@maplibre/maplibre-react-native/package.json')).version).toBe('11.5.2'); // a newer one needs the patch made again
});
