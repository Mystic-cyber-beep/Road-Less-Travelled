import { creditFrom, creditLine, licenceAllowed, p18From } from '../photoLicence';

const ii = (licence: string, extra: any = {}) => ({
  mime: 'image/jpeg', thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Falls.jpg/800px-Falls.jpg',
  descriptionurl: 'https://commons.wikimedia.org/wiki/File:Falls.jpg',
  extmetadata: { LicenseShortName: { value: licence }, Artist: { value: '<a href="//commons.wikimedia.org/wiki/User:Jane">Jane Doe</a>' }, LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0' }, ...extra },
});

test('only open licences are shown', () => {
  for (const l of ['CC0', 'Public domain', 'PD-self', 'CC BY 2.0', 'CC BY-SA 4.0', 'CC BY-SA 3.0']) expect([l, licenceAllowed(l)]).toEqual([l, true]);
  for (const l of ['CC BY-NC 2.0', 'CC BY-ND 4.0', 'CC BY-NC-SA 2.0', 'GFDL', '', 'Copyrighted', 'Fair use']) expect([l, licenceAllowed(l)]).toEqual([l, false]);
});

test('credits keep author, licence, link and review date; unsafe files are refused', () => {
  const c = creditFrom('Q1', 'File:Falls.jpg', ii('CC BY-SA 4.0'), 123)!;
  expect(c).toMatchObject({ author: 'Jane Doe', licence: 'CC BY-SA 4.0', licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0', reviewedAt: 123 });
  expect(creditLine(c)).toBe('Photo: Jane Doe, CC BY-SA 4.0, via Wikimedia Commons');
  expect(creditFrom('Q1', 'File:F.jpg', ii('CC BY-NC 2.0'))).toBeNull();
  expect(creditFrom('Q1', 'File:F.jpg', ii('CC BY 4.0', { Restrictions: { value: 'personality' } }))).toBeNull();
  expect(creditFrom('Q1', 'File:F.jpg', { ...ii('CC BY 4.0'), mime: 'video/webm' })).toBeNull();
  expect(creditFrom('Q1', 'File:F.jpg', ii('CC BY 4.0', { Artist: { value: '' } }))).toBeNull(); // nobody to credit
  expect(creditFrom('Q1', 'File:F.jpg', { ...ii('CC BY 4.0'), thumburl: 'https://example.com/x.jpg' })).toBeNull();
});

test('a Wikidata photo is used only when the item is this place', () => {
  const ent = (lat: number, lon: number, extra: any = {}) => ({ claims: {
    P18: [{ rank: 'normal', mainsnak: { datavalue: { value: 'Morialta Falls.jpg' } } }],
    P625: [{ mainsnak: { datavalue: { value: { latitude: lat, longitude: lon } } } }], ...extra } });
  expect(p18From(ent(-34.89, 138.71), [138.712, -34.891])).toBe('File:Morialta Falls.jpg');
  expect(p18From(ent(-35.5, 138.0), [138.712, -34.891])).toBeNull(); // the link points somewhere else
  expect(p18From(ent(-34.89, 138.71, { P31: [{ mainsnak: { datavalue: { value: { id: 'Q5' } } } }] }), [138.712, -34.891])).toBeNull();
  expect(p18From({ claims: {} }, [0, 0])).toBeNull();
});

test('places keep the Wikidata link the map gives them, and only a well-formed one', () => {
  const { parsePlaces } = require('../places');
  const got = parsePlaces({ elements: [
    { type: 'node', id: 1, lat: -34.9, lon: 138.7, tags: { natural: 'waterfall', name: 'Morialta Falls', wikidata: 'Q6911424' } },
    { type: 'node', id: 2, lat: -34.9, lon: 138.71, tags: { natural: 'waterfall', name: 'Other Falls', wikidata: 'Q1; Q2' } },
  ] });
  expect(got.map((p: any) => p.wikidata)).toEqual(['Q6911424', undefined]);
});

test('a real Commons answer (Morialta Conservation Park, checked 23 Dec 2026) is accepted and credited', () => {
  const c = creditFrom('Q6912146', 'File:Giants cave - morialta falls park.jpg', {
    mime: 'image/jpeg', thumburl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/ce/Giants_cave_-_morialta_falls_park.jpg/800px-Giants_cave_-_morialta_falls_park.jpg',
    descriptionurl: 'https://commons.wikimedia.org/wiki/File:Giants_cave_-_morialta_falls_park.jpg',
    extmetadata: { LicenseShortName: { value: 'CC BY-SA 4.0' }, Artist: { value: '<a href="//commons.wikimedia.org/wiki/User:Peripitus" title="User:Peripitus">Peripitus</a>' },
      LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0' }, Restrictions: { value: '' } },
  });
  expect(c && creditLine(c)).toBe('Photo: Peripitus, CC BY-SA 4.0, via Wikimedia Commons');
});

test('several photos, Wikipedia links and the daily lead photo', () => {
  const { p18AllFrom, wikipediaRef, heroIndex } = require('../photoLicence');
  const e = { claims: { P18: [
    { rank: 'normal', mainsnak: { datavalue: { value: 'a.jpg' } } },
    { rank: 'deprecated', mainsnak: { datavalue: { value: 'b.jpg' } } },
    { rank: 'preferred', mainsnak: { datavalue: { value: 'c.jpg' } } },
  ] } };
  expect(p18AllFrom(e, [0, 0])).toEqual(['File:c.jpg', 'File:a.jpg']);
  expect(p18AllFrom(e, [0, 0], 3, true)).toEqual([]); // no position: not trusted indirectly
  expect(wikipediaRef('en:Fort Glanville')).toEqual({ site: 'enwiki', title: 'Fort Glanville' });
  expect(wikipediaRef('https://en.wikipedia.org/wiki/X')).toBeNull();
  expect(wikipediaRef('')).toBeNull();
  const day = 86_400_000;
  const t = 20_000 * day;
  expect(heroIndex(3, 'osm:n1', t)).toBe(heroIndex(3, 'osm:n1', t + 3_600_000)); // steady within a day
  const week = new Set(Array.from({ length: 7 }, (_, i) => heroIndex(3, 'osm:n1', t + i * day)));
  expect(week.size).toBeGreaterThan(1); // changes across days
  expect(heroIndex(1, 'x', t)).toBe(0);
});

describe('photo credit names the real source', () => {
  const { creditLine, photoSource } = require('../photoLicence') as typeof import('../photoLicence');
  test('Commons files and photos found through Openverse are credited to where they live', () => {
    expect(photoSource('File:Morialta Falls.jpg')).toBe('Wikimedia Commons');
    expect(photoSource('flickr:8c1f')).toBe('Flickr');
    expect(photoSource(undefined)).toBe('Wikimedia Commons');
    expect(creditLine({ author: 'A. Walker', licence: 'CC BY 2.0', file: 'flickr:1' } as any)).toBe('Photo: A. Walker, CC BY 2.0, via Flickr');
  });
});

it('credits the person, not Commons’ note about who they are', () => {
  const { byline } = require('../photoLicence');
  expect(byline('No machine-readable author provided. Roo72 assumed (based on copyright claims).')).toBe('Roo72');
  expect(byline('User:Orderinchaos')).toBe('Orderinchaos');
  expect(byline('Jane Example')).toBe('Jane Example');
});
