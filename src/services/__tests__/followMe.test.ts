import { LonLat } from '../../core/geo';
import { FOLLOW, LEAVE_ALONE, beginFollow, followed, follower } from '../followMe';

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

describe('pressed for, and the phone has said where they are', () => {
  const press = (zoom: number, at: LonLat, o: { live?: LonLat; lose?: number } = {}) => {
    const m = { zoom, at, did: [] as unknown[] }; let lose = o.lose ?? 0;
    beginFollow({ here, zoom: () => m.zoom, at: () => m.at, live: () => o.live ?? null, find: async () => { m.did.push('asked again'); return null; }, front: () => true, whenFront: () => () => {},
      go: (p) => { m.did.push(p); if (lose-- > 0) return; setTimeout(() => { m.at = p; m.zoom = Math.max(m.zoom, FOLLOW.to); }, FOLLOW.ms); }, track: () => { m.did.push('follow'); } });
    jest.advanceTimersByTime(LONG); return m.did;
  };
  const AWAY: LonLat = [138.7, -35.2];
  test('the map goes there first, also when it is already close in, and the phone isn’t asked twice', () => { expect(press(8, AWAY)).toEqual([here, 'follow']); expect(press(16, AWAY)).toEqual([here, 'follow']); });
  test('it didn’t hear: sent again, three times at most', () => { expect(press(16, AWAY, { lose: 1 })).toEqual([here, here, 'follow']); expect(press(16, AWAY, { lose: 99 })).toEqual([here, here, here, 'follow']); });
  test('already there: followed at once. On a trip, its own newest position counts', () => { expect(press(16, here)).toEqual(['follow']); expect(press(16, AWAY, { live: here })).toEqual(['follow']); });
});

