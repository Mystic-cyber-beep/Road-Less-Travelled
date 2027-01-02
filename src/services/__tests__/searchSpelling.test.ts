import { namesLike, spellingsFor } from '../../core/townNames';
import { catalogue, matchCatalogue, searchCatalogue, similarInCatalogue } from '../catalogue';
import { asFeedPlace, feedLookUp, forgetFeedSearches } from '../feedPlaces';
import { blend, forgetSearches, lookUp, lookUpAreas, searchApp, searchMap, searchSaved, whereIs } from '../placeSearch';
import * as fs from 'fs';
import * as path from 'path';
import { forgetAnswers, nearbyPlace, pace, searchAreas, searchPlaces } from '../geocode';

/** Stands in for the map search: it knows places by exact name only, so what our side adds is what's measured. */
const WORLD: any[] = [
  town('Victor Harbor', 'South Australia', 'Australia', 'AU', [138.617, -35.552]), town('Hahndorf', 'South Australia', 'Australia', 'AU', [138.8078, -35.0286]),
  town('Marrakesh', 'Marrakesh-Safi', 'Morocco', 'MA', [-7.99, 31.63]), town('Giza', 'Giza', 'Egypt', 'EG', [31.21, 30.01]), town('Šibenik', 'Šibenik-Knin County', 'Croatia', 'HR', [15.89, 43.73]),
  town('Perth', 'Western Australia', 'Australia', 'AU', [115.86, -31.95]), town('Perth', 'Scotland', 'United Kingdom', 'GB', [-3.43, 56.39]), town('Rome', 'Lazio', 'Italy', 'IT', [12.48, 41.89]),
];
function town(name: string, state: string, country: string, countrycode: string, coordinates: [number, number]) {
  return { properties: { name, state, country, countrycode, osm_type: 'N', osm_id: Math.round(coordinates[0] * 1e4 + coordinates[1]), osm_key: 'place', osm_value: 'town' }, geometry: { coordinates } };
}
// public towns and sights, one state or country after another
const at = (list: string, state: string, country: string, code: string, x: number, y: number) => list.split(',').forEach((n, i) => WORLD.push(town(n, state, country, code, [x + i * 0.31, y + i * 0.17])));
at('Goolwa,Yankalilla,Strathalbyn,Coober Pedy,Port Willunga,Cape Jervis', 'South Australia', 'Australia', 'AU', 134, -35);
at('Kiama,Jindabyne,Wollongong,Katoomba,Nambucca Heads,Jervis Bay,Parramatta', 'New South Wales', 'Australia', 'AU', 148, -36);
at('Ubud,Uluwatu,Canggu,Padangbai,Tegallalang,Nusa Penida,Tirta Gangga', 'Bali', 'Indonesia', 'ID', 114.5, -8.9);
at('Whakatāne,Kaikōura,Wānaka,Akaroa,Queenstown,Whangārei,Lake Tekapo', 'New Zealand', 'New Zealand', 'NZ', 168, -45);
at('Tromsø,Ålesund,Svolvær,Åndalsnes,Geiranger,Henningsvær,Preikestolen', 'Norway', 'Norway', 'NO', 6, 60);
const plain = (s: string) => s.replace(/ø/g, 'o').replace(/Ø/g, 'O').replace(/æ/g, 'ae').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const g = globalThis as any;
let asked: string[] = [], mode: 'ok' | 'offline' | 'empty' = 'ok', extra: any[] = [];
beforeEach(() => {
  asked = []; mode = 'ok'; pace.ms = 0; extra = []; forgetSearches(); forgetAnswers(); forgetFeedSearches();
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

describe('slips people make, by place', () => {
  // [what is typed, what is meant]: letters missed, doubled, swapped, spaces lost, accents left out, spelt as heard
  test.each([
    ['Goowla', 'Goolwa'], ['Yankalila', 'Yankalilla'], ['Strathalbin', 'Strathalbyn'], ['cooberpedy', 'Coober Pedy'], ['Coober Peedy', 'Coober Pedy'], ['Port Wilunga', 'Port Willunga'], ['capejervis', 'Cape Jervis'],
    ['Kaima', 'Kiama'], ['Jindabine', 'Jindabyne'], ['Woolongong', 'Wollongong'], ['Katoombah', 'Katoomba'], ['Nambuca Heads', 'Nambucca Heads'], ['Jarvis Bay', 'Jervis Bay'], ['Paramatta', 'Parramatta'],
    ['Ubhud', 'Ubud'], ['Uluwattu', 'Uluwatu'], ['Cangu', 'Canggu'], ['Padang Bai', 'Padangbai'], ['Tegalalang', 'Tegallalang'], ['Nusa Pendia', 'Nusa Penida'], ['Tirtaganga', 'Tirta Gangga'],
    ['Whakatane', 'Whakatāne'], ['Kiakoura', 'Kaikōura'], ['Wannaka', 'Wānaka'], ['Akoroa', 'Akaroa'], ['queens town', 'Queenstown'], ['Whangerei', 'Whangārei'], ['lake tekpo', 'Lake Tekapo'],
    ['Tromso', 'Tromsø'], ['Tromsoe', 'Tromsø'], ['Aalesund', 'Ålesund'], ['Alesund', 'Ålesund'], ['Svolvaer', 'Svolvær'], ['Aandalsnes', 'Åndalsnes'], ['Gieranger', 'Geiranger'], ['Henningsvaer', 'Henningsvær'], ['Prekestolen', 'Preikestolen'],
  ])('%s offers %s, in two requests at most', async (typed, want) => {
    const r = await look(typed);
    expect(r.list.map((p) => p.name).slice(0, 4)).toContain(want);
    expect(asked.length).toBeLessThanOrEqual(2);
    expect(asked.some((u) => u.includes('nominatim'))).toBe(false);
  });
  test('names begun but not finished are offered from the phone, without asking anybody', () => {
    for (const [typed, want] of [['Hahn', 'Hahndorf'], ['wollo', 'Wollongong'], ['ulu', 'Uluwatu'], ['kaik', 'Kaikoura'], ['geir', 'Geiranger'], ['Onkap', 'Onkaparinga'], ['Yankalila', 'Yankalilla']]) expect(namesLike(typed)).toContain(want);
    expect(namesLike('zzqx')).toEqual([]);
    expect(asked).toEqual([]);
  });
});

describe('saved places', () => {
  const pin = (id: string, name: string, lonlat: [number, number], kind = 'area') => ({ id: `p-${id}`, place: { id, name, kind, lonlat }, origin: 'place', createdAt: 1 }) as any;
  const pins = [pin('geo:1', 'Nonna’s Lookout', [138.7, -35]), pin('geo:2', 'Rome Street Parklands', [153.02, -27.46])];
  test('come first, marked, even when misspelt or offline', () => {
    expect(blend('Nona Lookout', [...searchSaved('Nona Lookout', pins), ...searchApp('Nona Lookout')], null).list[0]).toMatchObject({ name: 'Nonna’s Lookout', saved: true });
    expect(whereIs({ saved: true, detail: 'Fleurieu, SA' }, '3 km away')).toBe('In My Pins · Fleurieu, SA · 3 km away');
  });
  test('but never before the place called exactly what was typed', async () => {
    const r = blend('Rome', [...searchSaved('Rome', pins), ...searchApp('Rome')], await searchMap('Rome'));
    expect(r.list.slice(0, 2).map((p) => p.name)).toEqual(['Rome', 'Rome Street Parklands']);
  });
  test('saved, in the app and on the map is one result, with the map’s address', async () => {
    const e = catalogue().places.find((p) => p.name === 'Morialta Conservation Park')!;
    extra = [town(e.name!, 'South Australia', 'Australia', 'AU', e.lonlat as [number, number])];
    const r = blend(e.name!, [...searchSaved(e.name!, [pin(e.id, e.name!, e.lonlat as [number, number], e.kind)]), ...searchApp(e.name!)], await searchMap(e.name!));
    const same = r.list.filter((p) => p.name === e.name);
    expect(same).toHaveLength(1);
    expect(same[0]).toMatchObject({ saved: true, ours: true, id: e.id, address: { state: 'South Australia' } });
  });
  test('a half-typed city isn’t buried under places in the app', async () => {
    extra = [town('Beachport', 'South Australia', 'Australia', 'AU', [140.01, -37.48])];
    const r = blend('beach', searchApp('beach'), await searchMap('beach'));
    expect(r.list.findIndex((p) => p.name === 'Beachport')).toBeLessThanOrEqual(3);
  });
  test('no saved name leaves the phone', async () => {
    searchSaved('Nonna', pins); await searchMap('Nonna');
    expect(asked.join()).not.toMatch(/Lookout/);
  });
});

test('the catalogue list offers similar names when it has none by that spelling, and keeps its filters', () => {
  expect(searchCatalogue({ text: 'Moriatla' })).toEqual([]);
  const s = similarInCatalogue({ text: 'Moriatla' });
  expect(s[0].name).toMatch(/Morialta/);
  expect(similarInCatalogue({ text: 'Moriatla', kinds: ['cafe'] }).every((p) => p.kind === 'cafe' || p.also?.includes('cafe'))).toBe(true);
  expect(similarInCatalogue({ text: 'zzzqqq' })).toEqual([]);
});

describe('areas to measure', () => {
  const area = (name: string, id: number) => ({ osm_type: 'relation', osm_id: id, name, display_name: `${name}, South Australia, Australia`, addresstype: 'town', geojson: { type: 'Polygon', coordinates: [] }, boundingbox: ['0', '1', '0', '1'] });
  test('a slip is looked up once more under its likely spelling, a second later; nothing else is asked', async () => {
    pace.ms = 1100;
    g.fetch = jest.fn(async (url: string) => { asked.push(url); return { ok: true, json: async () => (/q=Hahndorf/.test(url) ? [area('Hahndorf', 7)] : []) }; });
    const r = await lookUpAreas('Hanhdorf');
    expect(r).toMatchObject({ sure: false, list: [{ name: 'Hahndorf' }] });
    expect(asked).toHaveLength(2);
  });
  test('given up before its turn, it is never sent; offline is an error', async () => {
    pace.ms = 1100;
    const stop = new AbortController();
    const first = searchAreas('one', { pressed: true }).catch(() => {}), second = lookUpAreas('two', stop.signal);
    stop.abort();
    await expect(second).rejects.toThrow(); await first;
    expect(asked).toHaveLength(1);
    mode = 'offline';
    await expect(lookUpAreas('three')).rejects.toThrow();
  });
});

test('the type-ahead service is asked once a second at most, and a search given up while waiting is never sent', async () => {
    pace.ms = 1100;
  const at: number[] = [], f = g.fetch;
  g.fetch = async (u: string, o: any) => { at.push(Date.now()); return f(u, o); };
  const stop = new AbortController();
  const all = [searchPlaces('one'), searchPlaces('two', undefined, { signal: stop.signal }).catch(() => {}), searchPlaces('three')];
  stop.abort();
  await Promise.all(all);
  expect(asked.map((u) => new URL(u).searchParams.get('q'))).toEqual(['one', 'three']);
  expect(at[1] - at[0]).toBeGreaterThanOrEqual(1000);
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
    while (!asked.length) await Promise.resolve();
    stop.abort();
    await expect(p).rejects.toThrow();
    expect(asked).toHaveLength(1);
  });
});

