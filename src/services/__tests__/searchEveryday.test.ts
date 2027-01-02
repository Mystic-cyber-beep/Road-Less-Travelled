/**
 * What people type instead of a place's name, through the app's own search code. The map services are stood in for:
 * Photon by exact words, near first; Overpass by the filters it is sent. With EVERYDAY=<folder> (places.json and poi.json
 * from OpenFreeMap's tiles) the forty things people really type run over the real Adelaide.
 */
import * as fs from 'fs';
import { NEAR, houseIn, readAsked, tidyAddress } from '../../core/nearWords';
import { spellingsFor } from '../../core/townNames';
import { haversine } from '../../core/geo';
import { forgetAnswers, pace } from '../geocode';
import { blockAt, findNear, forgetNearby, nearKept } from '../nearby';
import { Found, Things, blend, forgetSearches, searchAll, searchApp, thingsNote, together } from '../placeSearch';

type Thing = { id: number; lon: number; lat: number; tags: Record<string, string>; in: string };
const g = globalThis as any, HERE: [number, number] = [138.6007, -34.9285];
let things: Thing[] = [], sent: { url: string; body: string }[] = [], down: '' | 'photon' | 'overpass' | 'all' = '', most = Infinity;
const fold = (s: string) => s.toLowerCase().replace(/[’']/g, '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
/** a filter on the names of tags, `[~"^diet:"~"."]`, is understood as the server does */
const matches = (t: Record<string, string>, f: string): boolean => [...f.matchAll(/\[~"([^"]+)"~"([^"]*)"\]/g)].every(([, k, v]) => Object.entries(t).some(([a, b]) => new RegExp(k).test(a) && new RegExp(v).test(b))) && [...f.matchAll(/\["([^"]+)"(?:(=|~|!~)"([^"]*)")?\]/g)].every(([, k, op, v]) => (!op ? k in t : op === '=' ? t[k] === v : op === '~' ? k in t && new RegExp(v).test(t[k]) : !(k in t) || !new RegExp(v).test(t[k])));
const KEYS = ['place', 'highway', 'shop', 'amenity', 'leisure', 'tourism', 'natural', 'railway', 'aeroway'];
beforeEach(async () => {
  await (await require('../../data/db').getDb()).runAsync("DELETE FROM kv WHERE k LIKE 'near:%'"); sent = []; down = ''; most = Infinity; pace.ms = 0; forgetAnswers(); forgetSearches(); forgetNearby();
  g.fetch = jest.fn(async (url: string, o: any) => {
    const body = decodeURIComponent(String(o?.body ?? '')); sent.push({ url, body });
    if (down === 'all' || down && url.includes(down === 'overpass' ? 'interpreter' : 'photon')) throw new Error('network');
    if (url.includes('interpreter')) {
      const rows = [...body.matchAll(/nwr((?:\[[^\]]*\])+)\(([^)]+)\);/g)].map(([, f, b]) => ({ f, b: b.split(',').map(Number) }));
      const el = things.filter((t) => rows.some(({ f, b }) => t.lat >= b[0] && t.lat <= b[2] && t.lon >= b[1] && t.lon <= b[3] && matches(t.tags, f))).slice(0, most).map((t) => ({ type: 'node', id: t.id, lon: t.lon, lat: t.lat, tags: t.tags }));
      return { ok: true, status: 200, json: async () => ({ elements: el }) };
    }
    if (url.includes('nominatim')) return { ok: true, status: 200, json: async () => [] };
    const u = new URL(url), words = fold(u.searchParams.get('q')!).split(/[\s,]+/).filter(Boolean), at: [number, number] = [Number(u.searchParams.get('lon') ?? 0), Number(u.searchParams.get('lat') ?? 0)];
    // like Photon: every word must be there (a number on a street it doesn't have is let go), towns first, then near
    const hit = things.filter((t) => { const name = fold(t.tags.name ?? ''), all = `${name} ${fold(t.in)} south australia sa`.split(' '); return name && words.filter((w) => !(t.tags.highway && /^\d+[a-z]?$/.test(w))).every((w, i, l) => all.includes(w) || i === l.length - 1 && all.some((x) => x.startsWith(w))) && words.some((w) => name.split(' ').some((x) => x.startsWith(w))); })
      .map((t) => ({ t, s: haversine(at, [t.lon, t.lat]) / 1000 - (t.tags.place ? 60 : 0) })).sort((a, b) => a.s - b.s).slice(0, 10).map((x) => x.t);
    return { ok: true, status: 200, json: async () => ({ features: hit.map((t) => { const k = KEYS.find((x) => t.tags[x]) ?? 'amenity'; return { properties: { name: t.tags.name, osm_type: 'N', osm_id: t.id, osm_key: k, osm_value: t.tags[k], locality: t.in, city: 'Adelaide', state: 'South Australia', country: 'Australia', countrycode: 'AU', postcode: '5000' }, geometry: { coordinates: [t.lon, t.lat] } }; }) }) };
  });
});
async function search(q: string, me: [number, number] | null = HERE) {
  const a = readAsked(q);
  let names: Found | undefined, got: Things | undefined;
  if (a.own || a.at) return { a, list: [] as Found['list'], note: null as string | null, cut: false, found: undefined as Found | undefined };
  const cut = await searchAll(a, { app: a.near?.only ? [] : searchApp(a.text), near: me, me }, (x) => { names = x.names ?? names; got = x.things ?? got; });
  const found = got ? together(got, names ?? null) : names!;
  return { a, found, list: found?.list ?? [], note: got ? thingsNote(got, a.price, !!found!.list.length) : null, cut };
}
const thing = (id: number, name: string | null, tags: Record<string, string>, dx: number, dy: number, where = 'Adelaide'): Thing => ({ id, lon: HERE[0] + dx, lat: HERE[1] + dy, tags: { ...(name ? { name } : {}), ...tags }, in: where });

