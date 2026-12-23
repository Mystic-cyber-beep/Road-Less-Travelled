import { DEFAULT_PREFS, OUTING_TIMES, buildOutings, fmtDuration, legEstimate, recompute, whyGo } from '../outings';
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
  expect(o.totalMin).toBeLessThanOrEqual(OUTING_TIMES.half.maxMin * 1.1);
  expect(o.totalMin).toBe(o.driveMin + o.visitMin);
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
  for (const o of r.outings) expect(o.totalMin).toBeLessThanOrEqual(OUTING_TIMES.short.maxMin * 1.1);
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
