import { dedupePoints, directionLegs, directionPoints, draftLine, estimate, routePoints, trackLength } from '../adventures';
import { haversine, LonLat } from '../geo';
import { SAMPLE_ADVENTURES } from '../../data/sampleAdventures';
import { HIDE, m as metres } from './helpers';

const curated = require('../../data/curatedPlaces.json');
const reviewed = new Set((Array.isArray(curated) ? curated : curated.places).filter((p: any) => p.reviewed).map((p: any) => p.id));

describe('sample shared adventures', () => {
  test('are labelled samples, built only from places with reviewed photos', () => {
    expect(SAMPLE_ADVENTURES.length).toBeGreaterThanOrEqual(3);
    for (const a of SAMPLE_ADVENTURES) {
      expect(a.sample).toBe(true);
      expect(a.credit).toMatch(/sample/i);
      expect(reviewed.has(a.heroPhotoId)).toBe(true);
      for (const s of a.stops) expect(reviewed.has(s.photoId)).toBe(true);
      expect(a.cautions.length).toBeGreaterThan(0);
    }
    expect(new Set(SAMPLE_ADVENTURES.map((a) => a.theme))).toEqual(new Set(['hills', 'coast', 'nature']));
  });

  test('estimates are believable half-day to day outings', () => {
    for (const a of SAMPLE_ADVENTURES) {
      const e = estimate(a);
      expect(e.km).toBeGreaterThan(10);
      expect(e.km).toBeLessThan(120);
      expect(e.totalMin).toBeGreaterThan(90);
      expect(e.totalMin).toBeLessThan(8 * 60);
    }
  });

  test('a loop comes back to its start; skipping an optional stop shortens it', () => {
    const loop = SAMPLE_ADVENTURES.find((a) => a.loop)!;
    const pts = routePoints(loop);
    expect(pts[pts.length - 1]).toEqual(loop.start.lonlat);
    const opt = loop.stops.find((s) => s.optional)!;
    expect(estimate(loop, new Set([opt.id])).totalMin).toBeLessThan(estimate(loop).totalMin);
  });

  test('a stop reached on foot is not driven to, but its time still counts', () => {
    const falls = SAMPLE_ADVENTURES.find((a) => a.stops.some((s) => s.onFoot))!;
    const foot = falls.stops.find((s) => s.onFoot)!;
    expect(directionPoints(falls)).not.toContainEqual(foot.lonlat);
    expect(routePoints(falls)).toContainEqual(foot.lonlat);
    expect(estimate(falls).stopMin).toBeGreaterThanOrEqual(foot.stopMin);
  });

  test('scenic stretches are given to Google Maps as waypoints, in order', () => {
    const loop = SAMPLE_ADVENTURES.find((a) => a.id === 'adv:hills-summit-loop')!;
    const pts = directionPoints(loop);
    const via = loop.stops[0].via!;
    const i = pts.findIndex((p) => p === via[0] || (p[0] === via[0][0] && p[1] === via[0][1]));
    expect(i).toBeGreaterThan(0);
    expect(pts[i + 1]).toEqual(via[1]);
    expect(pts.slice(-3, -1)).toEqual(loop.returnVia);
  });
});

describe('Google Maps legs', () => {
  const line = (n: number): LonLat[] => Array.from({ length: n }, (_, i) => metres(i * 500, 0));

  test('short routes are one leg; every point is kept, in order', () => {
    const pts = line(6);
    const legs = directionLegs(pts);
    expect(legs).toHaveLength(1);
    expect([...legs[0].waypoints, legs[0].destination]).toEqual(pts);
  });

  test('long routes are split into legs of at most nine waypoints, never dropping a point', () => {
    for (const n of [10, 11, 20, 23]) {
      const pts = line(n);
      const legs = directionLegs(pts);
      for (const l of legs) expect(l.waypoints.length).toBeLessThanOrEqual(9);
      expect(legs.flatMap((l) => [...l.waypoints, l.destination])).toEqual(pts);
    }
  });

  test('the mobile-web limit of three waypoints works the same way', () => {
    const pts = line(9);
    const legs = directionLegs(pts, 3);
    expect(legs.every((l) => l.waypoints.length <= 3)).toBe(true);
    expect(legs.flatMap((l) => [...l.waypoints, l.destination])).toEqual(pts);
  });

  test('the same place twice is given once', () => {
    expect(dedupePoints([[0, 0], [0.0001, 0], [0.01, 0]])).toHaveLength(2);
  });
});

describe('private drafts from a journey', () => {
  const track: LonLat[] = Array.from({ length: 301 }, (_, i) => metres(i * 50, (i % 10) * 3)); // 15 km

  test('trimming removes the chosen distance from each end (home and the finish are not shown)', () => {
    const l = draftLine({ secret: HIDE, track, trimStartM: 800, trimEndM: 600 })!;
    expect(l).not.toBeNull();
    expect(haversine(l[0], track[0])).toBeGreaterThanOrEqual(790);
    expect(haversine(l[l.length - 1], track[track.length - 1])).toBeGreaterThanOrEqual(590);
    expect(trackLength(l)).toBeLessThan(trackLength(track) - 1300);
  });

  test('the shared line is simplified: far fewer points than the recording', () => {
    const straight: LonLat[] = Array.from({ length: 200 }, (_, i) => metres(i * 25, 0));
    expect(draftLine({ secret: HIDE, track: straight, trimStartM: 0, trimEndM: 0 })!.length).toBe(2);
  });

  test('too little left to share: no draft', () => {
    expect(draftLine({ secret: HIDE, track, trimStartM: 7500, trimEndM: 7000 })).toBeNull();
    expect(draftLine({ secret: HIDE, track: track.slice(0, 1), trimStartM: 0, trimEndM: 0 })).toBeNull();
  });

  test('a draft gives Google Maps at most ten points along its line', () => {
    const l = draftLine({ secret: HIDE, track, trimStartM: 0, trimEndM: 0 })!;
    const a = { ...SAMPLE_ADVENTURES[0], line: l, draft: true, sample: false };
    const pts = directionPoints(a);
    expect(pts.length).toBeLessThanOrEqual(10);
    expect(pts[0]).toEqual(l[0]);
    expect(pts[pts.length - 1]).toEqual(l[l.length - 1]);
  });
});

describe('replacing a private endpoint with a public place', () => {
  const track: LonLat[] = Array.from({ length: 101 }, (_, i) => metres(i * 50, 0)); // 5 km east
  test('the route then starts at the track point nearest the place', () => {
    const { trimToPlace } = require('../adventures');
    const m = trimToPlace(track, metres(1000, 120), false);
    expect(m).toBeCloseTo(1000, -1);
    const l = draftLine({ secret: HIDE, track, trimStartM: m, trimEndM: 0, startPublic: true })!;
    expect(haversine(l[0], metres(1000, 0))).toBeLessThan(60);
    expect(trimToPlace(track, metres(4000, 0), true)).toBeCloseTo(1000, -1);
  });
  test('a place the route never passes near is refused', () => {
    const { trimToPlace } = require('../adventures');
    expect(trimToPlace(track, metres(1000, 2000), false)).toBeNull();
  });
});
