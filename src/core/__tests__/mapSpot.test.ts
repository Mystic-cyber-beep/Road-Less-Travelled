import fs from 'fs';
import path from 'path';
import { LonLat, haversine } from '../geo';
import { MapFocus, longAway, mapHold, mapSpace, movers, ownCard, spotBounds } from '../mapSpot';
import { LEAVE_ALONE, follower } from '../../services/followMe';
const went: string[] = ((globalThis as any).__went = []);
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('expo-router', () => ({ router: { dismissTo: (x: string) => { (globalThis as any).__went.push(x); } } }));
import { showOnMap, showPlaceOnMap } from '../../services/placeActions';
import { chooseStart, openStart, putAwayStart, startState } from '../../services/startTrip';
import { store } from '../../state/store';

const valley = { id: 'made-up:valley', name: 'Example Valley Beach', kind: 'beach', lonlat: [138.22, -35.51] as LonLat, source: 'osm', info: {} } as any;

describe('"Show it on the map" sends the place, not only where to look', () => {
  beforeEach(() => { store.set({ focus: null }); went.length = 0; });
  test('its pin, its name and the place itself', () => {
    showPlaceOnMap(valley);
    expect(store.get().focus).toMatchObject({ lonlat: valley.lonlat, place: valley, spots: [{ name: 'Example Valley Beach', lonlat: valley.lonlat }] });
    expect(went).toEqual(['/']);
  });
  test('a board sends every one of its places and its own name', () => {
    showOnMap({ title: 'Down south', spots: [valley, { ...valley, id: 'b', name: 'Another', lonlat: [138.3, -35.5] }].map((p) => ({ id: p.id, name: p.name, lonlat: p.lonlat, place: p })) });
    const f = store.get().focus!; expect(f.spots.map((s) => s.name)).toEqual(['Example Valley Beach', 'Another']); expect(f.title).toBe('Down south'); expect(f.place).toBeNull();
  });
  test('nothing to show: nobody is taken anywhere', () => { showOnMap({ spots: [] }); expect(store.get().focus).toBeNull(); expect(went).toEqual([]); });
  test('no page sends the map somewhere by itself, without saying what is there', () => {
    const root = path.join(__dirname, '../..'), wrong: string[] = [];
    const look = (d: string) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) { if (f.name !== '__tests__') look(p); } else if (/\.tsx?$/.test(f.name) && /store\.set\(\{[^;]*\bfocus: (?!null)/.test(fs.readFileSync(p, 'utf8'))) wrong.push(path.relative(root, p)); } };
    look(root); expect(wrong).toEqual(['services/placeActions.ts']);
  });
});

describe('the choices for starting a trip', () => {
  test('are put away when somebody asks for a place on the map', () => { openStart(); expect(startState().open).toBe(true); putAwayStart(); expect(startState().open).toBe(false); });
  test('but a trip that has been chosen goes on starting', async () => { const p = chooseStart('walk'); expect(startState().choice).toBe('walk'); putAwayStart(); expect(startState().choice).toBe('walk'); await p.catch(() => {}); });
});

