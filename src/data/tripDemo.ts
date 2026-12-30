import type { LonLat } from '../core/geo';
import { haversine } from '../core/geo';
import type { Media, TrackPoint } from '../core/tripStory';
import { toUtc } from '../core/tripTime';
import type { TripLeg, TripStop, TripStory } from '../services/tripStories';
import { SampleRoad, roadLine } from './sampleRoads';
import { DRIVE_PHOTOS } from './drivePhotos.generated';

/**
 * A made-up trip for trying the player (test builds only, config/release.ts SHOW.trips). Nobody took
 * it: the days and times are invented. The roads are real public ones between well-known places (sampleRoads.ts).
 * It lives only in memory, so it can never reach anyone's journeys, totals or backup. Its pictures
 * are ones the app already shows, with their credit, each at the place it really shows. Its one video
 * is a moving pattern made for this app, and says so.
 */
const ADL = 'Australia/Adelaide', DPS = 'Asia/Makassar';
export const DEMO_NAME = 'Hills to Bali (made-up demo)';
const NOTE = 'Made up for testing';

/** Along a real road at a steady pace, a fix every four seconds. `from` and `to`: the part of it, 0 to 1. */
function along(road: SampleRoad, t0: number, mps: number, { from = 0, to = 1, back = false } = {}): TrackPoint[] {
  const r = roadLine(road, back), start = r.meters * from, n = Math.floor((r.meters * (to - from)) / (mps * 4));
  return Array.from({ length: n + 1 }, (_, k) => { const [lon, lat] = r.at(start + k * mps * 4); return { seg: 0, t: t0 + k * 4000, lon, lat, acc: 8 }; });
}
/** Through the terminal: no road, so a short wander on foot. */
function wander(way: LonLat[], t0: number, mps: number): TrackPoint[] {
  const out: TrackPoint[] = [];
  let t = t0;
  way.slice(1).forEach((b, i) => { const a = way[i], n = Math.max(1, Math.round(haversine(a, b) / (mps * 4))); for (let k = 0; k < n; k++, t += 4000) out.push({ seg: 0, t, lon: a[0] + ((b[0] - a[0]) * k) / n, lat: a[1] + ((b[1] - a[1]) * k) / n, acc: 8 }); });
  return out;
}
const rest = (p: TrackPoint, min: number): TrackPoint[] =>
  Array.from({ length: min * 6 }, (_, i) => ({ seg: p.seg, t: p.t + (i + 1) * 10_000, lon: p.lon + ((i % 3) - 1) * 0.00003, lat: p.lat + ((i % 2) - 0.5) * 0.00004, acc: 10 }));
const end = (p: TrackPoint[]) => p[p.length - 1];
const at = (day: string, clock: string, tz: string) => toUtc(day, clock, tz)!;

