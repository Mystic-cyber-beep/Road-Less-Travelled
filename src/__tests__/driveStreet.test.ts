import * as fs from 'fs';
import * as path from 'path';
import { haversine, LonLat } from '../core/geo';
import { ONE } from '../core/litMap';
import { straight } from '../core/bySteps';
import { standAlongSteps } from '../core/standingLamps';

const src = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), map = src('components/DriveMap.tsx');
const made = (from: number): LonLat[] => Array.from({ length: 400 }, (_, i) => [20 + (from + i) * 0.0005, 40 + Math.sin((from + i) / 30) * 0.01]);

test('a drive passed on is the golden street of the other maps, its dashes in the colour of whoever looks, and never a plain white line', () => {
  for (const f of ['components/DriveMap.tsx', 'components/PosterTripMap.tsx', 'app/cool-drives.tsx']) expect(src(f)).toMatch(/\bONE\./);
  expect(map).not.toMatch(/GUIDE\.line/); expect(map).toMatch(/useMapStyle\(night \|\| 'sun'\)/); expect(map).toMatch(/useApp\(\(s\) => s\.me\.color\)/);
  expect(map.replace('walk ? <Layer key="prints"', '')).not.toMatch(/\?\s*<Layer|&&\s*<Layer/); expect(ONE.dashes).toEqual([1.9, 2]);
});
test('golden by day as well: the same street, and the day only adds a kerb and dashes from further off', () => {
  const ids = (k: string) => [...map.matchAll(/<Layer id="([^"]+)"[^\n]*?layout=\{(\w+)\}/g)].filter((m) => m[2] === k).map((m) => m[1]);
  expect(ids('gold')).toEqual(['drive-street', 'drive-middle']); expect(ids('paint')).toEqual(['drive-paint-edge', 'drive-paint']); expect(ids('day')).toEqual(['drive-day-kerb']); expect(ids('farPaint')).toEqual(['drive-day-far']); expect(ids('night')).toEqual(['drive-glow']);
  expect(map).toMatch(/gold = shown\(!plan\), night = shown\(lit && !plan\), day = shown\(!lit && !plan\)/);
  // a walk has footprints instead of a car's dashes, near and far
  expect(map).toMatch(/paint = shown\(!plan && !walk\), farPaint = shown\(!lit && !plan && !walk\)/); expect(map).toMatch(/walk \? <Layer key="prints"/);
  const order = ['drive-day-kerb', 'drive-street', 'drive-day-far', 'drive-paint'].map((id) => map.indexOf(`"${id}"`)); expect(order).toEqual([...order].sort((a, b) => a - b)); expect(Math.min(...order)).toBeGreaterThan(0);
  const street = ONE.street() as unknown as number[], kerb = ONE.street(1, ONE.kerb) as unknown as number[], far = ONE.far.width as unknown as number[];
  for (let i = 4; i < street.length; i += 2) expect(kerb[i]).toBeCloseTo(street[i] + ONE.kerb); // wider than the street at every height
  for (const i of [4, 6, 8, 10]) expect(far[i]).toBeLessThan(street[i] * 0.4); // the street stays gold first
  expect(src('app/cool-drives.tsx')).toMatch(/GOLD\.road, WIDE/);
});
test('the colour of whoever made it is not in what is sent', () => {
  for (const f of ['core/sharedDrive.ts', 'services/sharedDrives.ts']) expect(src(f)).not.toMatch(/me\.color/);
});
test('its lamps stand beside the pieces, none in what was left out, and close in they stand where they can be seen', () => {
  const parts = [made(0), made(1000)], all = straight(standAlongSteps(parts, 11, null));
  expect(all.length).toBeGreaterThan(3); expect(all.length).toBeLessThanOrEqual(18);
  for (const l of all) expect(Math.min(...parts.flat().map((p) => haversine(p, l.p)))).toBeLessThan(1200);
  const sight = [20.05, 39.98, 20.07, 40.02], near = straight(standAlongSteps(parts, 14.5, sight));
  expect(near.length).toBeGreaterThan(3);
  for (const l of near) { expect(l.p[0]).toBeGreaterThan(20.04); expect(l.p[0]).toBeLessThan(20.08); expect(Math.min(...parts.flat().map((p) => haversine(p, l.p)))).toBeLessThan(150); }
});
