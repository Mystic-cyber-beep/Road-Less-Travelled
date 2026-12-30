import { samePlace } from '../../core/canonical';
import { haversine } from '../../core/geo';
import { placeNotes } from '../../core/places';
import { asPlace, catalogue, catalogueEntryFor, visitNote } from '../catalogue';
import { gemsNear } from '../gemFinder';
import { verdictFor } from '../recommend';

const checked = () => catalogue().places.filter((p) => p.evidence.pick?.page);

test('places read on their official page carry their visiting details', () => {
  const list = checked();
  expect(list.length).toBeGreaterThanOrEqual(49);
  for (const p of list) {
    expect(p.evidence.pick!.page).toMatch(/^https:\/\//);
    expect(visitNote(p)).toBeTruthy();
    expect({ id: p.id, v: verdictFor(asPlace(p)) }).toEqual({ id: p.id, v: 'verified' });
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

const starts: [string, [number, number]][] = [['Adelaide', [138.6007, -34.9285]], ['Port Adelaide', [138.5030, -34.8460]], ['Stirling', [138.7160, -35.0042]], ['Glenelg', [138.5120, -34.9800]], ['Mount Barker', [138.8590, -35.0660]]];
test.each(starts)('an hour from %s has at least one place checked on their official page', async (_n, at) => {
  const { gems } = await gemsNear(at, 60, { ids: new Set(), visited: [] });
  const pages = gems.filter((g) => catalogueEntryFor(g.place)?.evidence.pick?.page);
  expect(pages.length).toBeGreaterThanOrEqual(1);
  for (const g of pages) { expect(g.fit.totalMin).toBeLessThanOrEqual(60); expect(g.access).toBeTruthy(); }
});
