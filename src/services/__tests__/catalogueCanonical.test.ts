/**
 * The bundled catalogue after the canonical merge and the photo step: one entry per destination,
 * old ids still find their entry, every name stays searchable, and no photo is on two entries.
 */
import { samePlace } from '../../core/canonical';
import { haversine } from '../../core/geo';
import { licenceAllowed } from '../../core/photoLicence';
import { Place } from '../../core/places';
import { catalogue, catalogueEntryFor, cataloguePhotos, commonsPage, searchCatalogue } from '../catalogue';

const places = () => catalogue().places;

test('Henley Beach is one entry; the jetty is a related point and its old id still finds the entry', () => {
  const henley = places().filter((p) => /^Henley Beach/.test(p.name ?? ''));
  expect(henley.map((p) => p.name)).toEqual(['Henley Beach']);
  expect(henley[0].related?.map((r) => r.name)).toEqual(['Henley Beach Jetty']);
  expect(catalogueEntryFor({ id: 'osm:w230622935' })?.id).toBe(henley[0].id);
  expect(searchCatalogue({ text: 'henley beach jetty' }).map((e) => e.id)).toContain(henley[0].id);
  expect(cataloguePhotos(henley[0]).length).toBeGreaterThan(1);
});

test('no two catalogue entries are the same destination', () => {
  const xs = places() as unknown as Place[];
  const clashes: string[] = [];
  for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) {
    if (Math.abs(xs[i].lonlat[1] - xs[j].lonlat[1]) > 0.05) continue;
    if (samePlace(xs[i], xs[j], haversine)) clashes.push(`${xs[i].name} / ${xs[j].name}`);
  }
  expect(clashes).toEqual([]);
});

test('every photo is openly licensed, credited, on Wikimedia, and on one entry only', () => {
  const seen = new Map<string, string>();
  for (const e of places()) for (const p of cataloguePhotos(e)) {
    expect(licenceAllowed(p.licence)).toBe(true);
    expect(p.author.length).toBeGreaterThan(0);
    expect(p.thumb).toMatch(/^https:\/\/(upload|thumb)\.wikimedia\.org\//);
    expect(p.page ?? commonsPage(p.file)).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
    const k = p.file.replace(/_/g, ' ');
    expect(seen.get(k) ?? e.id).toBe(e.id);
    seen.set(k, e.id);
  }
});

test("a reviewer's rejected photo never comes back", () => {
  const reviews = require('../../../tools/catalogue/reviews.json').reviews as Record<string, { photos?: Record<string, string> }>;
  for (const [id, r] of Object.entries(reviews)) for (const [file, v] of Object.entries(r.photos ?? {})) {
    if (v !== 'reject') continue;
    const e = catalogueEntryFor({ id });
    expect(cataloguePhotos(e).map((p) => p.file)).not.toContain(file);
  }
});
