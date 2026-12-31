import { allBackedUp, backupLine, backupWords } from '../backupWords';

const b = (x: object) => ({ journeys: 1, roads: 1, discoveries: 1, photos: 9, waiting: 0, stuck: 0, onlyHere: 0, ...x });
test('it is only ever all backed up when it is', () => {
  for (const waiting of [0, 2]) for (const stuck of [0, 1, 3]) for (const onlyHere of [0, 4]) {
    const s = b({ waiting, stuck, onlyHere }), w = backupWords(s), all = !waiting && !stuck && !onlyHere, said = [w.line, ...w.notes, backupLine('a@b.c', s)].join(' ');
    expect(allBackedUp(s)).toBe(all); expect(/all of this is backed up|everything/i.test(said)).toBe(all); expect(w.worry).toBe(!all);
    if (stuck) expect(said).toMatch(new RegExp(`${stuck} photos? (isn|aren)’t backed up`));
    if (stuck || onlyHere) expect(said).toMatch(/safe on this phone|only on this phone/), expect(said).toContain('Export all my data');
  }
});
test('no page says it another way', () => {
  const { readFileSync, readdirSync } = require('fs') as typeof import('fs');
  const says = (readdirSync('src', { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !f.includes('__tests__') && /all backed up|everything (is|’s) (backed|safe)|everything comes back|Backed up as/i.test(readFileSync(`src/${f}`, 'utf8').replace(/\/\*[^]*?\*\/|\/\/.*/g, '')));
  expect(says).toEqual([]);
});
