import { LonLat, haversine } from '../geo';
import { FILM, Film, FilmMap, HIDE_CHOICES, MAP_CREDIT, Scene, filmPlan, hideZone, onMap } from '../tripFilm';
import { StoryLeg, StoryStop, TrackPoint, buildTimeline } from '../tripStory';

const T0 = Date.UTC(2027, 5, 4, 0, 0), ADL = 'Australia/Adelaide', HOME: LonLat = [138.6, -34.9];
/** out from home for `km`, and back again */
const outAndBack = (km: number, v = 15): TrackPoint[] => { const n = Math.round((km * 1000) / (v * 5)); return Array.from({ length: n * 2 + 1 }, (_, i) => ({ seg: 0, t: T0 + i * 5000, lon: HOME[0], lat: HOME[1] + ((i <= n ? i : 2 * n - i) * v * 5) / 111_195, acc: 6 })); };
const leg = (points: TrackPoint[], more: Partial<StoryLeg> = {}): StoryLeg => ({ id: 'l', ord: 0, source: 'recorded', status: 'completed', mode: 'car', role: 'driver', title: 'Home, 12 Example Street to Aldinga', start: points[0].t, end: points[points.length - 1].t, startTz: ADL, endTz: ADL, points, meters: 1, movingMs: 1, journeyId: 'j', ...more });
const stop = (id: string, lonlat: LonLat | null, t: number, more: Partial<StoryStop> = {}): StoryStop => ({ id, ord: 0, start: t, end: t + 60_000, tz: ADL, lonlat, name: id, source: 'manual', journeyId: 'j', media: [], ...more });
const photo = (id: string, credit: string | null = null) => ({ id, kind: 'photo' as const, uri: `file:///${id}.jpg`, importedAt: 1, takenAt: null, credit });
const plan = (legs: StoryLeg[], stops: StoryStop[] = [], o: Partial<Parameters<typeof filmPlan>[1]> = {}) => filmPlan(buildTimeline(legs, stops), { title: 'A day out', hide: 500, spots: [], tz: ADL, locale: 'en-AU', color: () => '#123456', distance: (m) => `${(m / 1000).toFixed(1)} km`, minutes: (ms) => `${Math.round(ms / 60_000)} min`, ...o });
/** back from a place on the picture to a place on the earth */
const place = (m: FilmMap, x: number, y: number): LonLat => { const s = 512 * 2 ** m.zoom, my = (1 - Math.asinh(Math.tan((m.center[1] * Math.PI) / 180)) / Math.PI) / 2; return [m.center[0] + ((x - FILM.dp / 2) / s) * 360, (Math.atan(Math.sinh(Math.PI * (1 - 2 * (my + (y - FILM.tall / 2) / s)))) * 180) / Math.PI]; };
const drawn = (f: Film): LonLat[] => f.scenes.flatMap((s) => (s.kind === 'move' ? Array.from({ length: s.line.length / 3 }, (_, i) => place(f.maps[s.map], s.line[i * 3], s.line[i * 3 + 1])) : s.kind === 'say' && s.at ? [place(f.maps[s.map], ...s.at)] : []));
const moves = (f: Film) => f.scenes.filter((s): s is Extract<Scene, { kind: 'move' }> => s.kind === 'move');

describe('home stays out of the video', () => {
  it('by default, nothing drawn is within 500 m of where it starts and ends', () => {
    const f = plan([leg(outAndBack(8))])!;
    expect(f.hidden.line).toBe(true);
    expect(drawn(f).length).toBeGreaterThan(20);
    expect(Math.min(...drawn(f).map((p) => haversine(p, HOME)))).toBeGreaterThanOrEqual(500 - 15);
  });
  it('the hidden circle covers the distance promised, isn’t centred on the door, and never moves', () => {
    for (const s of [HOME, [115.2, -8.5], [-0.1, 51.5], [25, 69]] as LonLat[]) for (const r of [500, 2000]) {
      const z = hideZone(s, r), off = haversine(z.c, s);
      expect(off).toBeGreaterThan(r * 0.35); expect(off + r).toBeLessThanOrEqual(z.r * 1.01);
      expect(hideZone(s, r)).toEqual(z);
    }
  });
  it('stops, photos and names there go too, even a stop that doesn’t know where it was', () => {
    const p = outAndBack(8), f = plan([leg(p)], [stop('Our place', [138.6005, -34.9003], T0 + 10_000, { media: [photo('door')] }), stop('Letterbox', null, T0 + 15_000), stop('Lookout', [HOME[0], p[107].lat], p[107].t, { media: [photo('view', 'Photo: A. Person · CC BY 4.0')] })])!;
    expect(f.hidden).toMatchObject({ stops: 2, photos: 1 });
    const all = JSON.stringify(f);
    expect(all).not.toMatch(/Our place|Letterbox|door/); expect(all).toMatch(/Lookout/);
  });
  it('and so is anywhere they often start or finish, in the middle of it', () => {
    const work: LonLat = [HOME[0], HOME[1] + 4000 / 111_195], f = plan([leg(outAndBack(8))], [], { spots: [work] })!;
    expect(Math.min(...drawn(f).map((p) => haversine(p, work)))).toBeGreaterThanOrEqual(500 - 15);
    expect(moves(f).length).toBeGreaterThan(1); // never joined up across what is hidden
  });
  it('a walk that never leaves the garden has nothing to show, unless the person says so', () => {
    const p = outAndBack(0.05, 1);
    expect(plan([leg(p, { mode: 'walk' })])).toBeNull();
    expect(moves(plan([leg(p, { mode: 'walk' })], [], { hide: 0 })!)).toHaveLength(1);
  });
  it('journey names, addresses and clock times are never in it', () => {
    for (const hide of HIDE_CHOICES) { const x = JSON.stringify(plan([leg(outAndBack(12))], [], { hide })!.scenes.map((s) => ('head' in s ? s : null))); expect(x).not.toMatch(/Example Street|Aldinga|\d\d:\d\d/); }
  });
});

