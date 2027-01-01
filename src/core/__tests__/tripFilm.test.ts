import { CAMERA, CAR, CAR_SIZE } from '../calm';
import { LonLat, haversine } from '../geo';
import { Film, HIDE_CHOICES, MAP_CREDIT, MapScene, FILM, FILM_TITLE, Motion, filmPlan, hasOwnWords, filmWords, fromGround, glide, onFilm, onGround, toGround } from '../tripFilm';
import { MOST_ON_M as ON_M, hideZone } from '../hidden';
import { HIDE } from './helpers';
import { StoryLeg, StoryStop, TrackPoint, buildTimeline } from '../tripStory';

const T0 = Date.UTC(2027, 5, 4, 0, 0), ADL = 'Australia/Adelaide', HOME: LonLat = [138.6, -34.9];
/** out from home for `km`, and back again */
const outAndBack = (km: number, v = 15): TrackPoint[] => { const n = Math.round((km * 1000) / (v * 5)); return Array.from({ length: n * 2 + 1 }, (_, i) => ({ seg: 0, t: T0 + i * 5000, lon: HOME[0], lat: HOME[1] + ((i <= n ? i : 2 * n - i) * v * 5) / 111_195, acc: 6 })); };
const leg = (points: TrackPoint[], more: Partial<StoryLeg> = {}): StoryLeg => ({ id: 'l', ord: 0, source: 'recorded', status: 'completed', mode: 'car', role: 'driver', title: 'Home, 12 Example Street to Aldinga', start: points[0]?.t ?? null, end: points[points.length - 1]?.t ?? null, startTz: ADL, endTz: ADL, points, meters: 1, movingMs: 1, journeyId: 'j', ...more });
const stop = (id: string, lonlat: LonLat | null, t: number, more: Partial<StoryStop> = {}): StoryStop => ({ id, ord: 0, start: t, end: t + 60_000, tz: ADL, lonlat, name: id, source: 'manual', journeyId: 'j', media: [], ...more });
const photo = (id: string, credit: string | null = null) => ({ id, kind: 'photo' as const, uri: `file:///${id}.jpg`, importedAt: 1, takenAt: null, credit });
const plan = (legs: StoryLeg[], stops: StoryStop[] = [], o: Partial<Parameters<typeof filmPlan>[1]> = {}) => filmPlan(buildTimeline(legs, stops), { title: 'A day out', ownWords: true, hide: 500, secret: HIDE, spots: [], look: 'gulf', tz: ADL, locale: 'en-AU', distance: (m) => `${(m / 1000).toFixed(1)} km`, minutes: (ms) => `${Math.round(ms / 60_000)} min`, ...o });
const onMaps = (f: Film) => f.scenes.filter((s): s is MapScene => s.kind === 'map'), moves = (f: Film) => onMaps(f).filter((s) => s.run && !s.run.dashed);
/** Every place the film draws anywhere, back on the earth. */
const drawn = (f: Film): LonLat[] => {
  const out: LonLat[] = [];
  for (const s of f.scenes) {
    if (s.kind === 'photo' || !s.ground) continue;
    const add = (x: number, y: number) => out.push(fromGround(s.ground!, x, y));
    for (const l of s.lines) for (let i = 0; i < l.pts.length; i += 2) add(l.pts[i], l.pts[i + 1]);
    if (s.kind === 'map') { for (const q of s.pins) add(q.x, q.y); if (s.run) { for (let i = 0; i < s.run.pts.length; i += 3) add(s.run.pts[i], s.run.pts[i + 1]); for (const l of [s.run.lamps ?? [], s.run.feet ?? []]) for (let i = 0; i < l.length; i += 4) add(l[i], l[i + 1]); } }
    if (s.kind === 'end' && s.stamp) { const m = f.maps[s.stamp.map], g = { zoom: m.zoom, origin: [0, 0] as [number, number], lon: m.center[0], cells: [] }, c = onGround(g, m.center), side = FILM.cell + 2 * FILM.bleed; for (const l of s.stamp.lines) for (let i = 0; i < l.pts.length; i += 2) out.push(fromGround(g, c[0] + (l.pts[i] - 0.5) * side, c[1] + (l.pts[i + 1] - 0.5) * side)); }
  }
  return out;
};

