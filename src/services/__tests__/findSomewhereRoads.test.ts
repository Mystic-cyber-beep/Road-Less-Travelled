/** The dirt roads the map knows, joined to what the app has: made-up roads, so nothing is asked for. */
import { LonLat, haversine } from '../../core/geo';
import { Area, LOOK_KM, looksFor, roadRank } from '../../core/somewhere';
import { AboutFind, FoundRoad } from '../findRoads';
import { Answer, Wish, findSomewhere, lookedWords, reachOf, wayFor } from '../findSomewhere';

const TOWN: LonLat = [138.6, -34.93], PIN: LonLat = [138.35, -35.46];
let give: (a: Area & { avoidDriven: boolean }) => FoundRoad[] = () => [], tell: Partial<AboutFind> = {};
const asked: (Area & { avoidDriven: boolean })[] = [];
jest.mock('../findRoads', () => ({ findDirtRoads: jest.fn(async (a: any) => { asked.push(a); return a.signal?.aborted ? [] : give(a); }), aboutFind: () => ({ offline: false, reachedKm: 25, unsaid: {}, ...tell }) }));
/** A road with bends, going east from a point `e`, `n` km from another. */
const road = (id: string, [lon, lat]: LonLat, e: number, n: number, km = 8, more: Partial<FoundRoad> = {}): FoundRoad => ({ id, name: `Road ${id}`, km, dirtPct: 100, checked: false, newPct: null, ...more,
  lonlats: Array.from({ length: 21 }, (_, i): LonLat => [lon + (e + (km * i) / 20) / 91, lat + (n + (i % 2) * 0.3) / 111]) });
const wish = (w: Partial<Wish>): Wish => ({ minutes: 300, start: null, finish: null, area: { center: PIN, km: 50 }, wants: ['dirt'], newOnly: true, ...w });
beforeEach(() => { asked.length = 0; tell = {}; give = () => []; });
const ids = (a: Answer) => a.found.map((f) => f.spot.id);

test('a road from the map: inside the circle, and said for what it is', async () => {
  give = () => [road('in', PIN, 2, 5), road('half-out', PIN, 45, 0, 12), road('out', PIN, 60, 0)];
  const parts: Answer[] = [], a = (await findSomewhere(wish({}), TOWN, undefined, (p) => parts.push(p)))!;
  expect(ids(a)).toContain('in'); expect(ids(a)).not.toContain('half-out'); expect(ids(a)).not.toContain('out');
  const f = a.found.find((x) => x.spot.id === 'in')!;
  expect(f.note).toBe('From the map. Nobody has checked it.'); // and nothing about new: this phone doesn't know
  expect(f.spot.line).toHaveLength(21);
  expect(JSON.stringify([f.note, f.spot.why, f.outing.stops[0].cautions])).not.toMatch(/\b(safe|open|passable)\b/i);
  expect(wayFor(f, a)!.waypoints).toHaveLength(5); // its start and four points along it, then its end
  // what was there already came first, while it looked
  expect(parts).toHaveLength(1); expect(parts[0].looking).toBe(true); expect(parts[0].found.length).toBeGreaterThan(0); expect(ids(parts[0])).not.toContain('in');
  expect(a.looking).toBe(false);
});

test('how far it looked is said when that is less than the circle, and only then', async () => {
  expect(lookedWords((await findSomewhere(wish({}), TOWN))!)).toMatch(/^We looked for dirt roads up to .* out from your pin, not all /);
  tell = { reachedKm: 50 }; expect(lookedWords((await findSomewhere(wish({}), TOWN))!)).toBeNull();
  tell = { offline: true }; expect(lookedWords((await findSomewhere(wish({}), TOWN))!)).toMatch(/couldn’t get all of the map/);
  // nothing is asked of the map when no dirt road was asked for
  asked.length = 0; expect(lookedWords((await findSomewhere(wish({ wants: ['walk'] }), TOWN))!)).toBeNull(); expect(asked).toEqual([]);
});

