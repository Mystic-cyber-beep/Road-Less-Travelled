import { SMALL, TICK, behind, captionOf, chaseCam, easeBearing, facing, followCam, stillCam, isSmall, onScreen, pathOf, placeAt, runAt, soFar, unsureAt, unsureBands, walkedThrough, MoveItem } from '../chase';
import { LonLat, haversine } from '../geo';
import { StoryLeg, StoryStop, TrackPoint, buildTimeline } from '../tripStory';

const T0 = Date.UTC(2026, 5, 1), M = 1 / 111_320, LAT = -34.98, LON = 138.51, E = M / Math.cos((LAT * Math.PI) / 180);
const pt = (i: number, x: number, y: number, more: Partial<TrackPoint> = {}, every = 4): TrackPoint => ({ t: T0 + i * every * 1000, lat: LAT + y * M, lon: LON + x * E, seg: 0, acc: 5, ...more } as TrackPoint);
const leg = (mode: 'walk' | 'car', points: TrackPoint[]): StoryLeg => ({ id: 'l', ord: 0, source: 'recorded', status: 'completed', role: 'driver', startTz: 'Australia/Adelaide', endTz: 'Australia/Adelaide', meters: 1000, movingMs: 1, mode, points, start: points[0].t, end: points[points.length - 1].t, title: 'A walk', journeyId: 'j' } as unknown as StoryLeg);
const garden = (more: Partial<TrackPoint> = {}) => Array.from({ length: 200 }, (_, i) => pt(i, 9 * Math.cos(i / 3.2), 6 * Math.sin(i / 3.2), more));
const block = () => Array.from({ length: 161 }, (_, i) => { const d = (i * 4) % 640, s = Math.floor(d / 160), k = d % 160; return pt(i, [k, 160, 160 - k, 0][s], [0, k, 160, 160 - k][s]); });
const drive = () => Array.from({ length: 300 }, (_, i) => pt(i, i < 150 ? i * 50 : 7500, i < 150 ? 0 : (i - 150) * 50));
const move = (l: StoryLeg, fine = true) => buildTimeline([l], [], { legs: true, fine }).items.find((x) => x.kind === 'move') as MoveItem;

