/**
 * Bali, New Zealand and Nantucket: places read on their official page, as the app shows them.
 * The live map search is replaced by "offline", so what's planned with is the bundled data.
 */
jest.mock('../planner', () => ({ placesFor: async () => ({ places: [], offline: true }), exploredNear: async () => 0 }));
jest.mock('../exploreActions', () => ({ getHere: async () => null }));

import { haversine, LonLat } from '../../core/geo';
import { needs4wd } from '../../core/gemFit';
import { DEFAULT_PREFS, stayFor, withBudget } from '../../core/outings';
import { arrivalFor } from '../curation';
import { asPlace, catalogue, catalogueEntryFor, regionLabel, searchCatalogue, visitNote, visitWalk } from '../catalogue';
import { gemsNear } from '../gemFinder';
import { planOutings } from '../outings';
import { verdictFor } from '../recommend';

const STARTS: Record<string, LonLat> = {
  Ubud: [115.2625, -8.5069], Canggu: [115.137, -8.648], Queenstown: [168.6626, -45.0312], Auckland: [174.7633, -36.8485], Nantucket: [-70.0995, 41.2835],
};
// mid-morning on the phone's clock: a place that will have shut by the time they arrive is rightly left out
const MORNING = new Date(2026, 11, 30, 10).getTime(), EVENING = new Date(2026, 11, 30, 19).getTime();
const near = (at: LonLat, minutes: number, now = MORNING) => gemsNear(at, minutes, { ids: new Set(), visited: [] }, '2wd', now);
const checked = () => catalogue().places.filter((p) => p.evidence.pick?.page && /doc\.govt\.nz|indonesia\.travel|nantucket-ma\.gov/.test(p.evidence.pick.page));
const report: string[] = [];
afterAll(() => console.log(report.join('\n')));

test('every place read on its official page is verified, explained and reachable by an ordinary car', () => {
  const list = checked();
  expect(list.length).toBeGreaterThanOrEqual(70);
  for (const e of list) {
    const p = asPlace(e), note = visitNote(e), a = arrivalFor(p);
    expect({ id: e.id, v: verdictFor(p) }).toEqual({ id: e.id, v: 'verified' });
    expect(e.info.description).toBeTruthy();
    expect(note).toMatch(/\.$/);
    expect(note!.length).toBeLessThanOrEqual(230);
    expect(needs4wd(note!)).toBe(false);
    if (a) expect({ id: e.id, near: haversine(a.lonlat, e.lonlat) < 3500 }).toEqual({ id: e.id, near: true });
  }
});

test('no place is listed twice', () => {
  const ids = catalogue().places.map((p) => p.id);
  expect(new Set(ids).size).toBe(ids.length);
  const list = checked();
  for (const a of list) for (const b of list) if (a.id < b.id) expect({ a: a.id, b: b.id, same: haversine(a.lonlat, b.lonlat) < 100 }).toEqual({ a: a.id, b: b.id, same: false });
});

test('safety and respect stay on the card', () => {
  const say = (id: string) => visitNote(catalogueEntryFor({ id })!)!;
  expect(say('pick:tirta-empul')).toMatch(/spouts kept for the dead/);
  expect(say('pick:wainui-falls')).toMatch(/heavy rain/);
  expect(say('pick:cape-farewell-lookout')).toMatch(/not fenced/);
  expect(say('pick:te-henga-walkway-viewpoint')).toMatch(/closed south/);
  expect(say('pick:thunder-creek-falls')).toMatch(/lower platform is closed/);
  expect(say('pick:cisco-beach-nantucket')).toMatch(/rips/);
});

test('a place goes by the name on its official page, and the map name still finds it', () => {
  const f = catalogueEntryFor({ id: 'pick:ubud-monkey-forest' })!;
  expect(f.name).toBe('Ubud Monkey Forest');
  expect(f.aka).toContain('Mandala Wisata Wenara Wana');
  for (const text of ['ubud monkey forest', 'sacred monkey forest', 'wenara wana']) expect(searchCatalogue({ text }).map((p) => p.id)).toContain(f.id);
});

