import fs from 'fs';
import path from 'path';
import { Steering, calmAt, facing, paceNow, replayCar, steer, trailAt } from '../calm';
import { ARRIVE, Moving, MoveItem, TICK, behind, calmCam, chaseZoom, glideOf, metresPerPx, pathOf, placeAt, runAt, stepMs, tickOf } from '../chase';
import { bearing, haversine } from '../geo';
import { Item, SPEEDS, Speed, StoryLeg, StoryStop, TrackPoint, advance, arrives, buildTimeline, firstSpeed, frameAt, resume, seek, watchMs } from '../tripStory';

/** Kara, watching a real drive in the hills: fifty looked like thirty, and the car "literally does circles as it's turning a corner". */
const M = 1 / 111_320, LAT = -34.98, LON = 138.7, E = M / Math.cos((LAT * Math.PI) / 180), T0 = Date.UTC(2026, 5, 1);
type XY = [number, number];
/** A made-up road like Greenhill Road: hairpins one after another, bends, then a straighter bit. A place a second. */
function hills(minutes: number): XY[] {
  let x = 0, y = 0, h = 20, r = 7, side = 1; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647, out: XY[] = [[0, 0]];
  const go = (m: number, turn: number, v: number) => { const n = Math.max(1, Math.round(m / v)); for (let i = 0; i < n; i++) { h += turn / n; x += (Math.sin((h * Math.PI) / 180) * m) / n; y += (Math.cos((h * Math.PI) / 180) * m) / n; out.push([x, y]); } };
  while (out.length < minutes * 60) {
    for (let k = 0; k < 6; k++) { go(150 + rnd() * 250, (rnd() - 0.5) * 60, 13); go(60, side * (150 + rnd() * 40), 7); side = -side; }
    for (let k = 0; k < 8; k++) go(120 + rnd() * 200, (rnd() - 0.5) * 130, 14);
    go(1200, (rnd() - 0.5) * 40, 17);
  }
  return out;
}
const points = (xy: XY[], mode = 1): TrackPoint[] => { let r = 3; const q = () => ((r = (r * 16807) % 2147483647) / 2147483647 - 0.5) * 5 * mode; return xy.filter((_, i) => i % 3 === 0).map(([x, y], i) => ({ t: T0 + i * 3000, lat: LAT + (y + q()) * M, lon: LON + (x + q()) * E, seg: 0, acc: 5 }) as TrackPoint); };
const leg = (p: TrackPoint[]) => ({ id: 'l', ord: 0, source: 'recorded', status: 'completed', role: 'driver', startTz: 'Australia/Adelaide', endTz: 'Australia/Adelaide', meters: 1000, movingMs: 1, mode: 'car', points: p, start: p[0].t, end: p[p.length - 1].t, title: 'A drive', journeyId: 'j' }) as unknown as StoryLeg;
const stopAt = (p: TrackPoint[], k: number) => ({ id: `s${k}`, ord: k, name: 'Lookout', lonlat: [p[k].lon, p[k].lat], start: p[k].t, end: p[k].t, tz: 'Australia/Adelaide', media: [] }) as unknown as StoryStop;
const wrap = (d: number) => ((((d % 360) + 540) % 360) - 180), sum = (v: number[]) => v.reduce((a, b) => a + b, 0), steps = (v: number[]) => v.slice(1).map((x, i) => Math.abs(x - v[i]));
const PTS = points(hills(110)), TL = buildTimeline([leg(PTS)], [stopAt(PTS, 700), stopAt(PTS, 1500)], { legs: true, fine: true, open: true });

