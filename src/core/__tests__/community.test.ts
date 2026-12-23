import { SAMPLE_POSTS, feed, regionOf } from '../community';
import curated from '../../data/curatedPlaces.json';
import { curatedEntryFor } from '../curated';

test('every demo post is labelled as a sample and is a public place, never a member’s post', () => {
  for (const p of SAMPLE_POSTS) {
    expect(p.sample).toBe(true);
    expect(p.credit).toMatch(/sample/i);
    expect(p.id.startsWith('sample:')).toBe(true);
    // only a public place, a caption and a credit: no trips, routes, people or times
    expect(Object.keys(p).sort()).toEqual(['caption', 'credit', 'id', 'photoId', 'place', 'region', 'sample']);
    expect(Object.keys(p.place).sort()).toEqual(['id', 'info', 'kind', 'lonlat', 'name', 'source']);
  }
});

test('each sample post matches exactly one curated place, so its photo is the right place', () => {
  for (const p of SAMPLE_POSTS) {
    const e = curatedEntryFor(p.place as any, (curated as any).places);
    expect(e?.id).toBe(p.photoId);
  }
});

test('regions and nearest-first sorting are worked out on the phone', () => {
  expect(regionOf([138.7085, -34.978])).toBe('hills');
  expect(regionOf([138.465, -35.262])).toBe('fleurieu');
  expect(regionOf([138.505, -35.076])).toBe('coast');
  expect(regionOf([139.015, -34.57])).toBe('barossa'); // Kaiser Stuhl
  expect(regionOf([151.2, -33.86])).toBe('elsewhere');
  const near = feed(SAMPLE_POSTS, { region: 'all', kind: 'all', nearFirst: true }, [138.475, -35.225]);
  expect(near[0].place.name).toBe('Maslin Beach');
  const falls = feed(SAMPLE_POSTS, { region: 'hills', kind: 'waterfall', nearFirst: true }, null);
  expect(falls.length).toBeGreaterThan(0);
  expect(falls.every((p) => p.place.kind === 'waterfall' && p.region === 'hills' && p.distance == null)).toBe(true);
});

test('curated photos are matched by kind, distance and name, never by name alone', () => {
  const list = (curated as any).places;
  // the right name in the wrong park
  expect(curatedEntryFor({ kind: 'waterfall', name: 'First Falls', lonlat: [138.6735, -34.9665] }, list)?.id).toBe('waterfall-gully-first-falls');
  expect(curatedEntryFor({ kind: 'waterfall', name: 'First Falls', lonlat: [138.7215, -34.899] }, list)?.id).toBe('morialta-first-falls');
  expect(curatedEntryFor({ kind: 'waterfall', name: 'First Falls', lonlat: [140.5, -37.0] }, list)).toBeNull();
  // the right place, the wrong kind (a café called Mount Lofty Summit wouldn't get the summit's photo)
  expect(curatedEntryFor({ kind: 'beach', name: 'Mount Lofty Summit', lonlat: [138.7085, -34.978] }, list)).toBeNull();
});

test('every sample post has a reviewed photo', () => {
  const list = (curated as any).places;
  for (const p of SAMPLE_POSTS) expect(list.find((e: any) => e.id === p.photoId)?.reviewed).toBe(true);
});
