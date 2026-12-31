import { asPlace, catalogueEntryFor, onlyHeldPhotos, photoLook } from '../catalogue';
import { asCuratedPlace, curatedDestinations } from '../curation';
import { catalogueGallery, heroOf, leadPhoto } from '../placeGallery';
const looks = require('../../data/photoLooks.json') as { lead: Record<string, string>; held: Record<string, string>; notLookedAt: string[] };
const all = ['catalogue', 'worldPicks', 'curatedPlaces'].flatMap((f) => (require(`../../data/${f}.json`).places as any[]).flatMap((p) => [p.photo, ...(p.more ?? [])].filter(Boolean).map((x: any) => (x.file ?? p.file).replace(/^File:/, '').replace(/_/g, ' '))));
const place = (id: string) => asPlace(catalogueEntryFor({ id } as any)!);
const days = <T,>(fn: () => T): T[] => Array.from({ length: 12 }, (_, i) => { jest.setSystemTime(Date.UTC(2027, 0, 1 + i, 12)); return fn(); });
beforeAll(() => { jest.useFakeTimers(); });
afterAll(() => { jest.useRealTimers(); });

test('Christies Beach leads with its coastline every day, with its own credit, and never with the street', () => {
  const p = place('osm:n158173492'), list = catalogueGallery(p);
  for (const g of [leadPhoto(p), ...days(() => heroOf(p, list))]) { expect(g!.key).toMatch(/Christies Beach Coastline/); expect(g!.credit).toMatch(/Garfieldfreak123/); }
  expect(list.some((g) => /Beach Road/.test(g.key))).toBe(false);
});
test('a held photo is in no gallery, and a place with only held photos shows its map', () => {
  for (const id of ['osm:r568850', 'osm:r812876', 'pick:parachilna-gorge', 'pick:blinman', 'pick:beechworth', 'pick:tirta-empul', 'pick:rovinj']) {
    const list = catalogueGallery(place(id));
    expect(list.length).toBeGreaterThan(0);
    expect(list.filter((g) => photoLook(g.key) === 'held')).toEqual([]);
  }
  expect(onlyHeldPhotos(catalogueEntryFor({ id: 'pick:arrowtown' } as any)!)).toBe(true);
  expect(leadPhoto(place('pick:arrowtown'))).toBeNull();
});
test('a photo nobody has looked at leads only when there is no other', () => {
  const seen = { key: 'a', uri: '', credit: '', short: '' }, un = { ...seen, key: 'b', unseen: true }, p = place('pick:arrowtown');
  expect(days(() => heroOf(p, [un, seen])!.key).every((k) => k === 'a')).toBe(true);
  expect(heroOf(p, [un])!.key).toBe('b');
});
test('every name in the list is a photo the app has', () => {
  const have = new Set(all);
  expect([...Object.values(looks.lead), ...Object.keys(looks.held), ...looks.notLookedAt].filter((f) => !have.has(f))).toEqual([]);
});
test('people only show when they said yes: the ridge walk whose only photo faces a stranger shows its map, everywhere', () => {
  const file = 'Campuhan Ridge Walk, Ubud, Bali (15003625958).jpg', p = asCuratedPlace(curatedDestinations().find((e) => e.id === 'campuhan-ridge-walk')!);
  expect(photoLook(`File:${file}`)).toBe('held');
  expect(leadPhoto(p)).toBeNull();
  const trip = require('../../data/tripDemo');
  expect(JSON.stringify(Object.values(trip).map((x: any) => (typeof x === 'function' && !x.length ? x() : x)))).not.toMatch(/Campuhan_Ridge_Walk/);
});
test('every dull or best photo is one the app has, and none is both', () => {
  const l = looks as unknown as { dull: Record<string, string>; best: string[] }, have = new Set([...all, ...(require('../../data/drivePhotos.json').photos ?? require('../../data/drivePhotos.json')).map((x: any) => x.file.replace(/^File:/, ''))]);
  expect([...Object.keys(l.dull), ...l.best].filter((f) => !have.has(f))).toEqual([]);
  expect(l.best.filter((f) => f in l.dull)).toEqual([]);
});
