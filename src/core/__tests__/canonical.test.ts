/**
 * Regression: Discoveries nearby on the Samsung (24 Dec 2026) showed "Henley Beach", "Henley Beach
 * Jetty" and "Henley Beach" next to each other, all with the jetty photo, and several "Greenfields
 * Wetlands". These fixtures use the real records' ids and positions.
 */
import { baseName, isPier, mergeSamePlaces, normName, photoClashes, samePlace } from '../canonical';
import { haversine } from '../geo';
import { DEFAULT_PREFS, OutingCandidate, buildOutings } from '../outings';
import { Place, parsePlaces } from '../places';

const P = (id: string, kind: Place['kind'], name: string | null, lonlat: [number, number], extra: Partial<Place> = {}): Place =>
  ({ id, kind, name, lonlat, source: 'osm', info: {}, ...extra });
const merge = (xs: Place[]) => mergeSamePlaces(xs, haversine);

// the bundled catalogue's records (built before this fix): the suburb's node and the jetty
const catSuburb = P('osm:n250734877', 'beach', 'Henley Beach', [138.4987, -34.91588], { wikidata: 'Q12059873' });
const catJetty = P('osm:w230622935', 'beach', 'Henley Beach Jetty', [138.49213, -34.91975]);
// a live map download: the same suburb (now known to be one), the beach itself and the jetty again
const liveSuburb = { ...catSuburb, feature: 'suburb' as const };
const liveBeach = P('osm:w4000001', 'beach', 'Henley Beach', [138.4921, -34.9172]); // the sand, ~600 m from the suburb's node
const liveJetty = { ...catJetty, feature: 'pier' as const };

describe('Henley Beach: suburb, beach and jetty', () => {
  test('the catalogue alone: one card, the jetty a related point with its own position', () => {
    const out = merge([catSuburb, catJetty]);
    expect(out).toHaveLength(1);
    expect(out[0].name).toBe('Henley Beach');
    expect(out[0].related).toEqual([expect.objectContaining({ id: 'osm:w230622935', name: 'Henley Beach Jetty', lonlat: [138.49213, -34.91975] })]);
    expect(out[0].aka).toContain('Henley Beach Jetty'); // search and tagging still find it
    expect(out[0].aliases).toContain('osm:w230622935'); // saves and photos keyed by the jetty's id
  });

  test('catalogue + live + old cache, in any order: still one card, at the beach itself', () => {
    const lists = [
      [catSuburb, catJetty, liveSuburb, liveBeach, liveJetty],
      [liveBeach, liveJetty, liveSuburb, catSuburb, catJetty],
      [catJetty, liveBeach, catSuburb],
    ];
    for (const xs of lists) {
      const out = merge(xs);
      expect(out.map((p) => p.name)).toEqual(['Henley Beach']);
      const card = out[0];
      expect(card.wikidata).toBe('Q12059873'); // facts from every record are kept
      expect(card.related?.map((r) => r.id)).toEqual(['osm:w230622935']);
      const ids = [card.id, ...(card.aliases ?? [])];
      for (const x of xs) expect(ids).toContain(x.id);
    }
    // where to go is the sand, not the suburb's centre ~600 m inland
    expect(merge([catSuburb, liveSuburb, liveBeach])[0].lonlat).toEqual(liveBeach.lonlat);
  });

  test('merging is stable: running it again changes nothing', () => {
    const once = merge([catSuburb, catJetty, liveBeach]);
    const twice = merge([...once, liveSuburb, liveJetty, liveBeach]);
    expect(twice).toHaveLength(1);
    expect(twice[0].id).toBe(once[0].id);
  });

  test('parsing tells a suburb and a pier from the beach itself', () => {
    const els = [
      { type: 'node', id: 250734877, lat: -34.91588, lon: 138.4987, tags: { place: 'suburb', name: 'Henley Beach', wikidata: 'Q12059873' } },
      { type: 'way', id: 230622935, center: { lat: -34.91975, lon: 138.49213 }, tags: { man_made: 'pier', name: 'Henley Beach Jetty' } },
      { type: 'way', id: 4000001, center: { lat: -34.9172, lon: 138.4921 }, tags: { natural: 'beach', name: 'Henley Beach' } },
    ];
    const ps = parsePlaces({ elements: els });
    expect(ps.map((p) => p.feature)).toEqual(['suburb', 'pier', undefined]);
    expect(merge(ps)).toHaveLength(1);
  });
});