describe('home stays out of the video', () => {
  it('by default, nothing drawn on any map, or the stamp, is within 500 m of where it starts and ends', () => {
    const f = plan([leg(outAndBack(8))])!;
    expect(f.hidden.line).toBe(true); expect(drawn(f).length).toBeGreaterThan(20);
    expect(Math.min(...drawn(f).map((p) => haversine(p, HOME)))).toBeGreaterThanOrEqual(500 - 15);
  });
  it('the camera never settles on it either: it starts and stops where the line does', () => {
    for (const s of moves(plan([leg(outAndBack(8))])!)) for (let i = 0; i < s.cams.length; i += 4) expect(haversine(fromGround(s.ground, s.cams[i], s.cams[i + 1]), HOME)).toBeGreaterThan(480);
  });
  it('the hidden circle covers the distance promised, isn’t centred on the door, and never moves', () => {
    for (const s of [HOME, [115.2, -8.5], [-0.1, 51.5], [25, 69]] as LonLat[]) for (const r of [500, 2000]) {
      const z = hideZone(s, r, HIDE), off = haversine(z.c, s);
      expect(off).toBeGreaterThan(r * 0.35); expect(off + r).toBeLessThanOrEqual(z.r * 1.01); expect(hideZone(s, r, HIDE)).toEqual(z);
    }
  });
  it('stops, photos and names there go too, even a stop that doesn’t know where it was', () => {
    const p = outAndBack(8), f = plan([leg(p)], [stop('Our place', [138.6005, -34.9003], T0 + 10_000, { media: [photo('door')] }), stop('Letterbox', null, T0 + 15_000), stop('Lookout', [HOME[0], p[107].lat], p[107].t, { media: [photo('view', 'Photo: A. Person · CC BY 4.0')] })])!;
    expect(f.hidden).toMatchObject({ stops: 2, photos: 1 });
    const all = JSON.stringify(f); expect(all).not.toMatch(/Our place|Letterbox|door/); expect(all).toMatch(/Lookout/);
  });
  it('and so is anywhere they often start or finish, in the middle of it', () => {
    const work: LonLat = [HOME[0], HOME[1] + 15_000 / 111_195], f = plan([leg(outAndBack(26))], [], { spots: [work] })!;
    expect(Math.min(...drawn(f).map((p) => haversine(p, work)))).toBeGreaterThanOrEqual(500 - 15);
    expect(onMaps(f)[0].lines.length).toBeGreaterThan(1); // never joined up across what is hidden
  });
  it('a walk that never leaves the garden has nothing to show, unless the person says so', () => {
    const p = outAndBack(0.05, 1);
    expect(plan([leg(p, { mode: 'walk' })])).toBeNull();
    const m = moves(plan([leg(p, { mode: 'walk' })], [], { hide: 0 })!); expect(m).toHaveLength(1); expect(m[0].says[0].head).toBe('On foot');
  });
  it('journey names, addresses and clock times are never in it', () => {
    for (const hide of HIDE_CHOICES) expect(JSON.stringify(plan([leg(outAndBack(12))], [], { hide })!.scenes.map((s) => (s.kind === 'map' ? s.says : s.kind === 'end' ? [s.head, s.hand, s.small, s.day] : s)))).not.toMatch(/Example Street|Aldinga|\d\d:\d\d/);
  });
});

