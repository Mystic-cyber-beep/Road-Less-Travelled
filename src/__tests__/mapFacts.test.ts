/** What the map shows near our places (tools/roads/around.ts, core/mapFacts.ts): kept apart from what was checked, and never more than the map says. */
import * as fs from 'fs';
import * as path from 'path';
import { around, written } from '../../tools/roads/around';
import { aboutIt, aboutTopic, howWell } from '../core/guideTalk';
import { MAP_THINGS, MapFacts, mapSays } from '../core/mapFacts';

const X = 138.7, Y = -34.9, M = 1 / 111_320, mx = (m: number) => X + (m * M) / Math.cos((Y * Math.PI) / 180), my = (m: number) => Y + m * M;
let id = 0;
const f = (geometry: object, properties: object, i = `n${++id}`) => JSON.stringify({ type: 'Feature', id: i, geometry, properties });
const pt = (x: number, y: number, t: object) => f({ type: 'Point', coordinates: [mx(x), my(y)] }, t), line = (l: number[][], t: object) => f({ type: 'LineString', coordinates: l.map(([x, y]) => [mx(x), my(y)]) }, { highway: 'path', ...t });
const box = (x: number, y: number, r: number, t: object, i?: string) => f({ type: 'Polygon', coordinates: [[[-r, -r], [r, -r], [r, r], [-r, r], [-r, -r]].map(([a, b]) => [mx(x + a), my(y + b)])] }, t, i);
const spot = (o = {}) => ({ id: 'osm:r5', ids: ['osm:r5'], name: 'Big Park', kind: 'reserve', points: [[X, Y] as [number, number]], ...o });
const look = async (l: string[], o = {}) => (await around(l, [spot(o)], '2027-01-01')).places['osm:r5'];
beforeAll(() => { jest.spyOn(console, 'log').mockImplementation(() => {}); }); afterAll(() => jest.restoreAllMocks());

const PARK = box(0, 0, 9000, { boundary: 'protected_area', name: 'Some other name' }, 'a11');
test('near: 300 metres, or the park’s own boundary, which never stretches to what nobody would call near', async () => {
  const loo = (x: number) => pt(x, 0, { amenity: 'toilets' });
  expect(await look([loo(250)])).toEqual({ has: ['toilets'] }); expect(await look([loo(400)])).toBeUndefined();
  expect(await look([PARK, loo(2500)])).toEqual({ has: ['toilets'] }); expect(await look([PARK, loo(4000)])).toBeUndefined();
  expect(await look([box(0, 0, 500, { leisure: 'park', name: 'big park' }, 'w9'), loo(250)])).toEqual({ has: ['toilets'] }); // by its name
  expect(await look([box(0, 0, 500, { leisure: 'park', name: 'Big Park' }), loo(600)])).toBeUndefined(); // over the fence
  expect(await look([PARK, loo(2500)], { kind: 'cafe' })).toBeUndefined();
});
test('nothing that is private, gone, or a school’s', async () => {
  for (const t of [{ access: 'private' }, { access: 'customers' }, { disused: 'yes' }]) expect(await look([pt(50, 0, { amenity: 'toilets', ...t })])).toBeUndefined();
  expect(await look([box(50, 0, 40, { amenity: 'school' }), pt(50, 0, { leisure: 'playground' })])).toBeUndefined();
  expect(await look([pt(50, 0, { amenity: 'drinking_water', drinking_water: 'no' })])).toBeUndefined();
});
test('a path’s length is the whole of it, and only when the whole of it is near', async () => {
  expect(await look([line([[0, 0], [0, 100]], { name: 'Gorge Track' }), line([[0, 100], [0, 270]], { name: 'Gorge Track' })])).toEqual({ paths: [['Gorge Track', 300]] });
  expect(await look([line([[0, 0], [0, 150], [0, 5000]], { name: 'Long Trail' })])).toBeUndefined(); // almost none of it
  expect(await look([line([[0, 0], [0, 250], [0, 400], [0, 5000]], { name: 'Long Trail' })])).toEqual({ paths: [['Long Trail']] });
  expect(await look([line([[0, 0], [0, 250]], {}), line([[0, 0], [0, 250]], { name: 'X', access: 'private' }), line([[0, 0], [0, 90]], { name: 'Short' })])).toBeUndefined();
});

