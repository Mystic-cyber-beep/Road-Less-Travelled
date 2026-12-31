/**
 * The flexible time budget (handover: "Flexible Adventure Planner time budget"): any time from
 * 15 min to 12 h, never exceeded, with an honest alternative when nothing worthwhile fits.
 */
import {
  BUDGET_STEPS, DEFAULT_PREFS, Outing, OutingCandidate, OutingPrefs, budgetMinutes, budgetShape, buildOutings, fmtBudget,
  normalizePrefs, overBudget, recompute, snapBudget, stepBudget, withBudget,
} from '../outings';

const home: [number, number] = [138.60, -34.92];
const P = (id: string, kind: any, name: string, lonlat: [number, number], extra: Partial<OutingCandidate> = {}): OutingCandidate =>
  ({ id, kind, name, lonlat, source: 'osm', info: {}, exploredKmNear: 0, ...extra } as OutingCandidate);

// about 2 km, 10 km, 60 km and 100 km from home
const nearLookout = P('near', 'lookout', 'Ridge Lookout', [138.60, -34.902], { wikidata: 'Q10', info: { description: 'Views over the plains.' } });
const falls = P('falls', 'waterfall', 'Morialta Falls', [138.715, -34.897], { wikipedia: 'en:Morialta', wikidata: 'Q1' });
const picnic = P('pic', 'picnic', 'Black Hill picnic ground', [138.67, -34.905], { info: { description: 'Shady tables by the creek.' } });
const lookoutByFalls = P('look', 'lookout', 'Kaiser Stuhl lookout', [138.725, -34.89], { info: { description: 'A granite outcrop.' } });
const beach = P('beach', 'beach', 'Henley Beach', [138.494, -34.92], { info: { description: 'Long sandy beach with a jetty.' } });
const heritage = P('her', 'heritage', 'Old Mill', [139.25, -34.92], { wikidata: 'Q5', info: { description: 'A stone flour mill from 1850.' } });
const heritagePicnic = P('herpic', 'picnic', 'Mill Creek picnic area', [139.20, -34.93], { info: { description: 'Picnic tables under gums.' } });
const camp = P('camp', 'camp', 'Bush Camp', [139.24, -34.90], { wikidata: 'Q6', info: { description: 'Backcountry camping.' } });
const farFalls = P('far', 'waterfall', 'Distant Falls', [139.5, -34.4], { wikidata: 'Q2', info: { description: 'A tall falls in a gorge.' } });
const all = [nearLookout, falls, picnic, lookoutByFalls, beach, heritage, heritagePicnic, camp, farFalls];

const plan = (minutes: number, extra: Partial<OutingPrefs> = {}, cands = all) => buildOutings(home, cands, { ...DEFAULT_PREFS, minutes, ...extra }, 3, 7);
const ids = (os: Outing[]) => os.flatMap((o) => o.stops.map((s) => s.place.id));

test('the time scale: 5 minutes to an hour, quarter hours to 4 h, half hours to 8 h, then hours to 12 h', () => {
  const gaps = BUDGET_STEPS.slice(1).map((m, i) => [BUDGET_STEPS[i], m - BUDGET_STEPS[i]]);
  for (const [m, gap] of gaps) expect([m, gap]).toEqual([m, m < 60 ? 5 : m < 240 ? 15 : m < 480 ? 30 : 60]);
  expect(BUDGET_STEPS[0]).toBe(15);
  expect(BUDGET_STEPS[BUDGET_STEPS.length - 1]).toBe(720);
  expect(BUDGET_STEPS).toEqual(expect.arrayContaining([15, 20, 30, 45, 90, 180, 240, 270, 480, 540]));
  expect(BUDGET_STEPS).not.toContain(255);
  expect(BUDGET_STEPS).not.toContain(510);
  expect(stepBudget(240, 1)).toBe(270);
  expect(stepBudget(480, 1)).toBe(540);
  expect(stepBudget(45, -1)).toBe(40);
  expect(stepBudget(15, -1)).toBe(15);
  expect(stepBudget(720, 1)).toBe(720);
  expect(snapBudget(250)).toBe(240);
  expect([fmtBudget(45), fmtBudget(180), fmtBudget(270), fmtBudget(720)]).toEqual(['45 min', '3 h', '4 h 30 min', '12 h']);
});

test('old saved choices (short / half / day) become a time budget; nothing else is lost', () => {
  const old = { time: 'short', interests: ['water', 'cafes'], effort: 'easy', stepFree: true, sealedOnly: true, newRoads: false, diet: 'vegan' } as any;
  const p = normalizePrefs(old);
  expect(p.minutes).toBe(120);
  expect(p).toMatchObject({ interests: ['water', 'cafes'], effort: 'easy', stepFree: true, sealedOnly: true, newRoads: false, diet: 'vegan', time: 'short' });
  expect(normalizePrefs({ time: 'half' } as any).minutes).toBe(240);
  expect(normalizePrefs({ time: 'day' } as any).minutes).toBe(480);
  expect(normalizePrefs(null).minutes).toBe(240);
  expect(normalizePrefs({ minutes: 45 } as any)).toMatchObject({ minutes: 45, time: 'short' });
  expect(normalizePrefs({ minutes: 9999 } as any).minutes).toBe(720);
  // the old field stays readable, in step with the minutes
  expect(withBudget(DEFAULT_PREFS, 270)).toMatchObject({ minutes: 270, time: 'half' });
  expect(withBudget(DEFAULT_PREFS, 600).time).toBe('day');
  // the old prefs still plan as before: short means 2 h
  expect(budgetMinutes({ ...DEFAULT_PREFS, time: 'short' })).toBe(120);
  expect(budgetMinutes(DEFAULT_PREFS)).toBe(240);
});