test('how much is new to them is said when it is known, and mostly driven ones are left out', async () => {
  give = () => [road('new', PIN, 2, 5, 8, { newPct: 100 }), road('some', PIN, 2, 12, 8, { newPct: 64 }), road('old', PIN, 2, -5, 8, { newPct: 10 })];
  const a = (await findSomewhere(wish({}), TOWN))!, note = (id: string) => a.found.find((f) => f.spot.id === id)?.note;
  expect(asked[0].avoidDriven).toBe(true);
  expect(note('new')).toMatch(/All of it is new to you\.$/); expect(note('some')).toMatch(/64% of it is new to you\.$/); expect(ids(a)).not.toContain('old');
  const b = (await findSomewhere(wish({ newOnly: false }), TOWN))!;
  expect(b.found.find((f) => f.spot.id === 'old')!.been).toBe(true);
});

test('side by side roads are spread out: the next one is not next door', async () => {
  give = () => [...[0, 1, 2, 3, 4].map((i) => road(`a${i}`, PIN, 2, 3 + i, 12)), road('b', PIN, 20, -20, 12)];
  const a = (await findSomewhere(wish({ newOnly: false }), TOWN))!, first = a.found.slice(0, 4).map((f) => f.spot.lonlat);
  for (let i = 0; i < first.length; i++) for (let j = 0; j < i; j++) expect(haversine(first[i], first[j])).toBeGreaterThan(4000);
});

test('longer, twistier and newer is better', () => {
  const bends = road('x', PIN, 0, 0, 12).lonlats, flat = [PIN, [PIN[0] + 12 / 91, PIN[1]] as LonLat];
  expect(roadRank(bends, 12, null)).toBeLessThan(roadRank(flat, 12, null));
  expect(roadRank(bends, 12, null)).toBeLessThan(roadRank(bends, 3, null));
  expect(roadRank(bends, 12, 100)).toBeLessThan(roadRank(bends, 12, 55));
});

test('no pin: a few looks out where the time reaches, where there is land to see; near by, one; another finish, along the way', async () => {
  const at = (minutes: number, finish = TOWN) => { const ask = { minutes, start: TOWN, finish, area: null }; return { ask, reach: reachOf(ask) }; };
  // land all the way round but to the west
  const hills = Array.from({ length: 60 }, (_, i): LonLat => [138.7 + (i % 6) * 0.2, -35.7 + Math.floor(i / 6) * 0.18]), far = at(300), some = looksFor(far.ask, far.reach, hills);
  expect(some.length).toBeGreaterThan(1); expect(some.length).toBeLessThanOrEqual(3);
  for (const l of some) { expect(haversine(l.center, TOWN)).toBeGreaterThan(30_000); expect(hills.some((p) => haversine(p, l.center) < LOOK_KM * 1000)).toBe(true); }
  const near = at(60); expect(looksFor(near.ask, near.reach, hills)).toEqual([near.reach]);
  const VICTOR: LonLat = [138.62, -35.55], on = at(240, VICTOR), way = looksFor(on.ask, on.reach, []);
  expect(way.length).toBeLessThanOrEqual(3); for (const l of way) { expect(l.center[1]).toBeLessThan(TOWN[1]); expect(l.center[1]).toBeGreaterThan(VICTOR[1]); }
  const a = (await findSomewhere(wish({ area: null }), TOWN))!;
  expect(asked.length).toBeGreaterThan(1); expect(asked.length).toBeLessThanOrEqual(3);
  expect(lookedWords(a)).toMatch(/not everywhere/);
});

test('leaving stops it: nothing is given, and no more is asked for', async () => {
  const c = new AbortController(); give = () => { c.abort(); return [road('in', PIN, 2, 5)]; };
  expect(await findSomewhere(wish({ area: null }), TOWN, c.signal)).toBeNull();
  expect(asked).toHaveLength(1);
});
