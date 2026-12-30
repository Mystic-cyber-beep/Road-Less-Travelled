import type { LonLat } from '../core/geo';
import { haversine } from '../core/geo';
import type { Media, TrackPoint } from '../core/tripStory';
import { toUtc } from '../core/tripTime';
import type { TripLeg, TripStop, TripStory } from '../services/tripStories';
import { DRIVE_PHOTOS } from './drivePhotos.generated';

/**
 * A made-up trip for trying the player (test builds only, config/release.ts SHOW.trips). Nobody took
 * it: the lines are invented between well-known public places and are not real roads or real times.
 * It lives only in memory, so it can never reach anyone's journeys, totals or backup. Its pictures
 * are ones the app already shows, with their credit, each at the place it really shows. Its one video
 * is a moving pattern made for this app, and says so.
 */
const ADL = 'Australia/Adelaide', DPS = 'Asia/Makassar';
export const DEMO_NAME = 'Hills to Bali (made-up demo)';
const NOTE = 'Made up for testing';

/** A smooth wander through these places at a steady pace, a fix every four seconds. */
function wander(way: LonLat[], t0: number, mps: number, seg = 0): TrackPoint[] {
  const line: LonLat[] = [];
  for (let i = 0; i < way.length - 1; i++) {
    const [a, b, c, d] = [way[Math.max(0, i - 1)], way[i], way[i + 1], way[Math.min(way.length - 1, i + 2)]];
    for (let k = 0; k < 24; k++) {
      const u = k / 24, f = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * u + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u * u + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * u ** 3);
      line.push([f(0), f(1)]);
    }
  }
  line.push(way[way.length - 1]);
  const out: TrackPoint[] = [], step = mps * 4;
  let run = 0, next = 0, n = 0;
  for (let i = 1; i < line.length; i++) {
    const d = haversine(line[i - 1], line[i]);
    while (d > 0 && next <= run + d) {
      const k = (next - run) / d;
      out.push({ seg, t: t0 + n++ * 4000, lon: line[i - 1][0] + (line[i][0] - line[i - 1][0]) * k, lat: line[i - 1][1] + (line[i][1] - line[i - 1][1]) * k, acc: 8 });
      next += step;
    }
    run += d;
  }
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
  const up = wander([[138.7289, -34.9222], [138.7262, -34.936], [138.7205, -34.951], [138.714, -34.965], [138.7085, -34.9785]], at(d1, '09:10', ADL), 13);
  const look = rest(end(up), 25);
  const down = wander([[138.7085, -34.9785], [138.7068, -34.987], [138.7025, -34.9955], [138.688, -34.991], [138.672, -34.981]], end(look).t + 10_000, 16);
  const city = wander([[138.6445, -34.9618], [138.622, -34.9642], [138.596, -34.9648], [138.574, -34.958], [138.552, -34.948], [138.5372, -34.9453]], end(down).t + 9 * 60_000, 14);
  const lofty = DRIVE_PHOTOS.find((p) => /mount lofty/i.test(p.file)), curated = (require('./curatedPlaces.json') as { places: any[] }).places.find((p) => p.id === 'campuhan-ridge-walk')?.photo;
  const airport = wander([[138.5372, -34.9453], [138.5362, -34.9461], [138.5349, -34.9466], [138.5337, -34.9462]], end(city).t + 22 * 60_000, 1.2);
  // that evening: a ride to Ubud
  const ride = wander([[115.1668, -8.7462], [115.186, -8.7235], [115.217, -8.712], [115.247, -8.695], [115.261, -8.655], [115.264, -8.618], [115.282, -8.592], [115.272, -8.552], [115.263, -8.507]], at(d1, '21:20', DPS), 11);
  // Friday: the ridge on foot, then a bus out and a stop with no pictures
  const ridge1 = wander([[115.2545, -8.5072], [115.2541, -8.504], [115.2546, -8.5], [115.2552, -8.4962]], at(d2, '07:15', DPS), 1.25);
  const sit = rest(end(ridge1), 12);
  const ridge2 = wander([[115.2552, -8.4962], [115.2546, -8.5], [115.2541, -8.504], [115.2545, -8.5072]], end(sit).t + 10_000, 1.3);
  const bus1 = wander([[115.263, -8.507], [115.27, -8.492], [115.278, -8.468], [115.2795, -8.432]], at(d2, '11:05', DPS), 9);
  const wait = rest(end(bus1), 14);
  const bus2 = wander([[115.2795, -8.432], [115.278, -8.468], [115.27, -8.492], [115.263, -8.507]], end(wait).t + 10_000, 9);
  const back = wander([[115.263, -8.507], [115.272, -8.552], [115.282, -8.592], [115.264, -8.618], [115.261, -8.655], [115.247, -8.695], [115.217, -8.712], [115.186, -8.7235], [115.1668, -8.7462]], at(d3, '09:30', DPS), 11);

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
    stop('demo-s2', 'Campuhan Ridge Walk', end(ridge1), 12, 'demo-ridge', DPS, curated ? [clip, pic('demo-p2', curated.thumb, 'The ridge path near Ubud', `${curated.author} · ${curated.licence}`, curated.page)] : [clip]),
    stop('demo-s3', 'A roadside stop', end(bus1), 14, 'demo-bus', DPS, []),
  ];
  return { demo: true, board: { id: 'demo', name: DEMO_NAME, startsAt: Date.UTC(2026, 5, 4), endsAt: Date.UTC(2026, 5, 6), region: 'Bali' }, info: { boardId: 'demo', tz: DPS, stopMin: 10, startedAt: null, finishedAt: null }, legs, stops, loose: [] };
}