describe('the chase view', () => {
  it('follows a drive smoothly: small steps, no whipping round at a corner', () => {
    const p = pathOf(move(leg('car', drive())));
    let c = chaseCam(p, 0, 10, 390, null, 0);
    for (let o = TICK * 10; o < p.item.len; o += TICK * 10) {
      const n = chaseCam(p, o, 10, 390, c, TICK), turn = Math.abs(((n.bearing - c.bearing + 540) % 360) - 180);
      expect(turn).toBeLessThanOrEqual(10.01);
      expect(n.zoom).toBe(c.zoom);
      c = n;
    }
    expect(Math.min(c.bearing, 360 - c.bearing)).toBeLessThan(5); // ends looking north, the way it went
    expect(easeBearing(350, 10, 250, false)).toBeGreaterThan(350); // the short way round
    expect(easeBearing(90, null, 250, false)).toBe(90);
  });

  it('never draws the line ahead of where it has got to, and what is finished stays the same line', () => {
    for (const l of [leg('car', drive()), leg('walk', block()), leg('walk', garden())]) {
      const p = pathOf(move(l));
      for (let k = 0; k <= 40; k++) {
        const o = (p.item.len * k) / 40, b = behind(p, o), end = b.live[b.live.length - 1];
        expect(haversine(end, placeAt(p, runAt(p, o)))).toBeLessThan(0.1);
        if (b.done.length) expect(b.done).toEqual(p.line.slice(0, b.done.length));
        expect(b.live.length).toBeLessThanOrEqual(122);
      }
    }
  });

  it('looks much closer on foot, and closer again in a garden, which is seen whole and keeps still', () => {
    const z = (l: StoryLeg) => chaseCam(pathOf(move(l)), 0, 10, 390, null, 0);
    const car = z(leg('car', drive())), around = z(leg('walk', block())), home = z(leg('walk', garden()));
    expect(around.zoom).toBeGreaterThan(car.zoom + 1);
    expect(home.zoom).toBeGreaterThan(around.zoom + 0.5);
    const g = pathOf(move(leg('walk', garden())));
    expect(g.span).toBeLessThan(SMALL); expect(isSmall(g)).toBe(true);
    expect(isSmall(pathOf(move(leg('walk', block()))))).toBe(true); // a lap of the block is seen whole too
    for (let k = 0; k <= 50; k++) { const s = onScreen(home, 500, placeAt(g, runAt(g, (g.item.len * k) / 50))); expect(Math.abs(s.x)).toBeLessThan(150); expect(Math.abs(s.y)).toBeLessThan(180); }
  });

  it('plays laps of a garden step by step, and only the chase view asks for that', () => {
    const l = leg('walk', garden({ speed: 1 })), way = (m: MoveItem) => m.pts.slice(1).reduce((s, x, i) => s + haversine(m.pts[i].p, x.p), 0);
    expect(way(move(l))).toBeGreaterThan(300);
    expect(buildTimeline([l], [], { legs: true })).toEqual(buildTimeline([l], [], { legs: true, fine: false }));
  });

  it('does not call laps of a garden a stop, but leaves real stops and anything somebody kept or named', () => {
    const s = (p: TrackPoint[], more = {}) => ({ id: 's', source: 'found', start: p[0].t, end: p[p.length - 1].t, lonlat: [LON, LAT] as LonLat, name: null, media: [], journeyId: 'j', kept: false, ...more }) as unknown as StoryStop & { kept?: boolean };
    const laps = garden({ speed: 0.9, acc: 14 }), sat = garden().map((x, i) => ({ ...x, lat: LAT + ((i % 3) - 1) * M, lon: LON, speed: 0 }));
    expect(walkedThrough(s(laps), [leg('walk', laps)])).toBe(true);
    expect(walkedThrough(s(sat), [leg('walk', sat)])).toBe(false);
    for (const more of [{ kept: true }, { name: 'The bench' }, { source: 'manual' }, { media: [{}] }]) expect(walkedThrough(s(laps, more), [leg('walk', laps)])).toBe(false);
    expect(walkedThrough(s(laps), [leg('car', laps)])).toBe(false);
  });

  it('says how unsure the phone was, as wide on the ground as its own doubt, and nothing when it was sure', () => {
    const sure = pathOf(move(leg('walk', garden()))), un = pathOf(move(leg('walk', garden({ acc: 14, speed: 1 }))));
    expect(unsureAt(sure, 9000)).toBeNull(); expect(unsureBands(sure, sure.item.len)).toEqual([]);
    expect(unsureAt(un, 9000)).toBe(15);
    expect(unsureBands(un, un.item.len).every((b) => b.m === 15 && b.line.length > 1)).toBe(true);
    const half = garden({ speed: 1 }).map((x, i) => (i >= 80 && i < 120 ? { ...x, acc: 40 } : x)), h = pathOf(move(leg('walk', half)));
    expect(unsureBands(h, h.item.len).map((b) => b.m)).toEqual([40]);
    expect(unsureBands(h, h.item.len * 0.1)).toEqual([]); // not before it happened
  });

  it('only reads what was recorded', () => {
    const points = garden({ speed: 1, acc: 14 }), l = leg('walk', points), copy = JSON.stringify(l);
    const p = pathOf(move(l)); chaseCam(p, 5000, 10, 390, null, 0); behind(p, 5000); unsureBands(p, 9000); walkedThrough({ source: 'found', start: points[0].t, end: points[99].t, lonlat: [LON, LAT], media: [], journeyId: 'j' } as any, [l]);
    expect(JSON.stringify(l)).toBe(copy);
  });

  it('turns the picture against the map, and names a place only when it has one', () => {
    expect(facing(90, 90)).toBe(0); expect(facing(10, 350)).toBe(20); expect(facing(null, 40)).toBeNull();
    const tl = buildTimeline([leg('walk', block())], [], { legs: true, fine: true });
    expect(captionOf(tl, { pos: 100, stop: null, next: 0 } as any, tl.items[0], 10, null, 1, 'Walking')).toBe('A walk');
    const plain = { ...tl.items[0], leg: { ...tl.items[0].leg, title: '' } } as any, stops = [{ at: 9e6, stop: { name: 'Mount Lofty' } }] as any;
    expect(captionOf({ ...tl, stops }, { pos: 100, stop: null, next: 0 } as any, plain, 10, null, 1, '')).toBe('To Mount Lofty');
    expect(captionOf({ ...tl, stops: [] }, { pos: 100, stop: null, next: 0 } as any, plain, 10, null, 1, '')).toBe('');
  });

  it('counts how far a walk has come, in the journey’s own metres', () => {
    const tl = buildTimeline([leg('walk', block())], [], { legs: true, fine: true }), it = tl.items[0] as MoveItem;
    expect(soFar(tl, it, 0)).toBe(0); expect(soFar(tl, it, it.len)).toBeCloseTo(1000); expect(soFar(tl, it, it.len / 2)!).toBeCloseTo(500, -1);
    const d = buildTimeline([leg('car', drive())], [], { legs: true, fine: true }); expect(soFar(d, d.items[0] as MoveItem, 5000)).toBeNull();
  });

  it('lends its camera to directions and to still pictures', () => {
    const q = { at: [LON, LAT] as LonLat, metresPerSecond: 14, onFoot: false, width: 390, ms: 1000 };
    const a = followCam({ ...q, heading: 0, prev: null }), b = followCam({ ...q, heading: 90, prev: a });
    expect(b.bearing).toBeGreaterThan(5); expect(b.bearing).toBeLessThanOrEqual(40);
    const c = followCam({ ...q, heading: null, prev: b }); // nowhere to turn to: it comes to rest at once, without a jolt
    expect(c.rate).toBe(0); expect(c.bearing - b.bearing).toBeLessThan(5);
    expect(followCam({ ...q, metresPerSecond: 30, heading: 0, prev: null }).zoom).toBeLessThan(a.zoom);
    expect(followCam({ ...q, metresPerSecond: 1, onFoot: true, heading: 0, prev: null }).zoom).toBeGreaterThan(a.zoom);
    expect(stillCam([LON, LAT])).toEqual({ center: [LON, LAT], zoom: 13.6, bearing: 0, pitch: 60 });
  });
});