test('more time: a wider search, further destinations and more stops', () => {
  const shapes = [30, 45, 90, 180, 270, 480, 720].map(budgetShape);
  for (let i = 1; i < shapes.length; i++) {
    expect(shapes[i].maxKm).toBeGreaterThanOrEqual(shapes[i - 1].maxKm);
    expect(shapes[i].stops).toBeGreaterThanOrEqual(shapes[i - 1].stops);
  }
  expect(shapes.map((s) => s.stops)).toEqual([0, 0, 1, 2, 2, 3, 4]);
  expect(budgetShape(15).maxKm).toBe(0); // no time to drive anywhere and look around
  expect(shapes[6].maxKm).toBeLessThanOrEqual(150);
});

describe.each([30, 45, 90, 180, 270, 480, 720])('a %i-minute budget', (minutes) => {
  test('every outing fits inside it, there and back, with the parts adding up', () => {
    const r = plan(minutes);
    expect(r.budgetMin).toBe(minutes);
    for (const o of r.outings) {
      expect(o.totalMin).toBeLessThanOrEqual(minutes);
      expect(o.budgetMin).toBe(minutes);
      expect(o.totalMin).toBe(o.driveMin + o.visitMin + o.allowanceMin!);
      expect(o.allowanceMin).toBe(o.stops.length * 5);
      expect(o.homeMin).toBeGreaterThan(0); // the way home is counted
      expect(o.stops.length).toBeLessThanOrEqual(1 + budgetShape(minutes).stops);
      expect(overBudget(o)).toBe(false);
    }
  });
});

test('45 minutes: a quick nearby outing, never a two-hour one', () => {
  const r = plan(45);
  expect(r.outings.length).toBeGreaterThan(0);
  expect(ids(r.outings)).toContain('near');
  expect(ids(r.outings)).not.toContain('falls'); // about an hour and a half there and back
  for (const o of r.outings) expect(o.stops).toHaveLength(1); // no room for extra stops
});

test('90 minutes and 3 hours: further, with a stop on the way when there is room', () => {
  const r90 = plan(90);
  expect(r90.outings.length).toBeGreaterThan(0);
  expect(ids(r90.outings)).not.toContain('far');
  const r3 = plan(180, { interests: ['water'] });
  expect(r3.outings.length).toBeGreaterThan(0);
  expect(ids(r3.outings)).toContain('falls');
  expect(ids(r3.outings)).not.toContain('far');
});

test('4 h 30 and a full day: the long trip appears only when there is time for it', () => {
  const r45 = plan(270, { interests: ['water'] });
  expect(ids(r45.outings)).not.toContain('far'); // over 4 h 30 there and back
  const day = plan(480, { interests: ['water'] });
  expect(ids(day.outings)).toContain('far');
  const o = day.outings.find((x) => x.stops.some((s) => s.place.id === 'far'))!;
  expect(o.totalMin).toBeLessThanOrEqual(480);
  expect(o.totalMin).toBeGreaterThan(240);
});

test('half an hour is enough for one place close by, with a short look around', () => {
  const o = plan(30, {}, [nearLookout, falls]).outings[0];
  expect(o.title).toBe('Ridge Lookout'); expect(o.stops).toHaveLength(1); expect(o.stops[0].visitMin).toBe(15);
  expect(o.totalMin).toBeLessThanOrEqual(30);
  // a walk somebody has timed is never cut short, and a longer outing keeps its usual time there
  expect(plan(30, {}, [{ ...nearLookout, curated: { access: '', walkMin: 30 } } as OutingCandidate]).outings).toEqual([]);
  const long = plan(120, {}, [beach]).outings[0]; expect(long.stops[0].visitMin).toBe(60);
});

test('a short time with nothing in reach: empty, says so, and offers the shortest outing that works', () => {
  const r = plan(20, {}, [nearLookout, falls]);
  expect(r.outings).toEqual([]);
  expect(r.alternative).toMatchObject({ title: 'Ridge Lookout', minutes: 30, longer: true });
  expect(r.alternative!.totalMin).toBeLessThanOrEqual(30);
  expect(r.widen[0]).toMatch(/Nothing worthwhile fits in 20 min\. The nearest good outing, Ridge Lookout, needs about 30 min there and back \(an estimate\)/);
  // and that suggestion really does plan
  expect(plan(r.alternative!.minutes, {}, [nearLookout, falls]).outings[0].title).toBe('Ridge Lookout');
});

