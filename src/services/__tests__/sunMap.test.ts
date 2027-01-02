/** The main map goes by the sun where the phone is: the daytime map until it sets, the lit one after. */
const mockKept: Record<string, unknown> = {};
let front = 'active'; const hears = new Set<(s: string) => void>();
jest.mock('react-native', () => ({ Platform: { OS: 'android', select: (o: any) => o.android }, useColorScheme: () => 'light', StyleSheet: { create: (x: any) => x }, AppState: { get currentState() { return front; }, addEventListener: (_: string, f: any) => { hears.add(f); return { remove: () => hears.delete(f) }; } } }));
let sync: { sub: (f: () => void) => () => void; get: () => unknown }[] = [];
jest.mock('react', () => ({ ...jest.requireActual('react'), useSyncExternalStore: (sub: any, get: any) => { sync.push({ sub, get }); return get(); } }));
let last: [number, number] | null = null; const lastKnownPlace = jest.fn(async () => last);
jest.mock('../exploreActions', () => ({ lastKnownPlace }));
jest.mock('../../config/release', () => ({ SHOW: { posterMaps: true } }));
jest.mock('../../data/db', () => ({ kvGet: async (k: string, d: unknown) => mockKept[k] ?? d, kvSet: async (k: string, v: unknown) => { mockKept[k] = v; } }));
const ADELAIDE: [number, number] = [138.6, -34.93], LONDON: [number, number] = [-0.12, 51.5];
const load = () => ({ sun: require('../sunMap') as typeof import('../sunMap'), map: require('../../state/mapState') as typeof import('../../state/mapState'), poster: require('../posterMap') as typeof import('../posterMap') });
beforeEach(() => { jest.resetModules(); jest.useFakeTimers(); delete mockKept['map:light']; clock(10.5); front = 'active'; hears.clear(); sync = []; last = null; lastKnownPlace.mockClear(); });
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });
/** the phone's clock, so many hours ahead of Greenwich, wherever the tests run */
const clock = (ahead: number) => jest.spyOn(Date.prototype, 'getHours').mockImplementation(function (this: Date) { return new Date(this.getTime() + ahead * 3_600_000).getUTCHours(); });
const noon = '2026-12-31T02:30:00Z', evening = '2026-12-31T10:10:00Z'; // in Adelaide: one o'clock, and twenty to nine

