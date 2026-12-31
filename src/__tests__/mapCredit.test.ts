import * as fs from 'fs';
import * as path from 'path';
import { contrast } from '../core/posterMap';

const root = path.join(__dirname, '..'), files = (d: string): string[] => fs.readdirSync(path.join(root, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${d}/${e.name}`) : e.name.endsWith('.tsx') ? [`${d}/${e.name}`] : []));
const src = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');
/** One colour laid over another. */
const over = (top: string, under: string) => { const a = parseInt(top.slice(7) || 'FF', 16) / 255; return `#${[1, 3, 5].map((i) => Math.round(parseInt(top.slice(i, i + 2), 16) * a + parseInt(under.slice(i, i + 2), 16) * (1 - a)).toString(16).padStart(2, '0')).join('')}`; };

test('every map says whose it is, in the app’s own words: the library’s are dark on a dark map', () => {
  const maps = [...files('components'), ...files('app')].filter((f) => /<Map\s/.test(src(f)));
  expect(maps.length).toBeGreaterThan(8);
  for (const f of maps) { expect([f, (src(f).match(/ attribution=\{false\}/g) ?? []).length]).toEqual([f, (src(f).match(/<Map\s/g) ?? []).length]); expect([f, /MapCredit|OpenStreetMap/.test(src(f))]).toEqual([f, true]); }
});
test('it can be read on any map, light or dark, whatever is under it', () => {
  const s = src('components/Sky.tsx'), [, darkBack, lightBack] = s.match(/backgroundColor: ink\.night \? '(#\w{8})' : '(#\w{8})'/)!, [, darkInk, lightInk] = s.match(/color=\{ink\.night \? '(#\w{6})' : '(#\w{6})'\}/)!;
  for (const under of ['#000000', '#FFFFFF', '#17302F', '#D7643F', '#8FF0B4']) for (const [back, ink] of [[darkBack, darkInk], [lightBack, lightInk]]) expect(contrast(ink, over(back, under))).toBeGreaterThan(4.5);
});
