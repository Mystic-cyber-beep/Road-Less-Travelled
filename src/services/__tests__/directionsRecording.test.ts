/**
 * Directions and the recording at the same time: what is kept of the trip is the same to the last point, with directions
 * running or not. And with the phone locked, when the app gets no readings of its own, directions carry on from the
 * recording's. A made-up drive; the app's own recording, database and directions.
 */
import { LonLat } from '../../core/geo';
import type { Route } from '../../core/navigation';
import type { RouteProvider } from '../routing';
import { m as metres } from '../../core/__tests__/helpers';

jest.setTimeout(60_000);
const g = globalThis as any;
g.fetch = jest.fn(async () => { throw new TypeError('Network request failed'); });
jest.mock('expo-sensors', () => ({ Pedometer: { isAvailableAsync: async () => false } }), { virtual: true });
const T0 = Date.now() - 200_000, N = 180;
const track = Array.from({ length: N }, (_, i) => { const [lon, lat] = metres(i * 15, i > 90 ? (i - 90) * 15 : 0); return { timestamp: T0 + i * 1000, coords: { latitude: lat, longitude: lon, accuracy: 6, speed: 15, heading: 90 } }; });
const at = (i: number): LonLat => [track[i].coords.longitude, track[i].coords.latitude];
// the route goes straight on where the drive turns off, so there is a wrong turn and a new route in the middle of it
const straight: Route = { line: [at(0), metres(3000, 0)], distance: 3000, duration: 200, steps: [{ turn: 'start', at: 0 }, { turn: 'arrive', at: 3000 }], notices: [], by: 'made up', credit: '', at: 0 } as any;
const asked: LonLat[] = [];
const by: RouteProvider = { name: 'made up', onPhone: true, route: async ({ from }: { from: LonLat }) => { asked.push(from); return { ...straight, line: [from, at(N - 1)], distance: 2000, steps: [{ turn: 'start', at: 0 }, { turn: 'arrive', at: 2000 }] } as any; } } as any;

let now = T0; // the phone's two clocks, going at the speed of the drive
jest.spyOn(Date, 'now').mockImplementation(() => now); jest.spyOn(performance, 'now').mockImplementation(() => now - T0 + 5000);

/** The whole trip, saved, with or without directions running beside it: what the phone holds afterwards. */
async function trip(o: { directions: boolean; breaks?: boolean; role?: 'driver' | 'passenger' }) {
  now = T0; jest.resetModules(); require('react-native').Platform.OS = 'android'; require('expo-sqlite').__resetAll();
  Object.assign(((require('expo-location'), g.__loc)), { started: false, options: null, geofence: null, foreground: true, failStart: false });
  require('expo-location').watchPositionAsync = async () => ({ remove() {} }); // locked: nothing comes by itself
  const tracking = require('../tracking') as typeof import('../tracking'), guide = require('../guidance') as typeof import('../guidance'), { getDb } = require('../../data/db') as typeof import('../../data/db');
  if (o.directions) guide.startGuidance({ name: 'There', to: metres(3000, 0) }, straight, { by });
  let broken = !!o.breaks;
  if (broken) guide.subscribeGuidance(() => { if (broken) throw new Error('the screen broke'); });
  await tracking.startJourney(o.role ?? 'driver');
  const id = (await tracking.currentRec())!.journeyId, opts = JSON.stringify(g.__loc.options), phases = new Set<string>();
  const send = (l: any[]) => { now = l[l.length - 1].timestamp + 200; return g.__tasks.get('rlt-location-recording')({ data: { locations: l }, error: null }); };
  for (let i = 0; i < N; i += i % 3 ? 2 : 5) { await send(track.slice(i, i + (i % 3 ? 2 : 5))); phases.add(guide.guidance()?.view.phase ?? 'none'); }
  const said = guide.guidance()?.lines ?? 0;
  broken = false; guide.endGuidance();
  await tracking.finishJourney({ endedAt: track[N - 1].timestamp });
  const db = await getDb();
  const kept = { points: await db.getAllAsync('SELECT seg, t, lat, lon, acc, speed, heading FROM points WHERE journey_id = ? ORDER BY rowid', id), trips: await db.getAllAsync('SELECT status, role, title, purpose FROM journeys'), service: opts };
  await new Promise((r) => setTimeout(r, 60));
  return { kept, phases, said };
}

test('the trip kept is exactly the same with directions running, wrong turn and new route and all', async () => {
  const without = await trip({ directions: false }); expect(without.kept.points).toHaveLength(N);
  asked.length = 0;
  const beside = await trip({ directions: true });
  expect(beside.kept).toEqual(without.kept);
  expect(asked.length).toBeGreaterThan(0); expect([...beside.phases]).toEqual(expect.arrayContaining(['following', 'off']));
  expect(beside.said).toBeGreaterThan(1); // still talking, from the recording's readings alone
});
test('even when the directions break, every point is kept', async () => {
  const without = await trip({ directions: false }), quiet = jest.spyOn(console, 'error').mockImplementation(() => {});
  expect((await trip({ directions: true, breaks: true })).kept).toEqual(without.kept); quiet.mockRestore();
});