/** As the page does it: a step four times a second, stops shown and left, gentle starts. */
function watch(speed: Speed) {
  const step = tickOf(speed), q = Math.ceil(TICK / step); let s = seek(TL, 0), cam: Moving | null = null, car: Steering | null = null, n = 0, work = 0, was = 0; const turn: number[] = [], own: number[] = [], map: number[] = [], off: number[] = [], px: number[] = [];
  while (s.pos < TL.total) {
    if (s.stop != null) { s = resume(s); continue; }
    const item = TL.items.find((i) => s.pos >= i.at && s.pos < i.at + i.len) as MoveItem, p = pathOf(item), t0 = performance.now();
    const ahead = advance(TL, s, glideOf(speed) * paceNow(TL, s, speed), speed), m = runAt(p, calmAt(p, Math.min(item.len, ahead.pos - item.at), speed));
    cam = calmCam(p, m, speed, 390, cam, step, (TL.stops[s.next]?.at ?? TL.total) - s.pos < 2200 * speed); car = steer(car, p, m, cam.zoom, speed, step); behind(p, s.pos - item.at);
    work = Math.max(work, performance.now() - t0);
    const mpp = metresPerPx(cam.zoom, LAT), a = placeAt(p, m - 30 * mpp), b = placeAt(p, m + 30 * mpp);
    turn.push(car.deg - cam.bearing); own.push(car.deg); map.push(cam.bearing);
    if (haversine(a, b) > 20 * mpp) off.push(Math.abs(wrap(car.deg - bearing(a, b))));
    if (m >= was) px.push((m - was) / mpp); was = m; n++;
    s = advance(TL, s, step * paceNow(TL, s, speed), speed);
  }
  const secs = (n * step) / 1000, most = (v: number[]) => Math.max(...v.map((x, i) => (i < q ? 0 : Math.abs(x - v[i - q])))) * (TICK / step / q);
  return { secs, pace: sum(px) / secs, turning: sum(steps(turn)) / secs, most: most(turn), own: sum(steps(own)) / secs, map: sum(steps(map)) / secs, mapMost: most(map), off: sum(off) / off.length, back: off.filter((x) => x > 90).length / off.length, work };
}
const seen = Object.fromEntries(SPEEDS.map((s) => [s, watch(s)])) as Record<Speed, ReturnType<typeof watch>>;
if (process.env.ZOOM_NOTE) fs.writeFileSync(process.env.ZOOM_NOTE, SPEEDS.map((s) => `${s}x ${JSON.stringify(seen[s], (_, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v))}`).join('\n'));

