import { DEFAULT_PREFS, buildOutings, fmtDuration, legEstimate, recompute, whyGo } from '../outings';
import { OutingCandidate } from '../outings';

// Adelaide-ish: home in the suburbs, the hills to the east, the coast to the west
const home: [number, number] = [138.60, -34.92];
const P = (id: string, kind: any, name: string | null, lonlat: [number, number], extra: Partial<OutingCandidate> = {}): OutingCandidate =>
  ({ id, kind, name, lonlat, source: 'osm', info: {}, exploredKmNear: 0, ...extra } as OutingCandidate);

const falls = P('falls', 'waterfall', 'Morialta Falls', [138.715, -34.897], { wikipedia: 'en:Morialta Conservation Park', wikidata: 'Q1' });
const picnicOnWay = P('pic', 'picnic', 'Black Hill picnic ground', [138.67, -34.905]);
const lookoutNear = P('look', 'lookout', 'Kaiser Stuhl lookout', [138.725, -34.89]);
const plainReserve = P('res', 'reserve', 'Unknown Creek Reserve', [138.66, -34.95]);
const beach = P('beach', 'beach', 'Henley Beach', [138.494, -34.92], { info: { description: 'Long sandy beach with a jetty.' } });
const farFalls = P('far', 'waterfall', 'Far Away Falls', [139.9, -34.0], { wikidata: 'Q2' });
const cands = [falls, picnicOnWay, lookoutNear, plainReserve, beach, farFalls];

test('a half-day outing has a real destination, a different stop on the way, and fits the time there and back', () => {
  const r = buildOutings(home, cands, { ...DEFAULT_PREFS, time: 'half', interests: ['water'] }, 3, 7);
  expect(r.outings.length).toBeGreaterThan(0);
  const o = r.outings[0];
  expect(o.title).toBe('Morialta Falls');
  const main = o.stops.find((s) => s.main)!;
  expect(main.place.id).toBe('falls');
  expect(o.stops.length).toBeGreaterThan(1); // something else worth doing on the way
  expect(new Set(o.stops.map((s) => s.place.kind)).size).toBe(o.stops.length); // all different kinds
  expect(o.totalMin).toBeLessThanOrEqual(240); // never over the budget
  expect(o.totalMin).toBe(o.driveMin + o.visitMin + o.allowanceMin!);
  expect(o.homeKm).toBeGreaterThan(0); // the way home is counted
  // stops in driving order: the picnic ground is on the way, before the falls
  const ids = o.stops.map((s) => s.place.id);
  if (ids.includes('pic')) expect(ids.indexOf('pic')).toBeLessThan(ids.indexOf('falls'));
  // never the far-away place for a half day
  expect(r.outings.flatMap((x) => x.stops.map((s) => s.place.id))).not.toContain('far');
});

test('an ordinary reserve with nothing known about it is never the reason for an outing', () => {
  const r = buildOutings(home, [plainReserve], { ...DEFAULT_PREFS, interests: ['bush'] });
  expect(r.outings).toEqual([]);
  expect(r.widen.length).toBeGreaterThan(0); // honest alternatives instead of filler
});

test('a short outing stays short', () => {
  const r = buildOutings(home, cands, { ...DEFAULT_PREFS, time: 'short' }, 3, 3);
  for (const o of r.outings) expect(o.totalMin).toBeLessThanOrEqual(120);
});

test('why go: facts only', () => {
  const w = whyGo({ ...beach, info: { description: 'Long sandy beach with a jetty.', fee: 'no' } }, DEFAULT_PREFS);
  expect(w).toContain('Long sandy beach with a jetty.');
  expect(w).toContain('Free entry');
  expect(w.join(' ')).toMatch(/public beach on the map/);
  expect(whyGo(plainReserve, { ...DEFAULT_PREFS, newRoads: false }).join(' ')).not.toMatch(/encyclopedia|views|stunning|open/i);
});

test('step-free: places mapped as not accessible are left out of stops and flagged when unknown', () => {
  const r = buildOutings(home, [falls, { ...picnicOnWay, info: { wheelchair: 'no' } }], { ...DEFAULT_PREFS, stepFree: true, interests: ['water'] });
  const o = r.outings[0];
  expect(o.stops.map((s) => s.place.id)).toEqual(['falls']);
  expect(o.stops[0].cautions).toContain('Step-free access not confirmed');
});

test('skipping a stop re-estimates the outing', () => {
  const o = buildOutings(home, cands, { ...DEFAULT_PREFS, interests: ['water'] }, 1, 7).outings[0];
  const fewer = recompute(home, o.stops.filter((s) => s.main));
  expect(fewer.totalMin).toBeLessThan(o.totalMin);
});

test('estimates and wording', () => {
  expect(legEstimate(home, home).min).toBe(3);
  expect(fmtDuration(47)).toBe('45 min');
  expect(fmtDuration(130)).toBe('2 h 15 min');
  expect(fmtDuration(120)).toBe('2 h');
});

