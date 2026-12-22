/** Destination photos: verified link only, open licences only, nothing about the user sent. */
const g = globalThis as any;
const calls: string[] = [];
let online = true;
const entity = { entities: { Q42: { claims: {
  P18: [{ rank: 'normal', mainsnak: { datavalue: { value: 'Morialta Falls.jpg' } } }],
  P625: [{ mainsnak: { datavalue: { value: { latitude: -34.891, longitude: 138.712 } } } }],
} } } };
const imageinfo = { query: { pages: { '1': { imageinfo: [{ mime: 'image/jpeg',
  thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/m/mf/Morialta_Falls.jpg/800px-Morialta_Falls.jpg',
  descriptionurl: 'https://commons.wikimedia.org/wiki/File:Morialta_Falls.jpg',
  extmetadata: { LicenseShortName: { value: 'CC BY 2.0' }, Artist: { value: 'John Morton' }, LicenseUrl: { value: 'https://creativecommons.org/licenses/by/2.0' } } }] } } } };

g.fetch = jest.fn(async (url: string, init: any) => {
  calls.push(url + ' ' + JSON.stringify(init?.headers ?? {}));
  if (!online) throw new Error('Network request failed');
  if (url.includes('wikidata.org')) return { ok: true, status: 200, json: async () => (url.includes('Q42') ? entity : { entities: {} }) };
  if (url.includes('commons.wikimedia.org')) return { ok: true, status: 200, json: async () => imageinfo };
  return { ok: false, status: 404, json: async () => ({}) };
});

test('a place linked to Wikidata gets its licensed photo with a credit; requests carry nothing about the user', async () => {
  require('expo-sqlite').__resetAll();
  jest.resetModules();
  const { placePhoto } = require('../placePhotos') as typeof import('../placePhotos');
  const falls = { id: 'osm:n1', kind: 'waterfall' as const, name: 'Morialta Falls', lonlat: [138.7123, -34.8912] as [number, number], source: 'osm' as const, info: {}, wikidata: 'Q42' };
  const r = await placePhoto(falls);
  expect(r?.credit).toMatchObject({ author: 'John Morton', licence: 'CC BY 2.0', file: 'File:Morialta Falls.jpg', qid: 'Q42' });
  expect(r?.uri).toMatch(/place-photos\/Q42\.jpg$|upload\.wikimedia\.org/);
  for (const c of calls) {
    expect(c).not.toMatch(/138\.7|-34\.8|latitude|longitude|[?&](lat|lon|user|uid|id)=/i); // no position, no account
    expect(c).not.toMatch(/local-user|me@|@/);
    expect(c).toMatch(/RoadLessTravelled/); // identifies the app, as Wikimedia asks
  }

  // no Wikidata link: no request at all (never matched by name or position)
  const n = calls.length;
  expect(await placePhoto({ ...falls, id: 'osm:n2', wikidata: undefined })).toBeNull();
  expect(calls.length).toBe(n);

  // cached: offline still shows it
  online = false;
  jest.resetModules();
  const again = require('../placePhotos') as typeof import('../placePhotos');
  expect((await again.placePhoto(falls))?.credit.author).toBe('John Morton');
});
