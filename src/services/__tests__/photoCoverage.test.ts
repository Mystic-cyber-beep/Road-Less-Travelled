/**
 * Photos everywhere: a place reached another way (a live map record, a feed post, an old pin)
 * still shows its canonical catalogue entry's gallery, never a different place's; the photo step
 * never takes photos away when a lookup is cut short; and the coverage report counts honestly.
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Place } from '../../core/places';
import { catalogue, catalogueSameAs, cataloguePhotos } from '../catalogue';
import { catalogueGallery, hasKnownPhoto } from '../placeGallery';
import { configure, enrichPhotos, Entry } from '../../../tools/catalogue/photos';
import { featuredStats, photoCoverage, photoStats } from '../../../tools/catalogue/report';
import { reviewedNamesOf } from '../../../tools/catalogue/photos-run';

const withPhotos = () => catalogue().places.filter((e) => e.photo && e.name && e.name.includes(' ') && !['cafe', 'thrift'].includes(e.kind));

test('a place with another id but the same name, kind and position gets the canonical gallery', () => {
  const e = withPhotos()[0];
  const other: Place = { id: 'osm:n999999999999', kind: e.kind, name: e.name, lonlat: [e.lonlat[0] + 0.0004, e.lonlat[1]], source: 'osm', info: {} };
  expect(catalogueSameAs(other)?.id).toBe(e.id);
  expect(catalogueGallery(other).map((g) => g.key)).toEqual(cataloguePhotos(e).map((p) => p.file));
  expect(hasKnownPhoto(other)).toBe(true);
});

test("never another place's photos: a different name nearby, or the same name far away, gets none", () => {
  const e = withPhotos()[0];
  const near: Place = { id: 'osm:n999999999998', kind: e.kind, name: 'Somewhere Else Entirely', lonlat: e.lonlat, source: 'osm', info: {} };
  const far: Place = { id: 'osm:n999999999997', kind: e.kind, name: e.name, lonlat: [e.lonlat[0] + 0.5, e.lonlat[1]], source: 'osm', info: {} };
  expect(catalogueSameAs(near)).toBeNull();
  expect(catalogueSameAs(far)).toBeNull();
  expect(catalogueGallery(near)).toEqual([]);
  // a café is only ever the same café: a different business at the same spot gets nothing
  const cafe = catalogue().places.find((x) => x.kind === 'cafe' && x.name)!;
  expect(catalogueSameAs({ id: 'osm:n999999999996', kind: 'cafe', name: 'Another Café', lonlat: cafe.lonlat })).toBeNull();
});

test('the same Wikidata item close by is the same place, whatever the record calls it', () => {
  const e = catalogue().places.find((x) => x.wikidata && x.photo)!;
  expect(catalogueSameAs({ id: 'feed:post-place', kind: e.kind, name: 'what the poster typed', lonlat: e.lonlat, wikidata: e.wikidata })?.id).toBe(e.id);
});

test('the photo step keeps what a place had when its lookups could not be made (offline, rate limits)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rlt-photo-cache-'));
  configure({ cache: dir, offline: true });
  const photo = { file: 'File:Test falls.jpg', licence: 'CC BY-SA 4.0', author: 'A', thumb: 'https://upload.wikimedia.org/x.jpg', page: '', reviewed: false };
  const entries: Entry[] = [
    { id: 'a', kind: 'waterfall', name: 'Test Falls', lonlat: [138, -35], region: 'fleurieu', tier: 'candidate', info: {}, evidence: {}, photo, more: [{ ...photo, file: 'File:Test falls 2.jpg' }] },
    { id: 'b', kind: 'lookout', name: 'Test Lookout', lonlat: [138.1, -35], region: 'fleurieu', tier: 'candidate', info: {}, evidence: {}, wikidata: 'Q1' },
  ];
  await enrichPhotos(entries, {}, () => {});
  expect([entries[0].photo?.file, ...(entries[0].more ?? []).map((p) => p.file)]).toEqual(['File:Test falls.jpg', 'File:Test falls 2.jpg']);
  expect(entries[1].photo).toBeUndefined();
  expect(entries[0].evidence.item).toBeUndefined(); // nothing linked without an answer
});

test('the coverage report counts places, promoted places, featured views and gaps', () => {
  const p = (file: string) => ({ file, licence: 'CC0', author: 'A', thumb: '', page: '', reviewed: false, match: 'p18' as const });
  const base = { kind: 'beach' as const, lonlat: [138, -35] as [number, number], info: {}, evidence: {} };
  const before: Entry[] = [
    { ...base, id: 'x', name: 'X Beach', region: 'r', tier: 'corroborated' },
    { ...base, id: 'y', name: 'Y Beach', region: 'r', tier: 'candidate', photo: p('File:Y.jpg') },
  ];
  const after: Entry[] = [{ ...before[0], photo: p('File:X.jpg'), more: [p('File:X2.jpg')] }, before[1]];
  expect(photoStats(before)).toMatchObject({ places: 2, withPhoto: 1, promoted: 1, promotedWithPhoto: 0, multi: 0 });
  expect(photoStats(after)).toMatchObject({ withPhoto: 2, promotedWithPhoto: 1, multi: 1, photos: 3 });
  const curated = [{ id: 'cx', title: 'X Beach', reviewed: true, file: 'File:Curated X.jpg', curation: { placeId: 'x' } }];
  expect(featuredStats(curated, before)).toMatchObject({ featured: 1, withReviewedPhoto: 1, withTwoViews: 0 });
  expect(featuredStats(curated, after)).toMatchObject({ withTwoViews: 1, views: { cx: 3 } });
  const md = photoCoverage({ built: 'test', regions: [{ id: 'r', name: 'Region R' }], before, after, curated });
  expect(md).toContain('| Places with at least one photo | 1 of 2 (50%) | 2 of 2 (100%) |');
  expect(md).toContain('| Promoted places (corroborated or reviewed) with a photo | 0 of 1 (0%) | 1 of 1 (100%) |');
  expect(md).toContain('| Region R | 2 |');
  expect(md).toContain('| X Beach | 1 | 3 |');
});

test("a reviewer's name for a featured place helps find its photos; unreviewed or unmapped entries add nothing", () => {
  const base = { kind: 'reserve' as const, lonlat: [138.47, -35.18] as [number, number], region: 'fleurieu', tier: 'corroborated', info: {}, evidence: {} };
  const entries: Entry[] = [{ ...base, id: 'osm:w1', name: 'Moana Sands Conservation Park', aliases: ['osm:n2'] }];
  expect(reviewedNamesOf([
    { title: 'Ochre Point, Moana', reviewed: true, curation: { placeId: 'osm:n2' } },
    { title: 'Somewhere unchecked', reviewed: false, curation: { placeId: 'osm:w1' } },
    { title: 'Not on the map', reviewed: true, curation: {} },
    { title: 'Moana Sands Conservation Park', reviewed: true, curation: { placeId: 'osm:w1' } },
  ], entries)).toEqual({ 'osm:w1': ['Ochre Point'] });
});

describe('a catalogue rebuild never loses a photo', () => {
  const { keepPhotos } = require('../../../tools/catalogue/photos');
  const ph = (file: string) => ({ file, licence: 'CC BY-SA 4.0', author: 'A', thumb: 't', page: 'p', reviewed: false });
  const e = (id: string, files: string[], aliases?: string[]) => ({ id, ...(aliases ? { aliases } : {}), name: id, kind: 'beach', lonlat: [138.5, -34.9], region: 'adelaide', info: {}, source: 'osm',
    ...(files.length ? { photo: ph(files[0]) } : {}), ...(files.length > 1 ? { more: files.slice(1).map(ph) } : {}) });
  test('photos of the last build come back, after the new ones, by id or alias, never twice', () => {
    const before = [e('osm:w1', ['File:A.jpg', 'File:B.jpg']), e('osm:w2', ['File:C.jpg'])];
    const after = [e('osm:w1', ['File:B.jpg']), e('osm:w9', [], ['osm:w2'])];
    expect(keepPhotos(before, after, {})).toEqual({ places: 2, photos: 2 });
    expect([after[0].photo!.file, ...(after[0] as any).more.map((p: any) => p.file)]).toEqual(['File:B.jpg', 'File:A.jpg']);
    expect(after[1].photo!.file).toBe('File:C.jpg');
  });
  test("a photo a person turned down doesn't come back", () => {
    const before = [e('osm:w1', ['File:Street_with_cars.jpg', 'File:Beach.jpg']), e('osm:w2', ['File:X.jpg'])];
    const after = [e('osm:w1', []), e('osm:w2', [])];
    keepPhotos(before, after, { 'osm:w1': { photos: { 'File:Street with cars.jpg': 'reject' }, by: 'x', at: 'y' }, 'osm:w2': { photo: 'reject', by: 'x', at: 'y' } });
    expect(after[0].photo!.file).toBe('File:Beach.jpg');
    expect((after[0] as any).more).toBeUndefined();
    expect(after[1].photo).toBeUndefined();
  });
  test('a photo found again on a neighbouring place stays where it was (the jetty, not the bay)', () => {
    const before = [e('osm:jetty', ['File:From the jetty.jpg']), e('osm:bay', ['File:Bay.jpg'])];
    const after = [e('osm:jetty', []), e('osm:bay', ['File:Bay.jpg', 'File:From the jetty.jpg'])];
    keepPhotos(before, after, {});
    expect(after[0].photo!.file).toBe('File:From the jetty.jpg');
    expect(after[1].photo!.file).toBe('File:Bay.jpg');
    expect((after[1] as any).more).toBeUndefined();
  });
});
