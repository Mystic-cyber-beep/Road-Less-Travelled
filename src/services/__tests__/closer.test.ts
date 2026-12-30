/** "Closer than you think", with made-up histories. Beaches, town centres and other public places only. */
import { LonLat, encodePolyline, haversine } from '../../core/geo';
import { getDb } from '../../data/db';
import { closerPlaces, sayBeen } from '../closer';
import { verdictFor } from '../recommend';

const HENLEY: LonLat = [138.4935, -34.92], SEMAPHORE: LonLat = [138.482, -34.839], STIRLING: LonLat = [138.716, -35.0042], GLENELG: LonLat = [138.512, -34.98];
const SYDNEY: LonLat = [151.2093, -33.8688], UBUD: LonLat = [115.2625, -8.5069], REMOTE: LonLat = [134.755, -29.013];
const names = async (at: LonLat) => (await closerPlaces(at)).list.map((c) => c.place.name);
const SEM = 'Semaphore Beach';
const g = globalThis as any;
g.fetch = jest.fn(async () => { throw new Error('nobody should be asked'); });

beforeEach(async () => {
  const db = await getDb();
  for (const t of ['explored', 'journeys', 'discoveries', 'place_stops']) await db.runAsync(`DELETE FROM ${t}`);
  await db.runAsync("DELETE FROM kv WHERE k = 'closer:been'");
});
afterAll(() => expect(g.fetch).not.toHaveBeenCalled());

test('someone in Henley Beach is shown Semaphore first, and someone in Semaphore is shown Henley Beach', async () => {
  expect((await names(HENLEY))[0]).toBe(SEM);
  expect((await names(SEMAPHORE))[0]).toBe('Henley Beach');
});

test.each([['Henley Beach', HENLEY], ['Semaphore', SEMAPHORE], ['Stirling', STIRLING], ['Glenelg', GLENELG], ['Ubud', UBUD]] as [string, LonLat][])('%s: checked, near, licensed photos, and a reason, never where they stand, photos first', async (_n, at) => {
  const { list } = await closerPlaces(at);
  expect(list.length).toBeGreaterThan(0);
  for (const c of list) {
    expect(verdictFor(c.place)).toBe('verified');
    if (c.photo) { expect(c.photo.credit).toMatch(/CC|Public domain|CC0/); expect(c.photo.link).toMatch(/^https:/); }
    expect(c.when).toMatch(/^About \d/); expect(c.min).toBeLessThanOrEqual(45);
    expect(c.line.length).toBeGreaterThan(20);
    expect(haversine(at, c.place.lonlat)).toBeGreaterThan(700);
  }
  const photos = list.filter((c) => c.photo);
  expect(new Set(photos.map((c) => c.photo!.key)).size).toBe(photos.length);
  expect(list.slice(0, photos.length)).toEqual(photos);
});

test.each([['central Sydney', SYDNEY], ['a remote place', REMOTE]] as [string, LonLat][])('%s: anything shown is really near; otherwise an honest nothing', async (_n, at) => {
  const { list } = await closerPlaces(at);
  for (const c of list) expect(c.min).toBeLessThanOrEqual(90);
  if (at === REMOTE) expect(list).toEqual([]);
});

test('checked places without a photo count too', async () => {
  // Canggu: few there have a photo yet. Around Adelaide those with one can fill the whole list, and they come first
  const { list } = await closerPlaces([115.137, -8.65]);
  expect(list.some((c) => !c.photo)).toBe(true);
  const first = list.findIndex((c) => !c.photo); expect(list.slice(first).every((c) => !c.photo)).toBe(true);
});

describe('what counts as on their map', () => {
  const at = async () => (await closerPlaces(HENLEY)).list.find((c) => c.place.name === SEM)!.place.lonlat;
  test('a saved visit, but not a wish', async () => {
    const db = await getDb(), [lon, lat] = await at();
    const add = (id: string, wish: number) => db.runAsync("INSERT INTO discoveries (id, user_id, title, category, lat, lon, visited_at, created_at, updated_at, wish) VALUES (?, 'local', 'x', 'beach', ?, ?, 1, 1, 1, ?)", id, lat, lon, wish);
    await add('w', 1); expect(await names(HENLEY)).toContain(SEM);
    await add('v', 0); expect(await names(HENLEY)).not.toContain(SEM);
    expect((await closerPlaces(HENLEY)).been).toBe(1);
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
    const id = (await closerPlaces(HENLEY)).list[0].place.id;
    await sayBeen(id); expect((await closerPlaces(HENLEY)).list.map((c) => c.place.id)).not.toContain(id);
    await sayBeen(id, false); expect((await closerPlaces(HENLEY)).list[0].place.id).toBe(id);
  });
});