describe('where it lands on the screen', () => {
  const W = 411, H = 914;
  /** where a flat map puts a point once `b` has been fitted between the edges */
  const lands = (p: LonLat, b: [number, number, number, number], e: { top: number; bottom: number; left: number; right: number }) => {
    const y = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)), r = Math.PI / 180, w = W - e.left - e.right, h = H - e.top - e.bottom, k = Math.min(w / ((b[2] - b[0]) * r), h / (y(b[3]) - y(b[1])));
    return { x: e.left + w / 2 + (p[0] - (b[0] + b[2]) / 2) * r * k, y: e.top + h / 2 - (y(p[1]) - (y(b[1]) + y(b[3])) / 2) * k, zoom: Math.log2((k * 2 * Math.PI) / 512) };
  };
  test('one place: in the middle of what the card and the search bar leave free, close enough to see its streets', () => {
    for (const card of [120, 300, 430]) {
      const e = mapSpace({ width: W, height: H, top: 200, bottom: card + 90 }), at = lands(valley.lonlat, spotBounds([valley.lonlat], 15, { w: W - e.left - e.right, h: H - e.top - e.bottom }), e);
      expect(at.y).toBeGreaterThan(200); expect(at.y).toBeLessThan(H - card - 90); expect(Math.abs(at.x - W / 2)).toBeLessThan(20); expect(at.zoom).toBeCloseTo(15, 0);
    }
  });
  test('several: all of them, and never closer than one alone', () => {
    const far: LonLat[] = [[138.1, -35.6], [138.9, -34.7], [138.6, -35.1]], e = mapSpace({ width: W, height: H, top: 150, bottom: 120 }), b = spotBounds(far, 15, { w: W - e.left - e.right, h: H - e.top - e.bottom });
    for (const p of far) { const at = lands(p, b, e); expect(at.x).toBeGreaterThanOrEqual(e.left - 1); expect(at.x).toBeLessThanOrEqual(W - e.right + 1); expect(at.y).toBeGreaterThanOrEqual(149); expect(at.y).toBeLessThanOrEqual(H - 119); }
    const close: LonLat[] = [valley.lonlat, [138.2201, -35.5101]]; expect(lands(close[0], spotBounds(close, 15, { w: 300, h: 400 }), e).zoom).toBeLessThan(15.8);
  });
  test('a card as tall as the screen still leaves the map somewhere to put it', () => { const e = mapSpace({ width: W, height: 640, top: 210, bottom: 600 }); expect(640 - e.top - e.bottom).toBeGreaterThanOrEqual(100); expect(e.top).toBeGreaterThan(0); });
  test('it is only near its own place', () => { const b = spotBounds([valley.lonlat], 15, { w: 300, h: 300 }); expect(haversine([b[0], b[1]], [b[2], b[3]])).toBeLessThan(3000); });

  test('a board on both sides of the date line takes the short way round', () => {
    const b = spotBounds([[178.4, -18.1], [-178.2, -17.8], [179.9, -16.8]], 15, { w: 300, h: 400 });
    expect(b[2] - b[0]).toBeLessThan(5); expect(b[0]).toBeCloseTo(178.4, 1); expect(b[2]).toBeCloseTo(181.8, 1);
    const plain = spotBounds([[-70, 40], [100, 10]], 15, { w: 300, h: 400 }); expect([plain[0], plain[2]]).toEqual([-70, 100]);
  });
});

