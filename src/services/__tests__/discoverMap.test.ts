/** What stands on Discover's map. Public places and made-up positions only. */
import { LonLat, haversine } from '../../core/geo';
import { getDb } from '../../data/db';
import { sayBeen } from '../closer';
import { closureFor } from '../closures';
import { Area, KINDS, MOST, Spot, areaOf, around, spotsFor, spread, viewFor } from '../discoverMap';

const ADELAIDE: LonLat = [138.6007, -34.9285], REMOTE: LonLat = [134.755, -29.013], SIZE = { width: 412, height: 330 };
const NOW = Date.UTC(2026, 11, 15, 23); // half past nine on a December morning in Adelaide
const none = { near: null, me: null, area: null, kind: null, size: SIZE, now: NOW };
(globalThis as any).fetch = jest.fn(async () => { throw new Error('nobody should be asked'); });
beforeEach(async () => { await (await getDb()).runAsync("DELETE FROM kv WHERE k IN ('closer:been', 'discover:dealt')"); });
const apart = (l: Spot[]) => new Set(l.map((s) => s.id)).size === l.length;

test('near them: open first, each with a photo, how far, and a reason; and a place they have been to is gone', async () => {
  const near = await around(ADELAIDE, NOW), l = await spotsFor({ ...none, near, me: ADELAIDE });
  expect(l.length).toBeGreaterThan(3); expect(l.length).toBeLessThanOrEqual(MOST); expect(apart(l)).toBe(true);
  expect(l[0].shut).toBeNull(); expect(l[0].photo).toBeTruthy(); expect(l[0].photo!.unseen).toBeFalsy(); expect(l[0].how).toMatch(/^\d+ min (drive|walk)$/);
  for (const s of l) { expect(s.why).toBeTruthy(); if (!s.shut) expect(closureFor(s.place!)?.hold).toBeFalsy(); }
  await sayBeen(l[0].id);
  expect((await spotsFor({ ...none, near: await around(ADELAIDE, NOW), me: ADELAIDE })).map((s) => s.id)).not.toContain(l[0].id);
});
test('every kind has somewhere, however far, and only that kind', async () => {
  const near = await around(ADELAIDE, NOW);
  for (const k of KINDS) { const l = await spotsFor({ ...none, near, me: ADELAIDE, kind: k.id }); expect([k.id, l.length > 0]).toEqual([k.id, true]); for (const s of l) expect(k.fits(s.place!)).toBe(true); }
  const dirt = await spotsFor({ ...none, near, me: ADELAIDE, kind: 'dirt' }); expect(dirt[0].how).toMatch(/^At least/);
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
test('no photo on the map covers another', () => {
  const s = (id: string, lonlat: LonLat) => ({ id, name: id, lonlat, photo: { key: id, uri: '', credit: '', short: '' }, place: null, how: '', why: '', foot: false, shut: null }) as Spot;
  const on = spread([s('a', [138.6, -34.9]), s('b', [138.6001, -34.9]), s('c', [138.5, -35.3])], SIZE, 7);
  expect(on.map((x) => x.id)).toEqual(['a', 'c']); expect(viewFor(on.map((x) => x.lonlat), SIZE)!.zoom).toBeLessThan(12.5);
});
