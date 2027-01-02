import fs from 'fs';
import path from 'path';
import { LOOKS, calmNames, contrast, lookOf } from '../core/posterMap';
import { GOLD } from '../core/litMap';
import { posterOf, tripPosterOf } from '../services/posterMap';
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
test('whichever map is picked, the everyday one too, a trip is watched on one of our own, just as for somebody who never picked', () => {
  for (const colours of ['gulf', 'earth', 'forest']) for (const dark of [false, true]) for (const down of [false, true]) for (const light of ['auto', 'day', 'night'] as const) {
    const at = (picked: any) => tripPosterOf(picked, colours, dark, down, light), own = at(null);
    expect(at('plain')).toBe(own); expect(at('auto')).toBe(own); expect(own).toBe(posterOf(null, colours, dark, 'sun', down, light)); expect(!!own.lit).toBe(light === 'auto' ? down : light === 'night');
    for (const l of LOOKS) expect(at(l.id)).toBe(posterOf(l.id, colours, dark, 'sun', down, light));
  }
  expect(page).not.toMatch(/<TripMap\b|useMapNight|poster \?/); expect(page).toMatch(/<MapLightChips trip \/>/); // the older player has no way in, and its Day and Night are the ones for this map
  expect(src('components/PosterPicker.tsx')).toMatch(/if \(!trip && \(!SHOW\.posterMaps \|\| plain\)\) return <DayNight/);
});
test('the road still to come is one quiet line, beneath the gold, never red and never as strong', () => {
  expect(map).toMatch(/<MapSource id="trip-all" data=\{all\}>/); expect(map).toMatch(/GOLD_AHEAD\][^\n]*'line-opacity': 0\.5,/); expect(map.indexOf('id="trip-all"')).toBeLessThan(map.indexOf('id="trip-played"'));
});
test('the light goes by the trip’s own sun, and the other map is made ready before it is needed', () => {
  expect(page).toMatch(/sunTurns\(tl\)/); expect(page).toMatch(/useTripPoster\(darkAt\(turns, s\.pos\)\)/); expect(page).not.toMatch(/usePoster\('sun'\)|useSunDown/);
  const t = cpu(); calmNames(posterOf(null, 'gulf', false, 'sun', true)!.mapStyle, null); expect(cpu() - t).toBeLessThan(50);
});
test('yellow lamps by day too, no blue anywhere; the street golden by day as well, held by a kerb, with their own colour dashed down it; both lights’ layers always there and saying the same settings, so turning leaves nothing behind', () => {
  expect(map).toMatch(/<ReplayLamps id="trip-lamps"[^>]*night=\{look\.night\}/); expect(map + src('components/MapLamps.tsx') + src('components/ReplayLamps.tsx') + src('core/lamp.ts') + src('data/lampArt.ts')).not.toMatch(/\bblue\b|lamp-blue/);
  expect(map).toMatch(/inkOf = \(i: Item\) => \(onRoads\(i\) \? GOLD\.road :/); expect(map).toMatch(/-day-kerb`\} type="line" beforeId=\{FIRST_PLACE\} filter=\{daily\}/); expect(map).toMatch(/-day-far`\}[^\n]*'line-color': mine[^\n]*ONE\.far\.dashes/); expect(map).toMatch(/golden = \['>=', \['get', 'gold'\], 1\]/);
  expect(map).not.toMatch(/\?\s*<Layer|&&\s*<Layer/);
});
test('the golden street is told from the pale ground by its kerb', () => {
  for (const l of LOOKS) if (!l.night) expect([l.id, contrast(GOLD.edge, l.land) > 3, contrast(GOLD.edge, GOLD.road) > 3]).toEqual([l.id, true, true]);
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
