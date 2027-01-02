/** "Where can I eat?" through the app's own search, with the map server stood in for. The needs never leave the phone. */
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { Diet } from '../../core/eat';
import { readAsked } from '../../core/nearWords';
import { getDb, kvGet, kvSet } from '../../data/db';
import { whoseSetting, STAYS } from '../../data/whose';
import { deleteEverything, exportData } from '../dataExport';
import { importBackup } from '../dataImport';
import { FOOD_KEY, foodNeeds, setFoodNeeds } from '../foodNeeds';
import { forgetNearby } from '../nearby';
import { Found, Things, forgetSearches, searchAll, thingsNote, together } from '../placeSearch';
import { RoadsBusy } from '../roadData';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('../cloud', () => ({ signOut: async () => {}, deleteAccountRemote: async () => {} })); // never a real server
// the middle of a salt lake: none of the app's own cafés are near
const HERE: [number, number] = [137.301, -28.401];
type El = { id: number; lon: number; lat: number; tags: Record<string, string> };
let places: El[] = [], sent: string[] = [], status = 200, down = false;
const el = (id: number, name: string, dx: number, tags: Record<string, string> = {}): El => ({ id, lon: HERE[0] + dx, lat: HERE[1], tags: { name, amenity: 'cafe', ...tags } });
const V = { 'diet:vegan': 'yes' }, G = { 'diet:gluten_free': 'yes' };
const holds = (t: Record<string, string>, f: string) =>
  [...f.matchAll(/\[~"([^"]+)"~"([^"]*)"\]/g)].every(([, k]) => Object.keys(t).some((a) => new RegExp(k).test(a))) && [...f.matchAll(/\["([^"]+)"(=|~)"([^"]*)"\]/g)].every(([, k, op, v]) => (op === '=' ? t[k] === v : new RegExp(v).test(t[k] ?? '~~')));
beforeEach(async () => {
  forgetNearby(); forgetSearches(); sent = []; status = 200; down = false;
  await (await getDb()).runAsync("DELETE FROM kv WHERE k = 'food:needs' OR k LIKE 'near:%' OR k LIKE 'roads:rest%'");
  (globalThis as any).fetch = jest.fn(async (url: string, o: any) => {
    sent.push(`${url} ${decodeURIComponent(String(o?.body ?? ''))} ${JSON.stringify(o?.headers ?? {})}`);
    if (down) throw new Error('network');
    if (status !== 200) return { ok: false, status, headers: { get: () => null }, json: async () => ({}) };
    const rows = [...decodeURIComponent(o.body).matchAll(/nwr((?:\[[^\]]*\])+)\(([^)]+)\);/g)].map(([, f, b]) => ({ f, b: b.split(',').map(Number) }));
    return { ok: true, status: 200, json: async () => ({ elements: places.filter((t) => rows.some(({ f, b }) => t.lat >= b[0] && t.lat <= b[2] && t.lon >= b[1] && t.lon <= b[3] && holds(t.tags, f))).map((t) => ({ type: 'node', ...t })) }) };
  });
});
async function eat(needs: Diet[], q = 'where can I eat?') {
  await setFoodNeeds(needs);
  let got: Things | undefined, names: Found | undefined;
  const cut = await searchAll(readAsked(q), { app: [], near: HERE, me: HERE }, (x) => { got = x.things ?? got; names = x.names ?? names; });
  const list = together(got!, names ?? null).list;
  return { cut, got: got!, list, note: thingsNote(got!), part: (p: string) => list.filter((x) => x.part === p).map((x) => x.name) };
}
const TOWN = () => [
  el(1, 'Silent', 0.001), el(2, 'Vegan only said', 0.002, V), el(3, 'Both', 0.02, { ...V, ...G, phone: '08 5550 0100' }), el(4, 'No gluten-free', 0.0005, { ...V, 'diet:gluten_free': 'no' }), el(5, 'Silent pub', 0.003, { amenity: 'pub' }),
  el(6, 'Far both', 0.25, { ...V, ...G, amenity: 'restaurant' }), el(7, 'Far silent', 0.26), el(8, 'Bakery', 0.004, { amenity: '', shop: 'bakery' }),
];