describe('reading what was typed', () => {
  test.each([
    ['petrol', 'fuel', true, undefined], ['Petrol near me', 'fuel', true, undefined], ['nearest servo', 'fuel', true, undefined], ['cheap petrol', 'fuel', true, undefined], ['where is the nearest toilet?', 'toilets', true, undefined],
    ['coffee near me', 'coffee', true, undefined], ['chemist in Hahndorf', 'chemist', true, 'hahndorf'], ['take me to the nearest bottle o', 'bottleshop', true, undefined], ['fish and chips near glenelg', 'chips', true, 'glenelg'],
    ['hahndorf toilets', 'toilets', false, 'hahndorf'], ['Victoria Park', 'park', false, 'victoria'], ['toliets', 'toilets', false, undefined], ['resturant', 'restaurant', false, undefined], ['chemst', 'chemist', false, undefined], ['find me a café', 'coffee', true, undefined],
  ])('%s', (q, id, sure, where) => { const { near } = readAsked(q); expect([near?.what.id, near?.sure, near?.where]).toEqual([id, sure, where]); });
  test('names are left alone', () => {
    for (const q of ['Glenelg', 'Petra', 'Barossa', 'Bank Street', 'Marion', 'Rome', 'Best Western', 'Coober Pedy', 'Parkside', 'Watervale', 'Tipperary']) expect([q, readAsked(q).near?.sure ?? false]).toEqual([q, false]);
    expect(readAsked('Best Western').text).toBe('Best Western');
    expect(readAsked('take me to Glenelg').text).toBe('Glenelg'); expect(readAsked('How do I get to the Barossa?').text).toBe('Barossa');
    expect(readAsked('maccas').text).toBe('McDonald’s'); expect(readAsked('bunnings near me').text).toBe('bunnings');
  });
  test('home, work and a pasted position', () => {
    for (const q of ['home', 'Take me home', 'go home', 'my house', 'directions to home']) expect(readAsked(q).own).toBe('home');
    expect(readAsked('work').own).toBe('work'); expect(readAsked('Home Hill').own).toBeUndefined();
    expect(readAsked('-34.9285, 138.6007').at).toEqual([138.6007, -34.9285]); expect(readAsked('34.9285 S, 138.6007 E').at).toEqual([138.6007, -34.9285]);
    expect(readAsked('12, 14').at).toBeUndefined(); expect(readAsked('-34.92, 238.6').at).toBeUndefined();
  });
  test('addresses as the map spells them; saints stay saints', () => {
    for (const [q, want] of [['12 smith st', '12 smith street'], ['12 smith st prospect', '12 smith street prospect'], ['3/12 Smith St, Prospect', '12 Smith street, Prospect'], ['unit 4 12 king william rd', '12 king william road'], ['12 St Vincent St', '12 St Vincent street'], ['mt barker rd', 'mt barker road'],
      ['St Peters', 'St Peters'], ['Lake St Clair', 'Lake St Clair'], ['5 the parade norwood', '5 the parade norwood'], ['Mount Barker', 'Mount Barker'], ['Kings Cross', 'Kings Cross']]) expect([q, tidyAddress(q)]).toEqual([q, want]);
    expect(houseIn('12a smith st')).toEqual({ number: '12a', street: 'smith street' }); expect(houseIn('Hahndorf')).toBeNull();
  });
  test('no word means two things, and every filter is one the server understands', () => {
    const all = NEAR.flatMap((k) => k.words); expect(all.filter((w, i) => all.indexOf(w) !== i)).toEqual([]);
    for (const t of NEAR.flatMap((k) => k.tags)) expect(t.replace(/\["[^"]+"(?:(?:=|~|!~)"[^"]*")?\]/g, '')).toBe('');
  });
  test('misspelt suburbs', () => {
    for (const [q, want] of [['Modbry', 'Modbury'], ['Salisbry', 'Salisbury'], ['Norwod', 'Norwood'], ['henely beach', 'Henley Beach'], ['Glenealg', 'Glenelg'], ['Pt Adelaide', 'Port Adelaide'], ['Elizebeth', 'Elizabeth'], ['Mawson Laks', 'Mawson Lakes']]) expect([q, spellingsFor(q)]).toEqual([q, expect.arrayContaining([want])]);
    expect(spellingsFor('Norwood')).toEqual([]);
  });
});