export function demoStory(): TripStory {
  const [d1, d2, d3] = ['2026-06-04', '2026-06-05', '2026-06-06'];
  const moved = (p: TrackPoint[]) => p.reduce((s, x, i) => { const q = p[i - 1]; return q && x.seg === q.seg && x.t - q.t === 4000 ? { m: s.m + haversine([q.lon, q.lat], [x.lon, x.lat]), ms: s.ms + x.t - q.t } : s; }, { m: 0, ms: 0 });
  let ord = 0;
  const leg = (id: string, title: string, points: TrackPoint[], more: Partial<TripLeg>): TripLeg => {
    const m = moved(points);
    return { id, ord: ord++, source: 'demo', status: 'completed', mode: 'car', role: 'driver', title, start: points[0]?.t ?? null, end: points.length ? end(points).t : null, startTz: ADL, endTz: ADL, points, meters: m.m, movingMs: m.ms, journeyId: id, note: NOTE, purpose: 'adventure', ...more };
  };
  const stop = (id: string, name: string, p: TrackPoint, min: number, journeyId: string, tz: string, media: Media[]): TripStop =>
    ({ id, ord: ord++, start: p.t, end: p.t + min * 60_000, tz, lonlat: [p.lon, p.lat], name, source: 'demo', journeyId, media, kept: true });
  const pic = (id: string, uri: string | number, caption: string, credit: string, creditUrl: string): Media => ({ id, kind: 'photo', uri, caption, credit, creditUrl, importedAt: at(d3, '20:00', DPS), takenAt: null });

  const clip: Media = { id: 'demo-v1', kind: 'video', uri: require('../../assets/demo/clip.mp4'), poster: require('../../assets/demo/clip-still.jpg'), durationMs: 6000, caption: 'A moving pattern made for this app, to try videos. Not a real place.', importedAt: at(d3, '20:00', DPS), takenAt: null };

  // Thursday: up to the lookout, on to the airport (with a stretch the phone missed), and away
  const up = along('up', at(d1, '09:10', ADL), 13);
  const look = rest(end(up), 25);
  const down = along('back', end(look).t + 10_000, 14, { to: 0.62 });
  const city = along('city', end(down).t + 9 * 60_000, 14);
  const lofty = DRIVE_PHOTOS.find((p) => /mount lofty/i.test(p.file));
  const airport = wander([[138.5372, -34.9453], [138.5362, -34.9461], [138.5349, -34.9466], [138.5337, -34.9462]], end(city).t + 22 * 60_000, 1.2);
  // that evening: a ride to Ubud
  const ride = along('ride', at(d1, '21:20', DPS), 11);
  // Friday: the ridge on foot, then a bus out and a stop with no pictures
  const ridge1 = along('ridge', at(d2, '07:15', DPS), 1.25);
  const sit = rest(end(ridge1), 12);
  const ridge2 = along('ridge', end(sit).t + 10_000, 1.3, { back: true });
  const bus1 = along('bus', at(d2, '11:05', DPS), 9);
  const wait = rest(end(bus1), 14);
  const bus2 = along('bus', end(wait).t + 10_000, 9, { back: true });
  const back = along('ride', at(d3, '09:30', DPS), 11, { back: true });

  const bali = { startTz: DPS, endTz: DPS };
  const legs: TripLeg[] = [
    leg('demo-drive', 'Over the hills to the airport', [...up, ...look, ...down, ...city], { mode: '4wd' }),
    leg('demo-airport', 'Through the airport', airport, { mode: 'walk' }),
    leg('demo-flight', 'Adelaide to Bali', [], { source: 'manual', mode: 'flight', role: 'passenger', flightNo: null, start: at(d1, '14:40', ADL), end: at(d1, '18:55', DPS), startTz: ADL, endTz: DPS, from: { name: 'Adelaide Airport', lonlat: [138.5337, -34.9462] }, to: { name: 'Bali airport, Denpasar', lonlat: [115.1668, -8.7462] }, journeyId: null }),
    leg('demo-ride', 'Ride to Ubud', ride, { ...bali, mode: 'taxi', role: 'passenger' }),
    leg('demo-ridge', 'Campuhan ridge', [...ridge1, ...sit, ...ridge2], { ...bali, mode: 'walk' }),
    leg('demo-bus', 'Bus north of Ubud', [...bus1, ...wait, ...bus2], { ...bali, mode: 'bus', role: 'passenger' }),
    leg('demo-back', 'Back to the airport', back, { ...bali, mode: 'taxi', role: 'passenger' }),
    leg('demo-home', 'Bali to Adelaide', [], { source: 'manual', status: 'planned', mode: 'flight', role: 'passenger', start: at(d3, '20:15', DPS), end: null, startTz: DPS, endTz: ADL, from: { name: 'Bali airport, Denpasar', lonlat: [115.1668, -8.7462] }, to: { name: 'Adelaide Airport', lonlat: [138.5337, -34.9462] }, journeyId: null }),
  ];
  const stops: TripStop[] = [
    stop('demo-s1', 'Mount Lofty lookout', end(up), 25, 'demo-drive', ADL, lofty ? [pic('demo-p1', lofty.image, lofty.caption, `${lofty.author} · ${lofty.licence}`, lofty.page)] : []),
    stop('demo-s2', 'Campuhan Ridge Walk', end(ridge1), 12, 'demo-ridge', DPS, [clip]),
    stop('demo-s3', 'A roadside stop', end(bus1), 14, 'demo-bus', DPS, []),
  ];
  return { demo: true, board: { id: 'demo', name: DEMO_NAME, startsAt: Date.UTC(2026, 5, 4), endsAt: Date.UTC(2026, 5, 6), region: 'Bali' }, info: { boardId: 'demo', tz: DPS, stopMin: 10, startedAt: null, finishedAt: null }, legs, stops, loose: [] };
}