describe('honest pictures', () => {
  it('credits are on the photo and on the postcard, with the map’s own', () => {
    const p = outAndBack(8), credit = 'Photo: A. Person · CC BY 4.0', f = plan([leg(p)], [stop('Lookout', [HOME[0], p[100].lat], p[100].t, { media: [photo('a', credit), photo('b', credit)] })])!;
    expect(f.scenes.filter((s) => s.kind === 'photo').map((s) => (s as any).credit)).toEqual([credit]); expect(f.leftOut.photos).toBe(1);
    const end = f.scenes[f.scenes.length - 1]; if (end.kind !== 'end') throw new Error();
    expect(end.small.join(' ')).toMatch(/A\. Person · CC BY 4\.0/); expect(end.small).toContain(MAP_CREDIT); expect(end).toMatchObject({ uri: 'file:///a.jpg', day: '4 JUN', year: '2027' });
  });
  it('they stop where the stop is, not further on', () => {
    const p = outAndBack(8), at: LonLat = [HOME[0], p[100].lat], f = plan([leg(p)], [stop('Lookout', at, p[100].t, { media: [photo('a')] })])!, s = moves(f)[0];
    expect(s.says[0].head).toBe('To Lookout'); expect(haversine(fromGround(s.ground, s.run!.pts[s.run!.pts.length - 3], s.run!.pts[s.run!.pts.length - 2]), at)).toBeLessThan(20);
    expect(f.scenes[f.scenes.indexOf(s) + 1]).toMatchObject({ kind: 'photo', from: [expect.any(Number), expect.any(Number)] });
  });
  it('a lost signal is said, and never drawn across', () => {
    const a = outAndBack(20), half = a.slice(0, 220), rest = a.slice(250).map((x) => ({ ...x, t: x.t + 20 * 60_000 })), f = plan([leg([...half, ...rest])])!;
    expect(moves(f)).toHaveLength(2); expect(moves(f)[1].says[0].sub).toMatch(/Nothing was recorded for 23 min/);
    expect(onMaps(f)[0].lines).toHaveLength(2);
  });
  it('a gap before something that isn’t shown is still said, at the latest on the postcard', () => {
    const f = plan([leg(outAndBack(8)), leg([], { id: 'b', ord: 1, source: 'manual', mode: 'bus', role: 'passenger', start: T0 + 9e6, end: T0 + 9.6e6, from: { name: 'A', lonlat: null }, to: { name: 'B', lonlat: null } })])!;
    expect(JSON.stringify(f.scenes)).toMatch(/On a bus: entered by hand, no route recorded/);
  });
  it('a flight is a row of dots, and called an illustration; a ferry has its own marker and words', () => {
    const fl = leg([], { id: 'f', source: 'manual', mode: 'flight', start: T0, end: T0 + 2e7, from: { name: 'Adelaide', lonlat: [138.53, -34.95] }, to: { name: 'Bali', lonlat: [115.17, -8.75] } });
    const s = onMaps(plan([fl])!).find((x) => x.run)!; // it ends at the airport, not at home
    expect(s.run).toMatchObject({ dashed: true, sprite: null }); expect(s.says[0]).toMatchObject({ head: 'Flying to Bali', sub: expect.stringMatching(/illustration/) });
    expect(plan([fl], [], { spots: [[115.17, -8.75]] })).toBeNull();
    const p = outAndBack(8), m = moves(plan([leg(p, { parts: [{ id: 'x', start: p[0].t, end: p[p.length - 1].t, mode: 'ferry', role: 'passenger' }] })])!)[0];
    expect(m.run!.sprite).toBe('ferry'); expect(m.says[0].head).toBe('On a ferry');
  });
  it('a video goes in as a still, a real photo first, a missing one or one on the web not at all', () => {
    const p = outAndBack(8), v = { ...photo('v'), kind: 'video' as const, poster: 'file:///still.jpg' }, at = (i: number): LonLat => [HOME[0], p[i].lat], f = plan([leg(p)], [
      stop('A', at(60), p[60].t, { media: [v, { ...photo('gone'), missing: true }] }), stop('B', at(100), p[100].t, { media: [v, photo('b')] }), stop('C', at(130), p[130].t, { media: [{ ...photo('w'), uri: 'https://example.org/w.jpg' }] })])!;
    expect(f.scenes.filter((s) => s.kind === 'photo').map((s) => [(s as any).uri, (s as any).credit])).toEqual([['file:///still.jpg', 'A still from a video'], ['file:///b.jpg', '']]);
    expect(f.leftOut).toMatchObject({ photos: 1, videos: 2 });
  });
  it('plain words: never the vehicle and the way together, and none when there is nothing to say', () => {
    expect(filmWords('4wd', 'driver')).toBe('Driving'); expect(filmWords('walk', 'driver')).toBe('On foot'); expect(filmWords('train', 'passenger')).toBe('On a train');
    expect(moves(plan([leg(outAndBack(20))])!)[0].says).toEqual([{ from: 0, head: '', sub: '' }]);
  });
});

