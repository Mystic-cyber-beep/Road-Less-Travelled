import * as fs from 'fs';
import * as path from 'path';
import { alongRoad, XY } from '../cardRoad';
import { pathOf, placeAt } from '../chase';
import { LonLat, haversine, projectToSegment } from '../geo';
import { lampSpots } from '../lamp';
import { clearOf, footBeside, offLines } from '../lampClear';
import { lampBeside, standClear } from '../lampsAhead';
import { FIRST_PLACE, LOOKS, posterStyle } from '../posterMap';
import { lampsAlong, lampsWhole } from '../replayLamps';
import { StoryLeg, TrackPoint, buildTimeline } from '../tripStory';
import { UNDER_PLACES, dayStyle, nightStyle } from '../../services/mapStyle';

// Kara: "the little walking line covers the street light in front of that. It's like this line is over the light."
const M = 1 / 111_320, LAT = -34.98, E = M / Math.cos((LAT * Math.PI) / 180), at = ([x, y]: XY): LonLat => [138.51 + x * E, LAT + y * M];
const walk = (xy: XY[]) => { let t = 0; const points = xy.map((p, i) => { if (i) t += Math.hypot(p[0] - xy[i - 1][0], p[1] - xy[i - 1][1]) / 1.4; const q = at(p); return { t: t * 1000 + 1e12, lat: q[1], lon: q[0], seg: 0, acc: 5 } as TrackPoint; });
  return buildTimeline([{ id: 'l', ord: 0, source: 'recorded', status: 'completed', role: 'driver', startTz: 'UTC', endTz: 'UTC', meters: 1000, movingMs: 1, mode: 'walk', points, start: points[0].t, end: points[points.length - 1].t, title: null } as unknown as StoryLeg], [], { legs: true, fine: true }); };
const steps = (corners: XY[], by = 4): XY[] => corners.slice(1).flatMap((b, i) => { const a = corners[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / by); return Array.from({ length: n }, (_, k): XY => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); });
const WALKS: Record<string, XY[]> = {
  winding: Array.from({ length: 900 }, (_, i): XY => [i * 3 + 40 * Math.sin(i / 9), 60 * Math.sin(i / 14)]),
  'a sharp corner': steps([[0, 0], [600, 0], [600, 600]]), 'a hairpin': steps([[0, 0], [700, 30], [0, 60], [700, 90]]), 'a zigzag': steps(Array.from({ length: 30 }, (_, i): XY => [i * 45, (i % 2) * 60])),
};
const off = (p: LonLat, line: LonLat[]) => line.slice(1).reduce((m, b, i) => Math.min(m, projectToSegment(p, line[i], b).dist), Infinity);

