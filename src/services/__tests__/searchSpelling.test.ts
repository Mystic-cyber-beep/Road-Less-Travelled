import { spellingsFor } from '../../core/townNames';
import { catalogue, matchCatalogue, searchCatalogue } from '../catalogue';
import { searchFeedPlaces } from '../feedPlaces';
import { blend, forgetSearches, lookUp, searchApp, searchMap } from '../placeSearch';
import * as fs from 'fs';
import * as path from 'path';
import { forgetAnswers, nearbyPlace, searchAreas, searchPlaces } from '../geocode';

/** Stands in for the map search: it knows places by exact name only, so what our side adds is what's measured. */
const WORLD: any[] = [
  town('Victor Harbor', 'South Australia', 'Australia', 'AU', [138.617, -35.552]), town('Hahndorf', 'South Australia', 'Australia', 'AU', [138.8078, -35.0286]),
  town('Marrakesh', 'Marrakesh-Safi', 'Morocco', 'MA', [-7.99, 31.63]), town('Giza', 'Giza', 'Egypt', 'EG', [31.21, 30.01]), town('Šibenik', 'Šibenik-Knin County', 'Croatia', 'HR', [15.89, 43.73]),
  town('Perth', 'Western Australia', 'Australia', 'AU', [115.86, -31.95]), town('Perth', 'Scotland', 'United Kingdom', 'GB', [-3.43, 56.39]), town('Rome', 'Lazio', 'Italy', 'IT', [12.48, 41.89]),
];
function town(name: string, state: string, country: string, countrycode: string, coordinates: [number, number]) {
  return { properties: { name, state, country, countrycode, osm_type: 'N', osm_id: Math.round(coordinates[0] * 1e4 + coordinates[1]), osm_key: 'place', osm_value: 'town' }, geometry: { coordinates } };
}
const plain = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const g = globalThis as any;
let asked: string[] = [], mode: 'ok' | 'offline' | 'empty' = 'ok', extra: any[] = [];
beforeEach(() => {
  asked = []; mode = 'ok'; extra = []; forgetSearches(); forgetAnswers();
  g.fetch = jest.fn(async (url: string, o: any) => {
    asked.push(url);
    if (o?.signal?.aborted) throw new Error('aborted');
    if (mode === 'offline') throw new Error('network');
    if (url.includes('nominatim')) return { ok: true, json: async () => [] };
    const q = plain(new URL(url).searchParams.get('q')!);
    return { ok: true, json: async () => ({ features: mode === 'empty' ? [] : [...WORLD.filter((w) => plain(w.properties.name) === q), ...extra] }) };
  });
});
const look = async (q: string, me?: [number, number]) => blend(q, searchApp(q), await searchMap(q, me), me);

describe('places in the app', () => {
  // the ones marked * found nothing before this change (recorded in the commit before it)
  test.each([
    ['Morialta', 'Morialta Conservation Park', true],
    ['Moriatla', 'Morialta Conservation Park', false], // *
    ['morialta conservationpark', 'Morialta Conservation Park', true], // *
    ['moriat', 'Morialta Conservation Park', false], // half typed, already swapped
    ['Morialta SA', 'Morialta Conservation Park', true],
    ['Onkaparinga River', 'Onkaparinga River National Park', true],
    ['Onkaparringa', 'Onkaparinga River National Park', false], // *
    ['Onkaparina River', 'Onkaparinga River National Park', false], // *
    ['Mt Lofty', 'Mount Lofty', true], // *
    ['Omis', 'Omiš', true], // *
    ['OSullivan Beach', "O'Sullivan Beach", true], // *
  ])('%s finds %s', (typed, want, sure) => {
    const m = matchCatalogue(typed, 8).find((x) => x.item.name!.replace(/’/g, "'").includes(want));
    expect(m && !m.close).toBe(sure);
    // the catalogue list, the tag picker and link imports take spelling variants, never a guess
    expect(searchCatalogue({ text: typed }).some((e) => e.name!.replace(/’/g, "'").includes(want))).toBe(sure);
  });
  test('says the region as well as the state, and a word that only shares its consonants isn’t offered', () => {
    const l = searchApp('Moriatla');
    expect(l.map((x) => x.place.name).join()).not.toMatch(/Myrtle/);
    expect(l.find((x) => x.place.name === 'Morialta Conservation Park')!.place.detail).toMatch(/^\w.+, SA$/);
  });
  test('one short word nearly in a long name is not offered', () => expect(matchCatalogue('Rome').filter((m) => /Robe|Rose/.test(m.item.name!))).toEqual([]));
  test('the name exactly as typed is first, in the catalogue list too', () => {
    expect(searchCatalogue({ text: 'morialta conservation park' })[0].name).toBe('Morialta Conservation Park');
    expect(searchCatalogue({ text: 'zzzqqq' })).toEqual([]);
  });
});