describe('the pictures of the ground', () => {
  it('cover all that the camera sees, on every frame, and there aren’t too many', () => {
    const p = outAndBack(60), at = (i: number): LonLat => [HOME[0], p[i].lat], f = plan([leg(p)], [stop('A', at(200), p[200].t, { media: [photo('a')] }), stop('B', at(700), p[700].t, { media: [photo('b')] })])!;
    expect(f.maps.length).toBeLessThanOrEqual(FILM.pictures);
    for (const s of onMaps(f)) { const have = new Set(s.ground.cells.map(([, x, y]) => `${x / FILM.cell},${y / FILM.cell}`)); for (let i = 0; i < s.cams.length; i += 4) for (const px of [0, 45, 135, 200, 330, 360]) for (const py of [182, 208, 245, 300, 380, 475, 640]) expect(have.has(toGround(s.cams.slice(i, i + 4), s.pitch, px, py).map((v) => Math.floor(v / FILM.cell)).join())).toBe(true); }
  });
  it('the screen and the ground agree both ways, turned and across the date line', () => {
    for (const c of [[100, 200, 1, 0], [-40, 900, 0.9, 137], [0, 0, 1.1, -400]]) for (const [x, y] of [[30, 200], [180, 400], [350, 630]]) { const g = toGround(c, 60, x, y), b = onFilm(c, 60, g[0], g[1])!; expect(b[0]).toBeCloseTo(x, 4); expect(b[1]).toBeCloseTo(y, 4); }
    const g = { zoom: 6, origin: [0, 0] as [number, number], lon: 179.9, cells: [] }; expect(onGround(g, [-179.9, 0])[0] - onGround(g, [179.9, 0])[0]).toBeCloseTo((0.2 / 360) * 512 * 64, 3);
  });
  it('the opening holds the whole trip on the screen, clear of the title', () => {
    for (const km of [3, 60, 900]) { const s = onMaps(plan([leg(outAndBack(km, 25))], [], { hide: 0 })!)[0], c = s.cams.slice(-4); for (const l of s.lines) for (let i = 0; i < l.pts.length; i += 2) { const q = onFilm(c, s.pitch, l.pts[i], l.pts[i + 1])!; expect(q[0]).toBeGreaterThan(20); expect(q[0]).toBeLessThan(340); expect(q[1]).toBeGreaterThan(230); expect(q[1]).toBeLessThan(600); } }
  });
});

