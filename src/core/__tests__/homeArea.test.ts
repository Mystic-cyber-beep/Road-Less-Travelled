/** Walks now begin at the front door, so anything shared from one must leave the home area out. Made-up places only. */
import { draftLine } from '../adventures';
import { LonLat, haversine, lerp } from '../geo';
import { awayFromHome } from '../homeArea';
import { FILM, MapScene, filmPlan, fromGround } from '../tripFilm';
import { buildTimeline } from '../tripStory';
import { sharedLine } from '../../services/stamp';
import { HIDE, m } from './helpers';

const HOME = m(0, 0), T0 = Date.UTC(2027, 5, 4, 0, 0);
/** a way through these corners, a point every 8 m or so, as a walk is recorded */
const way = (...c: [number, number][]): LonLat[] => {
  const out: LonLat[] = [m(...c[0])];
  for (let i = 1; i < c.length; i++) { const a = m(...c[i - 1]), b = m(...c[i]), n = Math.max(1, Math.ceil(haversine(a, b) / 8)); for (let k = 1; k <= n; k++) out.push(lerp(a, b, k / n)); }
  return out;
};
const nearest = (l: LonLat[]) => Math.min(...l.map((p) => haversine(p, HOME)));
/** also between the corners, which is what is drawn */
const dense = (l: LonLat[]) => l.flatMap((p, i) => (i ? Array.from({ length: 50 }, (_, k) => lerp(l[i - 1], p, (k + 1) / 50)) : [p]));
const outAndBack = way([0, 0], [4500, 0], [4500, 3600], [0, 3600], [0, 0]);
/** off one way, back past the front gate half way through, and off again */
const pastTheDoor = way([0, 0], [4400, 0], [4400, 2900], [0, 2900], [0, 15], [-4500, 15], [-4500, -3300], [0, -3300], [0, 0]);
const endsAway = way([0, 0], [4400, 0], [4400, 2900], [0, 2900], [0, 15], [-3000, 15]);

describe('a walk from the front door', () => {
  for (const [name, track] of Object.entries({ outAndBack, pastTheDoor, endsAway })) {
    test(`${name}: nothing on a video is within 500 m of home`, () => {
      const points = track.map(([lon, lat], i) => ({ seg: 0, t: T0 + i * 6000, lon, lat, acc: 6 }));
      const film = filmPlan(buildTimeline([{ id: 'l', ord: 0, source: 'recorded', status: 'completed', mode: 'walk', role: 'driver', title: 'Walk', start: T0, end: points[points.length - 1].t, startTz: 'UTC', endTz: 'UTC', points, meters: 1, movingMs: 1, journeyId: 'j' }] as any, []),
        { title: 'A walk', hide: 500, secret: HIDE, spots: [], look: 'gulf', tz: 'UTC', locale: 'en-AU', distance: String, minutes: String })!;
      const drawn: LonLat[] = [];
      for (const s of film.scenes) {
        if (s.kind === 'photo' || !s.ground) continue;
        for (const l of s.lines) for (let i = 0; i < l.pts.length; i += 2) drawn.push(fromGround(s.ground, l.pts[i], l.pts[i + 1]));
        const run = (s as MapScene).run;
        if (s.kind === 'map' && run) for (let i = 0; i < run.pts.length; i += 3) drawn.push(fromGround(s.ground, run.pts[i], run.pts[i + 1]));
      }
      expect(FILM.cell).toBeGreaterThan(0); expect(drawn.length).toBeGreaterThan(10);
      expect(nearest(drawn)).toBeGreaterThan(485);
    });

    test(`${name}: nor on a postcard's line, each part drawn by itself`, () => {
      const parts = awayFromHome(track, [], HIDE);
      expect(parts.length).toBeGreaterThan(0);
      for (const p of parts) expect(nearest(dense([...sharedLine(p)!.at]))).toBeGreaterThan(390); // the line is smoothed by up to 100 m
      expect(nearest(parts.flat())).toBeGreaterThan(499);
    });

    test(`${name}: nor in a route made to share`, () => {
      const line = draftLine({ secret: HIDE, track, trimStartM: 500, trimEndM: 500 })!;
      expect(line).not.toBeNull();
      expect(nearest(dense(line))).toBeGreaterThan(450);
    });
  }

  test('a usual spot in the middle is left out as well, and a phone that lost its signal draws no line across home', () => {
    const work = m(4500, 1800);
    for (const p of awayFromHome(outAndBack, [work], HIDE).flat()) expect(haversine(p, work)).toBeGreaterThan(499);
    const gap = [...way([-6000, 0], [-3000, 0]), ...way([3000, 0], [6000, 0])];
    for (const p of awayFromHome(gap, [HOME], HIDE)) expect(nearest(dense(p))).toBeGreaterThan(499);
  });

  test('starting at a public place close to home keeps the route from there', () => {
    const track = way([0, 0], [3000, 0]), line = draftLine({ secret: HIDE, track, trimStartM: 200, trimEndM: 0, startPublic: true })!;
    expect(haversine(line[0], m(200, 0))).toBeLessThan(15);
  });

  test('a walk about the house has nothing to share', () => {
    const track = way([0, 0], [200, 0], [200, 200], [0, 0]);
    expect(awayFromHome(track, [], HIDE)).toEqual([]);
    expect(draftLine({ secret: HIDE, track, trimStartM: 500, trimEndM: 500 })).toBeNull();
  });
});