const HOME = () => fs.readFileSync(path.join(__dirname, '../../app/(tabs)/index.tsx'), 'utf8');
const f = (o: Partial<MapFocus> = {}): MapFocus => ({ lonlat: valley.lonlat, at: 1, spots: [{ id: 'p1', name: 'X', lonlat: valley.lonlat, place: valley }], place: null, title: 'Board', ...o });
describe('who has the map: the place, until something else is asked for', () => {
  const setUp = () => { const did: string[] = [], hold = mapHold(), m = movers(() => ({ flyTo: () => did.push('fly'), fitTo: () => did.push('fit') }), hold); return { did, hold, ...m }; };
  test('what the app does by itself is dropped while the place is shown', () => {
    const { did, hold, itself } = setUp(); hold.show(f()); itself.flyTo([0, 0], 3); itself.fitTo([[0, 0]]); expect(did).toEqual([]); expect(hold.shown()).toBe(true);
    hold.letGo(); itself.flyTo([0, 0], 3); expect(did).toEqual(['fly']);
  });
  test('any movement somebody asked for (Surprise Me, a way there, everyone, a finished trip) takes the map, for good', () => {
    for (const k of ['flyTo', 'fitTo'] as const) { const { did, hold, go } = setUp(); hold.show(f()); (go[k] as any)([[0, 0]], 3); expect(did).toHaveLength(1); expect(hold.shown()).toBe(false); }
  });
  it('see everyone, in the trial’s version only: lays the map flat, and keeps them above the card on a small phone', () => {
    const asked: unknown[][] = [], { go } = movers(() => ({ flyTo: () => {}, fitTo: (...a) => asked.push(a) }), mapHold());
    const room = mapSpace({ width: 360, height: 640, top: 175, bottom: 443 }); go.fitTo([[0, 0]], room, true);
    expect(asked).toEqual([[[[0, 0]], room, true]]); expect(640 - room.top - room.bottom).toBeGreaterThanOrEqual(120); expect(room.bottom).toBe(443);
    expect(HOME()).toMatch(/if \(LIVE_PILOT\) go\.fitTo\(all, \{ \.\.\.mapSpace\([^;]*, true\);\n\s*else go\.fitTo\(all, \{ top: insets\.top \+ 175, bottom: Math\.min\(bottomH\.current \+ clear \+ 34, height \* 0\.62\), left: 56, right: 84 \}\);/); // Kara hasn't asked for it in the others
  });
  test('following a trip takes the map too, whoever began it', () => {
    jest.useFakeTimers(); const { hold } = setUp(), on: boolean[] = [], w = follower((x) => { if (x) hold.letGo(); on.push(x); });
    hold.show(f()); w.set(false); expect(hold.shown()).toBe(true);
    w.trip({ journeyId: 'a', state: 'recording', role: 'driver', activity: 'drive', phase: 'driving' } as any); jest.advanceTimersByTime(LEAVE_ALONE + 5);
    expect(on.at(-1)).toBe(true); expect(hold.shown()).toBe(false); w.stop(); jest.useRealTimers();
  });
  test('the same place asked for again has it again', () => { const { hold } = setUp(); hold.show(f()); hold.letGo(); hold.show(f()); expect(hold.shown()).toBe(true); hold.show(null); expect(hold.shown()).toBe(false); });
  test('a card that is not one of its own takes the map; its own pins do not', () => {
    expect(ownCard(f(), valley)).toBe(true); expect(ownCard(f(), { ...valley, id: 'other' })).toBe(false); expect(ownCard(f({ spots: [] }), valley)).toBe(false);
  });
  test('Home has no other way to move the map, so nothing can forget the rule', () => {
    const src = HOME(); expect(src.match(/mapRef\.current\??\.(flyTo|fitTo)/g)).toBeNull(); expect(src.match(/\.frame\(/g)).toHaveLength(1);
    expect(src).toMatch(/follower\(\(on\) => \{ if \(on\) hold\.letGo\(\); setFollowing\(on\); \}\)/);
    expect(src).toMatch(/const finish = async \(\) => \{\s*hold\.letGo\(\);/);
  });
  test('a day, week or month chosen after the place wins; a place pressed after that wins again', () => {
    const src = HOME(), chosen = src.indexOf("if (rangeMap.range.kind === 'range') hold.letGo();"), fits = src.indexOf('fittedFor.current = key;');
    expect(chosen).toBeGreaterThan(0); expect(chosen).toBeLessThan(fits); expect(src.slice(chosen, chosen + 120)).toMatch(/fittedFor\.current = '';\s*\}, \[rangeMap\.range\]\)/); // the same one chosen again counts too
  });
  test('and the place is put away with its card, wherever the day was chosen from', () => {
    const { setMapRange } = require('../../services/mapRange'); store.set({ focus: f() }); setMapRange({ kind: 'all' }); expect(store.get().focus).not.toBeNull();
    setMapRange({ kind: 'range', start: 1, end: 2, label: 'Then' }); expect(store.get().focus).toBeNull(); setMapRange({ kind: 'all' });
    for (const p of ['components/TodayPage.tsx', 'components/JourneyDays.tsx', 'app/life.tsx', 'components/MapRangePicker.tsx']) expect(fs.readFileSync(path.join(__dirname, '../..', p), 'utf8')).not.toMatch(/store\.set\(\{ mapRange/);
  });
  test('“See the map” on a shared trip shows the people, and a place pressed while it gets ready still wins', () => {
    const { did, hold, itself, go } = setUp(); hold.show(f()); hold.letGo(); /* it is asked for */ if (!hold.shown()) go.fitTo([[0, 0]]); expect(did).toEqual(['fit']);
    hold.show(f()); hold.letGo(); hold.show(f()); /* a place pressed during the wait */ itself.fitTo([[0, 0]]); expect(did).toEqual(['fit']);
    const src = HOME(), ask = src.indexOf('useEffect(() => { if (everyone) { hold.letGo(); setHome(false); } }, [everyone]);'), wait = src.indexOf('if (!hold.shown()) seeRef.current();');
    expect(ask).toBeGreaterThan(0); expect(wait).toBeGreaterThan(ask); expect(src.match(/\[everyone\]\)/g)).toHaveLength(1);
  });
  test('it goes when the app has been away for hours, not for a phone call', () => { expect(longAway(0, 20 * 60_000)).toBe(false); expect(longAway(0, 4 * 3_600_000)).toBe(true); });
});

describe('whose it was', () => {
  const src = (p: string) => fs.readFileSync(path.join(__dirname, '../..', p), 'utf8');
  test('signing out forgets it at once, even if the server never answers', async () => {
    store.set({ focus: f() }); const cloud = require('../../services/cloud'); const p = cloud.signOut().catch(() => {}); expect(store.get().focus).toBeNull(); await p;
  });
  test('so do another account and “Delete everything”, and the map drops what it was showing', () => {
    const cloud = src('services/cloud.ts'), adopt = cloud.slice(cloud.indexOf('async function adoptUser')); expect(adopt.slice(0, adopt.indexOf('\n}'))).toMatch(/forgetWhere\(\)/);
    const del = src('services/dataExport.ts'); expect(del.slice(del.indexOf('async function deleteEverything'))).toMatch(/me: DEFAULT_ME[\s\S]{0,140}forgetWhere\(\)/);
    expect(HOME()).toMatch(/if \(!focus\) \{ hold\.show\(null\); setSpot\(null\);/);
  });
});
