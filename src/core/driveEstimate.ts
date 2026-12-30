import type { LonLat } from './geo';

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

/** `straight`: metres in a straight line. `at`: somewhere near the middle of the way. */
export function driveEstimate(straight: number, at?: LonLat): { km: number; min: number } {
  const { winding, speed } = roadPace(at), km = (Math.max(0, straight) / 1000) * winding;
  return { km, min: (Math.min(km, TOWN_KM) / (TOWN * townSpeed(speed)) + Math.max(0, km - TOWN_KM) / (COUNTRY * speed)) * 60 };
}
export const driveMinutes = (straight: number, at?: LonLat): number => Math.max(1, Math.round(driveEstimate(straight, at).min));
/** The other way round: the straight-line distance (km) a drive of `min` minutes covers. */
export function driveReachKm(min: number, at?: LonLat): number {
  if (min <= 0) return 0;
  const { winding, speed } = roadPace(at), h = min / 60, slow = TOWN * townSpeed(speed), town = TOWN_KM / slow;
  return (h <= town ? h * slow : TOWN_KM + (h - town) * COUNTRY * speed) / winding;
}
/** The last minute somebody could sensibly expect to arrive: a quarter longer, and time to park. */
export const slowMinutes = (min: number): number => Math.ceil(min * 1.25) + 5;
