import { LonLat, haversine } from '../../core/geo';
import { arrivalOf, legEstimate, scenicMin } from '../../core/outings';
import { KM_STEPS, inArea, kmOut, onIt } from '../../core/somewhere';
import { DIRT_ROADS, dirtLine } from '../../data/dirtRoads';
import { Answer, Wish, findSomewhere, nothingWords, wayFor } from '../findSomewhere';
import { PlanEnd } from '../outings';

// no reception: only what is in the app
(globalThis as any).fetch = jest.fn(async () => { throw new Error('no reception'); });
const TOWN: LonLat = [138.6, -34.93], YANKALILLA: LonLat = [138.35, -35.46], VICTOR: LonLat = [138.62, -35.55];
const at = (lonlat: LonLat, name: string): PlanEnd => ({ lonlat, name, kind: 'place' });
const wish = (w: Partial<Wish>): Wish => ({ minutes: 240, start: null, finish: null, area: null, wants: [], newOnly: false, ...w });
const ask = async (w: Partial<Wish>, here: LonLat | null = TOWN): Promise<Answer> => (await findSomewhere(wish(w), here))!;
/** Every stop of everything offered, and every bend of every road. */
const every = (a: Answer) => [...a.found.map((f) => f.outing), ...a.days].flatMap((o) => o.stops.map((s) => onIt(s.place, dirtLine(s.place.id))));

test('the time counts getting there, the road or the place, and the way on to the finish', async () => {
  const round = await ask({ wants: ['dirt'] });
  expect(round.found.length).toBeGreaterThan(5);
  for (const f of round.found) {
    const s = f.outing.stops[0], r = s.place.route!, ends = s.reversed ? [r.to, s.place.lonlat] : [s.place.lonlat, r.to];
    expect(f.totalMin).toBe(legEstimate(TOWN, ends[0]).min + scenicMin(r.km) + legEstimate(ends[1], TOWN).min + 5);
    expect(f.totalMin).toBeLessThanOrEqual(240);
  }
  const some = await ask({ wants: ['lookout'] });
  for (const f of some.found) { const s = f.outing.stops[0], p = arrivalOf(s.place); if (!s.place.route) expect(f.totalMin).toBe(2 * legEstimate(TOWN, p).min + s.visitMin + 5); }
  for (const o of [...round.days, ...some.days]) { expect(o.totalMin).toBeLessThanOrEqual(240); expect(o.stops.length).toBeGreaterThan(1); }
});

test('starting somewhere else is timed from there, not from where they are', async () => {
  const far = await ask({ wants: ['dirt'], minutes: 60 }), near = await ask({ wants: ['dirt'], minutes: 60, start: at(YANKALILLA, 'Yankalilla') });
  expect(far.found.map((f) => f.spot.name)).not.toContain('Kemmiss Hill Road');
  expect(near.found.map((f) => f.spot.name)).toContain('Kemmiss Hill Road');
  expect(near.found[0].outing.startName).toBe('Yankalilla');
  // and it needs no idea of where they are
  expect((await ask({ wants: ['dirt'], minutes: 60, start: at(YANKALILLA, 'Yankalilla') }, null)).found.length).toBe(near.found.length);
});

test('finishing somewhere else: the last leg goes there', async () => {
  const a = await ask({ wants: ['dirt'], minutes: 150, finish: at(VICTOR, 'Victor Harbor') });
  expect(a.found.length).toBeGreaterThan(0);
  for (const f of a.found) {
    const s = f.outing.stops[0], r = s.place.route!, ends = s.reversed ? [r.to, s.place.lonlat] : [s.place.lonlat, r.to];
    expect(f.totalMin).toBe(legEstimate(TOWN, ends[0]).min + scenicMin(r.km) + legEstimate(ends[1], VICTOR).min + 5);
    expect(f.outing.finish).toEqual({ lonlat: VICTOR, name: 'Victor Harbor' });
  }
  // there and back again would be too long for some of them
  const back = new Set((await ask({ wants: ['dirt'], minutes: 150 })).found.map((f) => f.spot.id));
  expect(a.found.some((f) => !back.has(f.spot.id))).toBe(true);
});

