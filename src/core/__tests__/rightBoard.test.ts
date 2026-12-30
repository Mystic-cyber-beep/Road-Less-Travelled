import { rightBoard } from '../rightBoard';

const board = (id: string, name: string, pins: [number, number][] = [], more: object = {}) => ({ board: { id, name, createdAt: 0, updatedAt: 0, ...more } as any, pins: pins.map((lonlat, i) => ({ id: `${id}${i}`, place: { lonlat } })) as any });
const rapid = { name: 'Rapid Bay', kind: 'beach', lonlat: [138.187, -35.524] as [number, number], areas: ['Fleurieu Peninsula', 'South Australia', 'Australia'] };
const gitgit = { name: 'Gitgit Waterfall', kind: 'waterfall', lonlat: [115.135, -8.194] as [number, number], areas: ['Ubud & the north', 'Bali', 'Indonesia'] };

test('named for where it is, even an empty board, before the one used last', () => {
  expect(rightBoard([board('a', 'Places to go'), board('f', 'Fleurieu Peninsula'), board('b', 'Bali 2027')], rapid, 'a')).toBe('f');
  expect(rightBoard([board('a', 'Places to go'), board('b', 'Bali 2027')], gitgit, 'a')).toBe('b');
});
test('a trip somewhere else is never the answer, even when it was used last', () => {
  expect(rightBoard([board('b', 'Bali 2027'), board('a', 'Places to go')], rapid, 'b')).toBe('a');
  expect(rightBoard([board('b', 'Honeymoon', [[115.1, -8.2]])], rapid, 'b')).toBeNull();
  expect(rightBoard([board('b', 'Bali 2027')], rapid, 'b')).toBeNull();
});
test('a board for one kind of place takes only that kind', () => {
  const all = [board('w', 'Waterfalls'), board('s', 'Best beaches'), board('a', 'Places to go')];
  expect(rightBoard(all, gitgit, 'a')).toBe('w');
  expect(rightBoard(all, rapid, 'w')).toBe('s');
});
test('otherwise with the places close to it, or carry on with the last one used', () => {
  expect(rightBoard([board('a', 'Someday'), board('d', 'Down south', [[138.22, -35.51]])], rapid, 'a')).toBe('d');
  expect(rightBoard([board('a', 'Someday'), board('c', 'With the girls')], rapid, 'c')).toBe('c');
});
