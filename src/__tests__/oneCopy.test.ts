/** A library that keeps one copy for `import` and another for require() must only ever be loaded one way: two copies of the map library stop the app on Android. */
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(__dirname, '../..');
const files = ['src', 'modules'].flatMap((d) => fs.readdirSync(path.join(root, d), { recursive: true }).map((f) => `${d}/${String(f).replace(/\\/g, '/')}`))
  .filter((f) => /\.tsx?$/.test(f) && !f.includes('__tests__') && !f.includes('node_modules'));
const twoCopies = (name: string) => {
  const base = name.split('/').slice(0, name.startsWith('@') ? 2 : 1).join('/');
  try { const e = JSON.stringify(JSON.parse(fs.readFileSync(path.join(root, 'node_modules', base, 'package.json'), 'utf8')).exports?.['.'] ?? null); return e.includes('"import"') && e.includes('"require"'); } catch { return false; }
};

test('nothing with two copies is loaded with require()', () => {
  expect(twoCopies('@maplibre/maplibre-react-native')).toBe(true); // the check itself still sees it
  const found = files.flatMap((f) => [...fs.readFileSync(path.join(root, f), 'utf8').matchAll(/require\('([^'.][^']*)'\)/g)].map((m) => m[1]).filter(twoCopies).map((m) => `${f}: ${m}`));
  expect(found).toEqual([]);
});
