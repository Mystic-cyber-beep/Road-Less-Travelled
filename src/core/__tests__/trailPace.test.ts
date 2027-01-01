import fs from 'fs';
import path from 'path';
import { paceNow, trailAt } from '../calm';
import { MoveItem, behind, pathOf, stepMs, tickOf } from '../chase';
import { AT_LAST, heldTip, trailPace } from '../trailPace';
import { SPEEDS, Speed, StoryLeg, TrackPoint, advance, buildTimeline, seek } from '../tripStory';

/** Kara: never lose the trail behind the car. However slow the phone is at drawing it. */
const T0 = Date.UTC(2026, 5, 1);
const drive = (minutes: number, every: number) => {
  let x = 138.7, y = -34.98, h = 20; const points = Array.from({ length: Math.round((minutes * 60) / every) }, (_, i) => { h += 26 * Math.sin(i / 5) + 9 * Math.sin(i / 1.7); x += (Math.sin((h * Math.PI) / 180) * 15 * every) / 91_000; y += (Math.cos((h * Math.PI) / 180) * 15 * every) / 111_000; return { t: T0 + i * every * 1000, lat: y, lon: x, seg: 0, acc: 5 } as TrackPoint; });
  return buildTimeline([{ id: 'l', ord: 0, source: 'recorded', status: 'completed', role: 'driver', startTz: 'Australia/Adelaide', endTz: 'Australia/Adelaide', meters: 1000, movingMs: 1, mode: 'car', points, start: points[0].t, end: points[points.length - 1].t, title: null, journeyId: 'j' } as unknown as StoryLeg], [], { legs: true, fine: true, open: true });
};
const size = (l: unknown[]) => JSON.stringify({ type: 'Feature', properties: { icon: 'rlt-m-prints', color: '#D93025', gold: 2, made: 0, foot: 0 }, geometry: { type: 'LineString', coordinates: l } }).length;

/**
 * A map as MapLibre Android 13 works (geojson_source.cpp setAsync, geojson_tile.cpp updateData): a line is read on the side, the newest waiting one next;
 * the frame after that asks for its tiles; an answer is thrown away if a newer line has come in before it; and what is kept is laid out and is there a frame later.
 */
function phone(frameMs: number, workMs: number) {
  let reading: { v: number; until: number } | null = null, waiting: number | null = null, data = -1, tile: { v: number; until: number } | null = null, laid: { v: number; until: number } | null = null, asked = -1, next = 0;
  const m = { shown: -1, give: (v: number, now: number) => { if (reading) waiting = v; else reading = { v, until: now + workMs }; },
    at: (now: number): null | boolean => { // a frame that was finished: with everything drawn?
      if (reading && now >= reading.until) { data = reading.v; reading = waiting != null ? { v: waiting, until: now + workMs } : null; waiting = null; }
      if (now < next) return null;
      next = now + frameMs;
      if (laid && now >= laid.until) { m.shown = laid.v; laid = null; }
      if (tile && tile.v !== data) tile = null;
      if (tile && now >= tile.until) { laid = { v: tile.v, until: now + workMs }; tile = null; }
      if (asked !== data) { asked = data; tile = { v: data, until: now + workMs }; }
      return !tile && !laid;
    } };
  return m;
}
/** Play it: how far the trail on the map was behind where it was due, in ms of watching, at its worst; and what was sent. */
function watch(tl: ReturnType<typeof drive>, speed: Speed, frameMs: number, workMs: number, waits: boolean, most = 60_000) {
  const it = tl.items.find((i) => i.kind === 'move') as MoveItem, p = pathOf(it), map = phone(frameMs, workMs), pace = trailPace(), tick = tickOf(speed), due: number[] = [];
  let s = seek(tl, it.at + 1), given: ReturnType<typeof heldTip<unknown>> | null = null, worst = 0, sends = 0, steps = 0, live = 0, done = 0, whole = 0, big = 0, cut = -1, was = -1, now = 0;
  for (; now < most && s.pos < it.at + it.len - 1; now++) {
    const drew = map.at(now); if (drew != null) pace.frame(now, drew);
    if (now % tick === 0) {
      s = advance(tl, s, stepMs(tick, speed) * paceNow(tl, s, speed), speed); const d = trailAt(tl, s, speed) - it.at; due.push(d); steps++;
      given = heldTip(pace, waits ? given : null, p, d, false, now); expect(given.tip).toBeLessThanOrEqual(d);
      if (given.tip !== was) { was = given.tip; sends++; const b = behind(p, was); live += size(b.live); big = Math.max(big, size(b.live)); if (b.cut !== cut) { cut = b.cut; done++; whole += size(b.done); } map.give(was, now); }
    }
    if (now > 2500) { let k = due.length - 1; while (k > 0 && due[k] > map.shown) k--; worst = Math.max(worst, (due.length - 1 - k) * tick); }
  }
  return { worst, sends, steps, secs: now / 1000, live: live / 1024, done, whole: whole / 1024, big: big / 1024, corners: p.line.length };
}
const note = (s: string) => { if (process.env.LAMP_NOTE) fs.appendFileSync(process.env.LAMP_NOTE, `${s}\n`); };
const SHORT = drive(25, 3), LONG = drive(120, 120 * 60 / 7000);

