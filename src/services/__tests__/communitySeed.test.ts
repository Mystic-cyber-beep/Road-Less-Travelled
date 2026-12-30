import { regionKeys, regionLine } from '../../core/postRegions';
import { testSeeds } from '../communitySeed';
import { regionForTaggedPlace } from '../postRegion';

test('the regional test posts are real places in South Australia, Bali and Croatia, placed by the place', () => {
  const seeds = testSeeds();
  const by = Object.fromEntries(seeds.map((s) => [s.key, s]));
  expect(regionLine(by['second-valley'].region)).toBe('Second Valley · Fleurieu Peninsula · South Australia');
  expect(regionLine(by['morialta-first-falls'].region)).toBe('Adelaide Hills · South Australia');
  expect(regionLine(by['semaphore-jetty'].region)).toBe('Semaphore · Adelaide & the coast · South Australia');
  expect(regionKeys(by['monkey-forest'].region)).toEqual(['ID', 'ID/id-ba', 'ID/id-ba/ubud-and-the-north']);
  expect(regionKeys(by['banyumala'].region)[1]).toBe('ID/id-ba');
  expect(regionLine(by['plitvice'].region)).toBe('Plitvička Jezera · Lika-Senj County · Croatia');
  // photos only from the app's own licensed sources, credited and labelled as used for a test post
  for (const s of seeds) {
    expect(s.caption).toMatch(/^Test post/);
    if (s.photo) expect(s.photoCredit).toMatch(/©.*· licensed photo of this place, used for a test post$/);
  }
  expect(by['semaphore-jetty'].photo).toBe('place-photo');
  expect(by['plitvice'].photo).toBeUndefined();
});

test('a tagged place gets its region from the place, not from anywhere else', () => {
  // a map result inside the catalogue's area uses the catalogue's travel region and the place's own suburb
  expect(regionLine(regionForTaggedPlace({ id: 'osm:n123', lonlat: [138.5, -34.98] }, { countryCode: 'au', state: 'South Australia', city: 'Adelaide', locality: 'Glenelg' })))
    .toBe('Glenelg · Adelaide & the coast · South Australia');
  // outside it, the map address
  expect(regionLine(regionForTaggedPlace({ id: 'osm:n9', lonlat: [170.50, -45.87] }, { countryCode: 'nz', state: 'Otago', town: 'Dunedin' })))
    .toBe('Dunedin · Otago · New Zealand');
  // near a worldwide pick but with no map address: the picks group's name, without "(picks)"
  expect(regionLine(regionForTaggedPlace({ id: 'osm:n9', lonlat: [170.50, -45.87] }, null))).not.toMatch(/picks/i);
  // nothing known
  expect(regionForTaggedPlace({ id: 'osm:n9', lonlat: [0, 0] }, null)).toBeNull();
});

test('a place inside a new pilot region names that region', () => {
  expect(regionLine(regionForTaggedPlace({ id: 'osm:n9', lonlat: [168.66, -45.03] }, { countryCode: 'nz', state: 'Otago', town: 'Queenstown' })))
    .toMatch(/Queenstown, Arrowtown & Wānaka · Otago · New Zealand$/);
});

test('a place added by hand joins its travel region, not a group of its own', () => {
  const at = regionForTaggedPlace({ id: 'curated:new-in-fleurieu', lonlat: [138.2187, -35.5106] });
  expect(regionLine(at)).toBe('Fleurieu Peninsula · South Australia');
});