// Kara, of the first one: "the car trips me out with the way that it moves. It's like really sharp"
describe('calm enough to watch', () => {
  const M = 1 / 111_195, way = (xy: [number, number][], v = 14): TrackPoint[] => { const out: TrackPoint[] = []; let t = T0, rest = 0; for (let i = 1; i < xy.length; i++) { const [a, b] = [xy[i - 1], xy[i]], d = Math.hypot(b[0] - a[0], b[1] - a[1]); let k = rest; for (; k < d; k += v * 2) { out.push({ seg: 0, t, lon: HOME[0] + ((a[0] + ((b[0] - a[0]) * k) / d) * M) / Math.cos(HOME[1] * (Math.PI / 180)), lat: HOME[1] + (a[1] + ((b[1] - a[1]) * k) / d) * M, acc: 5 }); t += 2000; } rest = k - d; } return out; };
  const curve = (n: number, f: (i: number) => [number, number]) => Array.from({ length: n }, (_, i) => f(i));
  const roads: Record<string, [number, number][]> = {
    'hills road': curve(400, (i) => [420 * Math.sin(i / 5) + 160 * Math.sin(i / 1.7), i * 60]),
    'city grid': curve(26, (i) => [Math.floor((i + 1) / 2) * 400, Math.floor(i / 2) * 300]),
    roundabout: [...curve(20, (i): [number, number] => [0, i * 100]), ...curve(24, (i): [number, number] => [25 - 25 * Math.cos(i / 5), 1925 + 25 * Math.sin(i / 5)]), ...curve(20, (i): [number, number] => [80 + i * 100, 1900])],
    'U-turn': [[0, 0], [0, 6000], [15, 6005], [15, 500]],
    'long drive': curve(300, (i) => [i * 900, 5000 * Math.sin(i / 20)]),
  };
  const limits = (s: MapScene) => {
    const n = s.run!.go.length, dt = s.ms / 1000 / (n - 1), c = (i: number, j: number) => s.cams[i * 4 + j], most = (f: (i: number) => number, from = 1) => { let m = 0; for (let i = from; i < n - 1; i++) m = Math.max(m, Math.abs(f(i))); return m; };
    const speed = (i: number) => Math.hypot(c(i, 0) - c(i - 1, 0), c(i, 1) - c(i - 1, 1)) / dt;
    return { turn: most((i) => (c(i, 3) - c(i - 1, 3)) / dt), turning: most((i) => (c(i + 1, 3) - 2 * c(i, 3) + c(i - 1, 3)) / dt / dt), car: most((i) => (s.run!.face[i] - s.run!.face[i - 1]) / dt), zoom: most((i) => c(i, 2) - c(i - 1, 2)), speed: most(speed), jolt: most((i) => Math.hypot(c(i + 1, 0) - 2 * c(i, 0) + c(i - 1, 0), c(i + 1, 1) - 2 * c(i, 1) + c(i - 1, 1)) / dt / dt),
      ends: Math.max(speed(1), speed(n - 1)), n, dt };
  };
  for (const [name, xy] of Object.entries(roads)) for (const [k, motion] of Object.entries({ turning: {}, still: { still: true } } as Record<string, Motion>)) it(`${name}, map ${k}: nothing swings, jerks or races`, () => {
    const s = moves(plan([leg(way(xy))], [], { hide: 0, motion })!)[0], m = limits(s);
    expect(m.turn).toBeLessThanOrEqual(CAMERA.most + 0.1); expect(m.turning).toBeLessThanOrEqual(4); expect(m.car).toBeLessThanOrEqual(CAR.most + 0.2); expect(m.zoom).toBe(0);
    expect(m.speed).toBeLessThanOrEqual(60); expect(m.jolt).toBeLessThanOrEqual(110); expect(m.ends).toBeLessThan(3);
    if (motion.still) expect(m.turn).toBe(0);
    // whoever is travelling is on the recorded way (its picture within half its own width of it), and drifts rather than shakes in the picture
    const p = s.run!.pts, spot = s.run!.spot!, seen: number[][] = []; let j = 3;
    for (let i = 0; i < m.n; i++) {
      const at = s.run!.go[i]; while (j < p.length - 3 && p[j + 2] < at) j += 3;
      const k = Math.max(0, Math.min(1, (at - p[j - 1]) / Math.max(1e-9, p[j + 2] - p[j - 1]))), x = spot[i * 2], y = spot[i * 2 + 1];
      expect(Math.hypot(x - p[j - 3] - (p[j] - p[j - 3]) * k, y - p[j - 2] - (p[j + 1] - p[j - 2]) * k)).toBeLessThan(CAR_SIZE / 2);
      const q = onFilm(s.cams.slice(i * 4, i * 4 + 4), s.pitch, x, y)!; seen.push(q); expect(Math.abs(q[0] - 180)).toBeLessThan(75); expect(Math.abs(q[1] - FILM.eye)).toBeLessThan(75);
    }
    for (let i = 2; i < seen.length; i++) expect(Math.hypot(seen[i][0] - 2 * seen[i - 1][0] + seen[i - 2][0], seen[i][1] - 2 * seen[i - 1][1] + seen[i - 2][1])).toBeLessThan(0.5); // never a jump of half a point between frames
  });
  it('the hills road keeps its overall direction instead of following each bend', () => {
    const s = moves(plan([leg(way(roads['hills road']))], [], { hide: 0 })!)[0], b = s.cams.filter((_, i) => i % 4 === 3); expect(Math.max(...b) - Math.min(...b)).toBeLessThan(25);
  });
  it('a long way without photos is seen at its start, along it and at its end, not raced through', () => {
    const m = moves(plan([leg(way(roads['long drive'].concat([[400_000, 0]]), 25))], [], { hide: 0 })!), go = m.map((s) => [s.run!.go[0], s.run!.go[s.run!.go.length - 1]]);
    expect(m.length).toBeGreaterThan(1); expect(go[0][0]).toBe(0); expect(go[go.length - 1][1]).toBeCloseTo(1, 4); for (let i = 1; i < go.length; i++) expect(go[i][0]).toBeGreaterThan(go[i - 1][1]);
  });
  it('sets off and pulls up without a jump in speed', () => {
    expect(glide(0)).toBe(0); expect(glide(1)).toBe(1); let was = 0;
    for (let i = 1; i <= 200; i++) { const v = glide(i / 200) - glide((i - 1) / 200); expect(v).toBeGreaterThanOrEqual(0); expect(Math.abs(v - was)).toBeLessThan(0.0003); was = v; }
  });
  it('15 to 30 seconds, whatever the trip', () => {
    const p = outAndBack(60), many = Array.from({ length: 9 }, (_, i) => stop(`S${i}`, [HOME[0], p[60 + i * 150].lat], p[60 + i * 150].t, { media: [photo(`p${i}`)] }));
    for (const f of [plan([leg(p)])!, plan([leg(p)], many)!, plan([leg(p)], many.map((s) => ({ ...s, media: [] })))!]) { expect(f.ms).toBeGreaterThanOrEqual(15_000); expect(f.ms).toBeLessThanOrEqual(30_000); expect(f.ms).toBe(f.scenes.reduce((s, x) => s + x.ms, 0)); expect(f.scenes[0]).toMatchObject({ kind: 'map', title: true }); expect(f.scenes[f.scenes.length - 1].kind).toBe('end'); }
  });
});

