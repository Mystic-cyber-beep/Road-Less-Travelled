/**
 * Run 153, 2 January: "Go to Glenelg Beach" was there, then "Can’t reach the map search" came in above it and pushed it down as it was pressed.
 * What comes late goes under the rows already there. The page itself is not drawn here: a small stand-in for React runs the search it uses.
 */
let cells: any[] = [], at = 0, later: (() => void)[] = [], dirty = false;
const same = (a?: any[], b?: any[]) => !!a && !!b && a.every((x, i) => Object.is(x, b[i]));
jest.mock('react', () => ({
  useState: (v: any) => { const i = at++; if (!(i in cells)) cells[i] = typeof v === 'function' ? v() : v; return [cells[i], (n: any) => { const was = cells[i]; cells[i] = typeof n === 'function' ? n(was) : n; if (!Object.is(was, cells[i])) dirty = true; }]; },
  useRef: (v: any) => { const i = at++; return (cells[i] ??= { current: v }); },
  useMemo: (f: any, d: any[]) => { const i = at++; if (!same(cells[i]?.d, d)) cells[i] = { d, v: f() }; return cells[i].v; },
  useEffect: (f: any, d: any[]) => { const i = at++; if (!same(cells[i]?.d, d)) { const was = cells[i]; cells[i] = { d, off: undefined }; const me = cells[i]; later.push(() => { was?.off?.(); me.off = f(); }); } },
}));
jest.mock('react-native', () => ({ Platform: { OS: 'ios' }, AccessibilityInfo: { announceForAccessibility: jest.fn() } }));
jest.mock('../pins', () => ({ loadPins: async () => ({ pins: [] }) }));
let kept: any = null, mapSays: (tell: (x: any) => void, app: any[]) => Promise<boolean>;
const real = jest.requireActual('../placeSearch');
jest.mock('../placeSearch', () => ({ ...jest.requireActual('../placeSearch'), thingsKept: async () => kept, searchAll: (_: any, o: any, tell: any) => mapSays(tell, o.app) }));
import { usePlaceSearch } from '../../hooks/usePlaceSearch';

const place = (id: string, name: string, more = {}) => ({ id, name, detail: '', kind: 'fuel', lonlat: [138.5, -34.9], close: false, distance: 1, ...more }) as any;
const opts: any = { me: [138.6, -34.93], near: [138.6, -34.93], things: true };
let q = '', o = opts;
const draw = () => { let r!: ReturnType<typeof usePlaceSearch>; do { dirty = false; at = 0; r = usePlaceSearch(q, o); const l = later; later = []; l.forEach((f) => f()); } while (dirty); return r; };
const wait = async (ms: number) => { for (let i = 0; i < ms; i += 20) { await jest.advanceTimersByTimeAsync(20); draw(); } return draw(); };
/** until the map has answered */
const answered = async () => { let r = await wait(20); for (let i = 0; i < 200 && r.state === 'busy'; i++) r = await wait(20); return r; };
beforeAll(async () => { await real.sortNames(); });
beforeEach(() => { jest.useFakeTimers(); cells = []; later = []; kept = null; o = opts; });
afterEach(() => jest.useRealTimers());
const slow = (ms: number, then: (tell: any, app: any[]) => boolean) => async (tell: any, app: any[]) => { await new Promise((r) => setTimeout(r, ms)); return then(tell, app); };

test('no connection: the words come under the rows, which stay put and can be pressed', async () => {
  q = 'Glenelg Beach'; mapSays = slow(2000, (tell, app) => { tell({ names: real.blend(q, app, null, opts.me) }); return true; });
  const first = await wait(1500); expect(first.found.list[0].name).toBe('Glenelg Beach'); expect(first.note).toBeNull();
  const then = await wait(1500); expect(then.state).toBe('offline'); expect(then.found.list[0].id).toBe(first.found.list[0].id);
  expect(then.note).toBeNull(); expect(then.late).toBe(true); expect(then.after).toMatch(/^Can’t reach the map search\. These are from the places in the app\./);
  expect(then.justChanged()).toBe(false); // the same rows again are no reason to ignore a press
});
test('no rows: the words are where they always were', async () => {
  q = 'qqxxzzk'; mapSays = slow(500, () => true);
  const r = await wait(1500); expect(r.note).toBe('Can’t reach the map search. Check your connection and try again.'); expect(r.after).toBeNull(); expect(r.late).toBe(false);
});
test('the map’s own rows: under ours nothing moves, above them a press just after is not taken', async () => {
  q = 'Glenelg Beach';
  const more = (front: boolean) => slow(900, (tell, app) => { const l = real.blend(q, app, null, opts.me); tell({ names: { ...l, list: front ? [place('x', 'X'), ...l.list] : [...l.list, place('x', 'X')] } }); return false; });
  mapSays = more(false); const calm = await answered(); expect(calm.found.list.at(-1)!.id).toBe('x'); expect(calm.justChanged()).toBe(false);
  cells = []; later = []; mapSays = more(true); expect((await answered()).justChanged()).toBe(true); expect((await wait(600)).justChanged()).toBe(false);
});
test('petrol: what is said over the kept rows is there as they come, and no connection is told under them', async () => {
  q = 'petrol'; const list = [place('a', 'A'), place('b', 'B')], what = { one: 'a petrol station', many: 'petrol stations' };
  kept = { what, list, reach: 5000, offline: false }; mapSays = slow(2000, (tell) => { tell({ things: { ...kept, offline: true } }); return true; });
  const first = await wait(1000); expect(first.state).toBe('busy'); expect(first.found.list).toHaveLength(2); expect(first.note).toBe('Petrol stations near you, nearest first.'.replace(' near you', ''));
  const then = await wait(2500); expect(then.note).toBe(first.note); expect(then.after).toMatch(/Can’t reach the map just now/);
});
test('a page with rows of its own gets the words under them; every list has both places for them', async () => {
  q = 'qqxxzzk'; o = { ...opts, rows: true }; mapSays = slow(500, () => true);
  const r = await wait(1500); expect(r.note).toBeNull(); expect(r.after).toMatch(/Can’t reach/);
  const fs = require('fs'), path = require('path');
  for (const f of ['app/search', 'app/add-link', 'components/FeedLocation', 'components/PlanEndsPicker', 'components/PublicPlaceFinder', 'components/discover/SearchBox']) {
    const src = fs.readFileSync(path.join(__dirname, '../..', `${f}.tsx`), 'utf8'); expect(src.match(/<SearchSays (?!under)/g)).toHaveLength(1); expect(src.match(/<SearchSays under/g)).toHaveLength(1);
  }
});
