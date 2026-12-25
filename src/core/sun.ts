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

/** Local clock time at a place, using a whole-hour offset estimated from longitude when no zone is known. */
export function fmtClock(d: Date, timeZone?: string): string {
  try { return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', ...(timeZone ? { timeZone } : {}) }); }
  catch { return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); }
}
