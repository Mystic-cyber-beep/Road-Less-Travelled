import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import { newMetres } from '../newRoad';

test('never more new road than was driven', () => {
  expect(newMetres({ new_m: 7600, distance_m: 7300 })).toBe(7300);
  expect(newMetres({ new_m: 1200, distance_m: 7300 })).toBe(1200);
});
test('nothing works the figure out for itself, so every page says the same', () => {
  const all = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? (f === '__tests__' ? [] : all(p)) : /\.tsx?$/.test(f) ? [p] : []; });
  const own = all(join(__dirname, '../..')).filter((p) => !p.endsWith('newRoad.ts') && /Math\.min\(\w+\.new_m/.test(readFileSync(p, 'utf8')));
  expect(own).toEqual([]);
  // nor all of it from the map by itself, nor with a rounding of its own
  const SAYS = /SUM\(len\), 0\) AS m FROM explored WHERE user_id = \?'|fmtKm\([^()]*(?:newM\b|newKm|uniqueKm|totalNew|new_m|newMetres)/;
  expect(all(join(__dirname, '../..')).filter((p) => !/(newRoad|stats)\.ts$/.test(p) && SAYS.test(readFileSync(p, 'utf8'))).map((p) => p.split('/').pop())).toEqual([]);
  expect(readFileSync(join(__dirname, '../../services/processing.ts'), 'utf8')).toMatch(/toast\(newM > 0 \? `\$\{newRoadWords\(newMetres\(/);
});