test('15 minutes: nothing is padded or invented', () => {
  const r = plan(15);
  expect(r.outings).toEqual([]);
  expect(r.alternative?.longer).toBe(true);
});

test('a full day with only short outings nearby suggests a shorter time instead of padding', () => {
  const r = plan(480, {}, [nearLookout]);
  expect(r.outings).toEqual([]);
  expect(r.alternative).toBeTruthy();
  expect(r.alternative!.longer).toBe(false);
  expect(r.alternative!.minutes).toBeLessThan(480);
  expect(r.widen[0]).toMatch(/too close to fill 8 h\. Ridge Lookout fits in about 1 h there and back \(an estimate\)/);
});

test('nothing good anywhere: no alternative, honest ways to widen the search', () => {
  const plain = P('res', 'reserve', 'Unknown Creek Reserve', [138.66, -34.95]);
  const r = plan(240, { interests: ['bush'] }, [plain]);
  expect(r.outings).toEqual([]);
  expect(r.alternative).toBeUndefined();
  expect(r.widen.join(' ')).toMatch(/Allow more time/);
});

test('changing the stops recalculates the time, and says when it no longer fits', () => {
  const o = plan(270, { interests: ['history'] }).outings.find((x) => x.stops.length > 1)!;
  expect(o).toBeTruthy();
  const fewer = { ...o, ...recompute(home, o.stops.filter((s) => s.main)) };
  expect(fewer.totalMin).toBeLessThan(o.totalMin);
  expect(fewer.allowanceMin).toBe(5);
  expect(overBudget(fewer)).toBe(false);
  // add the far falls: recalculated, and now over the 4 h 30 it was planned for
  const more = { ...o, ...recompute(home, [...o.stops, { ...o.stops[0], place: farFalls, main: false, visitMin: 45 }]) };
  expect(more.totalMin).toBeGreaterThan(270);
  expect(more.allowanceMin).toBe((o.stops.length + 1) * 5);
  expect(overBudget(more)).toBe(true);
});

test('an outing saved before the time scale still works, and recalculates with the allowance', () => {
  const o = plan(240, { interests: ['water'] }).outings[0];
  const { allowanceMin, budgetMin, ...old } = o; // older saved plans have neither
  const legacy: Outing = { ...old, totalMin: o.driveMin + o.visitMin };
  expect(overBudget(legacy)).toBe(false); // no budget known: never called over
  const again = { ...legacy, ...recompute(home, legacy.stops) };
  expect(again.allowanceMin).toBe(legacy.stops.length * 5);
  expect(again.totalMin).toBe(again.driveMin + again.visitMin + again.allowanceMin!);
  expect(again.budgetMin).toBeUndefined();
});

test('filters still apply with a time budget: step-free, 2WD and interests', () => {
  const step = plan(180, { interests: ['water'], stepFree: true }, [falls, { ...picnic, info: { wheelchair: 'no' } }]);
  expect(ids(step.outings)).not.toContain('pic');
  expect(step.outings[0].stops[0].cautions).toContain('Step-free access not confirmed');
  const twoWd = plan(480, { sealedOnly: true }, all);
  expect(ids(twoWd.outings)).not.toContain('camp');
  const coast = plan(180, { interests: ['coast'] });
  expect(coast.outings.every((o) => o.stops.find((s) => s.main)!.place.kind === 'beach')).toBe(true);
});

test('a small island: several close stops make one outing, never over the time or stretched to fill it', () => {
  const isle = [
    P('i1', 'beach', 'North Beach', [138.60, -34.902], { wikidata: 'Q21', info: { description: 'Sandy beach by the harbour.' } }),
    P('i2', 'lookout', 'Harbour Lookout', [138.62, -34.92], { wikidata: 'Q22', info: { description: 'Views over the town.' } }),
    P('i3', 'heritage', 'Old Lighthouse', [138.60, -34.94], { wikidata: 'Q23', info: { description: 'A stone lighthouse from 1850.' } }),
    P('i4', 'reserve', 'Pond Reserve', [138.58, -34.92], { wikidata: 'Q24', info: { description: 'A path around a pond.' } }),
  ];
  let strung = 0;
  for (const minutes of BUDGET_STEPS.filter((m) => m >= 60)) for (const o of plan(minutes, {}, isle).outings) {
    expect(o.totalMin).toBeLessThanOrEqual(minutes);
    if (!/ more close by$/.test(o.title)) continue;
    strung++;
    expect(o.stops.length).toBeGreaterThanOrEqual(2);
    expect(o.totalMin).toBeGreaterThanOrEqual(minutes * 0.6);
    // the travel is the same offline estimate as any other outing with these stops
    expect(recompute(home, o.stops).totalMin).toBe(o.totalMin);
  }
  expect(strung).toBeGreaterThan(0);
  // one close place alone can't fill a day: say so rather than pad it
  expect(plan(480, {}, isle.slice(0, 1)).outings).toHaveLength(0);
});