test('watched back and at the end: no lamp stands in the way itself, however it winds, and there are still lamps', () => {
  for (const [name, xy] of Object.entries(WALKS)) { const tl = walk(xy), p = pathOf(tl.items.find((i) => i.kind === 'move') as any); for (const mpp of [0.4, 0.8, 1.6, 4]) {
    for (const [l, wide] of [[lampsAlong(p, mpp), 7.5], [lampsWhole(tl, mpp), 7.5]] as const) for (const x of l) expect([name, mpp, off(x.p, p.line) / mpp > wide]).toEqual([name, mpp, true]);
    if (mpp < 1) expect([name, lampsAlong(p, mpp).length > 3]).toEqual([name, true]);
  } }
});
test('at a corner it goes to the clear side, still leaning over the way', () => {
  const p = pathOf(walk(WALKS['a zigzag']).items.find((i) => i.kind === 'move') as any);
  for (const x of lampsAlong(p, 0.8)) { const q = placeAt(p, x.m), way = (Math.atan2((q[0] - x.p[0]) / E, (q[1] - x.p[1]) / M) * 180) / Math.PI; expect(Math.abs(((way - x.over + 540) % 360) - 180)).toBeLessThan(12); }
});
test('on the map while recording: from every height it stands beside the way, or not at all', () => {
  for (const [name, xy] of Object.entries(WALKS)) { const line = xy.map(at), all = xy.flatMap((_, i) => (i > 20 && i % 24 === 0 && i < xy.length - 1 ? [lampBeside(i / 24, line[i], (Math.atan2(xy[i + 1][0] - xy[i - 1][0], xy[i + 1][1] - xy[i - 1][1]) * 180) / Math.PI, true, true)] : []));
    for (const mpp of [0.3, 1, 3.5]) for (const l of standClear(all, [line], mpp)) expect([name, mpp, off(l.p, line) >= Math.max(5, mpp * 9)]).toEqual([name, mpp, true]);
    if (name !== 'a hairpin') expect(standClear(all, [line], 0.3).length).toBeGreaterThan(all.length * 0.6);
  }
  const straight = steps([[0, 0], [900, 0]]).map(at), one = lampBeside(0, at([300, 0]), 90, true, false); expect(haversine(standClear([one], [straight], 0.1)[0].p, one.p)).toBeLessThan(0.1); expect(standClear([], [straight], 1)).toEqual([]);
});
test('on postcards, in the Feed and where a trip lights up: the same', () => {
  for (const [name, xy] of Object.entries(WALKS)) {
    const xs = xy.map((p) => p[0]), k = 1100 / (Math.max(...xs) - Math.min(...xs)), line = xy.map(([x, y]): XY => [120 + (x - Math.min(...xs)) * k, 230 + y * k * 0.5]);
    for (const s of lampSpots(line, { most: 9, off: 30 })) expect([name, offLines(s.x, s.y, [line]) > 20]).toEqual([name, true]);
    for (const s of alongRoad([line], { w: 1428, h: 463, by: 'walk' }).lamps) expect([name, offLines(s.x, s.y, [line]) > 16]).toEqual([name, true]);
    let m = 0; const run = line.map(([x, y], i) => { if (i) m += Math.hypot(x - line[i - 1][0], y - line[i - 1][1]); return { x: x / 3, y: 400 + y / 3, d: 0.6, m: m / 3 }; });
    for (let i = 10; i < run.length; i += Math.floor(run.length / 9)) for (const side of [1, -1] as const) { const f = footBeside([run], run[i], 24, side); if (f) { expect([name, offLines(f.x, f.y, [run.map((q): XY => [q.x, q.y])]) > 24 * 0.6 * 0.5]).toEqual([name, true]); } }
  }
  const flat = Array.from({ length: 40 }, (_, i) => ({ x: i * 8, y: 300, d: 1, m: i * 8 })), f = footBeside([flat], flat[20], 24, 1)!; expect(Math.abs(f.y - 300)).toBeGreaterThan(18); // a road running straight across the picture
});
test('quick on a very long way', () => {
  const long = Array.from({ length: 15_000 }, (_, i): LonLat => [138 + i * 0.0003, -35 + 0.02 * Math.sin(i / 300)]), t = Date.now(), free = clearOf([long], 700); for (let i = 0; i < 1500; i++) free(long[i * 10]); expect(free(long[7000])).toBe(false); expect(free([138, -36])).toBe(true); expect(Date.now() - t).toBeLessThan(4000);
});
test('order: every line, then the lamps, then whoever is travelling; the names of places over them', () => {
  const src = (f: string): string => fs.readFileSync(path.join(__dirname, '../../components', f), 'utf8'), before = (s: string, ids: string[]) => { const n = ids.map((i) => { const k = s.indexOf(i); expect([i, k >= 0]).toEqual([i, true]); return k; }); expect(n).toEqual([...n].sort((a, b) => a - b)); };
  expect(UNDER_PLACES).toBe(FIRST_PLACE);
  for (const s of [...LOOKS.map((l) => posterStyle(l.id)), dayStyle(), nightStyle()].map((x) => JSON.parse(x).layers as any[])) { const i = s.findIndex((l) => l.id === UNDER_PLACES), roads = s.map((l, k) => (l['source-layer'] === 'transportation_name' ? k : -1)), places = s.flatMap((l, k) => (l['source-layer'] === 'place' ? [k] : [])); expect(i).toBeGreaterThan(Math.max(...roads)); expect(Math.min(...places)).toBeGreaterThanOrEqual(i); }
  // the maps: the same spot in the order, so what is put there later stands in front
  expect(src('MapLamps.tsx')).toMatch(/under = UNDER_PLACES/); expect(src('MapLamps.tsx')).toMatch(/beforeId=\{under\}/);
  const replay = src('PosterTripMap.tsx'); before(replay, ['id="trip-played" data', 'id="trip-now" data', '<ReplayLamps id="trip-lamps"', '<Marker id="trip-me"', '{rider ? (']); expect(src('ReplayLamps.tsx')).toMatch(/-icons`\}[^\n]*beforeId=\{UNDER_PLACES\}/); expect(replay.match(/-steps`\} type="symbol" beforeId=\{FIRST_PLACE\}/)).not.toBeNull();
  const live = src('ExploreMap.tsx'); before(live, ['id="rlt-route-line"', 'id="rlt-highlight-line"', '<TrackLine', '<LiveLamps', '<MeMarker']); for (const id of ['rlt-alt-route-line', 'rlt-route-line', 'rlt-highlight-line']) expect(live).toContain(`id="${id}" beforeId={UNDER_PLACES}`); expect(live).toContain('id="rlt-range-drive" beforeId={UNDER_NAMES}'); // a chosen day lies under the names, like their roads
  expect(src('MapPeople.tsx').match(/id="rlt-track(-now)?-line" beforeId=\{UNDER_PLACES\}/g)).toHaveLength(2);
  // the pictures
  before(src('TripCardArt.tsx').slice(src('TripCardArt.tsx').indexOf('function Plan(')), ['<Path d={f} stroke={c.fresh}', 'road?.prints.map', '<Lamp ', '<Me me=']);
  before(src('UnlitScene.tsx').slice(src('UnlitScene.tsx').indexOf('function Road(')), ['d={all.road}', 'd={gold(1)}', '{dashes.map', '{steps.map', '<Lamp ', '<Figure ']);
  const kt = fs.readFileSync(path.join(__dirname, '../../../modules/rlt-film/android/src/main/java/app/roadlesstravelled/film/Painter.kt'), 'utf8'), j = kt.slice(kt.indexOf('private fun journey('), kt.indexOf('private fun steps(')); before(j, ['steps(c,', 'lamps(c,', 'rider(c,']);
});
test('the trip’s words are never over its map: they are under it, whatever is playing', () => {
  const replay = fs.readFileSync(path.join(__dirname, '../../components/PosterTripMap.tsx'), 'utf8'), page = fs.readFileSync(path.join(__dirname, '../../app/trip/play.tsx'), 'utf8');
  expect(replay).not.toMatch(/caption/); expect(page).toMatch(/told = poster && !note \? <StoryWords/); expect(page).toMatch(/bottom=\{low\}/);
});
