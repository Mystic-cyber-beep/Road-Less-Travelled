import { dayState } from '../hours';
import { DEFAULT_PREFS, OutingCandidate, buildOutings, cautionsFor, themedFacts } from '../outings';
import { parsePlaces } from '../places';

// Saturday 26 December 2026 and Monday 28 December 2026, local time
const SAT = new Date(2026, 11, 26, 9).getTime();
const MON = new Date(2026, 11, 28, 9).getTime();

describe('opening hours from the map', () => {
  test('plain weekly hours are read; days not listed are closed', () => {
    expect(dayState('Mo-Fr 09:00-17:00; Sa 09:00-12:00', new Date(SAT))).toEqual({ state: 'open', times: '09:00-12:00' });
    expect(dayState('Mo-Fr 09:00-17:00; Sa 09:00-12:00', new Date(2026, 11, 27))).toEqual({ state: 'closed' });
    expect(dayState('Tu-Sa 10:00-16:00', new Date(MON)).state).toBe('closed');
    expect(dayState('Su-Tu 08:00-14:00', new Date(MON)).state).toBe('open'); // a range across the week's end
    expect(dayState('Mo-Su 07:00-15:00; Mo off', new Date(MON)).state).toBe('closed');
    expect(dayState('24/7', new Date(MON)).state).toBe('open');
  });
  test('anything not read with confidence is unknown, never open', () => {
    for (const h of [undefined, '', 'Sa[1] 08:00-12:00', 'Su 08:00-12:00 "first Sunday"', 'Dec-Feb Sa 08:00-12:00', 'by appointment', 'sunrise-sunset', 'Mo-Fr 9-5'])
      expect(dayState(h, new Date(SAT)).state).toBe('unknown');
  });
});

describe('op shops, cafés, markets and farm gates from the map', () => {
  const el = (id: number, tags: Record<string, string>) => ({ type: 'node', id, lat: -34.9, lon: 138.6, tags });
  const parse = (els: any[]) => parsePlaces({ elements: els });

  test('are read as their own kinds, with diet and organic tags kept exactly as mapped', () => {
    const p = parse([
      el(1, { shop: 'charity', name: 'Vinnies Norwood' }),
      el(2, { shop: 'second_hand', name: 'Retro Rocket' }),
      el(3, { amenity: 'cafe', name: 'Green Bean', 'diet:vegan': 'only', organic: 'yes' }),
      el(4, { amenity: 'marketplace', name: 'Adelaide Farmers Market', opening_hours: 'Su 09:00-13:00' }),
      el(5, { shop: 'farm', name: 'Cherry Farm Gate' }),
    ]);
    expect(p.map((x) => x.kind)).toEqual(['thrift', 'thrift', 'cafe', 'market', 'farm']);
    expect(p[0].info.shop).toBe('charity');
    expect(p[2].info.diet).toEqual({ vegan: 'only', organic: 'yes' });
  });

  test('closed, unnamed, vacant and private businesses are left out', () => {
    const p = parse([
      el(1, { shop: 'charity' }), // no name
      el(2, { amenity: 'cafe', name: 'Gone Café', opening_hours: 'closed' }),
      el(3, { 'disused:shop': 'charity', name: 'Old Op Shop' }),
      el(4, { amenity: 'cafe', name: 'Was Here', end_date: '2023-05-01' }),
      el(5, { shop: 'farm', name: 'Wholesale Only', access: 'private' }),
      el(6, { shop: 'vacant', name: 'Empty' }),
    ]);
    expect(p).toEqual([]);
  });

  test('diet facts never become a promise', () => {
    const [c] = parse([el(1, { amenity: 'cafe', name: 'GF Café', 'diet:gluten_free': 'yes', 'diet:vegan': 'yes', organic: 'only' })]);
    const facts = themedFacts(c, {});
    expect(facts).toContain('Vegan options on the map');
    expect(facts.join(' ')).toMatch(/certification not checked/);
    expect(cautionsFor(c, { ...DEFAULT_PREFS }).join(' ')).toMatch(/cross-contact/);
    expect(cautionsFor(c, { ...DEFAULT_PREFS }).join(' ')).toMatch(/aren’t on the map/);
  });
});

