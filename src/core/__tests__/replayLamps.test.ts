import { chaseZoom, metresPerPx, onScreen, pathOf, chaseCam, placeAt, runAt, MoveItem } from '../chase';
import { haversine } from '../geo';
import { WAITING, APART, AT_END, BEHIND, LAMPS_FROM, lampsAlong, lampsNow, lampsWhole, reached } from '../replayLamps';
import { Mode, SPEEDS, StoryLeg, TrackPoint, buildTimeline } from '../tripStory';

const T0 = Date.UTC(2026, 5, 1), M = 1 / 111_320, LAT = -34.98, LON = 138.51, E = M / Math.cos((LAT * Math.PI) / 180);
/** along `xy` (metres) at `v` metres a second */
const story = (mode: Mode, xy: [number, number][], v: number) => {
  const points: TrackPoint[] = []; let t = 0;
  for (let i = 0; i < xy.length; i++) { if (i) t += Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]) / v; points.push({ t: T0 + t * 1000, lat: LAT + xy[i][1] * M, lon: LON + xy[i][0] * E, seg: 0, acc: 5 } as TrackPoint); }
  const l = { id: 'l', ord: 0, source: 'recorded', status: 'completed', role: 'driver', startTz: 'Australia/Adelaide', endTz: 'Australia/Adelaide', meters: 1000, movingMs: 1, mode, points, start: points[0].t, end: points[points.length - 1].t, title: null } as unknown as StoryLeg;
  return buildTimeline([l], [], { legs: true, fine: true });
};
const line = (km: number, step: number) => Array.from({ length: Math.round((km * 1000) / step) }, (_, i): [number, number] => [i * step, 300 * Math.sin((i * step) / 4000)]);
const moveOf = (tl: ReturnType<typeof story>) => pathOf(tl.items.find((x) => x.kind === 'move') as MoveItem);
const motorway = story('car', line(200, 100), 27.7), town = story('car', line(20, 50), 13), stroll = story('walk', line(3, 6), 1.4);

test('few at every speed, the motorway at fifty times too: they stand apart on the screen, and every speed can see some', () => {
  for (const [name, tl] of Object.entries({ motorway, town, stroll })) for (const speed of SPEEDS) {
    const p = moveOf(tl), zoom = chaseZoom(p, speed, 390), mpp = metresPerPx(zoom, p.mid[1]), l = lampsAlong(p, mpp), far = (a: number, b: number) => haversine(l[a].p, l[b].p) / mpp;
    expect(zoom).toBeGreaterThanOrEqual(LAMPS_FROM);
    const seen = l.filter((x) => x.rank === 0); // drawn however far out (MapLamps)
    expect(seen).toHaveLength(l.length);
    expect([name, speed, seen.length > 2]).toEqual([name, speed, true]);
    for (let i = 1; i < l.length; i++) expect(far(i - 1, i)).toBeGreaterThan(APART * 0.9);
    const at = p.item.len / 2, cam = chaseCam(p, at, speed, 390, null, 0), on = seen.filter((x) => { const q = onScreen(cam, 600, x.p); return Math.abs(q.x) < 195 && q.y > -240 && q.y < 300 && (q.x || q.y); });
    expect([name, speed, on.length <= 24]).toEqual([name, speed, true]); expect(on.length).toBeGreaterThan(0);
  }
});
test('each is off until it is reached, then stays on; the map is handed only the newest and the next few', () => {
  const p = moveOf(town), l = lampsAlong(p, 5); let was = 0;
  for (let o = 0; o <= p.item.len; o += p.item.len / 60) {
    const m = runAt(p, o), n = reached(l, m), now = lampsNow(l, n); expect(n).toBeGreaterThanOrEqual(was); was = n;
    expect(l.slice(0, n).every((x) => x.m <= m)).toBe(true); expect(now.length).toBeLessThanOrEqual(BEHIND + WAITING); expect(now.filter((x) => !x.lit).length).toBeLessThanOrEqual(WAITING);
  }
  expect(was).toBe(l.length);
});
test('beside the way, never on it nor on a stop, and leaning over it', () => {
  const p = moveOf(town), stop = placeAt(p, 5000);
  for (const x of lampsAlong(p, 5, [stop])) { expect(haversine(x.p, placeAt(p, x.m))).toBeGreaterThan(5 * 14); expect(haversine(x.p, stop)).toBeGreaterThan(5 * 40); expect(x.over).toBeGreaterThanOrEqual(0); expect(x.over).toBeLessThan(360); }
});
test('asking for one stretch gives the same lamps as the whole way', () => {
  const p = moveOf(town), all = lampsAlong(p, 5), some = lampsAlong(p, 5, [], { from: 6000, to: 12_000 }); expect(some.length).toBeGreaterThan(2); expect(some).toEqual(all.filter((x) => x.m >= 6000 && x.m < 12_000));
});
test('none over water, on rails or in the air', () => { for (const m of ['train', 'ferry'] as Mode[]) expect(lampsAlong(moveOf(story(m, line(20, 50), 13)), 5)).toEqual([]); });
test('the end: along everywhere they went, all lit, and enough to say so', () => {
  const s = lampsWhole(stroll, 10); expect(s.length).toBeGreaterThan(5); expect(s.length).toBeLessThanOrEqual(AT_END); for (let i = 1; i < s.length; i++) expect(haversine(s[i].p, s[i - 1].p)).toBeLessThan(10 * 90);
  const l = lampsWhole(motorway, 700); expect(l.length).toBeGreaterThan(2); expect(l.length).toBeLessThanOrEqual(AT_END); expect(l.every((x) => x.lit)).toBe(true); });

test('there is nearly always one just coming on, in town and out of it: a few seconds between two at most, as it is watched', () => {
  for (const tl of [town, motorway]) for (const speed of SPEEDS) {
    const p = moveOf(tl), mpp = metresPerPx(chaseZoom(p, speed, 390), p.mid[1]), l = lampsAlong(p, mpp), ms = (p.item.len / speed) / l.length;
    if (speed >= 10) expect([speed, ms < 3000]).toEqual([speed, true]);
  }
});
