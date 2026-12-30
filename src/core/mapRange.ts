import { LonLat, haversine } from './geo';
import { Period, periodRange } from './lifeMapped';

/**
 * Show one day (or a week, a month, a range) on the live map: only the route actually recorded
 * in that time, from the timestamped fixes, not the lifetime network. Local calendar days, so a
 * trip across midnight shows its first part on one day and the rest on the next, and daylight
 * saving days are 23 or 25 hours. Nothing is stored twice, and nothing about history or explored
 * roads changes; clearing the filter brings the lifetime map back exactly as it was.
 */
export type MapRange = { kind: 'all' } | { kind: 'range'; start: number; end: number; period: Period | 'custom'; label: string };
export const ALL_TIME: MapRange = { kind: 'all' };

const DAY_FMT = (t: number) => new Date(t).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

/** A preset (today, yesterday, this week, this month, this year) or a given day, in local time. */
export function rangeFor(kind: 'today' | 'yesterday' | 'week' | 'month' | 'year', now = Date.now()): MapRange {
  if (kind === 'today' || kind === 'yesterday') {
    const r = periodRange('day', now, kind === 'today' ? 0 : -1);
    return { kind: 'range', start: r.start, end: r.end, period: 'day', label: kind === 'today' ? 'Today' : 'Yesterday' };
  }
  const r = periodRange(kind, now, 0);
  return { kind: 'range', start: r.start, end: r.end, period: kind, label: kind === 'week' ? 'This week' : kind === 'month' ? 'This month' : 'This year' };
}
export function dayRange(t: number, now = Date.now()): MapRange {
  const d = new Date(t);
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
  const today = periodRange('day', now, 0).start;
  const label = start === today ? 'Today' : start === periodRange('day', now, -1).start ? 'Yesterday' : DAY_FMT(start);
  return { kind: 'range', start, end, period: 'day', label };
}
/** From one local day to another, both included. */
export function daysRange(a: number, b: number): MapRange {
  const [x, y] = a <= b ? [a, b] : [b, a];
  const s = dayRange(x), e = dayRange(y);
  if (s.kind !== 'range' || e.kind !== 'range') return ALL_TIME;
  return s.start === e.start ? s : { kind: 'range', start: s.start, end: e.end, period: 'custom', label: `${DAY_FMT(s.start)} – ${DAY_FMT(e.start)}` };
}
/** A period from My life mapped (with its Earlier/Later offset). */
export function periodMapRange(period: Period, offset: number, now = Date.now()): MapRange {
  if (period === 'all') return ALL_TIME;
  const r = periodRange(period, now, offset);
  if (period === 'day') return dayRange(r.start, now);
  const label = offset === 0 ? (period === 'week' ? 'This week' : period === 'month' ? 'This month' : 'This year')
    : period === 'month' ? new Date(r.start).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
    : period === 'year' ? String(new Date(r.start).getFullYear()) : `Week of ${DAY_FMT(r.start)}`;
  return { kind: 'range', start: r.start, end: r.end, period, label };
}

export interface RangeFix { journey: string; seg: number; t: number; lon: number; lat: number; acc?: number | null }

/**
 * The recorded lines inside the range: one line per journey and segment, broken wherever the
 * recording itself had a gap (over 5 minutes or a jump over 2 km between fixes), so separate
 * journeys or a missing stretch are never joined by an invented straight line.
 */
export function rangeLines(fixes: RangeFix[], start: number, end: number, gap = { ms: 5 * 60_000, m: 2000 }): LonLat[][] {
  const out: LonLat[][] = [];
  let cur: LonLat[] = [];
  let prev: RangeFix | null = null;
  for (const f of fixes) {
    if (f.t < start || f.t >= end || (f.acc ?? 0) > 100) continue;
    const p: LonLat = [f.lon, f.lat];
    if (!prev || prev.journey !== f.journey || prev.seg !== f.seg || f.t - prev.t > gap.ms || haversine([prev.lon, prev.lat], p) > gap.m) {
      if (cur.length >= 2) out.push(cur);
      cur = [];
    }
    cur.push(p);
    prev = f;
  }
  if (cur.length >= 2) out.push(cur);
  return out;
}

export const lineKm = (ls: LonLat[][]) => ls.reduce((s, l) => s + l.reduce((a, p, i) => (i ? a + haversine(l[i - 1], p) : 0), 0), 0) / 1000;

/** How long was spent recording inside the range (each journey's time clipped to it, less any time it was paused). */
export function timeInRange(js: { started_at: number; ended_at: number | null; paused?: { from: number; to: number }[] }[], start: number, end: number, now = Date.now()): number {
  const inside = (from: number, to: number) => Math.max(0, Math.min(end, to) - Math.max(start, from));
  return js.reduce((s, j) => s + Math.max(0, inside(j.started_at, j.ended_at ?? now) - (j.paused ?? []).reduce((p, b) => p + inside(b.from, b.to), 0)), 0);
}
