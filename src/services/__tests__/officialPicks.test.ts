import { samePlace } from '../../core/canonical';
import { haversine } from '../../core/geo';
import { placeNotes } from '../../core/places';
import { asPlace, catalogue, catalogueEntryFor, inSeason, visitNote } from '../catalogue';
import { SCENIC_DRIVES } from '../../data/scenicDrives';
import { closureFor, isShut } from '../closures';
import { asCuratedPlace, curatedDestinations } from '../curation';
import { gemsNear } from '../gemFinder';
import { scenicPlaces } from '../outings';
import { checkedVerdict, verdictFor } from '../recommend';
import { editorialPool } from '../spotlight';

const checked = () => catalogue().places.filter((p) => p.evidence.pick?.page);

test('places read on their official page carry their visiting details', () => {
  const list = checked();
  expect(list.length).toBeGreaterThanOrEqual(200);
  for (const p of list) {
    expect(p.evidence.pick!.page).toMatch(/^https:\/\//);
    expect(visitNote(p)).toBeTruthy();
    expect({ id: p.id, v: checkedVerdict(asPlace(p)) }).toEqual({ id: p.id, v: 'verified' });
    expect({ id: p.id, v: verdictFor(asPlace(p)) }).toEqual({ id: p.id, v: isShut(p) ? 'unverified' : 'verified' }); // closed, or out of season
  }
});

test('the springs always say not to touch the water', () => {
  expect(visitNote(catalogueEntryFor({ id: 'pick:te-waikoropupu-springs' })!)).toMatch(/never touch the water/i);
});

test('a place nobody has read up on says nothing extra', () => {
  expect(visitNote(catalogueEntryFor({ id: 'osm:r1345513' })!)).toBeNull();
});

test('a walk on the official page counts in the time for the outing', async () => {
  const light = catalogueEntryFor({ id: 'pick:barrenjoey-lighthouse' })!;
  const near: [number, number] = [light.lonlat[0], light.lonlat[1] - 0.05], none = { ids: new Set<string>(), visited: [] };
  expect((await gemsNear(near, 60, none)).gems.some((g) => g.place.id === light.id)).toBe(false); // half an hour each way on foot never fits in one hour
  expect((await gemsNear(near, 180, none)).gems.find((g) => g.place.id === light.id)!.fit.parts.walk).toBe(60);
});

test('they are found nearby, with the details said once', async () => {
  const west = catalogueEntryFor({ id: 'pick:west-head-lookout' })!;
  const { gems, longer } = await gemsNear([west.lonlat[0], west.lonlat[1] - 0.05], 120, { ids: new Set(), visited: [] });
  const g = [...gems, ...longer].find((x) => x.place.id === west.id);
  expect(g?.access).toMatch(/Gates are shut/);
  expect(g!.cautions.join(' ')).not.toMatch(/Gates are shut/);
});

test('a written access note is a line of its own, never a cut-off label', () => {
  for (const p of catalogue().places) for (const n of placeNotes(asPlace(p))) if (n.startsWith('Access: ')) expect(n.length).toBeLessThan(30);
});

test('a checked place is one entry, never a second card beside the map record it matches', () => {
  const all = catalogue().places;
  for (const p of checked()) {
    const twins = all.filter((q) => q.id !== p.id && Math.abs(q.lonlat[1] - p.lonlat[1]) < 0.05 && samePlace(asPlace(p), asPlace(q), haversine)).map((q) => q.id);
    expect({ id: p.id, twins }).toEqual({ id: p.id, twins: [] });
  }
});

test('what the official page says wins over the map, and the map keeps its place and photo', () => {
  const belair = catalogueEntryFor({ id: 'pick:belair-national-park' })!;
  expect(belair.id).toBe('osm:r1421712');
  expect(belair.lonlat).toEqual([138.65695, -35.0116]);
  expect(belair.photo).toBeTruthy();
  expect(belair.arrival?.label).toMatch(/Main entrance/);
  expect(belair.info.fee).toBe('yes');
  expect(belair.info.description).toMatch(/first national park/);
});

const starts: [string, [number, number]][] = [['Adelaide', [138.6007, -34.9285]], ['Port Adelaide', [138.5030, -34.8460]], ['Stirling', [138.7160, -35.0042]], ['Glenelg', [138.5120, -34.9800]], ['Mount Barker', [138.8590, -35.0660]],
  ['Salisbury', [138.6430, -34.7640]], ['Modbury', [138.6850, -34.8330]], ['Noarlunga', [138.4950, -35.1390]], ['Marion', [138.5560, -35.0130]], ['Henley Beach', [138.4960, -34.9180]], ['Newcastle', [151.7790, -32.9270]], ['Wollongong', [150.8930, -34.4250]]];
test.each(starts)('an hour from %s has at least one place checked on their official page', async (_n, at) => {
  const { gems } = await gemsNear(at, 60, { ids: new Set(), visited: [] });
  const pages = gems.filter((g) => catalogueEntryFor(g.place)?.evidence.pick?.page);
  expect(pages.length).toBeGreaterThanOrEqual(1);
  for (const g of pages) { expect(g.fit.totalMin).toBeLessThanOrEqual(60); expect(g.access).toBeTruthy(); }
});

test('a viewpoint on a road shut for the winter is not suggested until it opens', () => {
  const e = catalogueEntryFor({ id: 'pick:flydalsjuvet' })!;
  expect(inSeason(e, new Date(2027, 0, 10))).toBe(false);
  expect(inSeason(e, new Date(2027, 5, 17))).toBe(true);
  expect(inSeason(e, new Date(2027, 10, 18))).toBe(false);
  expect(inSeason(catalogueEntryFor({ id: 'pick:stegastein' }), new Date(2027, 0, 10))).toBe(true); // open all year
  expect(inSeason({ evidence: { pick: { open: { from: '11-01', to: '03-31' } } } } as any, new Date(2027, 0, 10))).toBe(true); // over New Year
});

test('what an official page says about getting in reaches the place we already had', () => {
  const beach = catalogueEntryFor({ id: 'pick:hauklandstranda' })!;
  expect(beach.id).toBe('osm:r5596833'); // one card, not two
  expect(visitNote(beach)).toMatch(/20 NOK an hour/);
  expect(beach.arrival?.label).toMatch(/car park/);
  for (const [pick, base] of [['bacvice', 'osm:r17866197'], ['diocletians-palace', 'osm:w124205148'], ['marjan-viewpoint', 'osm:n850150112'], ['veliki-slap', 'osm:n1364851115'], ['brunstranda', 'osm:n8402345777'], ['split-pazar', 'osm:w88369121'], ['split-ribarnica', 'osm:w122773766']])
    expect({ pick, id: catalogueEntryFor({ id: `pick:${pick}` })!.id }).toEqual({ pick, id: base });
});

test('places in Morocco and Egypt say to check official travel advice', () => {
  const list = checked().filter((p) => ['picks-morocco', 'picks-egypt'].includes(p.region));
  expect(list.length).toBeGreaterThanOrEqual(20);
  for (const p of list) expect(visitNote(p)).toMatch(/current travel advice for (Morocco|Egypt)\.$/);
});

test('playgrounds, short paths and seats near home are found in an hour, with what the council lists there', async () => {
  const { gems } = await gemsNear([138.5120, -34.9800], 60, { ids: new Set(), visited: [] });
  expect(gems.length).toBeGreaterThanOrEqual(6);
  const quiet = catalogueEntryFor({ id: 'pick:patawalonga-banks' })!;
  expect(visitNote(quiet)).toMatch(/seats.*parking on the street.*no toilets/is);
});

test('checked parks lead you to an entrance, not to the middle of the park', () => {
  for (const id of ['morialta-cp', 'cobbler-creek-rp', 'anstey-hill-rp', 'brownhill-creek-rp', 'onkaparinga-river-rp', 'lobethal-bushland']) {
    const e = catalogueEntryFor({ id: `pick:${id}` })!;
    expect({ id, map: e.id.startsWith('osm:'), tier: e.tier === 'candidate' }).toEqual({ id, map: true, tier: false }); // read on its page, so not map-only
    expect(haversine(e.arrival!.lonlat, e.lonlat)).toBeGreaterThan(300);
  }
});

test('places shut after bushfire are never suggested, and say so', async () => {
  const talisker = asCuratedPlace(curatedDestinations().find((e) => e.id === 'talisker-cp')!);
  expect(verdictFor(talisker)).toBe('unverified');
  for (const id of ['osm:r582119', 'osm:w269000628', 'osm:n318129209', 'osm:n6334574173', 'osm:n9287141417', 'osm:n9287141418', 'osm:w269743541']) {
    const e = catalogueEntryFor({ id })!;
    expect({ id, v: verdictFor(asPlace(e)) }).toEqual({ id, v: 'unverified' });
    expect(visitNote(e)).toMatch(/closed|4WD only/i);
  }
  // places in the park that only the live map knows are covered too; its neighbours are not
  expect(closureFor({ id: 'osm:n1', name: 'Cobbler Hill', lonlat: [138.19, -35.63] })?.id).toBe('deep-creek-np');
  expect(closureFor({ id: 'osm:n2', name: 'Stringybark Campground', lonlat: [138.25, -35.62] })).toBeNull();
  expect(closureFor(catalogueEntryFor({ id: 'pick:tunkalilla-beach' })!)).toBeNull();
  const { gems, longer } = await gemsNear([138.2400, -35.5700], 180, { ids: new Set(), visited: [] }, '4wd');
  expect(gems.length).toBeGreaterThan(3);
  for (const g of [...gems, ...longer]) expect({ name: g.place.name, shut: closureFor(g.place) }).toEqual({ name: g.place.name, shut: null });
  expect(editorialPool().filter((c) => /talisker|deep creek/i.test(c.place.name ?? ''))).toEqual([]);
});

test('a beach at the end of a steep dirt road is for four-wheel drives in the finder, with the reason written out', async () => {
  const near: [number, number] = [138.3300, -35.5800], none = { ids: new Set<string>(), visited: [] };
  const names = async (v: '2wd' | '4wd') => { const r = await gemsNear(near, 180, none, v); return [...r.gems, ...r.longer].map((g) => g.place.name); };
  expect(await names('2wd')).not.toContain('Tunkalilla Beach');
  expect(visitNote(catalogueEntryFor({ id: 'pick:tunkalilla-beach' })!)).toMatch(/unsealed and very steep.*only in dry weather/s);
});

test('unsealed drives say so, say they are not driven yet, and stay out of everyday-car plans', () => {
  const list = SCENIC_DRIVES.filter((d) => d.unsealed);
  expect(list.length).toBeGreaterThanOrEqual(6);
  for (const d of list) {
    expect(d.check).toMatch(/unsealed|boggy/i);
    expect(d.unseen ?? d.check).toMatch(/Not yet driven with the app\.$|^We haven’t driven this one yet\./);
    expect(d.source?.url).toMatch(/^https:/);
    expect(scenicPlaces().find((p) => p.id === d.id)!.route!.sealed).toBe(false);
  }
});