const MAP = { near: { has: ['toilets', 'playground', 'barbecues'] as any, paths: [['Gorge Track', 1300], ['Long Trail']] as any }, date: '1 January 2027' };
test('said as the map’s, with its day, and "near"', () => {
  expect(mapSays(MAP.near, MAP.date, '', false)).toBe('The map, as of 1 January 2027, shows toilets, a playground and a barbecue near there. It also shows these paths near there: the Gorge Track, 1.3 kilometres long; and part of the Long Trail.');
  expect(mapSays({ paths: [['The Loop', 1000]] }, MAP.date, '', false)).toBe('The map, as of 1 January 2027, shows a path near there: the Loop, 1 kilometre long.');
  expect(mapSays({ has: ['water'] }, MAP.date, '', false)).toBe('The map, as of 1 January 2027, shows drinking water near there.');
  for (const x of [null, {}]) expect(mapSays(x, MAP.date, '', false)).toBeNull(); expect(mapSays(MAP.near, null, '', false)).toBeNull();
});
test('what was checked always wins, and no path is offered where something is shut', () => {
  const k = { name: 'Big Park', why: 'A gorge with waterfalls.', access: 'No toilets. The Gorge Track is steep.', map: MAP };
  const all = aboutIt(k)!; expect(all.first).not.toMatch(/The map/); expect(all.more.at(-1)).toBe('The map, as of 1 January 2027, shows a playground and a barbecue near there. It also shows a path near there: part of the Long Trail.');
  expect(aboutTopic(k, 'toilets')).toBe('No toilets.'); expect(aboutTopic(k, 'play')).toBe('The map, as of 1 January 2027, shows a playground near there.');
  expect(aboutTopic(k, 'picnic')).toMatch(/shows a barbecue near there\.$/); expect(aboutTopic(k, 'dogs')).toMatch(/^I don’t have anything about dogs/); expect(aboutTopic(k, 'water')).toMatch(/^I don’t have anything about swimming/);
  for (const shut of [{ closed: 'Closed today.' }, { care: ['Heavy rain has left tracks slippery.'] }, { access: 'Some trails are closed: read the park page first.' }]) expect([shut, [aboutIt({ ...k, ...shut })!.first, ...aboutIt({ ...k, ...shut })!.more].join(' ')]).toEqual([shut, expect.not.stringMatching(/Trail\b(?!s)/)]);
});
test('a place only the map knows: said so, and still counted as one we hardly know', () => {
  const k = { name: 'Big Park', map: MAP }; expect(aboutIt(k)!.first).toMatch(/^Big Park\. I haven’t anything checked about it\. The map, as of/); expect(howWell(k)).toBe('hardly');
  expect(aboutTopic({ name: 'Big Park', map: { ...MAP, near: { has: ['toilets'] } } }, 'play')).toBe('I don’t have anything about a playground at Big Park. Check its page before you go.');
});
test('the file in the app: dated and credited, a line to a place, and small', () => {
  const text = fs.readFileSync(path.join(__dirname, '../data/mapFacts.json'), 'utf8'), d = JSON.parse(text) as MapFacts;
  expect(d.credit).toMatch(/OpenStreetMap contributors/); expect(d.licence).toMatch(/ODbL/); expect(text.length).toBeLessThan(150_000);
  if (Object.keys(d.places).length) { expect(d.date).toMatch(/^\d{4}-\d\d-\d\d$/); expect(text).toBe(written(d)); } else expect(d.date).toBeNull();
  for (const [k, v] of Object.entries(d.places)) expect([k, !!(v.has?.length || v.paths?.length), (v.has ?? []).every((x) => MAP_THINGS.includes(x)), (v.paths ?? []).every(([n, m]) => !!n && (m === undefined || m >= 200))]).toEqual([k, true, true, true]);
});
