/** "Closer than you think", with made-up histories. Beaches, town centres and other public places only. */
import { LonLat, encodePolyline, haversine } from '../../core/geo';
import { getDb } from '../../data/db';
import { idsOf } from '../../core/canonical';
import { catalogueIn } from '../catalogue';
import { closerPlaces, sayBeen } from '../closer';
import { verdictFor } from '../recommend';

const HENLEY: LonLat = [138.4935, -34.92], SEMAPHORE: LonLat = [138.482, -34.839], STIRLING: LonLat = [138.716, -35.0042], GLENELG: LonLat = [138.512, -34.98];
const SYDNEY: LonLat = [151.2093, -33.8688], UBUD: LonLat = [115.2625, -8.5069], REMOTE: LonLat = [134.755, -29.013];
// a Wednesday in December: 9 am on this phone's clock, and still light in Adelaide, Sydney and Ubud
const DAY = Date.UTC(2026, 11, 16, 9);
const names = async (at: LonLat) => (await closerPlaces(at, DAY)).list.map((c) => c.place.name);
const SEM = 'Semaphore Beach';
const g = globalThis as any;
g.fetch = jest.fn(async () => { throw new Error('nobody should be asked'); });

beforeEach(async () => {
  const db = await getDb();
  for (const t of ['explored', 'journeys', 'discoveries', 'place_stops']) await db.runAsync(`DELETE FROM ${t}`);
  await db.runAsync("DELETE FROM kv WHERE k = 'closer:been'");
});
afterAll(() => expect(g.fetch).not.toHaveBeenCalled());

test('the first is the easiest: near, free, and flat or with toilets where somebody has checked; a photo doesn’t decide it', async () => {
  const [first, ...rest] = (await closerPlaces(HENLEY, DAY)).list;
  expect(first.place.name).toBe('Glenelg Beach'); expect(first.easy).toEqual(expect.arrayContaining(['Free', 'Flat', 'Toilets'])); expect(first.photo).toBeNull();
  expect(first.min).toBeLessThanOrEqual(Math.min(...rest.map((c) => c.min)) + 5);
  expect(rest[0].place.name).toBe(SEM); // then photos, nearest first
  const walk = (await closerPlaces(GLENELG, DAY)).list[0];
  expect(walk.foot).toBeLessThanOrEqual(20); expect(walk.when).toMatch(/walk$/);
});
test('in the dark nothing outdoors is called easy, and it says so', async () => {
  const { list } = await closerPlaces(HENLEY, Date.UTC(2026, 11, 16, 13));
  for (const c of list) expect(c.easy.includes('Best in daylight') || c.easy.includes('Open now')).toBe(true);
});
test('somewhere that would be shut on arriving is never shown', async () => {
  const shut = (await closerPlaces(HENLEY, DAY)).list.find((c) => c.place.name === SEM)!.place;
  const hours = catalogueIn([138.3, -35, 138.7, -34.7]).filter((e) => idsOf(shut).includes(e.id)), was = hours.map((e) => e.info.hours);
  expect(hours.length).toBeGreaterThan(0);
  hours.forEach((e) => { e.info.hours = 'Mo-Su 02:00-03:00'; });
  try { expect(await names(HENLEY)).not.toContain(SEM); } finally { hours.forEach((e, i) => { e.info.hours = was[i]; }); }
});

test.each([['Henley Beach', HENLEY], ['Semaphore', SEMAPHORE], ['Stirling', STIRLING], ['Glenelg', GLENELG], ['Ubud', UBUD]] as [string, LonLat][])('%s: checked, near, licensed photos, and a reason, never where they stand, photos first', async (_n, at) => {
  const { list } = await closerPlaces(at, DAY);
  expect(list.length).toBeGreaterThan(0);
  for (const c of list) {
    expect(verdictFor(c.place)).toBe('verified');
    if (c.photo) { expect(c.photo.credit).toMatch(/CC|Public domain|CC0/); expect(c.photo.link).toMatch(/^https:/); }
    expect(c.when).toMatch(/^About \d.*(walk|drive)$/); expect(c.min).toBeLessThanOrEqual(45);
    expect(c.line.length).toBeGreaterThan(20);
    expect(haversine(at, c.place.lonlat)).toBeGreaterThanOrEqual(250);
  }
  const photos = list.slice(1).filter((c) => c.photo); // the first is the easiest, photo or not
  expect(new Set(photos.map((c) => c.photo!.key)).size).toBe(photos.length);
  expect(list.slice(1, photos.length + 1)).toEqual(photos);
});

test.each([['central Sydney', SYDNEY], ['a remote place', REMOTE]] as [string, LonLat][])('%s: anything shown is really near; otherwise an honest nothing', async (_n, at) => {
  const { list } = await closerPlaces(at, DAY);
  for (const c of list) expect(c.min).toBeLessThanOrEqual(90);
  if (at === REMOTE) expect(list).toEqual([]);
});

test('checked places without a photo count too', async () => {
  // Canggu: few there have a photo yet. Around Adelaide those with one can fill the whole list, and they come first
  const { list } = await closerPlaces([115.137, -8.65], DAY);
  expect(list.some((c) => !c.photo)).toBe(true);
  const rest = list.slice(1), first = rest.findIndex((c) => !c.photo); // the very first is the easiest, photo or not
  expect(first).toBeGreaterThanOrEqual(0); expect(rest.slice(first).every((c) => !c.photo)).toBe(true);
});

describe('what counts as on their map', () => {
  const at = async () => (await closerPlaces(HENLEY, DAY)).list.find((c) => c.place.name === SEM)!.place.lonlat;
  test('a saved visit, but not a wish', async () => {
    const db = await getDb(), [lon, lat] = await at();
    const add = (id: string, wish: number) => db.runAsync("INSERT INTO discoveries (id, user_id, title, category, lat, lon, visited_at, created_at, updated_at, wish) VALUES (?, 'local', 'x', 'beach', ?, ?, 1, 1, 1, ?)", id, lat, lon, wish);
    await add('w', 1); expect(await names(HENLEY)).toContain(SEM);
    await add('v', 0); expect(await names(HENLEY)).not.toContain(SEM);
    expect((await closerPlaces(HENLEY, DAY)).been).toBe(1);
  });
  test('their own drive there, and nobody else’s', async () => {
    const db = await getDb(), [lon, lat] = await at();
    const add = (who: string) => db.runAsync('INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at) VALUES (?, ?, 1, 0, ?, ?, ?, ?, 50, 1, 1)', who, `p-${who}`, lon + 0.001, lat, lon + 0.001, lat + 0.0004);
    await add('someone-else'); expect(await names(HENLEY)).toContain(SEM);
    await add('local'); expect(await names(HENLEY)).not.toContain(SEM);
  });
  test('their own walk past it', async () => {
    const db = await getDb(), [lon, lat] = await at();
    await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, activity, route, updated_at) VALUES ('w1', 'local', 1, 2, 'complete', 'walk', ?, 1)", JSON.stringify([encodePolyline([[lon + 0.001, lat - 0.004], [lon + 0.001, lat + 0.004]])]));
    expect(await names(HENLEY)).not.toContain(SEM);
  });
  test('“I’ve been”, which can be taken back', async () => {
    const id = (await closerPlaces(HENLEY, DAY)).list[0].place.id;
    await sayBeen(id); expect((await closerPlaces(HENLEY, DAY)).list.map((c) => c.place.id)).not.toContain(id);
    await sayBeen(id, false); expect((await closerPlaces(HENLEY, DAY)).list[0].place.id).toBe(id);
  });
});
