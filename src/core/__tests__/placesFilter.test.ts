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
