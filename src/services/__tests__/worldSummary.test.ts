import { pinAreas, worldFC, worldRegions } from '../worldSummary';

test('zoomed-out world: every catalogue region with real counts, verified never more than total', () => {
  const rs = worldRegions();
  expect(rs.length).toBeGreaterThanOrEqual(10);
  for (const r of rs) {
    expect(r.verified).toBeLessThanOrEqual(r.total);
    expect(r.withPhoto).toBeLessThanOrEqual(r.total);
    expect(r.bbox[0]).toBeLessThanOrEqual(r.at[0]);
    expect(r.bbox[2]).toBeGreaterThanOrEqual(r.at[0]);
  }
  expect(rs.find((r) => r.id === 'bali-ubud' || /Bali/.test(r.name))).toBeTruthy();
});

test('pins are grouped into areas (about 1°), never shown at their exact address when zoomed out', () => {
  const pin = (id: string, lonlat: [number, number]) => ({ id, place: { id, name: id, kind: 'beach', lonlat }, origin: 'place', createdAt: 0 }) as any;
  const areas = pinAreas([pin('a', [138.51, -34.91]), pin('b', [138.55, -34.95]), pin('c', [115.26, -8.51])]);
  expect(areas.map((a) => a.count).sort()).toEqual([1, 2]);
  const fc = worldFC([pin('c', [115.26, -8.51])]);
  expect(fc.features.filter((f: any) => f.properties.kind === 'pins')).toHaveLength(1);
});

test('a region on the map says its name and nothing about how many places were checked', () => {
  for (const f of worldFC([]).features) expect(f.properties!.label).not.toMatch(/\d|verified|photo/);
});
