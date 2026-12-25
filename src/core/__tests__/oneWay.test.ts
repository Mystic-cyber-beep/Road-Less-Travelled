import { DEFAULT_PREFS, OutingCandidate, buildOutings, legEstimate, recompute, withBudget } from '../outings';
import { haversine } from '../geo';

const P = (id: string, kind: any, name: string, lonlat: [number, number], extra: Partial<OutingCandidate> = {}): OutingCandidate =>
  ({ id, kind, name, lonlat, source: 'osm', info: {}, exploredKmNear: 0, ...extra } as OutingCandidate);

// Victor Harbor (Fleurieu Peninsula) → Adelaide, with hill country on the way
const victor: [number, number] = [138.617, -35.552];
const adelaide: [number, number] = [138.600, -34.928];
const onWayHills = [
  P('kuitpo', 'reserve', 'Kuitpo Forest', [138.69, -35.21], { info: { ele: 330 }, wikidata: 'Q10' }),
  P('willunga', 'lookout', 'Willunga Hill lookout', [138.58, -35.27], { info: { ele: 380 }, wikidata: 'Q11' }),
  P('falls', 'waterfall', 'Ingalalla Falls', [138.33, -35.47], { wikidata: 'Q12' }), // off to the west
  P('mtcompass', 'lookout', 'Mount Compass lookout', [138.62, -35.35], { wikidata: 'Q13' }),
];
// behind the start (the far side from Adelaide) and far off the line
const behind = P('behind', 'lookout', 'Rosetta Head lookout', [138.63, -35.58], { wikidata: 'Q14' });
const kangaroo = P('ki', 'waterfall', 'Kangaroo Island falls', [137.2, -35.8], { wikidata: 'Q15' });
const prefs2h = withBudget({ ...DEFAULT_PREFS, interests: ['hills'] }, 120);

test('one-way Fleurieu → Adelaide in 2 h with Hills: stops on the way, in order, ending in Adelaide, never back to the start', () => {
  const r = buildOutings(victor, [...onWayHills, behind, kangaroo], prefs2h, 3, 3, adelaide);
  expect(r.direct?.tooLong).toBe(false);
  expect(r.outings.length).toBeGreaterThan(0);
  for (const o of r.outings) {
    expect(o.totalMin).toBeLessThanOrEqual(120);
    expect(o.stops.map((s) => s.place.id)).not.toContain('ki');
    // the last leg ends at the finish, not back at Victor Harbor
    const last = o.stops[o.stops.length - 1].place.lonlat;
    expect(o.homeKm).toBeCloseTo(legEstimate(last, adelaide).km, 5);
    expect(o.totalMin).toBe(o.driveMin + o.visitMin + o.allowanceMin!);
    // in the order you reach them: each stop is closer to Adelaide than the one before (no backtracking)
    const d = o.stops.map((s) => haversine(s.place.lonlat, adelaide));
    for (let i = 1; i < d.length; i++) expect(d[i]).toBeLessThan(d[i - 1]);
    expect(o.directMin).toBe(legEstimate(victor, adelaide).min);
    expect(o.style).toMatch(/^On the way/);
  }
});

test('a direct trip longer than the time you have is refused clearly, with a realistic budget', () => {
  const r = buildOutings(victor, onWayHills, withBudget(DEFAULT_PREFS, 45), 3, 1, adelaide);
  expect(r.outings).toEqual([]);
  expect(r.direct?.tooLong).toBe(true);
  expect(r.widen[0]).toMatch(/drive alone is about/);
  expect(r.alternative!.minutes).toBeGreaterThan(r.direct!.min);
});

test('when nothing worthwhile fits on the way, it says so instead of padding', () => {
  const r = buildOutings(victor, [kangaroo], withBudget(DEFAULT_PREFS, 120), 3, 1, adelaide);
  expect(r.outings).toEqual([]);
  expect(r.direct?.tooLong).toBe(false);
  expect(r.widen[0]).toMatch(/nothing worthwhile fits along the way/);
});

test('a future base far away (Ubud, Bali) plans local places, never South Australia', () => {
  const ubud: [number, number] = [115.263, -8.507];
  const bali = [
    P('tegenungan', 'waterfall', 'Tegenungan Waterfall', [115.289, -8.575], { wikidata: 'Q20' }),
    P('campuhan', 'lookout', 'Campuhan Ridge', [115.255, -8.503], { wikidata: 'Q21' }),
  ];
  const r = buildOutings(ubud, [...bali, ...onWayHills], withBudget(DEFAULT_PREFS, 180), 3, 2);
  expect(r.outings.length).toBeGreaterThan(0);
  for (const o of r.outings) for (const s of o.stops) expect(s.place.lonlat[0]).toBeGreaterThan(115);
});

test('round trips are unchanged: recompute without a finish still returns to the start', () => {
  const st = { place: onWayHills[0], visitMin: 30, legKm: 0, legMin: 0, why: [], cautions: [], main: true };
  const a = recompute(victor, [st]);
  const b = recompute(victor, [st], victor);
  expect(a).toEqual(b);
  expect(a.homeKm).toBeCloseTo(legEstimate(onWayHills[0].lonlat, victor).km, 5);
});
