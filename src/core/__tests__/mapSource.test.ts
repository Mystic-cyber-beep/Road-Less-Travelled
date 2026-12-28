import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
/** The library's own GeoJSONSource writes all its data out again on every redraw: only MapSource may use it. */
const files = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? (f === '__tests__' ? [] : files(p)) : /\.tsx?$/.test(f) ? [p] : []; });
test('map data goes through MapSource', () => {
  expect(files(join(__dirname, '../..')).filter((f) => !f.endsWith('MapSource.tsx') && /<GeoJSONSource/.test(readFileSync(f, 'utf8')))).toEqual([]);
});