test('all needs at once: those that say so first, then those that don’t say, apart; "no" is nowhere', async () => {
  places = TOWN(); const r = await eat(['vegan', 'gluten_free']);
  expect(r.part('can')).toEqual(['Both', 'Far both']); expect(r.part('ask')).toEqual(['Silent', 'Vegan only said', 'Silent pub', 'Bakery']);
  expect(r.list.map((p) => p.part)).toEqual(['can', 'can', 'ask', 'ask', 'ask', 'ask']); // never mixed
  expect(JSON.stringify(r.list)).not.toMatch(/No gluten-free/);
  expect(r.list.find((p) => p.name === 'Vegan only said')!.says).toBe('Says vegan. Doesn’t say gluten-free'); expect(r.list[0].eats).toMatchObject({ is: 'Café', phone: '08 5550 0100' });
  expect(r.note).toBe('By what the map says, nearest first. Check with them. Gluten-free options may share a kitchen.');
});
test('no needs: everywhere, nearest first, in one list', async () => {
  places = TOWN(); const r = await eat([]);
  expect(r.list.slice(0, 4).map((p) => p.name)).toEqual(['No gluten-free', 'Silent', 'Vegan only said', 'Silent pub']); expect(r.list.every((p) => !p.part && !p.says)).toBe(true); expect(r.note).toBe('Places to eat, nearest first.');
});
test('nuts: nobody is in the first list; those that say the rest are apart, to be asked', async () => {
  places = [...TOWN(), el(9, 'Says nut free', 0.0015, { ...V, ...G, 'diet:nut_free': 'only', 'diet:nuts': 'no' })]; let r = await eat(['vegan', 'gluten_free', 'nuts']);
  expect(r.part('can')).toEqual([]); expect(r.part('nuts')).toEqual(['Says nut free', 'Both', 'Far both']); expect(r.part('ask')).toEqual(['Silent', 'Vegan only said', 'Silent pub', 'Bakery']);
  expect(r.list.every((p) => /Ask them about nuts$/.test(p.says!))).toBe(true); expect(JSON.stringify(r.list)).not.toMatch(/No gluten-free/);
  expect(r.note).toBe('By what the map says, nearest first. The map doesn’t know about nuts. Always ask them. Gluten-free options may share a kitchen.');
  r = await eat(['nuts']); expect(new Set(r.list.map((p) => p.part))).toEqual(new Set(['ask'])); expect(r.list.length).toBeGreaterThan(5); expect(r.list.every((p) => p.says === 'Ask them about nuts')).toBe(true);
  expect(r.note).toBe('By what the map says, nearest first. The map doesn’t know about nuts. Always ask them.');
});
test('dairy-free: those that say it, and vegan ones; further out too', async () => {
  places = [el(1, 'Silent', 0.001), el(2, 'Dairy-free', 0.25, { 'diet:dairy_free': 'yes' }), el(3, 'Vegan', 0.002, V), el(4, 'Lactose', 0.003, { 'diet:lactose_free': 'yes' })]; const r = await eat(['dairy_free']);
  expect(r.part('can')).toEqual(['Vegan', 'Dairy-free']); expect(r.part('ask')).toEqual(['Silent', 'Lactose']); expect(r.list.find((p) => p.name === 'Lactose')!.says).toMatch(/can still be milk/);
});
test('a place with no name helps nobody: only there when it says all they need', async () => {
  const no = (id: number, dx: number, tags = {}) => { const e = el(id, '', dx, { amenity: 'restaurant', ...tags }); delete (e.tags as any).name; return e; };
  places = [no(1, 0.001), no(2, 0.002, { ...V, ...G }), el(3, 'A', 0.003), el(4, 'B', 0.004), el(5, 'C', 0.005)];
  let r = await eat([]); expect(r.list.map((p) => p.name)).toEqual(['A', 'B', 'C']);
  r = await eat(['vegan', 'gluten_free']); expect(r.part('can')).toEqual(['Restaurant, no name on the map']); expect(r.part('ask')).toEqual(['A', 'B', 'C']);
  r = await eat(['vegan', 'nuts']); expect(r.list.map((p) => p.name)).toEqual(['A', 'B', 'C']);
});
test('nowhere says so: said plainly, and the rest only as "doesn’t say"', async () => {
  places = [el(1, 'A', 0.001), el(2, 'B', 0.002), el(3, 'C', 0.003)]; const r = await eat(['vegan', 'gluten_free']);
  expect(r.part('can')).toEqual([]); expect(r.part('ask')).toEqual(['A', 'B', 'C']); expect(r.note).toMatch(/^No places to eat say they have vegan and gluten-free food within \d+ (km|mi) of you\. Gluten-free options may share a kitchen\.$/);
});
test('one place on the map twice: the one that says counts, once; a twin that says no is left out', async () => {
  places = [el(1, 'Twice', 0.001), el(2, 'Twice', 0.0011, { ...V, ...G }), el(3, 'Not', 0.005, { 'diet:vegan': 'no' }), el(4, 'Not', 0.0051), el(5, 'C', 0.01), el(6, 'D', 0.011)];
  const r = await eat(['vegan', 'gluten_free']); expect(r.part('can')).toEqual(['Twice']); expect(r.part('ask')).toEqual(['C', 'D']);
});
test('one that says so is found past hundreds that don’t', async () => {
  places = [...Array.from({ length: 400 }, (_, i) => el(100 + i, `S${i}`, 0.00003 * i)), el(3, 'Both', 0.03, { ...V, ...G })];
  const r = await eat(['vegan', 'gluten_free']); expect(r.part('can')).toEqual(['Both']); expect(r.part('ask')).toHaveLength(12);
});
test('the needs go nowhere: the very same questions whatever is set, and however few can do it', async () => {
  for (const town of [TOWN(), [el(1, 'A', 0.001), el(2, 'B', 0.002), el(3, 'C', 0.003)], []]) {
    const asked: string[][] = []; places = town;
    for (const n of [[], ['vegan'], ['vegetarian'], ['vegan', 'gluten_free'], ['dairy_free'], ['vegan', 'nuts']] as Diet[][]) { forgetNearby(); sent = []; await eat(n); asked.push(sent); }
    expect(asked[0].length).toBeGreaterThan(0); expect(asked[0].length).toBeLessThanOrEqual(2); for (const a of asked) expect(a).toEqual(asked[0]);
  }
  expect(sent.join()).not.toContain('137.301'); // a square of the map, not where they are
});
test('changing them asks the map nothing more', async () => { places = TOWN(); await eat([]); sent = []; expect((await eat(['vegan'])).part('can')).toContain('Vegan only said'); expect(sent).toEqual([]); });
test('with needs, a place to eat found by its name alone is never slipped in', () => {
  const t = { what: readAsked('pub').near!.what, list: [], reach: 1, offline: false, needs: ['vegan'] } as Things, p = (name: string, key: string, kind: string) => ({ id: name, name, key, kind, detail: '', lonlat: [0, 0], close: false, distance: 1 }) as any;
  const by = { list: [p('The Pub', 'amenity', 'pub'), p('Pub Town', 'place', 'town')], sure: true, spellings: [] };
  expect(together(t, by).list.map((x) => [x.name, x.part])).toEqual([['Pub Town', 'named']]); expect(together({ ...t, needs: [] }, by).list).toHaveLength(2);
});
test('no reception, and a busy map, are each said as what they are; what was found before is still there', async () => {
  places = TOWN(); down = true; let r = await eat(['vegan']); expect(r.cut).toBe(true); expect(r.note).toBe('Can’t reach the map just now, and no places to eat are on this phone for here.');
  down = false; await eat(['vegan']); down = true; r = await eat(['vegan']); expect(r.part('can')).toContain('Both'); // still in hand
  const { findNear } = require('../nearby') as typeof import('../nearby'), road = require('../roadData'); forgetNearby();
  const busy = jest.spyOn(road, 'overpassRequest').mockRejectedValue(new RoadsBusy('busy')); const f = await findNear(readAsked('food').near!.what, HERE); busy.mockRestore();
  expect(f).toMatchObject({ offline: true, busy: true, list: [] }); expect(thingsNote({ what: readAsked('food').near!.what, ...f, list: [], needs: [] })).toMatch(/^The map is busy just now/);
}, 30_000);

