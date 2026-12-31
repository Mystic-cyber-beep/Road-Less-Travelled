import { newMetres, newRoadWords } from './newRoad';
import { sumDriveTime } from './driveTime';
import { countOnce } from './overlap';
import { PurposeKey, isPurpose } from './purpose';
import { fmtCount } from './units';

/**
 * "My life mapped": a private, non-judgemental look at a day, week, month, year or all time,
 * worked out on the phone from recorded journeys. Only what was actually recorded is counted:
 * no invented time outdoors, and untagged trips stay "unclassified" rather than guessed.
 */
export type Period = 'day' | 'week' | 'month' | 'year' | 'all';
export const PERIODS: Period[] = ['day', 'week', 'month', 'year', 'all'];

export interface LifeJourney {
  id: string;
  started_at: number;
  ended_at: number | null;
  status: string;
  distance_m: number;
  new_m: number;
  purpose: string | null;
  places: string | null;
  activity: string;
  steps: number | null;
  /** measured moving time (parked stops left out), when worked out */
  moving_ms?: number | null;
}

export interface Range { start: number; end: number; period: Period }

/** The period containing `now`, moved back (offset < 0) or forward by whole periods. Weeks start on Monday. */
export function periodRange(period: Period, now = Date.now(), offset = 0): Range {
  const d = new Date(now);
  if (period === 'all') return { start: 0, end: Number.MAX_SAFE_INTEGER, period };
  if (period === 'day') {
    const s = new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset);
    return { start: s.getTime(), end: new Date(s.getFullYear(), s.getMonth(), s.getDate() + 1).getTime(), period };
  }
  if (period === 'week') {
    const back = (d.getDay() + 6) % 7;
    const s = new Date(d.getFullYear(), d.getMonth(), d.getDate() - back + offset * 7);
    return { start: s.getTime(), end: new Date(s.getFullYear(), s.getMonth(), s.getDate() + 7).getTime(), period };
  }
  if (period === 'month') {
    const s = new Date(d.getFullYear(), d.getMonth() + offset, 1);
    return { start: s.getTime(), end: new Date(s.getFullYear(), s.getMonth() + 1, 1).getTime(), period };
  }
  const s = new Date(d.getFullYear() + offset, 0, 1);
  return { start: s.getTime(), end: new Date(s.getFullYear() + 1, 0, 1).getTime(), period };
}

export interface LifeSummary {
  trips: number;
  drives: number;
  /** different days with a drive */
  driveDays: number;
  walks: number;
  /** recorded kilometres of driving by trip purpose; untagged trips are 'unclassified' */
  km: Record<PurposeKey, number>;
  driveKm: number;
  walkKm: number;
  newKm: number;
  /** time on the move on recorded journeys: measured moving time, parked stops left out (start to finish for journeys not yet measured) */
  movingMs: number;
  /** null when no walk recorded steps: never shown as zero */
  steps: number | null;
  places: { name: string; times: number }[];
  /** the very first journeys of this kind in the whole history fall in this period */
  firstWalk: boolean;
  firstDrive: boolean;
}

const placesOf = (j: LifeJourney): string[] => {
  try { const p = j.places ? JSON.parse(j.places) : []; return Array.isArray(p) ? p.filter((x) => typeof x === 'string' && x.trim()) : []; } catch { return []; }
};

/**
 * A journey that belongs in totals: finished, with its distance known. One finished without reception
 * waits ('pending') for its roads to be downloaded, but its distance and time are already measured;
 * only its new road isn't known yet (new_m stays 0 until then).
 */
export const countsInTotals = (j: { status: string; distance_m: number }) =>
  j.status === 'complete' || ((j.status === 'pending' || j.status === 'processing') && j.distance_m > 0);

/** How many different days these trips were on, by the phone's own calendar. A trip belongs to the day it started. */
export const daysOut = (js: { started_at: number }[]) => new Set(js.map((j) => new Date(j.started_at).toDateString())).size;
export const daysWords = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
/** Days since a first trip, counting that day and today. */
export const daysSince = (first: number, now = Date.now()) => {
  const a = new Date(first), b = new Date(now);
  return Math.max(1, Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86_400_000) + 1);
};