test('only a real trip is followed: not one the phone is still making up its mind about', () => {
  const r = { journeyId: 'a', state: 'recording' as const, role: 'driver' as const, activity: undefined };
  expect(followed(null)).toBe(false); expect(followed(r)).toBe(true); expect(followed({ ...r, state: 'paused' })).toBe(false);
  expect(followed({ ...r, phase: 'checking' })).toBe(false); expect(followed({ ...r, phase: 'driving' })).toBe(true); expect(followed({ ...r, phase: 'walking' })).toBe(true);
});
describe('who decides whether it follows', () => {
  const byHand = { journeyId: 'a', state: 'recording' as const, role: 'driver' as const, activity: undefined }, byItself = { ...byHand, phase: 'driving' };
  const set = () => { const said: boolean[] = [], f = follower((on) => said.push(on)); return { said, f }; };
  beforeEach(() => jest.setSystemTime(1_000_000_000));
  test('a trip begun by hand is followed at once, and never pulled back after somebody drags the map away', () => {
    const { said, f } = set(); f.touch(); f.set(true); f.trip(byHand); f.touch(); f.set(false); jest.advanceTimersByTime(LONG * 10);
    expect(said[said.length - 1]).toBe(false); expect(jest.getTimerCount()).toBe(0);
    const again = set(); again.f.trip(byHand); expect(again.said).toEqual([true]); // the app opened in the middle of one
  });
  test('one that began by itself: at once on a map nobody has touched, else a minute after they last did', () => {
    const a = set(); a.f.trip(byItself); expect(a.said).toEqual([true]);
    const b = set(); b.f.touch(); jest.advanceTimersByTime(20_000); b.f.trip(byItself); jest.advanceTimersByTime(LEAVE_ALONE - 20_100); expect(b.said).toEqual([]); jest.advanceTimersByTime(200); expect(b.said).toEqual([true]);
  });
  test('they touch the map again while it waits: it is theirs, and the follow button brings it back', () => {
    const { said, f } = set(); f.touch(); f.trip(byItself); jest.advanceTimersByTime(10_000); f.touch(); jest.advanceTimersByTime(LONG * 10); expect(said).toEqual([]); expect(jest.getTimerCount()).toBe(0); f.set(true); expect(said).toEqual([true]);
  });
  test('anything that says whether to follow ends the waiting: a place opened, everyone seen, a destination, the trip over', () => {
    for (const end of [(f: any) => f.set(false), (f: any) => f.set(true), (f: any) => f.trip(null), (f: any) => f.stop()]) { const { said, f } = set(); f.touch(); f.trip(byItself); end(f); const n = said.length; jest.advanceTimersByTime(LONG * 10); expect(said).toHaveLength(n); expect(jest.getTimerCount()).toBe(0); }
  });
  test('still checking, or paused: nothing', () => { const { said, f } = set(); f.trip({ ...byItself, phase: 'checking' }); f.trip({ ...byItself, state: 'paused' }); jest.advanceTimersByTime(LONG * 10); expect(said).toEqual([]); });
});
test('the screen keeps to those rules, and shows the right photos the moment a trip is finished', () => {
  const src = (p: string): string => require('fs').readFileSync(require('path').join(__dirname, '../..', p), 'utf8'), s = src('app/(tabs)/index.tsx'), m = src('components/ExploreMap.tsx');
  expect(s.match(/setFollowing\(/g)).toHaveLength(1); expect(s).toMatch(/follower\(\(on\) => \{ if \(on\) hold\.letGo\(\); setFollowing\(on\); \}\)/); expect(s).toMatch(/follows\.trip\(recording\)/); // nothing goes round it
  expect(s.match(/router\.push\('\/search'\)/g)).toHaveLength(1); expect(s).toMatch(/onTouched=\{\(\) => \{ hold\.letGo\(\); follows\.touch\(\); \}\}/);
  expect(s).toMatch(/if \(!recording && viewRef\.current\) setSeen\(/);
  expect(m).toMatch(/if \(e\.nativeEvent\.userInteraction\) p\.onTouched\?\.\(\)/);
});
test('how close the map is, is asked of this map and no other', () => {
  const m: string = require('fs').readFileSync(require('path').join(__dirname, '../../components/ExploreMap.tsx'), 'utf8'), follow = m.slice(m.indexOf('const [tracking'), m.indexOf('useImperativeHandle('));
  expect(follow).not.toMatch(/mapState/); expect(follow).toMatch(/zoom: \(\) => own\.current\.zoom/); expect(m).toMatch(/own\.current = \{ center: [^}]*zoom: e\.nativeEvent\.zoom/);
});
describe('the map tilts while it follows (a poster map or the plain one, "Remove animations" on or off)', () => {
  /** like the real one: any movement the app asks for ends the map's own following, and says so */
  const tilting = (zoom: number, front = true) => {
    const m = { zoom, front, following: true, lean: 0, lost: 0, did: [] as string[], open: null as (() => void) | null }; let t: any;
    const moved = (what: string, end: () => void, ms: number) => { if (m.following) m.lost++; m.did.push(what); clearTimeout(t); t = setTimeout(end, ms); };
    m.following = false; // ExploreMap puts it aside first
    const off = beginFollow({ zoom: () => m.zoom, live: () => here, find: async () => null, front: () => m.front, whenFront: (f) => { m.open = f; return () => { m.open = null; }; },
      tilt: () => moved('tilt', () => { m.lean = 38; }, FOLLOW.tilt), go: () => moved('closer', () => { m.zoom = FOLLOW.to; m.lean = 38; }, FOLLOW.ms), track: () => { clearTimeout(t); m.following = true; m.did.push('follow'); } });
    return { m, off };
  };
  test('it tilts, all the way, and then follows again at the same height', () => { const { m } = tilting(16.2); expect(m.following).toBe(false); jest.advanceTimersByTime(FOLLOW.tilt + 200); expect(m).toMatchObject({ zoom: 16.2, lean: 38, following: true, lost: 0, did: ['tilt', 'follow'] }); expect(jest.getTimerCount()).toBe(0); });
  test('from far out, coming closer tilts it too: one movement, not two', () => { const { m } = tilting(9); jest.advanceTimersByTime(3000); expect(m).toMatchObject({ lean: 38, following: true, did: ['closer', 'follow'] }); });
  test('a hand on it, or the trip over, in the middle: it doesn’t start again', () => { const { m, off } = tilting(16.2); jest.advanceTimersByTime(200); off(); jest.advanceTimersByTime(LONG); expect(m.did).toEqual(['tilt']); });
  test('with the app away it waits until it is open', () => { const { m } = tilting(16.2, false); jest.advanceTimersByTime(LONG); expect(m.did).toEqual([]); m.front = true; m.open!(); jest.advanceTimersByTime(FOLLOW.tilt + 200); expect(m).toMatchObject({ lean: 38, following: true }); });
});
test('no movement of the app’s own ends the following by accident: each one either puts it aside first, or says so', () => {
  const src = (p: string): string => require('fs').readFileSync(require('path').join(__dirname, '../..', p), 'utf8'), m = src('components/ExploreMap.tsx'), s = src('app/(tabs)/index.tsx');
  expect(m).toMatch(/\}, \[p\.follow, nearer, lean\]\);/); // a tilt goes through following
  expect(m).toMatch(/tracks\.current = false; setTracking\(false\);/); // put aside before the movement, so its "stopped" isn't taken for a hand
  expect(m).toMatch(/if \(standUp\.current && !p\.follow\)/);
  expect(m).toMatch(/if \(props\.cluster\) \{\s*p\.onFollowChange\?\.\(false\);/);
  expect(s).toMatch(/setFollow\(false\);\s*go\.fitTo\(plan\.explore/); expect(s).toMatch(/if \(c\) \{ setFollow\(false\); go\./); expect(s).toMatch(/if \(!openingRef\.current && !following\.current\) itself\./); expect(s).toMatch(/!hold\.shown\(\) \|\| following\.current\) return;/);
});
describe('a hand on the map while it follows', () => {
  const { hands, HANDS } = require('../followMe') as typeof import('../followMe');
  const set = () => { const s = { zoom: 16, did: [] as any[] }, h = hands({ zoom: () => s.zoom, drag: () => s.did.push('drag'), pinch: (z) => s.did.push(z) }); return { s, h }; };
  test('two fingers, however much they slide: it keeps following, from the height they pinched to, known when they are off and it is at rest', () => {
    const { s, h } = set(); h.touch(1); h.moves(); h.touch(2); h.moves(); h.rests(); h.touch(1); h.moves(); expect(s.did).toEqual([]); h.touch(0); expect(h.on()).toBe(true); s.zoom = 11.3; h.rests(); expect(s.did).toEqual([11.3]); expect(h.on()).toBe(false);
    jest.advanceTimersByTime(LONG); h.rests(); expect(s.did).toEqual([11.3]); expect(jest.getTimerCount()).toBe(0);
  });
  test('two fingers that only slide are still not a drag', () => { const { s, h } = set(); h.touch(2); h.moves(); h.touch(0); jest.advanceTimersByTime(HANDS.rest); expect(s.did).toEqual([16]); });
  test('one finger dragging it away lets go, once, also when the map goes on gliding', () => { const { s, h } = set(); h.touch(1); h.moves(); h.touch(0); h.moves(); jest.advanceTimersByTime(HANDS.rest); h.moves(); jest.advanceTimersByTime(LONG); h.rests(); expect(s.did).toEqual(['drag']); });
  test('a tap is neither; a double tap that comes closer, or one finger that changes the height, is a new height', () => {
    const a = set(); a.h.touch(1); a.h.touch(0); jest.advanceTimersByTime(LONG); a.h.rests(); expect(a.s.did).toEqual([]);
    a.h.touch(1); a.h.touch(0); a.h.moves(); a.h.rests(); expect(a.s.did).toEqual([]); a.h.touch(1); a.h.touch(0); a.h.moves(); a.s.zoom = 17; a.h.rests(); expect(a.s.did).toEqual([17]);
    const b = set(); b.h.touch(1); b.h.moves(); b.h.touch(0); b.s.zoom = 15; b.h.rests(); expect(b.s.did).toEqual([15]);
  });
  test('one right after another: a tap doesn’t undo a pinch, a drag after it lets go', () => {
    const a = set(); a.h.touch(2); a.h.moves(); a.h.touch(0); a.h.touch(1); a.h.rests(); expect(a.s.did).toEqual([]); a.h.touch(0); a.s.zoom = 12; a.h.rests(); expect(a.s.did).toEqual([12]);
    const b = set(); b.h.touch(2); b.h.moves(); b.h.touch(0); b.s.zoom = 12; b.h.touch(1); b.h.moves(); b.h.touch(0); b.h.rests(); expect(b.s.did).toEqual(['drag']);
  });
  test('no touches are ever reported: a change of height keeps it, anything else lets go', () => {
    const a = set(); a.h.moves(); a.s.zoom = 13; a.h.rests(); expect(a.s.did).toEqual([13]); const b = set(); b.h.moves(); b.h.rests(); expect(b.s.did).toEqual(['drag']);
  });
  test('day doesn’t turn to night under the fingers', async () => { const { h } = set(); let f = 0; await h.free(); h.touch(2); h.moves(); h.free().then(() => f++); await Promise.resolve(); expect(f).toBe(0); h.touch(0); h.rests(); await Promise.resolve(); expect(f).toBe(1); });
});
test('the follow button goes back to the height they chose, near or far; the first time in a trip, to the street', () => {
  for (const [from, chosen, to] of [[16, 10.4, 10.4], [9, 12, 12], [9, null, FOLLOW.to]] as const) {
    const m = { zoom: from as number, did: [] as string[] };
    beginFollow({ zoom: () => m.zoom, chosen: () => chosen, live: () => here, find: async () => null, front: () => true, whenFront: () => () => {}, go: () => { m.did.push('go'); setTimeout(() => { m.zoom = chosen ?? FOLLOW.to; }, FOLLOW.ms); }, track: () => m.did.push('follow') });
    jest.advanceTimersByTime(LONG); expect(m).toEqual({ zoom: to, did: ['go', 'follow'] });
  }
  const did: string[] = []; beginFollow({ zoom: () => 10.4, chosen: () => 10.4, live: () => here, find: async () => null, front: () => true, whenFront: () => () => {}, go: () => did.push('go'), track: () => did.push('follow') }); expect(did).toEqual(['follow']);
});

test('the car stays clear of the trip panel, low on the map you can see; on an ordinary phone nothing has to be said', () => {
  const { clearOfPanel } = require('../followMe') as typeof import('../followMe');
  for (const [screen, panel] of [[844, 320], [915, 320], [800, 320], [844, 337]]) expect(clearOfPanel(screen, panel)).toBe(0);
  for (const [screen, panel] of [[640, 339], [667, 339], [844, 460]]) { const at = (screen - clearOfPanel(screen, panel)) / 2, top = screen - panel; expect(at).toBeLessThanOrEqual(top - 70); expect(at).toBeGreaterThan(top - 85); }
});
