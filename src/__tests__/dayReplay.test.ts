import fs from 'fs';
import path from 'path';
import { calmNames, contrast, lookOf, roadColor } from '../core/posterMap';
import { posterOf } from '../services/posterMap';
import { ROAD_COLORS } from '../theme';
import { cpu } from '../services/__tests__/ownTime';

/** A trip watched again: by day on the daytime map in the evening on the lit one; the lamps are yellow on both. */
const src = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), map = src('components/PosterTripMap.tsx'), page = src('app/trip/play.tsx');

test('by day the daytime map, by night the lit one, whether or not the app is dark; After dark stays as it was picked', () => {
  for (const dark of [false, true]) {
    expect(posterOf(null, 'gulf', dark, 'sun', false)!.look).toBe(lookOf('gulf'));
    expect(posterOf(null, 'gulf', dark, 'sun', true)).toMatchObject({ lit: true, look: { night: true } });
    for (const down of [false, true]) expect(posterOf('dark', 'gulf', dark, 'sun', down)).toMatchObject({ lit: true, look: { night: true } });
  }
});
test('the light goes by the trip’s own sun, and the other map is made ready before it is needed', () => {
  expect(page).toMatch(/sunTurns\(tl\)/); expect(page).toMatch(/useTripPoster\(darkAt\(turns, s\.pos\)\)/); expect(page).not.toMatch(/usePoster\('sun'\)|useSunDown/);
  const t = cpu(); calmNames(posterOf(null, 'gulf', false, 'sun', true)!.mapStyle, null); expect(cpu() - t).toBeLessThan(50);
});
test('yellow lamps by day too, no blue anywhere; dashes on a strip, both layers always there and saying the same settings, so turning leaves nothing behind', () => {
  expect(map).toMatch(/<ReplayLamps id="trip-lamps"[^>]*night=\{look\.night\}/); expect(map + src('components/MapLamps.tsx') + src('components/ReplayLamps.tsx') + src('core/lamp.ts') + src('data/lampArt.ts')).not.toMatch(/\bblue\b|lamp-blue/);
  expect(map).toMatch(/-day-strip`\} type="line" beforeId=\{FIRST_PLACE\} filter=\{daily\}/); expect(map).toMatch(/-day`\} type="line"[^\n]*'line-dasharray': \[1\.9, 2\]/);
  expect(map).not.toMatch(/\?\s*<Layer|&&\s*<Layer/);
});
test('the trail can be told from its strip in any colour', () => {
  const l = lookOf('gulf');
  for (const c of ROAD_COLORS) { const own = roadColor(l, c), edge = own === l.travel.driving ? l.travelEdge : l.edge; expect([c, contrast(own, edge) > 1.9]).toEqual([c, true]); }
});
test('the map turns under a veil, and whoever is travelling stays in front of it', () => {
  const body = map.slice(map.indexOf('return (\n    <View')); expect(body.indexOf('{veil}', body.indexOf('</Map>'))).toBeGreaterThan(0); expect(body.indexOf('{veil}', body.indexOf('</Map>'))).toBeLessThan(body.indexOf('{rider ? ('));
});
test('the lamps of a trip watched again: their light beneath the trail, the lamps over it, the same settings by day and by night, and with less movement nothing grows', () => {
  const r = src('components/ReplayLamps.tsx');
  expect(r).toMatch(/-light`\}[^\n]*beforeId=\{FIRST_NAME\}/); expect(r).toMatch(/-icons`\}[^\n]*beforeId=\{UNDER_PLACES\}/);
  expect(r.match(/<Layer /g)).toHaveLength(2); expect(r).not.toMatch(/night[^\n]*<Layer|\{night &&/); expect(r).toMatch(/const fresh = !still && justOne/); expect(map).toMatch(/<ReplayLamps[^>]*still=\{p\.still \|\| pace\.slow\(\)\}/);
  // the map while recording keeps its own lamps, as they are
  expect(src('components/MapLamps.tsx')).toMatch(/<MapLamps /); expect(map).not.toMatch(/MapLamps/);
});
