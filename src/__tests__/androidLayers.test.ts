import fs from 'fs';
import path from 'path';

import { POOLS, POOLS_DAY, TOWNS, TOWNS_DAY } from '../core/farLights';
import { DASHES, DASHES_EDGE, PRINTS, RANGE, SOLID, WALK_GOLD_DAY, WALK_PRINTS, poolPaint, trackPaint, walkPaint, wayMiddle, wayWidth } from '../core/litMap';

/**
 * Android's map stops the whole app when a layer's setting has the wrong kind of value (a number where it wants a list: "Double cannot be
 * cast to ReadableArray"), and neither the web pictures nor the types notice. So each setting is held against what Android's own code asks for.
 */
const ROOT = path.resolve(__dirname, '../..');
const factory = fs.readFileSync(path.join(ROOT, 'node_modules/@maplibre/maplibre-react-native/android/src/main/java/org/maplibre/reactnative/components/layer/style/MLRNStyleFactory.kt'), 'utf8');
/** 'icon-padding' → 'FloatArray' */
const WANTS = new Map<string, string>();
for (const f of factory.split(/\n\s*fun set/).slice(1)) {
  const name = f.match(/^(\w+)\(/)?.[1];
  const kind = f.match(/styleValue\.get(FloatArray|StringArray|Float|Int|Boolean|String)\(/)?.[1];
  if (name && kind) WANTS.set(name.replace(/^./, (c) => c.toLowerCase()).replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), kind);
}
const LISTS = [...WANTS].filter(([, k]) => k.endsWith('Array')).map(([n]) => n);

const wrong = (values: Record<string, any>) => Object.entries(values).filter(([name, v]) => {
  const want = WANTS.get(name);
  if (!want || (Array.isArray(v) && typeof v[0] === 'string' && want !== 'StringArray')) return false; // an expression, or a colour or picture
  if (want === 'FloatArray') return !(Array.isArray(v) && v.every((x) => typeof x === 'number'));
  if (want === 'StringArray') return !(Array.isArray(v) && v.every((x) => typeof x === 'string'));
  if (want === 'Float' || want === 'Int') return typeof v !== 'number' && !name.endsWith('color');
  return want === 'Boolean' ? typeof v !== 'boolean' : typeof v !== 'string';
}).map(([name, v]) => `${name}: ${JSON.stringify(v)}`);

test("reads what Android's map wants, and catches the setting that once stopped the app", () => {
  expect(WANTS.size).toBeGreaterThan(80);
  expect(WANTS.get('icon-padding')).toBe('FloatArray');
  expect(WANTS.get('line-width')).toBe('Float');
  expect(wrong({ 'icon-padding': 0 })).toEqual(['icon-padding: 0']);
  expect(wrong({ 'icon-padding': [0], 'line-width': 2, 'icon-ignore-placement': true })).toEqual([]);
});

test('the lit map gives Android the kind of value it wants, everywhere', () => {
  const track = [true, false].flatMap((walk) => Object.values(trackPaint('#ff0000', walk)) as any[]);
  for (const s of [PRINTS.layout, PRINTS.paint, ...track, ...Object.values(RANGE) as any[], poolPaint(11), poolPaint(14), POOLS, TOWNS, POOLS_DAY, TOWNS_DAY, ...Object.values(WALK_GOLD_DAY) as any[], ...Object.values(walkPaint(true)) as any[], ...Object.values(walkPaint(false)) as any[], WALK_PRINTS, wayMiddle(wayWidth())]) expect(wrong(s)).toEqual([]);
  for (const d of [DASHES, DASHES_EDGE, SOLID]) expect(wrong({ 'line-dasharray': d })).toEqual([]);
});

test('no layer anywhere writes a number or a word where Android wants a list', () => {
  const files: string[] = [];
  const walk = (d: string) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
    if (e.isDirectory()) { if (e.name !== '__tests__') walk(path.join(d, e.name)); } else if (/\.tsx?$/.test(e.name)) files.push(path.join(d, e.name));
  });
  walk(path.join(ROOT, 'src'));
  const found: string[] = [];
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    for (const m of text.matchAll(new RegExp(`['"](${LISTS.join('|')})['"]\\s*:\\s*(-?[\\d.]+|['"])`, 'g'))) found.push(`${path.relative(ROOT, f)}: ${m[0]}`);
  }
  expect(found).toEqual([]);
});