test('it turns by itself at six in the evening, the sun still up, and again at sunrise, with the map open all along', async () => {
  const { sun, map } = load(); map.mapState.userPos = ADELAIDE; jest.setSystemTime(new Date('2026-12-31T07:10:00Z'));
  expect(sun.useSunDown(true)).toBe(false); const turned: unknown[] = [], off = sync[0].sub(() => turned.push(sync[0].get()));
  await jest.advanceTimersByTimeAsync(30 * 60_000); expect(turned).toEqual([true]);
  await jest.advanceTimersByTimeAsync(13 * 3_600_000); expect(turned).toEqual([true, false]);
  off(); expect(jest.getTimerCount()).toBe(0);
});
test('coming back to the app after sunset, it has turned at once', async () => {
  const { sun, map } = load(); map.mapState.userPos = ADELAIDE; jest.setSystemTime(new Date(noon)); sun.useSunDown(true); let n = 0; sync[0].sub(() => n++);
  jest.setSystemTime(new Date(evening)); hears.forEach((f) => f('active')); await jest.advanceTimersByTimeAsync(0); expect(sync[0].get()).toBe(true); expect(n).toBe(1);
});
test('no position yet: the last one the phone knew, and before that, or with none, its clock', async () => {
  const { sun } = load(); jest.setSystemTime(new Date(noon)); last = LONDON; // the phone's clock is set to somewhere else
  const first = sun.useSunDown(true); expect(first).toBe(!require('../../core/sun').upByClock(new Date()));
  sync[0].sub(() => {}); await jest.advanceTimersByTimeAsync(0); expect(sync[0].get()).toBe(true); // half past two at night in London
  expect(lastKnownPlace).toHaveBeenCalledTimes(1);
});
test('a map that isn’t the main one asks nothing and watches nothing', () => { const { sun } = load(); expect(sun.useSunDown(false)).toBe(false); sync[0].sub(() => {}); expect(jest.getTimerCount()).toBe(0); expect(lastKnownPlace).not.toHaveBeenCalled(); });
test('something to do first is waited for, but never for long', async () => {
  const { sun, map } = load(); map.mapState.userPos = ADELAIDE; jest.setSystemTime(new Date(noon)); sun.useSunDown(true); sync[0].sub(() => {});
  const undo = sun.beforeTurning(() => new Promise(() => {})); jest.setSystemTime(new Date(evening)); sun.lookAtSun();
  await jest.advanceTimersByTimeAsync(5000); expect(sync[0].get()).toBe(false); await jest.advanceTimersByTimeAsync(20_000); expect(sync[0].get()).toBe(true); undo();
});
test('which map: day by day in the colours they have, also with the app dark; lit after sunset; and one picked by hand turns in the evening too', () => {
  const { posterOf, posterFor, litPoster } = load().poster, at = (picked: any, colours: string, dark: boolean, down: boolean) => posterOf(picked, colours, dark, 'sun', down);
  for (const none of [null, 'auto']) for (const dark of [false, true]) {
    expect(at(none, 'gulf', dark, false)).toBe(posterFor('gulf')); expect(at(none, 'earth', dark, false)).toBe(posterFor('red'));
    expect(at(none, 'gulf', dark, true)).toBe(litPoster(posterFor('gulf'))); expect(at(none, 'afterdark', dark, false)).toBe(litPoster(posterFor('dark')));
  }
  expect(at(null, 'earth', true, true)).toBe(litPoster(posterFor('red', true))); // as it was
  for (const down of [false, true]) { expect(at('gulf', 'earth', true, down)).toBe(down ? litPoster(posterFor('gulf')) : posterFor('gulf')); expect(at('dark', 'gulf', false, down)).toBe(litPoster(posterFor('dark'))); expect(at('plain', 'gulf', false, down)).toBeNull(); }
  // every other map is as it was, whatever the sun does
  for (const down of [false, true]) { expect(posterOf(null, 'gulf', true, false, down)).toBe(posterFor('night')); expect(posterOf(null, 'gulf', true, true, down)).toBe(litPoster(posterFor('gulf'))); }
});

test('always day or always night, if they like: at once, kept on the phone, and for every look', async () => {
  const { sun, map, poster } = load(); map.mapState.userPos = ADELAIDE; jest.setSystemTime(new Date(noon)); expect(sun.useSunDown(true)).toBe(false); let n = 0; sync[0].sub(() => n++);
  await sun.setMapLight('night'); await jest.advanceTimersByTimeAsync(0); expect([sync[0].get(), n, mockKept['map:light']]).toEqual([true, 1, 'night']);
  jest.setSystemTime(new Date(evening)); await sun.setMapLight('day'); await jest.advanceTimersByTimeAsync(0); expect(sync[0].get()).toBe(false);
  await sun.setMapLight('auto'); await jest.advanceTimersByTimeAsync(0); expect(sync[0].get()).toBe(true);
  const { posterOf } = poster;
  for (const picked of [null, 'auto', 'gulf', 'red', 'dark'] as const) for (const colours of ['gulf', 'earth', 'afterdark']) for (const dark of [false, true]) for (const down of [false, true]) {
    expect(posterOf(picked, colours, dark, 'sun', down, 'night')).toMatchObject({ lit: true, look: { night: true } });
    const day = posterOf(picked, colours, dark, 'sun', down, 'day')!; expect([day.lit, day.look.id === 'dark']).toEqual([undefined, false]); // (Red Earth's day is a deep one)
  }
});
test('the choice is still there when the app opens again', async () => {
  mockKept['map:light'] = 'night'; const { sun, map } = load(); map.mapState.userPos = ADELAIDE; jest.setSystemTime(new Date(noon)); sun.useSunDown(true); sync[0].sub(() => {});
  sun.useMapLight(); await jest.advanceTimersByTimeAsync(0); expect(sync[0].get()).toBe(true);
});