test('Nantucket: close places are strung together, and nothing is stretched to fill the time', async () => {
  for (const minutes of [60, 180, 240]) {
    const r = await planOutings({ ...withBudget(DEFAULT_PREFS, minutes), newRoads: false }, () => {}, 0, { start: { lonlat: STARTS.Nantucket, name: 'Town', kind: 'place' } });
    const o = r.outings[0];
    report.push(...r.outings.map((x) => `Nantucket ${minutes} min: ${x.title}: ${x.stops.map((s) => `${s.place.name} (${s.legMin} min there, ${s.visitMin} min)`).join(' → ')} = ${x.totalMin} min`));
    expect(o.stops.length).toBeGreaterThan(minutes > 60 ? 1 : 0); // in an hour, half an hour on one of its beaches is an outing by itself
    expect(o.totalMin).toBeLessThanOrEqual(minutes);
    for (const s of o.stops) expect(s.visitMin).toBeLessThanOrEqual(60);
  }
  // a whole day is more than there is: it says so
  const day = await planOutings({ ...withBudget(DEFAULT_PREFS, 600), newRoads: false }, () => {}, 0, { start: { lonlat: STARTS.Nantucket, name: 'Town', kind: 'place' } });
  expect(day.outings).toEqual([]);
  expect(day.widen[0]).toMatch(/too close to fill/);
  report.push(day.widen[0]);
});

test('Nantucket is named as itself', () => {
  expect(regionLabel(catalogueEntryFor({ id: 'pick:brant-point' })!)).toMatch(/^Nantucket, /);
});

// at least this many real choices within one and three hours; zero is an honest empty answer
const LEAST: Record<string, [number, number]> = { Ubud: [1, 6], Canggu: [2, 6], Queenstown: [0, 4], Auckland: [0, 1], Nantucket: [7, 10] };
test.each(Object.keys(STARTS))('Find somewhere nearby from %s', async (name) => {
  for (const [i, minutes] of [60, 180].entries()) {
    const { gems, longer } = await near(STARTS[name], minutes);
    report.push(`${name}, ${minutes / 60} h nearby: ${gems.map((g) => `${g.place.name} (${g.fit.totalMin} min)`).join(', ') || 'nothing fits'}${longer.length ? `; needs longer: ${longer.map((g) => `${g.place.name} (${g.fit.totalMin} min)`).join(', ')}` : ''}`);
    expect(gems.length).toBeGreaterThanOrEqual(LEAST[name][i]);
    expect(gems.length + longer.length).toBeGreaterThan(0);
    for (const g of gems) {
      expect(g.verdict).toBe('verified');
      expect(g.fit.totalMin).toBeLessThanOrEqual(minutes);
      expect(g.fit.parts.walk).toBeGreaterThanOrEqual(visitWalk(g.place) ?? 0);
    }
  }
});

test.each(Object.keys(STARTS))('the planner from %s fits the time and counts the whole walk', async (name) => {
  for (const minutes of [60, 180]) {
    const r = await planOutings({ ...withBudget(DEFAULT_PREFS, minutes), newRoads: false }, () => {}, 0, { start: { lonlat: STARTS[name], name, kind: 'place' } });
    for (const o of r.outings) {
      report.push(`${name}, ${minutes / 60} h plan: ${o.stops.map((s) => s.place.name).join(' → ')} (${o.totalMin} min)`);
      expect(o.stops.length).toBeGreaterThan(0);
      expect(o.totalMin).toBeLessThanOrEqual(minutes);
      expect(new Set(o.stops.map((s) => s.place.id)).size).toBe(o.stops.length);
      for (const s of o.stops) expect(s.visitMin).toBeGreaterThanOrEqual(visitWalk(s.place) ?? 0);
    }
    // never a dead end: where nothing fills the time, it names a good outing that takes less or more
    if (!r.outings.length) {
      report.push(`${name}, ${minutes / 60} h plan: none; ${r.widen[0]}`);
      expect({ name, minutes, other: !!r.alternative }).toEqual({ name, minutes, other: true });
    }
    if (minutes === 180) expect(r.outings.length).toBeGreaterThan(0);
  }
});

test('a pocket park is a short stop, not a full garden visit', async () => {
  const parks = (await near(STARTS.Nantucket, 60)).gems.filter((g) => /rain-garden|easy-street|washington-street/.test(g.place.id));
  expect(parks.length).toBeGreaterThan(0);
  for (const g of parks) expect(g.fit.parts.stay).toBe(15);
  const c = { kind: 'garden' as const, curated: { access: '', stayMin: 15 } };
  expect(stayFor(c, DEFAULT_PREFS, true)).toBe(15);
});

test('after closing time a place with hours is left out', async () => {
  const names = async (now: number) => (await near(STARTS.Ubud, 180, now)).gems.map((g) => g.place.name);
  expect(await names(MORNING)).toContain('Ubud Monkey Forest');
  expect(await names(EVENING)).not.toContain('Ubud Monkey Forest');
});
