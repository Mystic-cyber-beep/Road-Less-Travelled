import { placeNotes } from '../../core/places';
import { asPlace, catalogue, catalogueEntryFor, inSeason, visitNote } from '../catalogue';
import { gemsNear } from '../gemFinder';
import { verdictFor } from '../recommend';

const checked = () => catalogue().places.filter((p) => p.evidence.pick?.page);

test('places read on their official page carry their visiting details', () => {
  const list = checked();
  expect(list.length).toBeGreaterThanOrEqual(9);
  for (const p of list) {
    expect(p.evidence.pick!.page).toMatch(/^https:\/\//);
    expect(visitNote(p)).toBeTruthy();
    expect({ id: p.id, v: verdictFor(asPlace(p)) }).toEqual({ id: p.id, v: inSeason(p) ? 'verified' : 'unverified' });
  }
});

test('the springs always say not to touch the water', () => {
  expect(visitNote(catalogueEntryFor({ id: 'pick:te-waikoropupu-springs' })!)).toMatch(/never touch the water/i);
});

test('a place nobody has read up on says nothing extra', () => {
  expect(visitNote(catalogueEntryFor({ id: 'pick:aldinga-scrub' })!)).toBeNull();
});

test('a walk on the official page counts in the time for the outing', async () => {
  const light = catalogueEntryFor({ id: 'pick:barrenjoey-lighthouse' })!;
  const { gems, longer } = await gemsNear([light.lonlat[0], light.lonlat[1] - 0.05], 60, { ids: new Set(), visited: [] });
  expect(gems.some((g) => g.place.id === light.id)).toBe(false); // half an hour each way on foot never fits in one hour
  expect(longer.find((g) => g.place.id === light.id)!.fit.parts.walk).toBe(60);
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
