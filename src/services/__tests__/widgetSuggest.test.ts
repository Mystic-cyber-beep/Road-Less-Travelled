/**
 * Regression: the Samsung's large widget suggested "Grange Hall, 1898" under Where to next. The
 * fresh-parse rule already rejected it, but tiles cached by older versions (and the user's own
 * list) still carried it as a lookout, and the widget took one of the five nearest names.
 */
import { placeTileKey, parsePlaces, isSuggestable, isChain, Place } from '../../core/places';
import { pickNext, suitability } from '../../core/quality';
import { genericName } from '../../core/places';

const home: [number, number] = [138.49, -34.905]; // Grange
const grangeHall: Place = { id: 'osm:n1', kind: 'lookout', name: 'Grange Hall, 1898', lonlat: [138.495, -34.902], source: 'osm', info: {} };
const falls: Place = { id: 'osm:n2', kind: 'waterfall', name: 'Second Falls', lonlat: [138.68, -34.97], source: 'osm', info: {}, wikidata: 'Q1' };
const hall: Place = { id: 'osm:n3', kind: 'heritage', name: 'Old Institute Hall ruins', lonlat: [138.52, -34.91], source: 'osm', info: {} };
const picnic: Place = { id: 'osm:n4', kind: 'picnic', name: 'Picnic area', lonlat: [138.5, -34.92], source: 'osm', info: {} };

async function setup(tiles: Record<string, Place[]>, wish: { title: string; category: string; lon: number; lat: number }[] = [], withCatalogue = false) {
  require('expo-sqlite').__resetAll();
  jest.resetModules();
  jest.doMock('../roadData', () => ({ overpassRequest: () => Promise.reject(new Error('offline')) })); // no network at all
  // these cases test the phone's own cache; the bundled catalogue has its own test below
  // (both of its files: the picks have checked places near Grange too, such as Glenelg Beach)
  for (const file of ['../../data/catalogue.json', '../../data/worldPicks.json']) {
    if (!withCatalogue) jest.doMock(file, () => ({ about: '', built: '', regions: [], places: [] }));
    else jest.dontMock(file);
  }
  // the recommendation gate: a waterfall needs a reviewer, so these fixtures stand for reviewed places
  jest.doMock('../curation', () => ({ ...jest.requireActual('../curation'), curatedFor: (p: { wikidata?: string }) => (p.wikidata === 'Q1' || p.wikidata === 'Q2' ? { curation: { why: '', evidence: [] } } : null) }));
  const db = require('../../data/db') as typeof import('../../data/db');
  const { store } = require('../../state/store') as typeof import('../../state/store');
  const places = require('../places') as typeof import('../places');
  const widgets = require('../widgets') as typeof import('../widgets');
  const d = await db.getDb();
  const me = store.get().me.id;
  await d.runAsync("INSERT INTO journeys (id, user_id, started_at, status, updated_at) VALUES ('j1', ?, 1, 'done', 1)", me);
  await d.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon) VALUES (?, 0, 1, ?, ?)', 'j1', home[1], home[0]);
  for (const w of wish) {
    await d.runAsync('INSERT INTO discoveries (id, user_id, title, category, lat, lon, visited_at, created_at, updated_at, wish) VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, 1)',
      `d-${w.title}`, me, w.title, w.category, w.lat, w.lon);
  }
  // tiles saved by an older version of the app (catalogue version 3, before the fix)
  for (const [tile, list] of Object.entries(tiles)) await db.kvSet(`places:v1:${tile}`, { at: Date.now(), places: list, v: 3 });
  const box = places.boxAround(home, 40); // nothing loaded yet: the widget reads the phone's cache itself
  return { places, widgets, box };
}

const tileOf = (p: Place) => placeTileKey(p.lonlat[0], p.lonlat[1]);
const tiles = (...ps: Place[]) => ps.reduce<Record<string, Place[]>>((m, p) => ((m[tileOf(p)] ??= []).push(p), m), {});

