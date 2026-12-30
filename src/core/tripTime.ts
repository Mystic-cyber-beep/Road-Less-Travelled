/**
 * Times in a trip are kept as UTC and shown in the time zone of the place they happened, whatever
 * zone the phone is in now. Zones are the standard names ("Asia/Makassar"), never bare offsets, so
 * daylight saving comes out right.
 */
export function isZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || !tz.trim()) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; }
}
export const phoneZone = (): string => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } };

const made = new Map<string, Intl.DateTimeFormat>();
function parts(t: number, tz: string): { y: number; m: number; d: number; h: number; mi: number; s: number } {
  let f = made.get(tz);
  if (!f) made.set(tz, (f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })));
  const o: Record<string, number> = {};
  for (const p of f.formatToParts(new Date(t))) if (p.type !== 'literal') o[p.type] = Number(p.value);
  return { y: o.year, m: o.month, d: o.day, h: o.hour % 24, mi: o.minute, s: o.second };
}
const two = (n: number) => String(n).padStart(2, '0');

/** The calendar day at that place: "2027-06-04" */
export function dayAt(t: number, tz: string): string { const p = parts(t, tz); return `${p.y}-${two(p.m)}-${two(p.d)}`; }
/** The clock at that place: "17:05" */
export function clockAt(t: number, tz: string): string { const p = parts(t, tz); return `${two(p.h)}:${two(p.mi)}`; }

const offsetAt = (t: number, tz: string) => { const p = parts(t, tz); return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(t / 1000) * 1000; };

/** What somebody typed ("2027-06-04", "17:05") in a zone, as UTC. Null when it isn't a real date and time. */
export function toUtc(day: string, clock: string, tz: string): number | null {
  const a = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(day.trim()), b = /^(\d{1,2})[:.](\d{2})$/.exec(clock.trim());
  if (!a || !b || !isZone(tz)) return null;
  const [y, m, d, h, mi] = [+a[1], +a[2], +a[3], +b[1], +b[2]];
  if (h > 23 || mi > 59) return null;
  const wall = Date.UTC(y, m - 1, d, h, mi);
  if (new Date(wall).getUTCDate() !== d || new Date(wall).getUTCMonth() !== m - 1) return null;
  let t = wall - offsetAt(wall, tz);
  t = wall - offsetAt(t, tz); // again, for a time just after the clocks change
  return t;
}

/** "Fri 4 Jun" for a calendar day (always that day, in every phone's zone). */
export function dayLabel(day: string, locale?: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}
/** "Asia/Makassar" → "Makassar", with the offset then in force: "Makassar time (UTC+8)" */
export function zoneLabel(tz: string, at: number): string {
  const min = Math.round(offsetAt(at, tz) / 60_000), h = Math.floor(Math.abs(min) / 60), r = Math.abs(min) % 60;
  return `${(tz.split('/').pop() ?? tz).replace(/_/g, ' ')} time (UTC${min < 0 ? '−' : '+'}${h}${r ? `:${two(r)}` : ''})`;
}

/** Offered as buttons; any other standard name can be typed. */
export const COMMON_ZONES = [
  'Australia/Adelaide', 'Australia/Darwin', 'Australia/Brisbane', 'Australia/Sydney', 'Australia/Melbourne', 'Australia/Hobart', 'Australia/Perth',
  'Asia/Makassar', 'Asia/Jakarta', 'Asia/Singapore', 'Asia/Bangkok', 'Asia/Tokyo', 'Pacific/Auckland', 'Pacific/Fiji', 'Asia/Dubai',
  'Europe/London', 'Europe/Rome', 'Europe/Oslo', 'Africa/Cairo', 'Africa/Casablanca', 'America/New_York', 'America/Los_Angeles', 'Pacific/Honolulu', 'UTC',
];