test('the same beach name ~700 m apart is one beach; 15 km apart it is two', () => {
  const a = P('osm:w1', 'beach', 'Shelly Beach', [138.50, -35.00]);
  const b = P('osm:w2', 'beach', 'Shelly beach', [138.5075, -35.0015]); // ~700 m, different case
  expect(haversine(a.lonlat, b.lonlat)).toBeGreaterThan(600);
  expect(merge([a, b])).toHaveLength(1);
  expect(merge([a, P('osm:w3', 'beach', 'Shelly Beach', [138.6, -35.1])])).toHaveLength(2);
});

test('different beaches that share a word stay apart; a jetty only joins its own beach', () => {
  const out = merge([
    P('osm:w75687584', 'beach', 'Semaphore Park Beach', [138.47561, -34.85725]),
    P('osm:w75687585', 'beach', 'West Lakes Shore Beach', [138.47944, -34.87171]),
    P('osm:w75687586', 'beach', 'Tennyson Beach', [138.48447, -34.8881]),
    P('osm:w29222191', 'beach', 'Semaphore Jetty', [138.47698, -34.83757]),
    P('osm:w9', 'beach', 'Semaphore Beach', [138.4772, -34.8390]),
    P('osm:w23173471', 'beach', 'Grange Beach', [138.48819, -34.90253]),
    P('osm:w174915654', 'beach', 'Grange Jetty', [138.48739, -34.9026]),
  ]);
  expect(out.map((p) => p.name)).toEqual(['Semaphore Park Beach', 'West Lakes Shore Beach', 'Tennyson Beach', 'Semaphore Beach', 'Grange Beach']);
  expect(out.find((p) => p.name === 'Semaphore Beach')!.related?.map((r) => r.name)).toEqual(['Semaphore Jetty']);
  expect(out.find((p) => p.name === 'Grange Beach')!.related?.map((r) => r.name)).toEqual(['Grange Jetty']);
  expect(out.find((p) => p.name === 'Semaphore Park Beach')!.related).toBeUndefined();
});

test('a jetty with no beach of its own stays a card', () => {
  const out = merge([P('osm:w29222079', 'beach', 'Glenelg Jetty', [138.50919, -34.9805]), P('osm:w1', 'beach', 'Brighton Beach', [138.515, -35.017])]);
  expect(out).toHaveLength(2);
});

test('Greenfields Wetlands mapped several times (areas, a picnic ground) is one card', () => {
  const out = merge([
    P('osm:r1530651', 'reserve', 'Greenfields Wetlands', [138.58262, -34.82559]),
    P('osm:w100', 'reserve', 'Greenfields Wetlands', [138.5905, -34.8318]), // ~1 km: another part of the wetlands
    P('osm:w101', 'reserve', 'Greenfields wetlands', [138.5778, -34.8203]),
    P('osm:n102', 'picnic', 'Greenfields Wetlands', [138.5850, -34.8270]),
    P('osm:w103', 'reserve', 'Greenfields Wetlands Reserve', [138.5839, -34.8262]),
  ]);
  expect(out).toHaveLength(1);
  expect(out[0].aliases).toHaveLength(4);
  expect(out[0].also).toEqual(['reserve']); // the picnic ground leads (more specific), the reserve is listed
});

test('businesses are never merged by name alone: two branches stay two cards', () => {
  const a = P('osm:n1', 'cafe', 'Beach Hut Café', [138.4925, -34.918], { info: { hours: 'Mo-Su 07:00-15:00' } });
  const b = P('osm:n2', 'cafe', 'Beach Hut Cafe', [138.4990, -34.918]); // ~600 m
  expect(merge([a, b])).toHaveLength(2);
  expect(merge([a, { ...b, id: 'osm:n3', lonlat: [138.4926, -34.9181] }])).toHaveLength(1); // the same shop mapped twice
  // a café named after the jetty is not the jetty
  const kiosk = P('osm:n4', 'cafe', 'Henley Beach Jetty Kiosk', [138.4922, -34.9197]);
  expect(isPier(kiosk)).toBe(false);
  expect(merge([catSuburb, catJetty, kiosk])).toHaveLength(2);
});

