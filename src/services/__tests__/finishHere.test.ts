/** One finish where directions end (Kara, 2 January: directions over, and the trip still recording on the map). The app's own recording and database; a made-up drive. */
import { readFileSync } from 'fs';
import { m as metres } from '../../core/__tests__/helpers';

const g = globalThis as any;
g.fetch = jest.fn(async () => { throw new TypeError('Network request failed'); });
jest.mock('expo-sensors', () => ({ Pedometer: { isAvailableAsync: async () => false } }), { virtual: true });
require('react-native').Platform.OS = 'android';
Object.assign(((require('expo-location'), g.__loc)), { started: false, options: null, geofence: null, foreground: true, failStart: false });
require('expo-location').watchPositionAsync = async () => ({ remove() {} });
const T = require('../tracking') as typeof import('../tracking'), { getDb } = require('../../data/db') as typeof import('../../data/db'), { store } = require('../../state/store') as typeof import('../../state/store');
const H = require('../finishHere') as typeof import('../finishHere'), G = require('../guidance') as typeof import('../guidance');
const send = async (n: number) => { const t0 = Date.now(); await g.__tasks.get('rlt-location-recording')({ data: { locations: Array.from({ length: n }, (_, i) => { const [lon, lat] = metres(i * 15, 0); return { timestamp: t0 + i, coords: { latitude: lat, longitude: lon, accuracy: 6, speed: 15, heading: 90 } }; }) }, error: null }); };
const row = async (id: string) => (await (await getDb()).getFirstAsync<any>('SELECT status, purpose, (SELECT COUNT(*) FROM points WHERE journey_id = journeys.id) n FROM journeys WHERE id = ?', id))!;
const begin = async () => { await T.startJourney('driver'); await send(40); return store.get().recording!.journeyId; };
afterEach(async () => { G.endGuidance(); if (store.get().recording) await T.finishJourney(); });

test('what can be finished there: by hand, by itself, for work, paused, a walk; not one that may be no trip at all', () => {
  const r = (o: object) => ({ journeyId: 'x', state: 'recording', seg: 0, startedAt: 0, role: 'driver', ...o }) as any;
  expect([null, r({}), r({ auto: { phase: 'driving' } }), r({ state: 'paused' }), r({ activity: 'walk' }), r({ auto: { phase: 'checking' } })].map(H.toFinish)).toEqual([null, 'trip', 'trip', 'trip', 'walk', null]);
});
test('ending the directions never ends the recording; Finish saves all of it', async () => {
  const id = await begin(); await (await getDb()).runAsync("UPDATE journeys SET purpose = 'work' WHERE id = ?", id);
  G.startGuidance({ name: 'There', to: metres(3000, 0) }, { line: [metres(0, 0), metres(3000, 0)], distance: 3000, duration: 200, steps: [{ turn: 'start', at: 0 }, { turn: 'arrive', at: 3000 }], notices: [], by: 'x', credit: '', at: 0 } as any, { by: null });
  G.endGuidance(); expect(store.get().recording?.journeyId).toBe(id);
  await H.finishHere(); expect(store.get().recording).toBeNull();
  const kept = await row(id); expect(kept).toMatchObject({ n: 40, purpose: 'work' }); expect(kept.status).not.toBe('recording');
});
test('it can’t be saved: said so, still recording, nothing gone; and the next press saves it', async () => {
  const id = await begin(), db = await getDb(), run = db.runAsync.bind(db), full = jest.spyOn(db, 'runAsync').mockImplementation((async (q: string, ...a: any[]) => { if (/UPDATE journeys SET status/.test(q)) throw new Error('database or disk is full'); return (run as any)(q, ...a); }) as any);
  await expect(H.finishHere()).rejects.toThrow(); full.mockRestore();
  expect(store.get().recording?.journeyId).toBe(id); expect(await row(id)).toMatchObject({ status: 'recording', n: 40 });
  await H.finishHere(); expect(store.get().recording).toBeNull();
});
test('on the page: End with a trip being recorded says so, with Finish right there; the arrival page has both, and nothing finishes by itself', () => {
  const page = readFileSync('src/app/nav/guide.tsx', 'utf8'), part = readFileSync('src/components/FinishTrip.tsx', 'utf8');
  expect(page).toContain('is still being recorded.'); expect(page.match(/<FinishTrip f=\{fin\}/g)).toHaveLength(2); expect(page).toMatch(/if \(was\) setEnded\(was\); else router\.back\(\)/);
  expect(part).toContain("'Keep recording'"); expect(part.match(/finishHere\(\)/g)).toHaveLength(1); expect(part).toMatch(/const save = \(\) => \{[^}]*finishHere\(\)/); expect(part + page).not.toMatch(/discardJourney|\bf(in)?\.save\(\)/);
});
