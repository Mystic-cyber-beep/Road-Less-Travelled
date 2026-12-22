import { isSuggestable, parsePlaces } from '../places';

test('private conservation covenants are never suggested', () => {
  const json = { elements: [
    { type: 'way', id: 1, center: { lon: 138.7, lat: -34.9 }, tags: { leisure: 'nature_reserve', name: 'Unnamed (No.HA1306) Heritage Agreement' } },
    { type: 'way', id: 2, center: { lon: 138.7, lat: -34.9 }, tags: { leisure: 'nature_reserve', name: 'Giles Conservation Park' } },
    { type: 'way', id: 3, center: { lon: 138.7, lat: -34.9 }, tags: { leisure: 'nature_reserve', name: 'Somebody’s bush', ownership: 'private' } },
  ] };
  expect(parsePlaces(json).map((p) => p.name)).toEqual(['Giles Conservation Park']);
  expect(isSuggestable({ name: 'Unnamed (No.HA62) Heritage Agreement' } as any)).toBe(false);
  expect(isSuggestable({ name: 'Morialta Conservation Park' } as any)).toBe(true);
});

test('botanic gardens and named heritage sites join the catalogue; private gardens and mine shafts do not', () => {
  const { parsePlaces } = require('../places');
  const el = (id: number, tags: Record<string, string>) => ({ type: 'node', id, lat: -34.9, lon: 138.6 + id / 100, tags });
  const got = parsePlaces({ elements: [
    el(1, { leisure: 'garden', 'garden:type': 'botanical', name: 'Mount Lofty Botanic Garden' }),
    el(2, { leisure: 'garden', name: 'Smiths’ backyard', 'garden:type': 'residential' }),
    el(3, { historic: 'ruins', name: 'Old Stone Hut' }),
    el(4, { historic: 'mine', name: 'Old Shaft', 'mine:type': 'shaft' }),
    el(5, { historic: 'ruins' }),
    el(6, { leisure: 'garden', name: 'Wittunga Botanic Garden', access: 'private' }),
  ] });
  expect(got.map((p: any) => [p.name, p.kind])).toEqual([['Mount Lofty Botanic Garden', 'garden'], ['Old Stone Hut', 'heritage']]);
});