test('an old cached "Grange Hall, 1898" lookout is re-checked offline and never suggested', async () => {
  const { places, widgets, box } = await setup(tiles(grangeHall, falls, hall, picnic));
  const w = await widgets.whereNext();
  const ids = places.cachedPlaces(box).map((p) => p.id);
  expect(ids).not.toContain('osm:n1');
  expect(ids).toEqual(expect.arrayContaining(['osm:n2', 'osm:n3'])); // a real heritage hall stays
  expect(w.idea).not.toMatch(/Grange Hall/);
  expect(w.idea).toBe('Second Falls'); // the better, checked alternative, though further away
});

test('only Grange Hall and a generic picnic area nearby: a neutral idea, not filler', async () => {
  const { widgets } = await setup(tiles(grangeHall, picnic));
  const w = await widgets.whereNext();
  expect(w.idea).toBe('Find a new road');
});

test('map-only places with no independent evidence never reach the widget (release blocker, 25 Dec)', async () => {
  const fakeLookout: Place = { id: 'osm:n7', kind: 'lookout', name: 'Smith Road Lookout', lonlat: [138.52, -34.93], source: 'osm', info: {} };
  const unconfirmedFalls: Place = { ...falls, id: 'osm:n8', name: 'Other Falls', wikidata: undefined, lonlat: [138.6, -34.95] };
  const { widgets } = await setup(tiles(fakeLookout, unconfirmedFalls));
  expect((await widgets.whereNext()).idea).toBe('Find a new road');
});

test("an old wishlist entry for the hall stays in the user's list but isn't put on the widget", async () => {
  const { widgets } = await setup(tiles(falls), [{ title: 'Grange Hall, 1898', category: 'lookout', lon: grangeHall.lonlat[0], lat: grangeHall.lonlat[1] }]);
  expect((await widgets.whereNext()).idea).toBe('Second Falls');
  const { widgets: w2 } = await setup(tiles(falls), [{ title: 'Cleland Wildlife Park', category: 'other', lon: 138.7, lat: -34.97 }]);
  expect((await w2.whereNext()).idea).toBe('Cleland Wildlife Park'); // the user's own choice comes first
});

test('the fresh-parse and cached rules agree; a heritage hall is not a lookout', () => {
  expect(parsePlaces({ elements: [{ type: 'node', id: 9, lat: -34.9, lon: 138.49, tags: { tourism: 'viewpoint', name: 'Grange Hall, 1898' } }] })).toEqual([]);
  expect(isSuggestable(grangeHall)).toBe(false);
  expect(isSuggestable(hall)).toBe(true);
  expect(isSuggestable({ ...grangeHall, kind: 'heritage' })).toBe(true);
});

test('ranking prefers reviewed, worthwhile places and rotates among the best', () => {
  const near = [grangeHall, falls, hall, picnic].map((p, i) => ({ ...p, distance: 2000 + i * 3000 }));
  const score = (p: Place) => suitability(p, p.id === 'osm:n2', isSuggestable, genericName);
  const picks = new Set(Array.from({ length: 10 }, (_, d) => pickNext(near, score, d)?.id));
  expect(picks.has('osm:n1')).toBe(false);
  expect(picks.has('osm:n4')).toBe(false); // generic "Picnic area" isn't worth a trip on its own
  expect(picks).toEqual(new Set(['osm:n2'])); // an unreviewed ruin 8 km away isn't strong enough on its own
  const lookout = { id: 'osm:n5', kind: 'lookout' as const, name: 'Mount Osmond Lookout', lonlat: [138.65, -34.96] as [number, number], source: 'osm' as const, info: {}, wikidata: 'Q2', distance: 9000 };
  const both = new Set(Array.from({ length: 10 }, (_, d) => pickNext([...near, lookout], score, d)?.id));
  expect(both).toEqual(new Set(['osm:n2', 'osm:n5'])); // a different good idea on different days
});