test('the same photo is never a reason to merge', () => {
  // two different beaches whose catalogue photo happens to be the same file
  const a = P('osm:w1', 'beach', 'North Beach', [138.5, -35.0]);
  const b = P('osm:w2', 'beach', 'South Beach', [138.501, -35.004]);
  expect(samePlace(a, b, haversine)).toBe(false);
  expect(merge([a, b])).toHaveLength(2);
  // but one photo never leads two cards in a list: the second card is told to avoid it
  const key = (p: Place) => 'File:Henley Beach Jetty.jpg';
  const avoid = photoClashes([a, b], key);
  expect(avoid.has('osm:w1')).toBe(false);
  expect(avoid.get('osm:w2')).toBe('File:Henley Beach Jetty.jpg');
  expect(photoClashes([a, b], (p) => (p.id === 'osm:w1' ? 'curated:File:X_y.jpg' : 'File:X y.jpg')).get('osm:w2')).toBe('File:X y.jpg');
});

test('names are normalised for comparison only', () => {
  expect(normName('  The Mt. Lofty  Summit ')).toBe('mount lofty summit');
  expect(normName('Café Ünique')).toBe('cafe unique');
  expect(baseName('Henley Beach Jetty')).toBe('henley');
  expect(baseName('Semaphore Park Beach')).toBe('semaphore park');
  expect(baseName('Greenfields Wetlands')).toBe('greenfields');
});

test('an outing never has the same destination twice (beach + its jetty, or duplicate records)', () => {
  const home: [number, number] = [138.60, -34.92];
  const C = (p: Place, extra: Partial<OutingCandidate> = {}): OutingCandidate => ({ ...p, exploredKmNear: 0, ...extra } as OutingCandidate);
  // unmerged records, as an older saved list or a caller that skipped the merge would pass them
  const cands = [
    C(liveBeach, { info: { description: 'Long sandy beach with a jetty.' }, wikidata: 'Q12059873' }),
    C(catJetty, { info: { description: 'The jetty.' } }),
    C(liveSuburb),
    C(P('osm:n5', 'lookout', 'Tennyson Dunes lookout', [138.4850, -34.8890]), { wikidata: 'Q99' }),
    C(P('osm:n6', 'heritage', 'Fort Glanville', [138.4862, -34.8810]), { wikidata: 'Q5471298' }),
    C(P('osm:n7', 'picnic', 'Henley Square picnic', [138.4935, -34.9188])),
    // the wetlands as a reserve and (1.2 km away) as a picnic ground, not folded together
    C(P('osm:r1530651', 'reserve', 'Greenfields Wetlands', [138.58262, -34.82559]), { wikidata: 'Q5605093', info: { description: 'Constructed wetlands with boardwalks and birdlife.' } }),
    C(P('osm:n102', 'picnic', 'Greenfields Wetlands', [138.5960, -34.8290])),
  ];
  for (let seed = 1; seed < 30; seed++) {
    const r = [...buildOutings(home, cands, { ...DEFAULT_PREFS, time: 'day', interests: ['coast'] }, 3, seed).outings,
      ...buildOutings(home, cands, { ...DEFAULT_PREFS, time: 'half', interests: ['bush'] }, 3, seed).outings];
    for (const o of r) {
      const ids = o.stops.map((s) => s.place.id);
      expect(new Set(ids).size).toBe(ids.length);
      const henley = o.stops.filter((s) => /henley beach/i.test(s.place.name ?? ''));
      expect(henley.length).toBeLessThanOrEqual(1);
      expect(o.stops.filter((s) => s.place.name === 'Greenfields Wetlands').length).toBeLessThanOrEqual(1);
    }
  }
});
