/** The map following somebody (FollowCamera.tsx), a position at a time. */
import type { FollowMove } from '../FollowCamera';
let pos: any, cells: any[] = [], i = 0, app = 'active'; const hears = new Set<(s: string) => void>(); let todo: (() => void)[] = [];
const cell = (make: () => any) => { const n = i++; return (cells[n] ??= { v: make() }); };
jest.mock('react', () => ({
  useRef: (v: any) => cell(() => ({ current: v })).v,
  useEffect: (f: () => any, deps: any[]) => { const c = cell(() => null); if (!c.deps || deps.some((d, k) => !Object.is(d, c.deps[k]))) { c.deps = deps; todo.push(() => { c.off?.(); c.off = f(); }); } },
}));
let asked: string[] = []; const mockPhone = { OS: 'android' };
jest.mock('react-native', () => ({ Platform: mockPhone, AppState: { get currentState() { return app; }, addEventListener: (_: string, f: any) => { hears.add(f); return { remove: () => hears.delete(f) }; } } }));
jest.mock('@maplibre/maplibre-react-native', () => ({ useCurrentPosition: () => pos, LocationManager: { addListener: (f: any) => { if (pos) f(pos); }, removeListener() {}, stop: () => asked.push('stop'), start: () => asked.push('start') } }));
let track: any[] = []; jest.mock('../../state/store', () => ({ store: { get: () => ({ recording: {}, live: { track } }) } }));
const { FollowCamera, STEP_MS } = require('../FollowCamera') as typeof import('../FollowCamera');

const LAT = -34.97, east = (m: number): [number, number] => [138.72 + m / 91_200, LAT];
let high = 15.5, t = 0, moves: FollowMove[] = [], held = false, centre: [number, number], props: any;
const draw = (more: any = {}) => { props = { ...props, ...more }; i = 0; FollowCamera(props); const now = todo; todo = []; now.forEach((f) => f()); };
const fix = (at: [number, number], o: any = {}) => { t += 1000; pos = { timestamp: t, coords: { longitude: at[0], latitude: at[1], accuracy: 5, speed: 20, heading: 90, ...o } }; draw(); };
beforeEach(() => { pos = undefined; cells = []; todo = []; app = 'active'; hears.clear(); track = [east(-40), east(0)]; t = 1e12; moves = []; held = false; high = 15.5; centre = east(0); props = { at: () => centre, zoom: () => high, held: () => held, move: (m: FollowMove) => { moves.push(m); centre = m.center as any; }, again: 0, shown: true, still: false }; });

test('from the first moment: to the newest place of the trip, turned the way it went; then one movement a position, as long as the car takes, and never a height', () => {
  draw(); expect(moves).toEqual([{ center: east(0), bearing: 90, duration: STEP_MS }]);
  for (let k = 1; k <= 5; k++) fix(east(20 * k)); expect(moves).toHaveLength(6); for (const m of moves) { expect(Object.keys(m).sort()).toEqual(['bearing', 'center', 'duration']); expect(m.duration).toBe(STEP_MS); }
});
test('a position that doesn’t say which way, or a stop at the lights, never turns the map north', () => {
  draw(); fix(east(20)); fix(east(40), { heading: null }); fix(east(60), { heading: 0, speed: null }); fix(east(61), { heading: 0, speed: 0 }); fix(east(61), { heading: null, speed: 0 });
  expect(new Set(moves.map((m) => m.bearing))).toEqual(new Set([90]));
});
test('standing still: nothing moves, though the position wanders', () => {
  draw(); fix(east(20)); fix(east(40)); for (let k = 0; k < 12; k++) fix(east(40), { speed: 0, heading: null }); const n = moves.length;
  for (let k = 0; k < 60; k++) fix(east(40 + (k % 3) * 4), { speed: 0.2, heading: null }); expect(moves).toHaveLength(n); fix(east(70)); expect(moves).toHaveLength(n + 1);
});
test('a hand on the map: nothing moves until it is off, and then it goes on from there', () => {
  draw(); fix(east(20)); held = true; fix(east(40)); fix(east(60)); expect(moves).toHaveLength(2); held = false; draw({ again: 1 }); expect(moves).toHaveLength(3); expect(moves[2]).toEqual({ center: east(60), bearing: 90, duration: STEP_MS });
});
test('another page, or the app away: nothing at all; on coming back it is there at once, without a flight', () => {
  draw(); fix(east(20)); draw({ shown: false }); fix(east(40)); expect(moves).toHaveLength(2); draw({ shown: true }); expect(moves.slice(2)).toEqual([{ center: east(40), bearing: 90, duration: 0 }]);
  app = 'background'; fix(east(60)); fix(east(80)); expect(moves).toHaveLength(3); app = 'active'; hears.forEach((f) => f('active')); expect(moves.slice(3)).toEqual([{ center: east(80), bearing: 90, duration: 0 }]);
});
test('far away, or with less movement asked for: there at once, as the car is', () => {
  centre = east(9000); draw(); expect(moves[0].duration).toBe(0); fix(east(20)); expect(moves[1].duration).toBe(STEP_MS); fix(east(900)); expect(moves[2].duration).toBe(0);
  high = 10; centre = east(-4000); fix(east(920)); expect(moves[3].duration).toBe(STEP_MS); // from high up that is close by
  draw({ still: true }); fix(east(940)); expect(moves[4].duration).toBe(0);
});
test('"Follow my location" pressed: a position the map library still holds from before never pulls the map back, the next one is followed', () => {
  track = []; asked = []; fix(east(-9000)); moves = []; cells = []; todo = []; // put up afresh, with that one waiting for it
  const held = pos; pos = undefined; i = 0; props = { ...props, pressed: 1 }; FollowCamera(props); pos = held; const now = todo; todo = []; now.forEach((f) => f()); draw();
  expect(moves).toEqual([]); expect(asked).toEqual(['stop', 'start']); // Android asks afresh: with Location off at the time, it had only been overhearing
  fix(east(10)); expect(moves.map((m) => m.center)).toEqual([east(10)]); draw(); expect(asked).toHaveLength(2);
  mockPhone.OS = 'ios'; draw({ pressed: 2 }); expect(asked).toHaveLength(2); mockPhone.OS = 'android';
});
test('the car and the map go together', () => { const s: string = require('fs').readFileSync(require('path').join(__dirname, '../MapPeople.tsx'), 'utf8'); expect(s).toContain(`}, ${STEP_MS} / steps);`); expect(s).toContain('> 0.003) { put(to); return; }'); });
