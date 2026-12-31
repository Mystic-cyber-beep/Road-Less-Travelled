import { LonLat } from '../../core/geo';
import { FOLLOW, LEAVE_ALONE, beginFollow, followed, whenLeftAlone } from '../followMe';

beforeEach(() => jest.useFakeTimers()); afterEach(() => jest.useRealTimers());
const here: LonLat = [138.8, -34.9];
/** a map that, like the real one, stops any other movement the moment its own following begins, and then keeps the height it has. `lose`: this many requests to come closer come to nothing */
function map(zoom: number, { find = async () => null, lose = 0, front = true }: { find?: () => Promise<LonLat | null>; lose?: number; front?: boolean } = {}) {
  const heard = new Set<() => void>();
  const m = { zoom, live: null as LonLat | null, following: false, did: [] as string[], moving: null as any, front, open() { m.front = true; [...heard].forEach((f) => f()); }, away() { m.front = false; } };
  const stop = beginFollow({ zoom: () => m.zoom, live: () => m.live, find, front: () => m.front, whenFront: (f) => { heard.add(f); return () => { heard.delete(f); }; },
    go: () => { m.did.push('closer'); if (!m.front || lose-- > 0) return; m.moving = setTimeout(() => { m.zoom = FOLLOW.to; }, FOLLOW.ms); }, track: () => { clearTimeout(m.moving); m.following = true; m.did.push('follow'); } });
  return { m, heard, off: () => stop() };
}
const LONG = 60_000;
test('a drive begun from the wide opening view is followed from the street, not from the sky', () => {
  const { m } = map(9); m.live = here; jest.advanceTimersByTime(FOLLOW.look + FOLLOW.ms + 200);
  expect(m).toMatchObject({ zoom: FOLLOW.to, following: true, did: ['closer', 'follow'] });
});
test('already close: followed at once, at the height somebody chose', () => { const { m } = map(16.2); expect(m).toMatchObject({ zoom: 16.2, following: true, did: ['follow'] }); });
test('nobody knows where they are yet: the map waits, then goes to the first position, or to where the phone finds them', async () => {
  const a = map(6); jest.advanceTimersByTime(30_000); expect(a.m.did).toEqual([]); a.m.live = here; jest.advanceTimersByTime(3000); expect(a.m.did).toEqual(['closer', 'follow']);
  const b = map(6, { find: async () => here }); await Promise.resolve(); await Promise.resolve(); jest.advanceTimersByTime(3000); expect(b.m.did).toEqual(['closer', 'follow']);
});
test('a hand on the map, or the end of the trip, calls it off', () => {
  const { m, off } = map(9, { lose: 9 }); m.live = here; jest.advanceTimersByTime(FOLLOW.look + 100); off(); jest.advanceTimersByTime(LONG); expect(m.following).toBe(false); expect(m.did).toEqual(['closer']); expect(jest.getTimerCount()).toBe(0);
});
test('the map didn’t hear: it is asked again, and only followed once it is really close', () => {
  for (const lose of [1, 2]) { const { m } = map(9, { lose }); m.live = here; jest.advanceTimersByTime(LONG); expect(m).toMatchObject({ zoom: FOLLOW.to, following: true, did: [...Array(lose + 1).fill('closer'), 'follow'] }); }
});
test('it never comes closer: after three goes it follows anyway', () => {
  const { m } = map(9, { lose: 99 }); m.live = here; jest.advanceTimersByTime(LONG); expect(m).toMatchObject({ zoom: 9, following: true, did: ['closer', 'closer', 'closer', 'follow'] });
});
test('a drive that began by itself with the app away: nothing at all until the app is opened, then from the street', () => {
  const { m, heard } = map(9, { front: false }); m.live = here; jest.advanceTimersByTime(3_600_000); expect(m.did).toEqual([]); expect(jest.getTimerCount()).toBe(0);
  m.open(); jest.advanceTimersByTime(3000); expect(m).toMatchObject({ zoom: FOLLOW.to, following: true, did: ['closer', 'follow'] }); expect(heard.size).toBe(0);
});
test('the app is left half way in: it is asked again on coming back, and that isn’t counted against it', () => {
  const { m } = map(9, { lose: 1 }); m.live = here; jest.advanceTimersByTime(FOLLOW.look + 100); m.away(); jest.advanceTimersByTime(600_000); expect(m.following).toBe(false);
  m.open(); jest.advanceTimersByTime(3000); expect(m).toMatchObject({ zoom: FOLLOW.to, following: true });
});

test('only a real trip is followed: not one the phone is still making up its mind about', () => {
  const r = { journeyId: 'a', state: 'recording' as const, role: 'driver' as const, activity: undefined };
  expect(followed(null)).toBe(false); expect(followed(r)).toBe(true); expect(followed({ ...r, state: 'paused' })).toBe(false);
  expect(followed({ ...r, phase: 'checking' })).toBe(false); expect(followed({ ...r, phase: 'driving' })).toBe(true); expect(followed({ ...r, phase: 'walking' })).toBe(true);
});
test('a map somebody has just moved is left alone for a minute after the last time they touch it', () => {
  jest.setSystemTime(1_000_000_000); let touched = -Infinity, n = 0;
  whenLeftAlone(() => touched, () => n++); expect(n).toBe(1); // untouched: at once
  touched = Date.now() - 20_000; whenLeftAlone(() => touched, () => n++); jest.advanceTimersByTime(30_000); expect(n).toBe(1);
  touched = Date.now(); jest.advanceTimersByTime(LEAVE_ALONE - 100); expect(n).toBe(1); jest.advanceTimersByTime(200); expect(n).toBe(2);
  touched = Date.now(); whenLeftAlone(() => touched, () => n++)(); jest.advanceTimersByTime(LONG * 5); expect(n).toBe(2); expect(jest.getTimerCount()).toBe(0);
});
test('the screen keeps to those rules, and shows the right photos the moment a trip is finished', () => {
  const s: string = require('fs').readFileSync(require('path').join(__dirname, '../../app/(tabs)/index.tsx'), 'utf8');
  expect(s).toMatch(/if \(followed\(recording\)\) return whenLeftAlone\(\(\) => mapState\.touchedAt/);
  expect(s).toMatch(/if \(!recording && viewRef\.current\) setSeen\(/);
  const m: string = require('fs').readFileSync(require('path').join(__dirname, '../../components/ExploreMap.tsx'), 'utf8'); expect(m).toMatch(/if \(e\.nativeEvent\.userInteraction\) mapState\.touchedAt = Date\.now\(\)/);
});