describe('hills, scenic drives and generic names', () => {
  const { hilly, outingWaypoints } = require('../outings');
  const { genericName, withContext } = require('../places');
  const { haversine } = require('../geo');
  const scenic = P('scenic:gorge', 'scenic', 'Gorge Road', [138.7115, -34.8695], {
    info: { description: 'Winds through the Torrens Gorge.' },
    route: { to: [138.817, -34.8415], via: [[138.76, -34.859]], km: 20, terrain: 'hills', sealed: true },
  });
  const summit = P('summit', 'lookout', 'Mount Lofty Summit', [138.7085, -34.978], { wikidata: 'Q3', info: { ele: 710 } });

  test('Hills & mountains only picks places with evidence of hills', () => {
    expect(hilly(summit)).toBe(true);
    expect(hilly(beach)).toBe(false);
    expect(hilly(scenic)).toBe(true);
    const r = buildOutings(home, [summit, beach, scenic, falls, picnicOnWay], { ...DEFAULT_PREFS, time: 'half', interests: ['hills'] }, 3, 3);
    const all = r.outings.flatMap((o) => o.stops.map((s) => s.place.id));
    expect(all).not.toContain('beach');
    expect(r.outings.length).toBeGreaterThan(0);
  });

  test('a scenic drive counts the road itself, and directions follow it', () => {
    const r = buildOutings(home, [scenic, falls, lookoutNear], { ...DEFAULT_PREFS, time: 'half', interests: ['scenic'] }, 3, 5);
    expect(r.outings.length).toBeGreaterThan(0);
    const o = r.outings[0];
    const st = o.stops.find((s) => s.place.id === 'scenic:gorge')!;
    expect(st).toBeTruthy();
    expect(st.visitMin).toBe(0);
    expect(o.totalKm).toBeGreaterThan(20); // the 20 km of road is included
    const pts = outingWaypoints(o);
    expect(pts.length).toBeGreaterThanOrEqual(o.stops.length + 2); // start, via and end of the road
    expect(st.cautions.join(' ')).toMatch(/check the route/);
  });

  test('an unsealed drive says so, and is left out of an everyday-car plan', () => {
    const dirt = { ...scenic, id: 'scenic:dirt', route: { ...scenic.route!, sealed: false } };
    const plan = (sealedOnly: boolean) => buildOutings(home, [dirt, falls, lookoutNear], { ...DEFAULT_PREFS, time: 'half', interests: ['scenic'], sealedOnly }, 3, 5).outings.flatMap((o) => o.stops);
    expect(plan(false).find((s) => s.place.id === 'scenic:dirt')!.cautions[0]).toMatch(/^Unsealed road/);
    expect(plan(true).some((s) => s.place.id === 'scenic:dirt')).toBe(false);
  });

  test('generic names get the nearest park, so two "Cascades" are never confused', () => {
    expect(genericName('Cascades')).toBe(true);
    expect(genericName('First Falls')).toBe(true);
    expect(genericName('Morialta Falls')).toBe(false);
    const list = withContext([
      P('c1', 'waterfall', 'Cascades', [138.73, -34.895]),
      P('m', 'reserve', 'Morialta Conservation Park', [138.72, -34.896]),
      P('c2', 'waterfall', 'Cascades', [138.40, -35.60]),
    ], haversine);
    expect(list[0].context).toBe('near Morialta Conservation Park');
    expect(list[2].context).toBeUndefined();
  });
});

test('a hills outing leads with a real place, and drives the scenic road on the way or just past it', () => {
  const road = P('scenic:summit-road', 'scenic', 'Summit Road', [138.7065, -34.9925], {
    info: { description: 'Along the top of the ranges.' },
    route: { to: [138.726, -34.959], via: [[138.7085, -34.978]], km: 7, terrain: 'hills', sealed: true },
  });
  const summit = P('summit', 'lookout', 'Mount Lofty Summit', [138.7085, -34.9785], { info: { ele: 727 }, photo: true });
  const falls2 = P('f2', 'waterfall', 'Second Falls, Waterfall Gully', [138.6795, -34.9705], { photo: true });
  const r = buildOutings(home, [road, summit, falls2], { ...DEFAULT_PREFS, interests: ['hills', 'scenic'] }, 2, 5);
  const o = r.outings[0];
  expect(o.stops.find((s) => s.main)!.place.kind).not.toBe('scenic');
  expect(o.stops.map((s) => s.place.id)).toContain('scenic:summit-road');
  // with only Scenic drives chosen, the road itself can be the outing
  const only = buildOutings(home, [road, summit], { ...DEFAULT_PREFS, interests: ['scenic'] }, 2, 5);
  expect(only.outings[0].stops.find((s) => s.main)!.place.kind).toBe('scenic');
});