test('with an area, nothing is outside the circle: no stop, and no bend of a road', async () => {
  for (const km of [5, 10, 20, 40]) for (const wants of [[], ['dirt'], ['coast', 'walk'], ['hills']] as Wish['wants'][]) {
    const a = await ask({ area: { center: YANKALILLA, km }, minutes: 360, wants });
    for (const on of every(a)) for (const p of on) expect(haversine(YANKALILLA, p)).toBeLessThanOrEqual(km * 1000);
  }
});

test('from Adelaide, even with all day, nothing from another state or country', async () => {
  const a = await ask({ minutes: 720 });
  expect(a.found.length).toBe(60);
  for (const on of every(a)) for (const [lon, lat] of on) { expect(lon).toBeGreaterThan(129); expect(lon).toBeLessThan(141.01); expect(lat).toBeGreaterThan(-38.1); expect(lat).toBeLessThan(-26); }
});

test('a dirt road asked for with something else: the roads come first', async () => {
  const roads = (await ask({ wants: ['walk', 'dirt'], minutes: 300 })).found.map((f) => !!f.spot.place!.route), six = roads.slice(0, 6);
  expect(six).toEqual([true, true, true, true, false, false]);
});

test('nothing found: one line says why, names the nearest, and doing what it says finds it', async () => {
  const w = { wants: ['dirt'] as Wish['wants'], minutes: 60, area: { center: YANKALILLA, km: 5 } }, a = await ask(w);
  expect(a.found).toEqual([]); expect(a.days).toEqual([]);
  const { line, go } = nothingWords(a);
  expect(line).toMatch(/^Nothing fits 1 h within .* of your pin\. The nearest is .+: that needs .+\.$/); expect(go).toMatch(/^Make it /);
  expect(DIRT_ROADS.some((d) => line.includes(d.name))).toBe(true);
  expect(KM_STEPS).toContain(a.next!.km);
  const then = await ask({ ...w, minutes: a.next!.minutes, area: { center: YANKALILLA, km: a.next!.km! } });
  expect(then.found.map((f) => f.spot.name)).toContain(a.next!.name);
});

test('a pin no day could reach says so, and offers to start from there', async () => {
  const a = await ask({ area: { center: [7.2, 62.1], km: 50 } });
  expect(a.found).toEqual([]); expect(a.next).toBeNull(); expect(a.far).toBe(true);
  expect(nothingWords(a).go).toBe('Start from the pin');
});

test('inside means all of it', () => {
  const on: LonLat[] = [[138.35, -35.46], [138.45, -35.46]];
  expect(Math.round(kmOut({ on }, YANKALILLA))).toBe(9);
  expect(inArea({ on }, { center: YANKALILLA, km: 5 })).toBe(false); expect(inArea({ on }, { center: YANKALILLA, km: 10 })).toBe(true); expect(inArea({ on }, null)).toBe(true);
});

test('the way there: to one end of the road, through its points, to the other, and on to the finish', async () => {
  const plain = await ask({ wants: ['dirt'] }), one = await ask({ wants: ['dirt'], start: at(YANKALILLA, 'Yankalilla'), finish: at(VICTOR, 'Victor Harbor') });
  for (const a of [plain, one]) for (const f of a.found) {
    const w = wayFor(f, a)!, s = f.outing.stops[0], r = s.place.route!, road = [s.place.lonlat, ...r.via, r.to], all = s.reversed ? road.reverse() : road;
    expect(a === one ? w.waypoints : [...w.waypoints, w.to]).toEqual(all);
    expect(w.origin).toEqual(a === one ? YANKALILLA : undefined);
    if (a === one) expect(w.to).toEqual(VICTOR);
    expect(w.waypoints.length).toBeLessThanOrEqual(9); // as many as a maps app takes
    expect(legEstimate(a.ask.start, all[0]).min).toBeLessThanOrEqual(legEstimate(a.ask.start, all.at(-1)!).min);
  }
  const place = await ask({ wants: ['waterfall'] });
  expect(wayFor(place.found[0], place)).toBeNull();
});

test('a dirt road says where it comes from, and a round trip from here starts here', async () => {
  const a = await ask({ wants: ['dirt'] });
  for (const f of a.found) expect(f.note).toBe('From the map. We haven’t driven it yet.');
  expect(a.found[0].outing.startName).toBeUndefined();
});