test('a hundred and two hundred times are on the button, and each really goes that many times as fast', () => {
  expect([...SPEEDS]).toEqual([2, 10, 30, 50, 100, 200]);
  for (const s of SPEEDS) expect(seen[s].secs).toBeLessThan(watchMs(TL, s) / 1000 + 7); // gentle starts and stops, at two stops and both ends
  for (const s of SPEEDS) expect(watchMs(TL, s)).toBeCloseTo(TL.total / s, -1);
});
test('each step past thirty looks faster on the screen too, not only on the clock', () => {
  const fast = [30, 50, 100, 200] as Speed[];
  for (let i = 1; i < fast.length; i++) { expect(seen[fast[i]].pace / seen[fast[i - 1]].pace).toBeGreaterThan(1.12); expect(seen[fast[i]].secs / seen[fast[i - 1]].secs).toBeLessThan(0.66); }
});
test('which speed a trip opens at is what it was: never faster than fifty', () => {
  const long = (h: number) => firstSpeed(buildTimeline([leg(Array.from({ length: h * 360 }, (_, i) => ({ t: T0 + i * 10_000, lat: LAT + i * 100 * M, lon: LON, seg: 0, acc: 5 }) as TrackPoint))], []));
  expect([1, 2, 8].map(long)).toEqual([30, 50, 50]);
});
test('on hairpins the car follows its road: hardly ever facing back down it, and never spun', () => {
  for (const s of SPEEDS) {
    expect([s, seen[s].back < 0.1, seen[s].off < 42, seen[s].most <= 17]).toEqual([s, true, true, true]);
    expect([s, seen[s].map < seen[s].own, seen[s].mapMost < 1.6]).toEqual([s, true, true]); // the map turns less than the car, always
  }
});
/** The flat map (everyday map, or less movement): the page moves it twenty times a second. */
function flat(speed: Speed, calm: boolean) {
  const d: number[] = [], part: Item[] = []; let s = seek(TL, 0);
  while (s.pos < TL.total) { if (s.stop != null) { s = resume(s); continue; } const f = frameAt(TL, s.pos)!, item = f.item as MoveItem, p = pathOf(item); const h = calm ? facing(p, s.pos - item.at, speed, f.heading) : f.heading; d.push(h ?? d[d.length - 1] ?? 0); part.push(f.item); s = advance(TL, s, 50, speed); }
  const t = d.slice(1).map((x, i) => (part[i + 1] === part[i] ? Math.abs(wrap(x - d[i])) : 0)); // not across a stop, where a card is in front of it
  return { turning: sum(t) / (d.length / 20), most: Math.max(...t.map((_, i) => sum(t.slice(Math.max(0, i - 4), i + 1)))) };
}
const FLAT = ([10, 30, 50, 100, 200] as Speed[]).map((s) => ({ s, was: flat(s, false), now: flat(s, true) }));
if (process.env.ZOOM_NOTE) fs.appendFileSync(process.env.ZOOM_NOTE, '\n' + FLAT.map((x) => 'flat ' + JSON.stringify(x, (_, v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v))).join('\n'));
test('the flat map’s car too: no more whipping round at a hairpin, and at ten times just what was recorded', () => {
  expect(FLAT[0].now).toEqual(FLAT[0].was);
  for (const x of FLAT.slice(1)) { expect(x.was.most).toBeGreaterThan(60); expect(x.now.most).toBeLessThan(32); expect(x.now.turning).toBeLessThan(x.was.turning * 0.7); }
});
test('a road that winds left and right again and again never adds up to a circle', () => {
  const xy = hills(40), p = pathOf(buildTimeline([leg(points(xy, 0))], []).items[0] as MoveItem), all = p.run[p.run.length - 1];
  for (const speed of [30, 50, 100, 200] as Speed[]) {
    let car: Steering | null = null; const stepM = (all / (p.item.len / 1000)) * speed * 0.25, out: number[] = [];
    for (let m = 0; m < all; m += stepM) { car = steer(car, p, m, 12, speed, TICK); out.push(car.deg); }
    // the road itself, counted through every bend, strays this far from how it set out; the car no further
    let road = 20, lo = 20, hi = 20, last = 20; for (let i = 1; i < xy.length; i++) { const a = (Math.atan2(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]) * 180) / Math.PI; road += wrap(a - last); last = a; lo = Math.min(lo, road); hi = Math.max(hi, road); }
    const k = Math.round((out[0] - 20) / 360) * 360; expect(Math.min(...out) - k).toBeGreaterThan(lo - 25); expect(Math.max(...out) - k).toBeLessThan(hi + 25);
  }
});
test('at twice and ten times it stays true to a corner', () => {
  const xy: XY[] = [...Array.from({ length: 120 }, (_, i): XY => [0, i * 10]), ...Array.from({ length: 120 }, (_, i): XY => [i * 10, 1200])], p = pathOf(buildTimeline([leg(points(xy, 0))], []).items[0] as MoveItem);
  for (const speed of [2, 10] as Speed[]) { let car: Steering | null = null; const at: Record<number, number> = {}; for (let m = 600; m < 1800; m += 10 * speed * 0.25) { car = steer(car, p, m, 15.5, speed, TICK); at[Math.round(m / 100) * 100] = car.deg; } expect(Math.abs(wrap(at[1000]))).toBeLessThan(3); expect(Math.abs(wrap(at[1400] - 90))).toBeLessThan(3); }
});
test('smaller in the replay than in a video, and smallest at fifty times and up', () => {
  expect(SPEEDS.map((s) => replayCar(s))).toEqual([26, 26, 26, 24, 24, 24]); expect(SPEEDS.map((s) => replayCar(s, false))).toEqual([50, 50, 50, 46, 46, 46]);
  const src = fs.readFileSync(path.join(__dirname, '../../components/PosterTripMap.tsx'), 'utf8'); expect(src).toMatch(/replayCar\(speed\)/); expect(src).toMatch(/steer\(steady \? car\.current : null/); expect(src).not.toMatch(/nearWay|CAR\)/);
});
test('no step of it is long work, the first one on a long day’s drive neither', () => {
  for (const s of SPEEDS) expect(seen[s].work).toBeLessThan(50);
});