test('chains are recognised from brand tags and names; charity op shops are not chains', () => {
  const [gj] = parsePlaces({ elements: [{ type: 'node', id: 1, lat: 0, lon: 0, tags: { amenity: 'cafe', name: 'Coffee', brand: "Gloria Jean's" } }] });
  expect(isChain(gj)).toBe(true);
  expect(isChain({ kind: 'cafe', name: 'Muffin Break Marion', info: {} })).toBe(true);
  expect(isChain({ kind: 'cafe', name: 'Bean Bar & Kitchen', info: {} })).toBe(false); // but not called independent either
  expect(isChain({ kind: 'thrift', name: 'Salvos Stores', info: { shop: 'charity', brand: 'Salvos Stores' } })).toBe(false);
  expect(isChain({ kind: 'thrift', name: 'Cash Converters', info: { shop: 'second_hand' } })).toBe(true);
  expect(parsePlaces({ elements: [{ type: 'node', id: 2, lat: 0, lon: 0, tags: { amenity: 'cafe', name: 'Quick', cuisine: 'fast_food' } }] })).toEqual([]);
});

test('the bundled catalogue offers a checked place offline, and never a candidate-only junk entry', async () => {
  const { widgets } = await setup(tiles(grangeHall), [], true);
  const w = await widgets.whereNext();
  expect(w.idea).not.toMatch(/Grange Hall|Find a new road/);
  const cat = require('../catalogue') as typeof import('../catalogue');
  const e = cat.catalogue().places.find((p) => p.name === w.idea);
  expect(e).toBeDefined();
  expect(['reviewed', 'corroborated']).toContain(e!.tier); // a mapped-only candidate doesn't reach the widget
});

test('the widget, Discoveries and the planner rank one deduplicated list: old cache + catalogue + live give one Henley Beach', async () => {
  // an older version's tile holds the suburb, the beach itself and the jetty (no "feature" yet)
  const old: Place[] = [
    { id: 'osm:n250734877', kind: 'beach', name: 'Henley Beach', lonlat: [138.4987, -34.91588], source: 'osm', info: {}, wikidata: 'Q12059873' },
    { id: 'osm:w4000001', kind: 'beach', name: 'Henley Beach', lonlat: [138.4921, -34.9172], source: 'osm', info: {} },
    { id: 'osm:w230622935', kind: 'beach', name: 'Henley Beach Jetty', lonlat: [138.49213, -34.91975], source: 'osm', info: {} },
    { id: 'osm:r1530651', kind: 'reserve', name: 'Greenfields Wetlands', lonlat: [138.58262, -34.82559], source: 'osm', info: {} },
    { id: 'osm:w100', kind: 'reserve', name: 'Greenfields Wetlands', lonlat: [138.5905, -34.8318], source: 'osm', info: {} },
  ];
  const { places, widgets, box } = await setup(tiles(...old), [], true);
  await places.warmFromCache(box);
  const list = places.cachedPlaces(box);
  const names = list.map((p) => p.name);
  expect(names.filter((n) => /^Henley Beach/.test(n ?? ''))).toEqual(['Henley Beach']);
  expect(names.filter((n) => n === 'Greenfields Wetlands')).toHaveLength(1);
  const henley = list.find((p) => p.name === 'Henley Beach')!;
  expect(henley.related?.map((r) => r.name)).toEqual(['Henley Beach Jetty']);
  // Discoveries' nearby list goes through the same merge
  const near = places.dedupeByName(places.nearestPlaces(list, home, 400));
  expect(near.filter((p) => /^Henley Beach/.test(p.name ?? ''))).toHaveLength(1);
  // and the widget picks from it (never two Henley entries to rotate between)
  const w = await widgets.whereNext();
  expect(w.idea).not.toBe('Henley Beach Jetty');
});
