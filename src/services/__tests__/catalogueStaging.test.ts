import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { KnownPlace, StagedRegion, checkRegion } from '../../../tools/catalogue/staging';

const root = join(__dirname, '../../..');
const json = (p: string) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const dir = 'tools/catalogue/staging';
const regions: StagedRegion[] = readdirSync(join(root, dir)).filter((f) => f.endsWith('.json')).map((f) => json(`${dir}/${f}`));

const known: KnownPlace[] = ['src/data/catalogue.json', 'src/data/worldPicks.json'].flatMap((f) => {
  const d = json(f);
  const country = new Map(d.regions.map((r: any) => [r.id, r.country]));
  return d.places.map((p: any) => ({ ref: p.id, name: p.name, lonlat: p.lonlat, country: country.get(p.region), themed: ['thrift', 'cafe', 'market', 'farm'].includes(p.kind) }));
});
for (const p of json('src/data/curatedPlaces.json').places) known.push({ ref: `curated:${p.id}`, name: p.title ?? p.names[0], lonlat: p.curation?.lonlat ?? p.near });
for (const p of Object.values<any>(json('tools/catalogue/curation-pending.json').pending)) known.push({ ref: `pending:${p.id}`, name: p.title, lonlat: p.lonlat });

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const egypt = regions.find((r) => r.region === 'egypt-cairo')!;
/** the problems after changing the first ready Cairo place */
const after = (change: (p: any) => void, more: KnownPlace[] = []) => {
  const r = clone(egypt);
  r.places = r.places.filter((p) => p.status === 'ready').slice(0, 1);
  change(r.places[0]);
  return checkRegion(r, more).join('\n');
};

test('every staged region passes the checks, and ids are unique', () => {
  expect(regions.length).toBeGreaterThanOrEqual(5);
  expect(regions.flatMap((r) => checkRegion(r, known))).toEqual([]);
  const ids = regions.flatMap((r) => r.places.map((p) => p.id));
  expect(new Set(ids).size).toBe(ids.length);
});

test('the checks catch what they are for', () => {
  expect(after(() => {})).toBe('');
  expect(after((p) => { p.name = ''; })).toMatch(/needs an id and a name/);
  expect(after((p) => { p.location.lonlat = [-31.1, 30]; })).toMatch(/outside EG/);
  expect(after((p) => { p.location.lonlat = [31.0, 29.8]; })).toMatch(/no second map record agrees/);
  expect(after((p) => { p.photo.licence = 'CC BY-NC 4.0'; })).toMatch(/licence not allowed/);
  expect(after((p) => { p.photo.author = ''; })).toMatch(/no author/);
  expect(after((p) => { p.arrival.status = 'unconfirmed'; })).toMatch(/confirmed way in/);
  expect(after((p) => { p.restriction = 'Closed'; })).toMatch(/restricted/);
  expect(after((p) => { for (const s of [...p.arrival.sources, ...p.facts.flatMap((f: any) => f.sources)]) s.kind = 'independent'; })).toMatch(/official source/);
});

test('a place the app already has is caught by position and by name', () => {
  const at = egypt.places.find((p) => p.status === 'ready')!;
  const [lon, lat] = at.location.lonlat!;
  expect(after(() => {}, [{ ref: 'x', name: 'Something else', lonlat: [lon + 0.001, lat] }])).toMatch(/duplicate of x/);
  expect(after(() => {}, [{ ref: 'y', name: `The ${at.name}`, lonlat: [lon + 0.02, lat] }])).toMatch(/duplicate of y/);
  expect(after(() => {}, [{ ref: 'z', name: 'Something else', lonlat: [lon + 0.003, lat] }])).toBe('');
});

test('shops: opening days must be mentioned, and only the same name nearby is a duplicate', () => {
  const at = egypt.places.find((p) => p.status === 'ready')!;
  const [lon, lat] = at.location.lonlat!;
  const shop = (p: any) => { p.kind = 'market'; p.facts.push({ ...p.facts[0], topic: 'hours' }); };
  expect(after(shop)).toBe('');
  expect(after((p) => { shop(p); p.facts = p.facts.filter((f: any) => f.topic !== 'hours'); })).toMatch(/opening days/);
  expect(after(shop, [{ ref: 'x', name: 'A lookout next door', lonlat: [lon + 0.0002, lat] }])).toBe('');
  expect(after(shop, [{ ref: 'y', name: at.name, lonlat: [lon + 0.005, lat], themed: true }])).toMatch(/duplicate of y/);
  expect(after(shop, [{ ref: 'z', name: at.name, lonlat: [lon + 0.05, lat], themed: true }])).toBe('');
});