test('the trail is never seen in front of the car, nor further behind than it hides, however late the steps come', () => {
  let r = 11; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (const speed of [30, 50, 100, 200] as Speed[]) {
    const L = glideOf(speed); let s = seek(TL, 0), drawn = 0, was: unknown = null, ahead = -Infinity, late = -Infinity;
    while (s.pos < TL.total) {
      if (s.stop != null) { s = resume(s); continue; }
      const item = TL.items.find((i) => s.pos >= i.at && s.pos < i.at + i.len) as MoveItem, p = pathOf(item), run = (pos: number) => runAt(p, calmAt(p, Math.max(0, Math.min(item.len, pos - item.at)), speed)), pace = paceNow(TL, s, speed);
      if (was !== item) { was = item; drawn = 0; }
      const mpp = metresPerPx(chaseZoom(p, speed, 390), LAT), tip = run(trailAt(TL, s, speed)), to = run(advance(TL, s, L * pace, speed).pos);
      // the glide begins a frame or so after the step, and lasts until the next one: one, two or four times as long as it should be
      const took = tickOf(speed) * [1, 2, 4][Math.floor(rnd() * 3)], begins = rnd() * 32, end = drawn + (to - drawn) * Math.max(0, Math.min(1, (took - begins) / L));
      ahead = Math.max(ahead, (tip - drawn) / mpp); late = Math.max(late, (end - tip) / mpp); drawn = end;
      s = advance(TL, s, stepMs(took, speed) * pace, speed);
    }
    if (process.env.ZOOM_NOTE) fs.appendFileSync(process.env.ZOOM_NOTE, `\ntrail ${speed}x ahead ${ahead.toFixed(1)} behind ${late.toFixed(1)}`);
    expect([speed, ahead <= 2, late <= 17]).toEqual([speed, true, true]);
  }
  const src = fs.readFileSync(path.join(__dirname, '../../components/PosterTripMap.tsx'), 'utf8'); expect(src).toMatch(/const due = path && p\.on \? calm\(trailAt\(/);
});
test('after a gap everything waits at the very start of the next road', () => {
  const a = points(hills(10)), b = a.map((x) => ({ ...x, t: x.t + 1_800_000, lat: x.lat + 0.03, seg: 1 })), tl = buildTimeline([leg([...a, ...b])], [], { legs: true, fine: true, open: true }), k = tl.items.findIndex((i, n) => n > 0 && i.kind === 'move' && tl.items[n - 1].kind === 'gap');
  expect(k).toBeGreaterThan(0); const was = { ...seek(tl, tl.items[k].at - 5) };
  const next = advance(tl, was, 145, 200); expect(next.pos).toBeGreaterThan(tl.items[k].at); expect(arrives(tl, was, next)!.pos).toBe(tl.items[k].at);
  expect(arrives(tl, seek(tl, 10), advance(tl, seek(tl, 10), 145, 200))).toBeNull(); expect(ARRIVE).toBeGreaterThan(500);
  const page = fs.readFileSync(path.join(__dirname, '../../app/trip/play.tsx'), 'utf8'); expect(page).toMatch(/if \(now >= wait\) setS/); expect(page).toMatch(/arrives\(tl, x, next\)/); expect(page).toMatch(/=== 'move' \? stepMs\(ms, speed\) : ms/);
  const map = fs.readFileSync(path.join(__dirname, '../../components/PosterTripMap.tsx'), 'utf8'); expect(map).toMatch(/road && standSteps\(road/); expect(map).toMatch(/late: arriving \? ARRIVE : 0/); // its lamps are ready before it, and the car is shown once the view is there
});