describe('Nominatim’s rules (geocode.ts keeps them for everyone)', () => {
  const toNominatim = () => asked.filter((u) => u.includes('nominatim'));
  test.each(['empty', 'offline'] as const)('no search made while typing gets there, even when the other service is %s', async (m) => {
    mode = m;
    for (const ask of [() => searchPlaces('xyzzyx'), () => searchPlaces('xyzzyx', [138.6, -34.9], {}), () => searchMap('xyzzyx'), () => lookUp('Gizah'), () => feedLookUp(`xyzzyx ${m}`), () => (searchAreas as any)('xyzzyx', {})]) await Promise.resolve().then(ask).catch(() => {});
    expect(asked.length).toBeGreaterThan(0);
    expect(toNominatim()).toEqual([]);
  });
  test('a press does, once a second at most, and the same question isn’t asked twice', async () => {
    pace.ms = 1100;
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
    expect(having(/[{,] pressed: /)).toEqual(['app/stats.tsx', 'hooks/usePlaceSearch.ts', 'services/ask.ts', 'services/geocode.ts', 'services/placeSearch.ts']); // ask.ts: only after the button is pressed, once for each thing said, and its first page says the name goes to the map search
    const stats = code.find(([f]) => f === 'app/stats.tsx')![1];
    expect(stats).not.toMatch(/onChangeText=\{[^}]*findAreas/);
    expect(stats).not.toMatch(/useEffect\([^;]*(findAreas|searchAreas|lookUpAreas)/);
    expect(stats.match(/lookUpAreas\(/g)).toHaveLength(1); // inside findAreas
    expect(having(/\blookUpAreas\b/)).toEqual(['app/stats.tsx', 'services/placeSearch.ts']);
  });
});

test('the feed’s place search takes a misspelling too', async () => {
  expect(asFeedPlace((await feedLookUp('Hanhdorf')).list[0])).toMatchObject({ name: 'Hahndorf', sub: 'South Australia, Australia', country: 'AU' });
});

test('fast enough over the whole catalogue', () => {
  matchCatalogue('warm');
  const typed = ['moriatla', 'onkaparringa river', 'victorharber', 'gr', 'beach', 'conservation prak'];
  const t0 = performance.now();
  for (let i = 0; i < 10; i++) for (const q of typed) matchCatalogue(q);
  const each = (performance.now() - t0) / (typed.length * 10);
  expect(each).toBeLessThan(60); // about 2 ms on the build machine; generous, for a busy one
});

test('the phone’s clock put back an hour: the next request waits its second, not the hour', async () => {
  const geo = require('../geocode') as typeof import('../geocode'), real = Date.now;
  geo.forgetAnswers();
  const before = geo.pace.ms; geo.pace.ms = 60;
  (globalThis as any).fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ address: { suburb: 'Testville' } }) }));
  try {
    await geo.reverseAddress([138.61, -34.91]);
    Date.now = () => real() - 3600_000;
    const answered = await Promise.race([geo.reverseAddress([138.72, -34.82]).then(() => true), new Promise((r) => setTimeout(() => r(false), 2000))]);
    expect(answered).toBe(true);
  } finally { Date.now = real; geo.pace.ms = before; geo.forgetAnswers(); }
});