describe('themed days in the planner', () => {
  const home: [number, number] = [138.60, -34.92];
  const C = (id: string, kind: any, name: string, lonlat: [number, number], info: any = {}): OutingCandidate =>
    ({ id, kind, name, lonlat, source: 'osm', info, exploredKmNear: 0 } as OutingCandidate);
  const shops = [
    C('t1', 'thrift', 'Vinnies Stirling', [138.715, -35.005], { shop: 'charity', hours: 'Mo-Sa 09:30-16:00' }),
    C('t2', 'thrift', 'Salvos Aldgate', [138.735, -35.016], { shop: 'charity', hours: 'Mo-Fr 09:00-16:00' }),
    C('t3', 'thrift', 'Hahndorf Vintage', [138.807, -35.03], { shop: 'second_hand' }),
    C('c1', 'cafe', 'Stirling Café', [138.716, -35.004], { diet: { vegan: 'yes' } }),
    C('c2', 'cafe', 'Plant Kitchen', [138.73, -35.012], { diet: { vegan: 'only' } }),
    C('m1', 'market', 'Hills Sunday Market', [138.76, -35.0], { hours: 'Su 08:00-13:00' }),
    C('f1', 'farm', 'Berry Farm Gate', [138.79, -35.02]),
    C('l1', 'lookout', 'Mount Lofty Summit', [138.7085, -34.978], {}),
  ];

  test('an op-shop day strings several op shops together with a café, all open that day', () => {
    const r = buildOutings(home, shops, { ...DEFAULT_PREFS, time: 'half', interests: ['thrift'], day: SAT }, 2, 3);
    expect(r.outings.length).toBeGreaterThan(0);
    const o = r.outings[0];
    const kinds = o.stops.map((s) => s.place.kind);
    expect(kinds.filter((k) => k === 'thrift').length).toBeGreaterThanOrEqual(2);
    expect(o.style).toMatch(/Op-shop day/);
    // Salvos Aldgate is closed on Saturdays: never sent there
    expect(r.outings.flatMap((x) => x.stops.map((s) => s.place.id))).not.toContain('t2');
  });

  test('a Sunday market is left out on a Saturday, and its day matters', () => {
    const sat = buildOutings(home, shops, { ...DEFAULT_PREFS, time: 'half', interests: ['food'], day: SAT }, 3, 3);
    expect(sat.outings.flatMap((x) => x.stops.map((s) => s.place.id))).not.toContain('m1');
    const sun = buildOutings(home, shops, { ...DEFAULT_PREFS, time: 'half', interests: ['food'], day: new Date(2026, 11, 27, 9).getTime() }, 3, 3);
    expect(sun.outings.flatMap((x) => x.stops.map((s) => s.place.id))).toContain('m1');
  });

  test('a vegan preference keeps only cafés the map says serve vegan food', () => {
    const r = buildOutings(home, shops, { ...DEFAULT_PREFS, time: 'half', interests: ['food'], diet: 'vegan', day: SAT }, 3, 3);
    const cafes = r.outings.flatMap((x) => x.stops).filter((s) => s.place.kind === 'cafe');
    expect(cafes.length).toBeGreaterThan(0);
    for (const c of cafes) expect(['yes', 'only']).toContain(c.place.info.diet?.vegan);
    const strict = buildOutings(home, shops, { ...DEFAULT_PREFS, time: 'half', interests: ['food'], diet: 'gluten_free', day: SAT }, 3, 3);
    expect(strict.outings.flatMap((x) => x.stops).filter((s) => s.place.kind === 'cafe')).toEqual([]);
  });

  test('“anything good” never sends people to shops and cafés', () => {
    const r = buildOutings(home, shops, { ...DEFAULT_PREFS, time: 'half', interests: [] }, 3, 3);
    for (const o of r.outings) for (const s of o.stops) expect(['thrift', 'cafe', 'market', 'farm']).not.toContain(s.place.kind);
  });
});

describe('cafés & foodie day, and markets & farm gates, as their own choices', () => {
  const home: [number, number] = [138.6, -34.92];
  const C = (id: string, kind: any, name: string, lon: number, extra: any = {}): OutingCandidate =>
    ({ id, kind, name, lonlat: [lon, -35.005], source: 'osm', info: { hours: 'Mo-Su 08:00-16:00' }, exploredKmNear: 0, ...extra });
  const cands = [
    C('gj', 'cafe', "Gloria Jean's Coffees", 138.714),
    C('mb', 'cafe', 'Muffin Break Stirling', 138.716, { info: { brand: 'Muffin Break', hours: 'Mo-Su 08:00-16:00' } }),
    C('indie', 'cafe', 'Little Acre Foods', 138.73),
    C('indie2', 'cafe', 'Bean Bar Stirling', 138.745),
    C('mk', 'market', 'Stirling Market', 138.76, { info: { hours: 'Su 10:00-16:00' } }),
    C('farm', 'farm', 'Beerenberg Farm', 138.80),
  ];
  test('a café day never suggests chains or franchises', () => {
    const r = buildOutings(home, cands, { ...DEFAULT_PREFS, time: 'half', interests: ['cafes'], day: SAT }, 3, 2);
    const ids = r.outings.flatMap((o) => o.stops.map((s) => s.place.id));
    expect(ids.length).toBeGreaterThan(0);
    expect(ids).not.toContain('gj');
    expect(ids).not.toContain('mb');
    for (const o of r.outings) expect(o.stops.some((s) => s.place.kind === 'cafe')).toBe(true); // a café day is built around cafés
  });
  test('markets & farm gates leave cafés out unless asked for', () => {
    const r = buildOutings(home, cands, { ...DEFAULT_PREFS, time: 'half', interests: ['markets'], day: new Date(2026, 11, 27, 9).getTime() }, 3, 2);
    expect(r.outings.length).toBeGreaterThan(0);
    // the destination is a market or farm gate; a local café can come along as a stop, never a chain
    for (const o of r.outings) expect(o.stops.some((s) => s.place.kind === 'market' || s.place.kind === 'farm')).toBe(true);
    const ids = r.outings.flatMap((o) => o.stops.map((s) => s.place.id));
    expect(ids).not.toContain('gj');
    expect(ids).not.toContain('mb');
  });
});

test('open when you get there: closed days, before opening and too late are out; unknown hours stay in', () => {
  const { openOnArrival } = require('../hours') as typeof import('../hours');
  const h = 'Su 14:00-17:00', at = (d: number, hr: number) => new Date(2027, 0, d, hr); // 3 January 2027 is a Sunday
  expect([openOnArrival(h, at(3, 15)), openOnArrival(h, at(3, 10)), openOnArrival(h, at(3, 17)), openOnArrival(h, at(5, 15))]).toEqual([true, false, false, false]);
  expect([openOnArrival(undefined, at(5, 15)), openOnArrival('Mo-Su 07:00-sunset', at(5, 15)), openOnArrival('24/7', at(5, 3))]).toEqual([true, true, true]);
});