// Kara: "the street lights are off and then the street lights come on as you go … and then at the end it's your little footsteps or the line of your car"
describe('street lamps and footprints', () => {
  const walk = (km: number) => leg(outAndBack(km, 1.4), { mode: 'walk' });
  it('a drive has a few lamps beside the way, in the order they are reached, and no footprints', () => {
    for (const s of moves(plan([leg(outAndBack(28))])!)) {
      const l = s.run!.lamps!, at = l.filter((_, i) => i % 4 === 2); expect(at.length).toBeGreaterThan(3); expect(at.length).toBeLessThan(40); expect([...at].sort((a, b) => a - b)).toEqual(at);
      expect(s.run!.glow).toBeGreaterThan(0); expect(s.run!.feet).toBeUndefined();
    }
  });
  it('a walk ends in footprints, and never one, nor a lamp, inside the hidden circle however it is chosen', () => {
    const hid = hideZone(HOME, 500, HIDE);
    for (const l of [walk(9), leg(outAndBack(12))]) for (const s of moves(plan([l])!)) {
      if (l.mode === 'walk') expect(s.run!.feet!.length).toBeGreaterThan(8);
      for (const list of [s.run!.lamps!, s.run!.feet ?? []]) for (let i = 0; i < list.length; i += 4) expect(haversine(fromGround(s.ground, list[i], list[i + 1]), hid.c)).toBeGreaterThan(hid.r - 1);
    }
  });
  it('for a still map they are simply lit; a flight has none', () => { expect(moves(plan([leg(outAndBack(20))], [], { motion: { still: true } })!)[0].run!.glow).toBe(0); });
});

