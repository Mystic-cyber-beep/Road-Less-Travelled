/**
 * Adventures progress only from real activity: a recorded drive ending at a lookout, new streets,
 * a place saved in Discoveries. Runs the app's own recording, processing and challenge code.
 */
import { drive, m as at, way } from '../../core/__tests__/helpers';
import { GpsPoint } from '../../core/matcher';
import { Way } from '../../core/roads';

jest.setTimeout(60_000);
const g = globalThis as any;

const WAYS: Way[] = [
  way(201, [[0, 0], [1500, 0]], { nodes: [1, 2], nm: 'Ridge Road' }),
  way(202, [[1500, 0], [1500, 900]], { nodes: [2, 3], nm: 'Summit Lane' }),
  way(203, [[0, 0], [0, -800]], { nodes: [1, 4], nm: 'Gully Road' }),
];
const roads = { elements: WAYS.map((w) => ({ type: 'way', id: w.id, nodes: w.n, tags: { highway: 'residential', name: w.nm }, geometry: w.c.map(([lon, lat]) => ({ lon, lat })) })) };
const lookout = at(1520, 880);
const places = { elements: [{ type: 'node', id: 77, lat: lookout[1], lon: lookout[0], tags: { tourism: 'viewpoint', name: 'Summit Lookout' } }] };

g.fetch = jest.fn(async (url: string, init?: any) => {
  const body = decodeURIComponent(String(init?.body ?? '') + url);
  if (body.includes('viewpoint')) return { ok: true, status: 200, json: async () => places };
  if (url.includes('overpass') || url.includes('interpreter')) return { ok: true, status: 200, json: async () => roads };
  if (url.includes('nominatim')) return { ok: true, status: 200, json: async () => ({ address: { suburb: 'Norton Summit', state: 'South Australia' } }) };
  return { ok: false, status: 404, json: async () => ({}) };
});

const toLocations = (pts: GpsPoint[]) => pts.map((p) => ({ timestamp: p.t, coords: { latitude: p.lat, longitude: p.lon, accuracy: 5, speed: p.speed ?? 14, heading: null } }));
async function deliver(pts: GpsPoint[]) {
  const task = g.__tasks.get('rlt-location-recording');
  for (let i = 0; i < pts.length; i += 10) await task({ data: { locations: toLocations(pts.slice(i, i + 10)) }, error: null });
}

test('a starter adventure fills in from a real drive and a saved place, then completes once', async () => {
  require('expo-sqlite').__resetAll();
  jest.resetModules();
  const tracking = require('../tracking') as typeof import('../tracking');
  const processing = require('../processing') as typeof import('../processing');
  const ch = require('../challenges') as typeof import('../challenges');
  const disc = require('../discoveries') as typeof import('../discoveries');
  const { store } = require('../../state/store') as typeof import('../../state/store');

  const L = require('../../core/challenges').STARTERS.lookouts;
  // Lookout Hunter, with a 2 km new-road step so one test drive can finish it
  await ch.startChallenge('starter', { ...L, days: null, starter: 'lookouts', steps: [L.steps[0], { kind: 'new_road_km', goal: 2 }, L.steps[2]] }, 1_699_000_000_000);
  let [c] = await ch.listChallenges();
  expect(c.starter).toBe('lookouts');
  expect((await ch.activitySince(c.started_at)).visits.lookout ?? 0).toBe(0);

  // drive along Ridge Road and up Summit Lane, ending at the lookout
  await tracking.startJourney('driver');
  await deliver(drive([[0, 0], [1500, 0], [1500, 880]], { noise: 4, seed: 5 }));
  const id = await tracking.finishJourney();
  expect(await processing.processJourney(id!, { quiet: true })).toBe('complete');

  let a = await ch.activitySince(c.started_at);
  expect(a.visits.lookout).toBe(1);
  expect(a.newRoadKm).toBeGreaterThan(2);
  expect(a.newStreets).toBe(2);
  [c] = await ch.listChallenges();
  expect(c.completed_at).toBeNull(); // still needs a second lookout and a photo

  // saving a different lookout with a photo finishes it
  await disc.saveDiscovery({ title: 'Quarry Lookout', note: null, category: 'lookout', lat: -34.9, lon: 138.7, visited_at: Date.now(), photos: [{ local: 'file:///p.jpg' }], shared: false });
  a = await ch.activitySince(c.started_at);
  expect(a.visits.lookout).toBe(2);
  expect(a.placesWithPhoto).toBe(1);
  // saving the place completed it (and announced it); checking again announces nothing
  expect(await ch.checkChallenges(false)).toEqual([]);
  [c] = await ch.listChallenges();
  expect(c.completed_at).toBeGreaterThan(0);

  expect(store.get().recording).toBeNull();
  await processing.deleteJourney(id!);
  a = await ch.activitySince(c.started_at);
  expect(a.visits.lookout).toBe(1); // the stop went with the journey
  expect(a.newRoadKm).toBe(0);
});

afterAll(() => new Promise((r) => setTimeout(r, 1700))); // let the debounced widget refresh finish