/** `allNew`: all of their new road in metres (services/stats.ts, newRoadM), for the page of everything. */
export function lifeSummary(all: LifeJourney[], r: Range, allNew?: number): LifeSummary {
  const js = all.filter((j) => countsInTotals(j) && j.started_at >= r.start && j.started_at < r.end);
  const km: Record<PurposeKey, number> = { adventure: 0, everyday: 0, work: 0, unclassified: 0 };
  let driveKm = 0, walkKm = 0, newKm = 0, movingMs = 0, steps = 0, hasSteps = false, walks = 0;
  const places = new Map<string, number>();
  for (const j of js) {
    const walk = j.activity === 'walk';
    if (walk) {
      walks++;
      if (j.steps != null) { steps += j.steps; hasSteps = true; }
    } else {
      newKm += newMetres(j) / 1000;
    }
    for (const p of new Set(placesOf(j))) places.set(p, (places.get(p) ?? 0) + 1);
  }
  if (r.period === 'all' && allNew != null) newKm = allNew / 1000;
  // a trip recorded twice counts once, in every total below
  const drives = js.filter((j) => j.activity !== 'walk');
  driveKm = countOnce(drives, (j) => j.distance_m / 1000).total;
  walkKm = countOnce(js.filter((j) => j.activity === 'walk'), (j) => j.distance_m / 1000).total;
  movingMs = sumDriveTime(js).movingMs;
  for (const k of Object.keys(km) as PurposeKey[]) km[k] = countOnce(drives.filter((j) => (isPurpose(j.purpose) ? j.purpose : 'unclassified') === k), (j) => j.distance_m / 1000).total;
  const firstOf = (walk: boolean) => {
    const first = all.filter((j) => countsInTotals(j) && (j.activity === 'walk') === walk).reduce<LifeJourney | null>((a, j) => (!a || j.started_at < a.started_at ? j : a), null);
    return !!first && r.period !== 'all' && first.started_at >= r.start && first.started_at < r.end;
  };
  return {
    trips: js.length,
    drives: js.length - walks,
    driveDays: daysOut(drives),
    walks,
    km,
    driveKm,
    walkKm,
    newKm,
    movingMs,
    steps: hasSteps ? steps : null,
    places: [...places.entries()].map(([name, times]) => ({ name, times })).sort((a, b) => b.times - a.times || a.name.localeCompare(b.name)),
    firstWalk: firstOf(true),
    firstDrive: firstOf(false),
  };
}

/** A short, confident line from the actual data. No praise, coaching or judgement about a quiet stretch. */
export function lifeHeadline(s: LifeSummary, period: Period): string {
  const when = period === 'day' ? 'today' : period === 'week' ? 'this week' : period === 'month' ? 'this month' : period === 'year' ? 'this year' : 'so far';
  if (!s.trips) return period === 'all' ? 'Nothing mapped yet' : `Nothing mapped ${when}`;
  if (s.firstWalk) return 'Your first walk mapped';
  if (s.firstDrive) return 'Your first drive mapped';
  if (s.newKm >= 1) return `${newRoadWords(s.newKm * 1000)} of new road ${when}`;
  if (s.places.length) return `${fmtCount(s.trips)} ${s.trips === 1 ? 'journey' : 'journeys'} around ${s.places[0].name}`;
  return `${fmtCount(s.trips)} ${s.trips === 1 ? 'journey' : 'journeys'} ${when}`;
}

export interface DayGroup<J extends { started_at: number }> { key: string; start: number; items: J[] }

/** Journeys grouped by local calendar day, newest day first, each day's trips in time order. */
export function groupByDay<J extends { started_at: number }>(rows: J[]): DayGroup<J>[] {
  const map = new Map<string, DayGroup<J>>();
  for (const r of rows) {
    const d = new Date(r.started_at);
    const key = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    let g = map.get(key);
    if (!g) map.set(key, (g = { key, start: new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), items: [] }));
    g.items.push(r);
  }
  return [...map.values()].sort((a, b) => b.start - a.start).map((g) => ({ ...g, items: g.items.sort((a, b) => a.started_at - b.started_at) }));
}
