import { LonLat, haversine } from './geo';

/**
 * The one estimate of how long a drive takes, worked out from distance alone, so a place says the same everywhere in the
 * app. It is not a route: say "about", round up (driveWords in core/closer.ts), and never turn it into an exact arrival.
 *
 * Roads are longer than a straight line (`winding`). The first 12 km go at a town's pace, with its lights; what is left at
 * a country road's. Further is never quicker. From the middle of Adelaide it gives Henley Beach 23
 * minutes, Hallett Cove 31 (said as 35), Port Willunga 52 (said as 55).
 */
const TOWN_KM = 12, TOWN = 32, COUNTRY = 80, WINDING = 1.3;
/**
 * Between two places out in the country there is no city to cross first. Checked on 30 December 2026 against the phone's own
 * routes on the real roads we hold (Adelaide to Victor Harbor): 78 drives between 13 country towns went at about 70 km/h
 * nearly from the first kilometre, and the figures above were a third too long for them. With these, half say no more than
 * 15% too long, and one in 78 is over 10% short. Drives with an end in the city (37 of them) fitted the figures above. Only
 * South Australia has been checked, so only there does it apply.
 */
const OPEN_TOWN_KM = 4, OPEN = 72;
const CHECKED = [129, -38.1, 141, -26], CITIES = [[138.42, -35.17, 138.76, -34.55]]; // Adelaide, from Gawler to Seaford, and up to Stirling
const inBox = (p: LonLat, b: number[]) => p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3];
/** Out of the city, somewhere the open-country figures have been checked. */
export const isCountry = (p: LonLat): boolean => inBox(p, CHECKED) && !CITIES.some((b) => inBox(p, b));

/**
 * How roads go in a region, for straight-line estimates: how much longer the road is than the straight
 * line, and how fast it is compared with Australian country roads. Bali's roads wind over volcanoes
 * through villages (Ubud to Munduk, about 33 km apart, is well over an hour); Norway's follow fjords.
 * Rough, deliberately cautious factors, not routing: every time on screen still says it's an estimate.
 */
const PACES: { box: [number, number, number, number]; winding: number; speed: number }[] = [
  { box: [94, -11.5, 141.5, 6.5], winding: 1.5, speed: 0.45 }, // Indonesia (Bali, Lombok, Java…)
  { box: [4, 57.8, 31.5, 71.5], winding: 1.45, speed: 0.8 }, // Norway
  { box: [166, -47.6, 179, -34], winding: 1.4, speed: 0.9 }, // New Zealand
  { box: [13.3, 42.3, 19.5, 46.6], winding: 1.35, speed: 0.85 }, // Croatia
];
export function roadPace(at?: LonLat): { winding: number; speed: number } {
  if (at) for (const p of PACES) if (at[0] >= p.box[0] && at[0] <= p.box[2] && at[1] >= p.box[1] && at[1] <= p.box[3]) return p;
  return { winding: WINDING, speed: 1 };
}

/** `speed` compares country roads. A town's pace is slow already, so it is never slowed by as much. */
const townSpeed = (speed: number) => Math.max(speed, 0.65);

/** `straight`: metres in a straight line. `at`: somewhere near the middle of the way. `open`: both ends are in the country (driveBetween works that out). */
export function driveEstimate(straight: number, at?: LonLat, open = false): { km: number; min: number } {
  const { winding, speed } = roadPace(at), km = (Math.max(0, straight) / 1000) * winding;
  const min = (Math.min(km, TOWN_KM) / (TOWN * townSpeed(speed)) + Math.max(0, km - TOWN_KM) / (COUNTRY * speed)) * 60;
  return { km, min: open ? Math.min(min, (Math.min(km, OPEN_TOWN_KM) / TOWN + Math.max(0, km - OPEN_TOWN_KM) / OPEN) * 60) : min };
}
/** From one place to another: use this wherever both ends are known, so everywhere says the same. */
export const driveBetween = (a: LonLat, b: LonLat): { km: number; min: number } => driveEstimate(haversine(a, b), [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], isCountry(a) && isCountry(b));
export const driveMinutes = (straight: number, at?: LonLat): number => Math.max(1, Math.round(driveEstimate(straight, at).min));
/** How every page says it: up to the next five minutes, never down, and never less than five. */
export const upToFive = (min: number): number => Math.max(5, Math.ceil(Math.round(min) / 5) * 5);
/** "40 min", "1 h 15 min": one drive, said the same on every page. */
export function driveSaid(min: number): string {
  const n = upToFive(min), h = Math.floor(n / 60), r = n % 60;
  return h ? `${h} h${r ? ` ${r} min` : ''}` : `${r} min`;
}
/** The other way round: the straight-line distance (km) a drive of `min` minutes covers. `at`: where it starts. */
export function driveReachKm(min: number, at?: LonLat): number {
  if (min <= 0) return 0;
  if (at && isCountry(at)) { const lo = OPEN_TOWN_KM / TOWN, t = min / 60, open = (t <= lo ? t * TOWN : OPEN_TOWN_KM + (t - lo) * OPEN) / WINDING; return Math.max(open, driveReachKm(min)); }
  const { winding, speed } = roadPace(at), h = min / 60, slow = TOWN * townSpeed(speed), town = TOWN_KM / slow;
  return (h <= town ? h * slow : TOWN_KM + (h - town) * COUNTRY * speed) / winding;
}
/** The last minute somebody could sensibly expect to arrive: a quarter longer, and time to park. */
export const slowMinutes = (min: number): number => Math.ceil(min * 1.25) + 5;