describe('near the person', () => {
  beforeEach(() => { things = [
    thing(1, 'Far Fuel', { amenity: 'fuel' }, 0.06, 0), thing(2, 'Near Fuel', { amenity: 'fuel', 'addr:street': 'King Street', 'addr:housenumber': '4', opening_hours: '24/7' }, 0.01, 0), thing(3, 'Mid Fuel', { amenity: 'fuel' }, 0.03, 0),
    thing(4, null, { amenity: 'toilets', wheelchair: 'yes' }, 0.01, 0.001), thing(5, null, { amenity: 'toilets' }, 0.0102, 0.001), thing(6, 'Staff only', { amenity: 'toilets', access: 'private' }, 0.001, 0), thing(7, null, { amenity: 'toilets' }, 0.02, 0),
    thing(8, 'Hahndorf', { place: 'town' }, 0.2071, -0.1001, 'Hahndorf'), thing(9, 'Hill Chemist', { amenity: 'pharmacy' }, 0.208, -0.1, 'Hahndorf'), thing(10, 'Town Chemist', { amenity: 'pharmacy' }, 0.002, 0),
    thing(11, 'Bunnings', { shop: 'doityourself' }, 0.08, 0), thing(12, 'Bunnings', { shop: 'doityourself' }, 0.03, 0.01), thing(13, 'Smith Street', { highway: 'residential' }, 0.01, 0.03, 'Prospect'), thing(14, 'Hahndorf Bakery', { shop: 'bakery' }, 0.207, -0.1, 'Hahndorf'),
  ]; });
  const names = async (q: string) => (await search(q)).list.map((p) => p.name);
  test('nearest first, with what the map says about each, in one request about squares only', async () => {
    const r = await search('petrol near me');
    expect(r.list.map((p) => p.name)).toEqual(['Near Fuel', 'Mid Fuel', 'Far Fuel']);
    expect(r.list[0].detail).toBe('4 King Street · Open 24 hours by the map');
    expect(sent).toHaveLength(1); // no name search for "near me"
    const [w, s, e, n] = blockAt(HERE, 0.1).box; expect(sent[0].body).toContain(`(${s},${w},${n},${e})`); expect(sent[0].body).not.toMatch(/138\.60|34\.92/);
    expect(r.note).toBe('Petrol stations, nearest first.'); expect((await search('cheap petrol')).note).toMatch(/doesn’t have prices/);
  });
  test('private ones are left out, two side by side are one, and the words are plain', async () => { const l = (await search('toilets')).list; expect(l.map((p) => p.id)).toEqual(['near:n4', 'near:n7']); expect(l[0]).toMatchObject({ name: 'Toilets', detail: 'Wheelchair access' }); });
  test('the next of what a day out needs asks nothing, and is there with no connection, even after a restart', async () => {
    await search('petrol'); const n = sent.filter((x) => x.url.includes('interpreter')).length;
    forgetNearby(); down = 'all';
    const r = await search('chemist near me');
    expect(r.list[0].name).toBe('Town Chemist'); expect(sent.filter((x) => x.url.includes('interpreter')).length).toBe(n + (r.cut ? 4 : 0));
    // what is kept doesn't say which was looked for
    const { kvGet } = require('../../data/db'); expect(JSON.stringify(await kvGet('near:blocks', {}))).not.toMatch(/fuel|chemist/);
  });
  test('in another town', async () => {
    const r = await search('chemist in Hahndorf'); expect(r.list[0].name).toBe('Hill Chemist'); expect(r.note).toBe('Chemists near Hahndorf, nearest first.');
    expect((await names('hahndorf chemist'))[0]).toBe('Hill Chemist');
    expect((await names('Hahndorf Bakery'))[0]).toBe('Hahndorf Bakery'); // a name first
  });
  test('few close by: once more, wider; and what it says is only what was looked at', async () => {
    const r = await findNear(NEAR.find((k) => k.id === 'airport')!, HERE); expect(r.list).toEqual([]); expect(sent.length).toBe(2); expect(r.reach).toBeGreaterThan(20_000);
    expect(thingsNote({ what: NEAR.find((k) => k.id === 'airport')!, list: [], reach: 33_456, offline: false })).toMatch(/^The map has no airports within (33 km|21 mi|20 mi) of you\.$/);
  });
  test('too many to send whole: a smaller square, not a cut-off list', async () => {
    most = 3000; things = Array.from({ length: 5000 }, (_, i) => thing(100 + i, `Café ${i}`, { amenity: 'cafe' }, (i % 100) * 0.001 - 0.05, Math.floor(i / 100) * 0.001 - 0.025));
    const r = await search('coffee near me'); expect(sent.length).toBeLessThanOrEqual(2); expect(r.list[0].distance!).toBeLessThan(120);
  });
  test('a chain: the nearest one first; a house the map doesn’t have: its street, and it says so', async () => {
    expect((await search('bunnings')).list.map((p) => Math.round(p.distance! / 1000))).toEqual([3, 7, 1168]);
    const r = await search('12 smith st prospect'); expect(r.list[0].name).toBe('Smith Street'); expect(r.found).toMatchObject({ sure: true, number: '12' });
    expect(blend('smith street', [], { list: r.list, spellings: [] }).number).toBeUndefined();
  });
  test('a shop near a suburb it isn’t quite in; a street that runs past one', async () => {
    things.push(thing(20, 'Gepps Cross', { place: 'suburb' }, 0.002, 0.08, ''), thing(21, 'Bunnings', { shop: 'doityourself' }, 0.01, 0.085, 'Pooraka'), thing(22, 'Port Road', { highway: 'primary' }, 0.004, 0.081, 'Kilburn'));
    const r = await search('bunnings gepps cross'); expect(r.list.map((p) => p.detail)).toEqual([expect.stringContaining('Pooraka')]); expect(r.found!.sure).toBe(true); expect(sent.length).toBeLessThanOrEqual(4);
    expect((await names('port rd gepps cross'))[0]).toBe('Port Road');
  });
  test('no connection and nothing kept is said, not shown as nothing there; no position asks for one', async () => {
    down = 'all'; const r = await search('dentist near me'); expect(r.cut).toBe(true); expect(r.note).toMatch(/Can’t reach the map/);
    expect((await search('petrol', null)).note).toMatch(/Turn on location/);
    expect((await nearKept(NEAR.find((k) => k.id === 'beach')!, HERE)).list.length).toBeGreaterThan(0); // the app's own beaches
  });
});

