import { placeNotes } from '../../core/places';
import { asPlace, catalogue, catalogueEntryFor, visitNote } from '../catalogue';
import { gemsNear } from '../gemFinder';
import { verdictFor } from '../recommend';

const checked = () => catalogue().places.filter((p) => p.evidence.pick?.page);

test('places read on their official page carry their visiting details', () => {
  const list = checked();
  expect(list.length).toBeGreaterThanOrEqual(9);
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
