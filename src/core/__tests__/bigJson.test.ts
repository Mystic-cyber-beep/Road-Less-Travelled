import { readAnswer, readList, writeList } from '../bigJson';

/** Road answers cut into pieces read exactly as they do in one go, whatever is in them. */
let rests = 0;
const rest = async () => { rests++; };
beforeEach(() => { rests = 0; });
const name = 'Odd "}, {"type": "way" \\ ] street é'; // a name that looks like the gap between two roads
const way = (i: number) => ({ type: 'way', id: i, nodes: [i, i + 1], tags: { highway: 'residential', name: i % 7 ? `S ${i}` : name }, geometry: [{ lat: -34.8, lon: 138.7 }, { lat: -34.8, lon: 138.71 }] });
// one longer than several pieces, full of places that look like a gap
const long = { type: 'relation', id: 5, members: Array.from({ length: 6000 }, (_, i) => ({ type: 'way', ref: i, role: 'from' })), tags: { type: 'restriction' } };
const answer = (els: any[], more = {}) => ({ version: 0.6, osm3s: { copyright: 'x' }, elements: els, ...more });

test('a large answer, with spaces or without, with a remark after it and a very long thing in it', async () => {
  const a = answer([...Array.from({ length: 2000 }, (_, i) => way(i)), long, ...Array.from({ length: 2000 }, (_, i) => way(i + 9000))], { remark: 'runtime error: made up' });
  for (const text of [JSON.stringify(a), JSON.stringify(a, null, 2)]) { rests = 0; expect(await readAnswer(text, rest)).toEqual(a); expect(rests).toBeGreaterThan(8); }
  // the long one last
  const b = answer([way(1), way(2), long]);
  expect(await readAnswer(JSON.stringify(b), rest)).toEqual(b);
});
test('small, empty and other answers', async () => {
  for (const a of [answer([]), answer([way(1)]), { places: 'x'.repeat(200_000) }, []]) expect(await readAnswer(JSON.stringify(a), rest)).toEqual(a);
});
test('one that was cut off on the way is an error, never half the roads', async () => {
  const text = JSON.stringify(answer(Array.from({ length: 3000 }, (_, i) => way(i))));
  for (const n of [text.length - 1, text.length - 2, text.length - 40, 300_000]) await expect(readAnswer(text.slice(0, n), rest)).rejects.toThrow(SyntaxError);
  await expect(readAnswer('<html>busy</html>', rest)).rejects.toThrow(SyntaxError);
});
test('a saved square: written and read in pieces, the same text as before', async () => {
  const list = Array.from({ length: 5000 }, (_, i) => ({ id: i, n: [i, i + 1], c: [[138.7, -34.8], [138.71, -34.8]], h: 'residential', nm: i % 5 ? 'A' : name }));
  const text = await writeList(list, rest);
  expect(text).toBe(JSON.stringify(list));
  expect(await readList(text, rest)).toEqual(list);
  expect(rests).toBeGreaterThan(55);
  for (const l of [[], [1], list.slice(0, 3)]) expect(await readList(await writeList(l, rest), rest)).toEqual(l);
});
