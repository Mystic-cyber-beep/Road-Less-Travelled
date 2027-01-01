import { LonLat } from './geo';

/**
 * Sunrise and sunset for a place and day (NOAA's simplified solar equations, within a couple of
 * minutes away from the poles). Returns null when the sun doesn't rise or set that day.
 */
export function sunTimes(lon: number, lat: number, day: Date): { rise: Date; set: Date } | null {
  const rad = Math.PI / 180;
  const start = Date.UTC(day.getUTCFullYear(), 0, 0);
  const n = Math.floor((Date.UTC(day.getFullYear(), day.getMonth(), day.getDate(), 12) - start) / 86400000);
  const g = (2 * Math.PI / 365) * (n - 1);
  const eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const cosH = Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(decl)) - Math.tan(lat * rad) * Math.tan(decl);
  if (cosH < -1 || cosH > 1) return null;
  const ha = Math.acos(cosH) / rad;
  const noonUtcMin = 720 - 4 * lon - eqt;
  const base = Date.UTC(day.getFullYear(), day.getMonth(), day.getDate());
  return { rise: new Date(base + (noonUtcMin - 4 * ha) * 60000), set: new Date(base + (noonUtcMin + 4 * ha) * 60000) };
}

const ZONES: Record<string, string> = { NZ: 'Pacific/Auckland', NO: 'Europe/Oslo', IT: 'Europe/Rome', HR: 'Europe/Zagreb', ID: 'Asia/Makassar' };

/**
 * The clock people use at a place we list: by state in Australia (only the parts of it where we list
 * places), by country elsewhere. Undefined when we don't know it, so no time is shown as if we did.
 */
export function zoneOf(country: string, [lon, lat]: LonLat): string | undefined {
  if (country === 'ID') return lon > 114.4 && lon < 120 ? ZONES.ID : undefined; // Bali and Lombok
  if (country !== 'AU') return ZONES[country];
  if (lon < 129) return 'Australia/Perth';
  if (lon < 141) return lat < -26 ? 'Australia/Adelaide' : lon < 138 ? 'Australia/Darwin' : 'Australia/Brisbane';
  if (lat < -39.5) return 'Australia/Hobart';
  if (lat > -28.2) return 'Australia/Brisbane';
  return lat < -36.1 ? 'Australia/Melbourne' : 'Australia/Sydney'; // the two keep the same time
}

/** Clock time in the given zone (the phone's own when none is given). */
export function fmtClock(d: Date, timeZone?: string): string {
  try { return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', ...(timeZone ? { timeZone } : {}) }); }
  catch { return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); }
}

/** Is it dark there: before the sun is up or after it has set. Unknown (midnight sun, polar night) counts as light. */
export function sunDown([lon, lat]: LonLat, now: Date): boolean {
  // the day asked about may be yesterday or tomorrow there, so each is looked at
  for (const d of [-1, 0, 1]) { const s = sunTimes(lon, lat, new Date(now.getTime() + d * 86_400_000)); if (s && now >= s.rise && now < s.set) return false; }
  return !!sunTimes(lon, lat, now);
}

/**
 * Is the sun up there, at any time of year and anywhere: in the far north and south too, where for weeks it never rises or never sets.
 * The same sums as `sunTimes`, asked the other way round: how high it stands now (a little under the horizon still counts, for the air bends its light).
 */
export function sunUp([lon, lat]: LonLat, now: Date): boolean {
  const rad = Math.PI / 180, day = (now.getTime() - Date.UTC(now.getUTCFullYear(), 0, 1)) / 86_400_000, g = (2 * Math.PI / 365) * Math.floor(day);
  const eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const angle = ((day % 1) * 1440 + eqt + 4 * lon) / 4 - 180;
  return Math.sin(lat * rad) * Math.sin(decl) + Math.cos(lat * rad) * Math.cos(decl) * Math.cos(angle * rad) > Math.cos(90.833 * rad);
}
/** With no idea where they are, by the phone's own clock. */
export const upByClock = (now: Date): boolean => now.getHours() >= 6 && now.getHours() < EVENING;
/** From six in the evening, on the clock where they are, the map is the night one: in summer well before the sun has set. */
export const EVENING = 18;