test('home and work stay on the phone: saved, changed, forgotten, in the person’s own export, and never sent', async () => {
  const { ownPlaces, setOwnPlace } = require('../ownPlaces') as typeof import('../ownPlaces'), { importBackup } = require('../dataImport') as typeof import('../dataImport');
  await setOwnPlace('home', { lonlat: [138.71, -34.91], detail: 'A made-up street' }); await setOwnPlace('work', { lonlat: [138.6, -34.9], detail: '' });
  expect(Object.keys(await ownPlaces()).sort()).toEqual(['home', 'work']);
  await setOwnPlace('home', null); expect(Object.keys(await ownPlaces())).toEqual(['work']);
  await importBackup({ ownPlaces: { home: { lonlat: [1, 2], detail: 'Back again' }, work: { lonlat: [9, 9], detail: 'Not this' }, other: { lonlat: [3, 3] } } } as any);
  expect(await ownPlaces()).toEqual({ work: { lonlat: [138.6, -34.9], detail: '' }, home: { lonlat: [1, 2], detail: 'Back again' } });
  expect(sent).toEqual([]);
  expect(fs.readFileSync(require('path').join(__dirname, '../dataExport.ts'), 'utf8')).toContain("ownPlaces: await kvGet<Record<string, unknown>>('own:places'");
  expect(fs.readFileSync(require('path').join(__dirname, '../cloud.ts'), 'utf8')).not.toMatch(/own:places|ownPlaces/);
  // live.ts reads them, only to hide the person there. That none of it is sent is watched on the wire in livePilotServer.test.ts; here, that it only ever takes the places themselves
  const live: string = fs.readFileSync(require('path').join(__dirname, '../live.ts'), 'utf8');
  expect(live.match(/ownPlaces\(\)/g)).toHaveLength(3); expect(live).not.toContain('own:places');
});