test('kept on this phone, in their own copy, back from it without replacing what is set, and gone with everything else', async () => {
  await setFoodNeeds(['gluten_free', 'vegan']); expect(await foodNeeds()).toEqual(['vegan', 'gluten_free']);
  const { data } = await exportData(); expect(data.foodNeeds).toEqual(['vegan', 'gluten_free']);
  await importBackup({ app: 'Road Less Travelled', format: 2, foodNeeds: ['vegetarian'] } as any); expect(await foodNeeds()).toEqual(['vegan', 'gluten_free']);
  await deleteEverything(); expect(await kvGet(FOOD_KEY, null)).toBeNull(); expect(await foodNeeds()).toEqual([]);
  require('../../data/db').newStart();
  await importBackup({ app: 'Road Less Travelled', format: 2, foodNeeds: ['vegan', 'nonsense'] } as any); expect(await foodNeeds()).toEqual(['vegan']);
  await importBackup({ app: 'Road Less Travelled', format: 2 } as any); expect(await foodNeeds()).toEqual(['vegan']);
  await setFoodNeeds(['vegan', 'dairy_free', 'nuts']); expect((await exportData()).data.foodNeeds).toEqual(['vegan', 'dairy_free', 'nuts']);
  await kvSet(FOOD_KEY, ['vegan', 'gluten_free']); expect(await foodNeeds()).toEqual(['vegan', 'gluten_free']); // as it was kept before there were more
  await kvSet(FOOD_KEY, 'broken'); expect(await foodNeeds()).toEqual([]);
  expect(whoseSetting(FOOD_KEY)).toBe('account'); expect(STAYS).not.toContain(FOOD_KEY);
});
test('nothing that talks to a server, or passes things on, reads them', () => {
  const root = join(__dirname, '../..'), users: string[] = [];
  const walk = (d: string): void => { for (const e of readdirSync(join(root, d), { withFileTypes: true })) if (e.name !== '__tests__') e.isDirectory() ? walk(join(d, e.name)) : /\.tsx?$/.test(e.name) && /foodNeeds|useFoodNeeds|food:needs/.test(readFileSync(join(root, d, e.name), 'utf8')) && users.push(join(d, e.name)); };
  walk('.');
  expect(users.sort()).toEqual(['app/onboarding.tsx', 'app/plan.tsx', 'app/search.tsx', 'app/settings/[page].tsx', 'components/FoodNeeds.tsx', 'data/joinKept.ts', 'data/whose.ts', 'services/dataExport.ts', 'services/dataImport.ts', 'services/foodNeeds.ts', 'services/nearby.ts']);
});
