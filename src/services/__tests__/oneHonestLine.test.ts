/**
 * How well checked a place is, said once. The photo of the week opened "Mount Lofty Summit" with both "Last checked 30 December
 * 2026 on its official page" and "Map only · not verified": the page was found by the place being the same, the check only by its id.
 */
import { asPlace, catalogue } from '../catalogue';
import { openCheck } from '../closures';
import { checkedVerdict, tierOf } from '../recommend';
import type { Place } from '../../core/places';

const SUMMIT = { id: 'curated:mount-lofty-summit', kind: 'lookout', name: 'Mount Lofty Summit', lonlat: [138.70883, -34.974], source: 'osm', info: {} } as Place;
const page = (p: Place) => openCheck(p).some((c) => /page/.test(c.text) && !/^It’s fire/.test(c.text));

test('a place whose official page somebody has read is not called "map only", however it was opened', () => {
  expect(page(SUMMIT)).toBe(true); expect(checkedVerdict(SUMMIT)).toBe('verified');
  expect(tierOf(SUMMIT)?.label).toBe('Verified');
  expect(tierOf(SUMMIT, true)).toBeNull(); // beside the line that says when its page was read, that line is enough
  const both = catalogue().places.map((e) => ({ ...asPlace(e), id: 'other:way-in', aliases: [] }) as Place).filter((p) => p.name && page(p) && tierOf(p, true)).map((p) => `${p.name}: ${tierOf(p, true)!.label}`);
  expect(both).toEqual([]);
});

test('one that really is only on the map still says so, and so does one that was reported', () => {
  const only = { id: 'osm:n1', kind: 'lookout', name: 'Nobody’s Lookout', lonlat: [100.5, -20.5], source: 'osm', info: {} } as Place;
  expect(tierOf(only, true)?.label).toBe('Map only · not verified'); expect(tierOf({ ...only, info: { access: 'private' } } as Place, true)?.label).toBe('Reported or not a public place');
});
