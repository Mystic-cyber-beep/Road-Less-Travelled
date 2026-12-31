import fs from 'fs';
import path from 'path';
import { LonLat, haversine } from '../geo';
import { mapSpace, spotBounds, stillShown } from '../mapSpot';
const went: string[] = ((globalThis as any).__went = []);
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
    const look = (d: string) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) { if (f.name !== '__tests__') look(p); } else if (/\.tsx?$/.test(f.name) && /store\.set\(\{[^;]*\bfocus:/.test(fs.readFileSync(p, 'utf8'))) wrong.push(path.relative(root, p)); } };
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
});

describe('nothing else moves the map away from it', () => {
  test('until somebody touches the map or asks for something else', () => { expect(stillShown({ at: 1 }, 0)).toBe(true); expect(stillShown({ at: 5 }, 9)).toBe(false); expect(stillShown(null, 0)).toBe(false); });
  test('the screen asks before every movement it makes by itself', () => {
    const src = fs.readFileSync(path.join(__dirname, '../../app/(tabs)/index.tsx'), 'utf8');
    const own = ["mapState.zoom < 3) { setHere(p)", 'fittedFor.current = key;', 'setTimeout(() => { if (!shown()) seeRef.current(); }', "if (p && asked !== spotAt.current)"];
    for (const x of own) expect(src).toContain(x);
    expect(src).toMatch(/fittedFor\.current = key;\s*if \(shown\(\)\) return;/); expect(src).toMatch(/!following\.current && !shown\(\)/);
  });
});