(process.env.EVERYDAY ? describe : describe.skip)('forty things people type, over the real Adelaide', () => {
  test('', async () => {
    const D = process.env.EVERYDAY!, load = (f: string) => JSON.parse(fs.readFileSync(`${D}/${f}`, 'utf8'));
    const places = load('places.json').filter((p: any) => p.name), poi = load('poi.json'), roads = load('roads.json');
    const shops = /^(supermarket|bakery|alcohol|wine|doityourself|hardware|charity|second_hand|mall|department_store|convenience|deli|car_repair|tyres|clothes|furniture|electronics|car|chemist)$/, tour = /^(viewpoint|hotel|motel|hostel|guest_house|picnic_site|camp_site|caravan_site|museum|gallery)$/, lei = /^(park|playground|dog_park|sports_centre|swimming_pool|fitness_centre|water_park)$/;
    const tags = (p: any) => { const c = p.subclass ?? p.class; return { ...(p.name ? { name: p.name } : {}), ...(shops.test(c) ? { shop: c } : tour.test(c) ? { tourism: c } : lei.test(c) ? { leisure: c } : /^(station|halt|tram_stop)$/.test(c) ? { railway: c } : c === 'bus_stop' ? { highway: c } : c === 'aerodrome' ? { aeroway: c } : { amenity: c }) }; };
    const cells = new Map<string, any[]>(); for (const p of places) { const k = `${Math.floor(p.lon * 20)}_${Math.floor(p.lat * 20)}`; cells.set(k, [...(cells.get(k) ?? []), p]); }
    const inside = (lon: number, lat: number) => { let best = '', d = 1e9; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const p of cells.get(`${Math.floor(lon * 20) + i}_${Math.floor(lat * 20) + j}`) ?? []) { const x = (p.lon - lon) ** 2 + (p.lat - lat) ** 2; if (x < d) { d = x; best = p.name; } } return best; };
    let id = 1; things = [...places.map((p: any) => ({ id: id++, lon: p.lon, lat: p.lat, tags: { name: p.name, place: p.class }, in: '' })), ...poi.map((p: any) => ({ id: id++, lon: p.lon, lat: p.lat, tags: tags(p), in: inside(p.lon, p.lat) })), ...roads.map((r: any) => ({ id: id++, lon: r.lon, lat: r.lat, tags: { name: r.name, highway: 'residential' }, in: inside(r.lon, r.lat) }))];
    for (const q of fs.readFileSync(`${D}/typed.txt`, 'utf8').split('\n').filter(Boolean)) {
      sent = []; const r = await search(q), count = sent.length, l = r.list.slice(0, 3).map((p) => `${p.name}${p.distance != null ? ` ${(p.distance / 1000).toFixed(1)}km` : ''}${p.close ? ' (similar)' : ''}`);
      const old = process.env.OLD ? await (async () => { sent = []; const { searchMap } = require('../placeSearch'); return blend(q, searchApp(q), await searchMap(q, HERE), HERE).list.slice(0, 3).map((p) => p.name).join(' | '); })() : '';
      process.stdout.write(`${q.padEnd(30)} ${r.a.own ? `[${r.a.own} row]` : r.a.at ? '[the spot]' : l.join(' | ') || 'NOTHING'}  {${r.note ?? (r.found?.number ? `street, not no. ${r.found.number}` : r.found && !r.found.sure ? 'not sure' : '')}} ${count} asked\n${old ? `      by name only: ${old}\n` : ''}`);
    }
  }, 600_000);
});