test('likely spellings of towns, and none for a town already spelt right', () => {
  const first = (q: string) => spellingsFor(q)[0];
  for (const q of ['Handorf', 'Hahndorff', 'Hanhdorf', 'Hahndorph', 'Hahn dorf ']) expect([q, first(q)]).toEqual([q, 'Hahndorf']);
  for (const q of ['Victor Harbour', 'victorharbor', 'Victor Harber', 'victorharber', 'Vicotr Harbour']) expect(first(q)).toBe('Victor Harbor');
  for (const q of ['Marrakech', 'Marakesh', 'Marrakeshh']) expect(first(q)).toBe('Marrakesh');
  expect(first('Gizah')).toBe('Giza');
  expect(first('Sibennik')).toBe('Sibenik');
  expect(first('Morroco')).toBe('Morocco');
  for (const q of ['victor harbor', 'Sibenik', 'Giza', 'Rome', 'Perth', 'xyzzyx', '12 Smith Street']) expect(spellingsFor(q)).toEqual([]);
});

describe('the search screen’s list', () => {
  test.each([['Victor Harbour', 'Victor Harbor'], ['Hanhdorf', 'Hahndorf'], ['Marrakech', 'Marrakesh'], ['Gizah', 'Giza'], ['Sibennik', 'Šibenik']])('%s offers %s with where it is', async (typed, want) => {
    const r = await look(typed);
    const hit = r.list.find((p) => p.name === want)!;
    expect(hit.detail).toMatch(/Australia|Morocco|Egypt|Croatia/);
    expect(r.list.indexOf(hit)).toBe(0);
    expect(asked.length).toBeLessThanOrEqual(2);
  });
  test('a slip is offered as a similar name, never as the answer', async () => {
    const r = await look('Gizah');
    expect(r.sure).toBe(false);
    expect(r.list[0].close).toBe(true);
  });
  test('a real name is never second to a near miss, and needs one request', async () => {
    const r = await look('Rome');
    expect(r.sure).toBe(true);
    expect(r.list[0].name).toBe('Rome');
    expect(r.list.some((p) => p.close)).toBe(false);
    expect(asked).toHaveLength(1);
  });
  test('two places of one name are both listed, told apart by country and distance', async () => {
    const r = await look('Perth', [138.6, -34.9]);
    const perths = r.list.filter((p) => p.name === 'Perth');
    expect(perths.map((p) => p.detail)).toEqual(['Western Australia, Australia', 'Scotland, United Kingdom']);
    expect(perths[0].distance!).toBeLessThan(perths[1].distance!);
  });
  test('a name in another language is shown but not called an exact match', async () => {
    extra = [town('Florence', 'Tuscany', 'Italy', 'IT', [11.25, 43.77])];
    const r = await look('Firenze');
    expect(r.sure).toBe(false);
    expect(r.list.map((p) => p.name)).toContain('Florence');
  });
  test('two beaches of one name in one state are two results; one mapped twice is one', async () => {
    extra = [town('Back Beach', 'Victoria', 'Australia', 'AU', [144.9, -38.4]), town('Back Beach', 'Victoria', 'Australia', 'AU', [144.91, -38.4]), town('Back Beach', 'Victoria', 'Australia', 'AU', [147.1, -38.0])];
    expect((await searchPlaces('Back Beach')).length).toBe(2);
  });
  test('the same place from the app and the map is listed once', async () => {
    const e = catalogue().places.find((p) => p.name === 'Morialta Conservation Park')!;
    extra = [town(e.name!, 'South Australia', 'Australia', 'AU', e.lonlat as [number, number])];
    expect((await look('Morialta Conservation Park')).list.filter((p) => p.name === e.name)).toHaveLength(1);
  });
});

