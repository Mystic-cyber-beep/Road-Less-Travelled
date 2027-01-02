import * as fs from 'fs';
import * as path from 'path';
import { MAP_BY } from '../core/bigFeed';
import { contrast } from '../core/posterMap';
import { PICTURE_CREDIT } from '../core/spotMap';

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
  const s = src('components/PictureCredit.tsx'), [, darkBack, lightBack] = s.match(/backgroundColor: night \? '(#\w{8})' : '(#\w{8})'/)!, [, darkInk, lightInk] = s.match(/color=\{night \? '(#\w{6})' : '(#\w{6})'\}/)!;
  for (const under of ['#000000', '#FFFFFF', '#17302F', '#D7643F', '#8FF0B4']) for (const [back, ink] of [[darkBack, darkInk], [lightBack, lightInk]]) expect(contrast(ink, over(back, under))).toBeGreaterThan(4.5);
});

/** Every file that shows a picture of the map, drawn once by the phone, and where its credit is. */
const IN_CORNER = ['DayLit', 'PlanMap', 'StopMap', 'PosterTops'], UNDER = ['FoundPictures', 'PinWall', 'discover/OnePlace', 'discover/PlaceRow', 'PinPicture'];
test('a picture of the map names everybody, once: the library is told to write nothing into it', () => {
  expect(PICTURE_CREDIT).toBe('© OpenStreetMap contributors, OpenMapTiles, OpenFreeMap');
  for (const f of IN_CORNER) expect([f, (src(`components/${f}.tsx`).match(/<PictureCredit /g) ?? []).length, /OpenStreetMap/.test(src(`components/${f}.tsx`))]).toEqual([f, 1, false]);
  for (const f of UNDER) expect([f, /PICTURE_CREDIT/.test(src(`components/${f}.tsx`).replace(/^import.*$/gm, ''))]).toEqual([f, true]);
  expect(src('app/(tabs)/profile.tsx').match(/<PictureCredit /g)).toHaveLength(1); expect(MAP_BY).toContain(PICTURE_CREDIT);
  for (const f of ['app/(tabs)/journeys.tsx', 'app/trip/index.tsx', 'app/pins/plan.tsx']) expect([f, /<MapsLine \/>/.test(src(f))]).toEqual([f, true]);
  // nobody else draws one, or asks the library past services/mapPicture.ts
  const users = [...files('components'), ...files('app')].filter((f) => /\buse(Place|Route|Frame|Named|Dusk)Map\(/.test(src(f))).map((f) => f.replace(/^components\/|\.tsx$/g, '')).sort();
  expect(users).toEqual(['DayLit', 'FoundPictures', 'JourneyDays', 'MyLitMap', 'PinPicture', 'PinWall', 'PlanMap', 'PosterTops', 'StopMap', 'discover/OnePlace', 'look/parts']);
  const all = (d: string): string[] => fs.readdirSync(path.join(root, d), { withFileTypes: true }).flatMap((e) => (e.name === '__tests__' ? [] : e.isDirectory() ? all(`${d}/${e.name}`) : /\.tsx?$/.test(e.name) ? [`${d}/${e.name}`] : []));
  expect(all('.').filter((f) => /StaticMapImageManager/.test(src(f)))).toEqual(['./services/mapPicture.ts']); expect(src('services/mapPicture.ts')).toMatch(/logo: false, attribution: false/);
});
test('the library can be told so on both phones, and still writes it when it isn’t', () => {
  const p = fs.readFileSync(path.join(root, '../patches/@maplibre+maplibre-react-native+11.5.2.patch'), 'utf8');
  expect(p).toContain('+        options.withAttribution(if (readableMap.hasKey("attribution")) readableMap.getBoolean("attribution") else true)');
  expect(p).toContain('+  mapSnapshotOptions.showsAttribution = options.attribution().value_or(true);'); expect(p).toContain('+  attribution?: boolean;');
});