test('a slow phone shows the trail all the way; before, it showed nothing new until it was paused', () => {
  for (const [frame, work] of [[16, 3], [33, 8], [60, 30], [100, 60], [200, 150], [350, 250]]) for (const speed of [50, 100, 200] as Speed[]) {
    const a = watch(SHORT, speed, frame, work, false, 12_000), b = watch(SHORT, speed, frame, work, true, 12_000);
    note(`frame ${frame} work ${work} ${speed}x: behind ${a.worst} -> ${b.worst} ms, sends ${a.sends} -> ${b.sends} of ${a.steps}`);
    expect([frame, speed, b.worst <= 9 * frame + 4 * work + 2 * tickOf(speed)]).toEqual([frame, speed, true]);
    if (frame >= 200) expect(a.worst).toBeGreaterThan(5000); // as on the practice phone
  }
});
test('a phone that keeps up is given it at every step, just as before, at every speed', () => {
  for (const speed of SPEEDS) for (const frame of [16, 33]) { const b = watch(SHORT, speed, frame, 4, true, 8000); expect([speed, frame, b.sends]).toEqual([speed, frame, b.steps]); }
});
test('what the map is given stays small, on a two hour drive of 7,000 points too', () => {
  for (const [name, tl] of [['25 min', SHORT], ['2 h', LONG]] as const) for (const speed of [100, 200] as Speed[]) {
    const a = watch(tl, speed, 16, 3, true);
    note(`${name} ${speed}x ${a.secs.toFixed(0)} s, ${a.corners} corners: moving piece ${(a.sends / a.secs).toFixed(1)}/s, ${(a.live / a.sends).toFixed(1)} KB each, at most ${a.big.toFixed(1)}; finished part ${a.done} times, ${(a.whole / a.done).toFixed(1)} KB each`);
    expect(a.big).toBeLessThan(8); expect(a.done / a.secs).toBeLessThan(1.5);
  }
});
test('paused, over, gone back or onto another road: at once; and if the map never says a thing, in the end', () => {
  const p = trailPace(), a = {}, b = {}; let g = heldTip(p, null, a, 100, false, 0); expect(g.tip).toBe(100);
  expect(heldTip(p, g, a, 200, false, 50)).toBe(g); // not drawn yet
  expect(heldTip(p, g, a, 200, true, 50).tip).toBe(200); expect(heldTip(p, g, a, 40, false, 60).tip).toBe(40); expect(heldTip(p, g, b, 5, false, 70)).toEqual({ of: b, tip: 5 });
  g = heldTip(p, g, a, 300, true, 100); expect(heldTip(p, g, a, 400, false, 100 + AT_LAST - 1).tip).toBe(300); expect(heldTip(p, g, a, 400, false, 100 + AT_LAST).tip).toBe(400);
  // standing still, the map draws only what it needs to: the second frame with nothing left to load is enough
  const q = trailPace(); q.given(0); q.frame(200, false); expect(q.ready(210)).toBe(false); q.frame(400, true); expect(q.ready(410)).toBe(true); expect(q.slow()).toBe(true);
});
test('the trail, the lamps and the shading all go by what the map was given', () => {
  const s = fs.readFileSync(path.join(__dirname, '../../components/PosterTripMap.tsx'), 'utf8');
  expect(s).toMatch(/given\.current = heldTip\(pace, given\.current, path, due, !p\.on \|\| !path, Date\.now\(\)\)/); expect(s).toMatch(/const tip = given\.current\.tip/); expect(s.match(/\bdue\b/g)!.length).toBe(2);
  expect(s).toMatch(/onDidFinishRenderingFrame=\{drawnSome\} onDidFinishRenderingFrameFully=\{drawnAll\}/); expect(s).toMatch(/still=\{p\.still \|\| pace\.slow\(\)\}/);
});