describe('honest pictures', () => {
  it('credits are on the photo and at the end, with the map’s own', () => {
    const p = outAndBack(8), credit = 'Photo: A. Person · CC BY 4.0', f = plan([leg(p)], [stop('Lookout', [HOME[0], p[100].lat], p[100].t, { media: [photo('a', credit), photo('b', credit)] })])!;
    expect(f.scenes.filter((s) => s.kind === 'photo').map((s) => (s as any).credit)).toEqual([credit, credit]);
    const end = f.scenes[f.scenes.length - 1] as Extract<Scene, { kind: 'end' }>;
    expect(end.lines.filter((l) => l === credit)).toHaveLength(1); expect(end.lines).toContain(MAP_CREDIT);
  });
  it('a lost signal is said, and never drawn across', () => {
    const a = outAndBack(8), half = a.slice(0, 60), rest = a.slice(90).map((x) => ({ ...x, t: x.t + 20 * 60_000 })), f = plan([leg([...half, ...rest])])!;
    expect(f.scenes.filter((s) => s.kind === 'say').map((s) => [(s as any).head, (s as any).sub])).toEqual([['Nothing recorded here', 'for 23 min']]);
    expect(moves(f)).toHaveLength(2);
  });
  it('a flight is dashed and called an illustration; a ferry has its own marker and words', () => {
    const fl = leg(outAndBack(1), { id: 'f', source: 'manual', mode: 'flight', points: [], from: { name: 'Adelaide', lonlat: [138.53, -34.95] }, to: { name: 'Bali', lonlat: [115.17, -8.75] } });
    const m = moves(plan([fl], [], { hide: 0 })!)[0];
    expect(m).toMatchObject({ dashed: true, sprite: null, head: 'Adelaide to Bali' }); expect(m.sub).toMatch(/illustration/);
    expect(moves(plan([fl])!)).toHaveLength(1); // it ends at the airport, not at home
    expect(plan([fl], [], { spots: [[115.17, -8.75]] })).toBeNull();
    const p = outAndBack(8);
    expect(moves(plan([leg(p, { parts: [{ id: 'x', start: p[0].t, end: p[p.length - 1].t, mode: 'ferry', role: 'passenger' }] })])!)[0]).toMatchObject({ sprite: 'ferry', head: 'On a ferry' });
  });
  it('videos go in as a still, a missing one not at all, and what doesn’t fit is counted', () => {
    const p = outAndBack(8), many = Array.from({ length: 6 }, (_, i) => photo(`p${i}`)), f = plan([leg(p)], [
      stop('A', [HOME[0], p[60].lat], p[60].t, { media: [{ ...photo('v'), kind: 'video', poster: 'file:///still.jpg' }, { ...photo('gone'), missing: true }] }), stop('B', [HOME[0], p[100].lat], p[100].t, { media: many })])!;
    const pics = f.scenes.filter((s) => s.kind === 'photo') as Extract<Scene, { kind: 'photo' }>[];
    expect(pics.map((s) => s.uri)).toEqual(['file:///still.jpg', ...many.slice(0, 4).map((m) => m.uri)]);
    expect(pics[0].credit).toBe('A still from a video'); expect(f.leftOut).toEqual({ photos: 2, videos: 1 });
  });
  it('stays short, starts with the title, and everything lands inside its picture', () => {
    const f = plan([leg(outAndBack(60))])!;
    expect(f.scenes[0]).toMatchObject({ kind: 'title', head: 'A day out' });
    expect(f.ms).toBeLessThan(90_000); expect(f.ms).toBe(f.scenes.reduce((s, x) => s + x.ms, 0));
    for (const m of moves(f)) for (let i = 0; i < m.line.length; i += 3) { expect(m.line[i]).toBeGreaterThanOrEqual(0); expect(m.line[i]).toBeLessThanOrEqual(FILM.dp); expect(m.line[i + 1]).toBeGreaterThan(80); expect(m.line[i + 1]).toBeLessThan(FILM.tall); }
  });
  it('places land where the map draws them, across the date line too', () => {
    expect(onMap({ center: [179.9, 0], zoom: 6 }, [-179.9, 0])[0]).toBeCloseTo(180 + (0.2 / 360) * 512 * 64, 3);
    expect(onMap({ center: HOME, zoom: 12 }, HOME)).toEqual([180, 320]);
  });
});
