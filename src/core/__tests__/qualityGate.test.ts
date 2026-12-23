/**
 * The quality gate's regression cases (handover, 24 December 2026). Each one is a mistake a
 * recommendation app makes easily; if any of these fail, a build isn't ready to show anyone.
 */
import curated from '../../data/curatedPlaces.json';
import { SAMPLE_ADVENTURES } from '../../data/sampleAdventures';
import { routeCautions } from '../adventures';
import { curatedEntryFor } from '../curated';
import { haversine } from '../geo';
import { DEFAULT_PREFS, OutingCandidate, buildOutings, cautionsFor } from '../outings';
import { Place, mergeSamePlaces, parsePlaces } from '../places';
import { placeTier } from '../quality';

const el = (id: number, tags: Record<string, string>, lon = 138.6, lat = -34.9) => ({ type: 'node', id, lon, lat, tags });

test('Grange Hall (1898) mapped as a viewpoint is not a lookout', () => {
  expect(parsePlaces({ elements: [el(1, { tourism: 'viewpoint', name: 'Grange Hall, 1898' })] })).toEqual([]);
});

test('two different “First Falls” keep their own photos; a third elsewhere gets none', () => {
  const list = (curated as any).places;
  expect(curatedEntryFor({ kind: 'waterfall', name: 'First Falls', lonlat: [138.6735, -34.9665] }, list)?.id).toBe('waterfall-gully-first-falls');
  expect(curatedEntryFor({ kind: 'waterfall', name: 'First Falls', lonlat: [138.7215, -34.899] }, list)?.id).toBe('morialta-first-falls');
  expect(curatedEntryFor({ kind: 'waterfall', name: 'First Falls', lonlat: [115.2, -8.4] }, list)).toBeNull(); // Bali
});

test('the same place mapped twice is shown once', () => {
  const a = { id: 'osm:n1', kind: 'lookout', name: 'Windy Point', lonlat: [138.65, -34.99], source: 'osm', info: {} } as Place;
  const b = { ...a, id: 'osm:w2', lonlat: [138.6505, -34.9902] } as Place;
  expect(mergeSamePlaces([a, b], haversine)).toHaveLength(1);
});

test('a café with only “vegan options” is never called vegan, and gluten-free is never called safe', () => {
  const [c] = parsePlaces({ elements: [el(1, { amenity: 'cafe', name: 'Corner Café', 'diet:vegan': 'yes', 'diet:gluten_free': 'yes' })] });
  const text = cautionsFor(c, DEFAULT_PREFS).join(' ');
  expect(text).toMatch(/cross-contact/);
  expect(text).not.toMatch(/\bsafe\b/i);
  expect(c.info.diet).toEqual({ vegan: 'yes', gluten_free: 'yes' }); // kept exactly, not upgraded to "only"
});

test('a closed or vanished business is left out', () => {
  const p = parsePlaces({ elements: [
    el(1, { amenity: 'cafe', name: 'Shut Café', opening_hours: 'off' }),
    el(2, { 'was:amenity': 'cafe', name: 'Former Café' }),
    el(3, { shop: 'charity', name: 'Old Op Shop', end_date: '2024-01-31' }),
  ] });
  expect(p).toEqual([]);
});

test('a place with no photo and unknown access is labelled “mapped, not reviewed” and is never a destination alone', () => {
  const [r] = parsePlaces({ elements: [el(1, { leisure: 'nature_reserve', name: 'Unknown Creek Reserve' })] });
  expect(placeTier(r, false)).toBe('mapped');
  const plan = buildOutings([138.6, -34.92], [{ ...r, exploredKmNear: 0 } as OutingCandidate], { ...DEFAULT_PREFS, interests: ['bush'] });
  expect(plan.outings).toEqual([]); // never pads an itinerary with it
});

test('seasonal closure: a place closed for the season isn’t suggested; month rules are never guessed', () => {
  const p = parsePlaces({ elements: [el(1, { amenity: 'cafe', name: 'Summer Kiosk', opening_hours: 'closed', seasonal: 'summer' })] });
  expect(p).toEqual([]);
});

test('private roads and private land are left out', () => {
  const p = parsePlaces({ elements: [
    el(1, { tourism: 'viewpoint', name: 'Private Lookout', access: 'private' }),
    el(2, { leisure: 'picnic_site', name: 'Farm Picnic', access: 'no' }),
    el(3, { shop: 'farm', name: 'Wholesale Orchard', access: 'private' }),
  ] });
  expect(p).toEqual([]);
});

test('a shared route not checked for over a year says so; sample routes carry a check date', () => {
  const a = SAMPLE_ADVENTURES[0];
  for (const s of SAMPLE_ADVENTURES) expect(s.checked).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(routeCautions(a, Date.parse(a.checked!) + 30 * 86_400_000).join(' ')).not.toMatch(/Last checked/);
  expect(routeCautions(a, Date.parse(a.checked!) + 400 * 86_400_000).join(' ')).toMatch(/Last checked .* things may have changed/);
  expect(routeCautions({ ...a, checked: undefined }).join(' ')).toMatch(/Nobody has checked this route/);
});

test('tiers: a reviewed photo makes a place reviewed; Wikidata alone is only corroborated; members are labelled', () => {
  const base = { source: 'osm' as const };
  expect(placeTier(base, true)).toBe('reviewed');
  expect(placeTier({ ...base, wikidata: 'Q1' }, false)).toBe('corroborated');
  expect(placeTier(base, false)).toBe('mapped');
  expect(placeTier({ source: 'community' }, true)).toBe('community');
});

test('worldwide: places far from South Australia are read the same way (Bali, Tasmania)', () => {
  const p = parsePlaces({ elements: [
    el(1, { waterway: 'waterfall', name: 'Air Terjun Sekumpul', wikidata: 'Q12345' }, 115.18, -8.17),
    el(2, { tourism: 'viewpoint', name: 'Cradle Mountain lookout' }, 145.94, -41.65),
  ] });
  expect(p.map((x) => x.kind)).toEqual(['waterfall', 'lookout']);
  expect(placeTier(p[0], false)).toBe('corroborated');
  expect(placeTier(p[1], false)).toBe('mapped');
});