describe('what leaves the phone', () => {
  test('only the words typed and a position rounded to about 11 km', async () => {
    await searchMap('Rome', [138.60543, -34.92871]);
    const u = new URL(asked[0]).searchParams;
    expect([u.get('lat'), u.get('lon')]).toEqual(['-34.9', '138.6']);
    expect(asked[0]).not.toMatch(/138\.605|34\.928/);
  });
  test('the same search again asks nothing; offline is an error, not an empty answer', async () => {
    await searchMap('Rome', undefined); await searchMap('rome ', undefined);
    expect(asked).toHaveLength(1);
    mode = 'offline';
    await expect(searchMap('Perth', undefined)).rejects.toThrow();
    // offline, places in the app still come up
    expect(blend('Moriatla', searchApp('Moriatla'), null).list[0].name).toMatch(/Morialta/);
  });
  test('while typing, only the type-ahead service is asked; the search key may use the other', async () => {
    mode = 'empty';
    await searchMap('xyzzyx', undefined);
    expect(asked.some((u) => u.includes('nominatim'))).toBe(false);
    await searchMap('xyzzyx', undefined, { pressed: true });
    expect(asked.some((u) => u.includes('nominatim'))).toBe(true);
  });
  test('a replaced search stops and asks nothing more', async () => {
    const stop = new AbortController();
    const p = searchMap('Gizah', undefined, { signal: stop.signal });
    stop.abort();
    await expect(p).rejects.toThrow();
    expect(asked).toHaveLength(1);
  });
});

describe('Nominatim’s rules (geocode.ts keeps them for everyone)', () => {
  const toNominatim = () => asked.filter((u) => u.includes('nominatim'));
  test.each(['empty', 'offline'] as const)('no search made while typing gets there, even when the other service is %s', async (m) => {
    mode = m;
    for (const ask of [() => searchPlaces('xyzzyx'), () => searchPlaces('xyzzyx', [138.6, -34.9], {}), () => searchMap('xyzzyx'), () => lookUp('Gizah'), () => searchFeedPlaces(`xyzzyx ${m}`), () => (searchAreas as any)('xyzzyx', {})]) await Promise.resolve().then(ask).catch(() => {});
    expect(asked.length).toBeGreaterThan(0);
    expect(toNominatim()).toEqual([]);
  });
  test('a press does, once a second at most, and the same question isn’t asked twice', async () => {
    mode = 'empty';
    const at: number[] = [], f = g.fetch;
    g.fetch = async (u: string, o: any) => { if (u.includes('nominatim')) at.push(Date.now()); return f(u, o); };
    await Promise.all([searchPlaces('one', undefined, { pressed: true }), searchPlaces('two', undefined, { pressed: true }), nearbyPlace([138.61, -34.91])]);
    expect(at).toHaveLength(3);
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThanOrEqual(1000);
    await searchPlaces('one', undefined, { pressed: true });
    expect(at).toHaveLength(3);
  }, 15_000);
  test('no screen goes round it', () => {
    const root = path.join(__dirname, '../..');
    const code = (fs.readdirSync(root, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/__tests__/.test(f)).map((f) => [f.replace(/\\/g, '/'), fs.readFileSync(path.join(root, f), 'utf8')] as const);
    const having = (r: RegExp) => code.filter(([, s]) => r.test(s)).map(([f]) => f).sort();
    expect(having(/nominatim\.openstreetmap|photon\.komoot/)).toEqual(['services/geocode.ts']);
    expect(having(/\bsearchPlaces\b/)).toEqual(['services/geocode.ts', 'services/placeSearch.ts']); // screens use hooks/usePlaceSearch
    // a new place that says "pressed" has to be looked at and added here
    expect(having(/[{,] pressed: /)).toEqual(['app/stats.tsx', 'components/FeedLocation.tsx', 'hooks/usePlaceSearch.ts', 'services/geocode.ts']);
    const stats = code.find(([f]) => f === 'app/stats.tsx')![1];
    expect(stats).not.toMatch(/onChangeText=\{[^}]*findAreas/);
    expect(stats).not.toMatch(/useEffect\([^;]*(findAreas|searchAreas)/);
  });
});

test('the feed’s place search takes a misspelling too', async () => {
  expect((await searchFeedPlaces('Hanhdorf'))[0].name).toBe('Hahndorf');
});

test('fast enough over the whole catalogue', () => {
  matchCatalogue('warm');
  const typed = ['moriatla', 'onkaparringa river', 'victorharber', 'gr', 'beach', 'conservation prak'];
  const t0 = performance.now();
  for (let i = 0; i < 10; i++) for (const q of typed) matchCatalogue(q);
  const each = (performance.now() - t0) / (typed.length * 10);
  expect(each).toBeLessThan(60); // about 2 ms on the build machine; generous, for a busy one
});
