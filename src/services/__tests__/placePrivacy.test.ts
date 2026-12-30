import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { getDb, kvGet, wipePersonalData } from '../../data/db';
import { areaAt, forgetAnswers, nearbyPlace, searchPlaces } from '../geocode';

// a made-up point, not anyone's
const AT: [number, number] = [138.612345, -34.923456];
let asked: string[] = [];
beforeEach(async () => {
  asked = []; forgetAnswers();
  await (await getDb()).runAsync("DELETE FROM kv WHERE k = 'geo:areas'");
  (global as any).fetch = jest.fn(async (u: string) => { asked.push(String(u)); return { ok: true, json: async () => (u.includes('/reverse') ? { address: { suburb: 'Testville', state: 'SA', country: 'Australia' } } : u.includes('photon') ? { features: [] } : []) }; });
});
const exact = () => asked.filter((u) => /-?\d{2,3}\.\d{3,}/.test(decodeURIComponent(u).replace(/polygon_threshold=[\d.]+/, '')));

test('naming a trip, a saved place or your suburb never sends where you are', async () => {
  await nearbyPlace(AT); await areaAt(AT, 14); await areaAt(AT, 10); await searchPlaces('bakery', AT, { pressed: true });
  expect(asked.length).toBeGreaterThanOrEqual(4);
  expect(exact()).toEqual([]);
}, 20_000);

test('the same area is asked about once, even after the app restarts, and is gone when all data is deleted', async () => {
  expect((await nearbyPlace(AT))?.place).toBe('Testville');
  forgetAnswers(); // what a restart forgets
  expect((await nearbyPlace([AT[0] + 0.001, AT[1]]))?.place).toBe('Testville');
  expect(asked.length).toBe(1);
  await wipePersonalData();
  expect(await kvGet('geo:areas', null)).toBeNull();
  forgetAnswers();
  await nearbyPlace([138.71, -34.91]);
  expect((await kvGet<[string, unknown][]>('geo:areas', [])).length).toBe(1);
}, 20_000);

test('a slow or refusing map service gives no name, never an error', async () => {
  (global as any).fetch = jest.fn(async () => ({ ok: false, status: 429 }));
  await expect(nearbyPlace(AT)).resolves.toBeNull();
  (global as any).fetch = jest.fn(async () => { throw new Error('offline'); });
  await expect(nearbyPlace(AT)).resolves.toBeNull();
}, 20_000);

test('no other file talks to the address service', () => {
  const files = (readdirSync('src', { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !f.includes('__tests__'));
  const by = files.filter((f) => /nominatim\.openstreetmap\.org|reverseGeocodeAsync|[^e]geocodeAsync/.test(readFileSync(join('src', f), 'utf8')) && !/^services\/geocode\.ts$/.test(f.replace(/\\/g, '/')));
  expect(by).toEqual([]);
});