test('nothing they named or wrote is in it until they say so: not the trip’s name, a stop’s, a photo’s words or where they flew', () => {
  const legs = [leg(outAndBack(12)), leg([], { id: 'f', ord: 2, mode: 'flight', role: 'passenger', start: T0 + 9e6, end: T0 + 12e6, from: { name: 'Adelaide', lonlat: [138.5, -34.9] }, to: { name: 'Mum in Perth', lonlat: [115.9, -31.9] } })];
  const stops = [stop('Where we met', [138.6, -34.83], T0 + 600_000, { media: [{ ...photo('p'), caption: 'our secret beach' }] })];
  const said = (o: object) => JSON.stringify(plan(legs, stops, { hide: 0, ...o })!.scenes), words = /Where we met|secret beach|Mum in Perth|Example Street/;
  expect(said({ ownWords: undefined, title: FILM_TITLE })).not.toMatch(words); expect(said({ ownWords: undefined, title: ' ' })).toContain('Took the long way');
  for (const w of ['Where we met', 'Mum in Perth']) expect(said({ ownWords: true })).toContain(w);
  expect(hasOwnWords(legs, stops)).toBe(true); expect(hasOwnWords([legs[0]], [stop('x', null, T0, { name: null })])).toBe(false);
  const page = require('fs').readFileSync(require('path').join(__dirname, '../../app/trip/film.tsx'), 'utf8');
  expect(page).toContain('useState(FILM_TITLE)'); expect(page).toContain('[ownWords, setOwnWords] = useState(false)'); expect(page).toContain('Call it “${story.board.name}”');
});

test('the way in the film begins and ends the same way on from a square of the ground, not where the hidden circle does, and nothing is drawn over a gap', () => {
  const f = plan([leg(outAndBack(16))])!, z = hideZone(HOME, 500, HIDE), ends = moves(f).flatMap((s) => { const p = s.run!.pts, n = p.length; return [fromGround(s.ground, p[0], p[1]), fromGround(s.ground, p[n - 3], p[n - 2])]; });
  expect(ends.length).toBeGreaterThan(1);
  const close = ends.filter((p) => haversine(p, HOME) < 8000); expect(close.length).toBeGreaterThan(0);
  // the road runs dead straight, 75 m from one position to the next: the end is within one of so far on from the edge of a square (core/hidden.ts), and well past the circle
  for (const p of close) { const k = (p[1] - ON_M / 111_195) / 0.02; expect(Math.abs(k - Math.round(k)) * 0.02 * 111_195).toBeLessThan(100); expect(haversine(z.c, p)).toBeGreaterThan(z.r); }
  const pts = outAndBack(20).slice(0, 267), lost = pts.filter((_, i) => i < 100 || i > 106); // 450 m and more with nothing recorded
  const lat = (i: number) => pts[i].lat, over = drawn(plan([leg(lost)])!).filter((p) => p[1] > lat(100) + 0.0004 && p[1] < lat(106) - 0.0004 && Math.abs(p[0] - HOME[0]) < 1e-5);
  expect(over).toEqual([]);
});
test('with something to hide and no number to hide it with, there is no film', () => {
  expect(plan([leg(outAndBack(12))], [], { secret: null })).toBeNull(); expect(plan([leg(outAndBack(12))], [], { secret: null, hide: 0 })).not.toBeNull();
});
