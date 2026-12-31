import { newMetres } from './newRoad';
import { sumDriveTime } from './driveTime';
import type { Steps } from './bySteps';
import { LonLat, decodePolyline, simplifySteps } from './geo';
import { DayGroup, countsInTotals } from './lifeMapped';
import { countOnce } from './overlap';
import { dateWords, fmtKm } from './units';

export interface JourneyRow {
  id: string;
  started_at: number;
  ended_at: number | null;
  status: string;
  role: string;
  distance_m: number;
  new_m: number;
  repeat_m: number;
  title: string | null;
  error: string | null;
  route: string | null;
  places: string | null;
  purpose: string | null;
  note: string | null;
  activity: string;
  steps: number | null;
  photos: string;
  /** driving (or walking) time from its fixes, parked stops left out; null until worked out */
  moving_ms?: number | null;
  /** of which estimated across GPS gaps */
  est_ms?: number | null;
}


export type Day = DayGroup<JourneyRow>;

/**
 * Trips read again, but as the very same objects where nothing about them changed (and the very same list when
 * nothing changed at all). Only what is new or edited is then drawn again, however long the history.
 */
export function sameTrips(before: JourneyRow[], now: JourneyRow[]): JourneyRow[] {
  const had = new Map(before.map((j) => [j.id, j]));
  const out = now.map((j) => { const b = had.get(j.id); return b && (Object.keys(j) as (keyof JourneyRow)[]).every((k) => j[k] === b[k]) ? b : j; });
  return out.length === before.length && out.every((j, i) => j === before[i]) ? before : out;
}
/** The same for days: a day is the same one as before when its trips are. */
export const sameDays = (before: Map<string, Day>, now: Day[]): Day[] =>
  now.map((d) => { const b = before.get(d.key); return b && b.start === d.start && b.items.length === d.items.length && b.items.every((j, i) => j === d.items[i]) ? b : d; });

/** The short line kept with a trip. */
export function keptLine(j: Pick<JourneyRow, 'route'>): LonLat[][] {
  try { return ((j.route ? JSON.parse(j.route) : []) as string[]).map((e) => decodePolyline(e)).filter((s) => s.length > 1); } catch { return []; }
}

/** Every road so far, without what can't be seen in a picture of all of them. A trip that can't be read is left out, and only that one. */
export function* roadsSteps(rows: Pick<JourneyRow, 'route' | 'status'>[]): Steps<LonLat[][]> {
  const out: LonLat[][] = [];
  for (const r of rows.filter((x) => x.status === 'complete').slice(0, 300)) {
    yield;
    try { for (const l of keptLine(r)) { const thin = yield* simplifySteps(l, 10); if (thin.length > 1) out.push(thin); } } catch { /* the rest are still theirs */ }
  }
  return out;
}
/** What the top of Journeys draws. Null: the same picture with no roads on it (yet), so nothing under it moves when they come, or if they never do. None at all: the road that is waiting. */
export const roadsTop = (loaded: boolean, rows: Pick<JourneyRow, 'route' | 'status'>[], roads: LonLat[][] | null): LonLat[][] | null =>
  (roads?.length ? roads : !loaded || rows.some((r) => r.status === 'complete' && r.route && r.route !== '[]') ? null : []);

/** What a day has to show for itself. */
export function dayFacts(day: Day) {
  const segs: LonLat[][] = [], places: string[] = [];
  let photo: string | null = null;
  for (const j of day.items) {
    segs.push(...keptLine(j));
    try { for (const p of (j.places ? JSON.parse(j.places) : []) as string[]) if (!places.includes(p)) places.push(p); } catch {}
    try { photo ??= ((JSON.parse(j.photos || '[]') as { local?: string }[]).find((x) => x.local)?.local) ?? null; } catch {}
  }
  const done = day.items.filter((j) => j.ended_at && j.status !== 'recording' && j.status !== 'paused');
  const newM = day.items.reduce((s, j) => s + newMetres(j), 0), m = countOnce(day.items, (j) => j.distance_m).total;
  const parts = [day.items.filter((j) => j.activity !== 'walk'), day.items.filter((j) => j.activity === 'walk')].map((x) => countOnce(x, (j) => j.distance_m).total);
  const driving = sumDriveTime(day.items.filter((j) => j.activity !== 'walk' && countsInTotals(j))).movingMs;
  const walks = day.items.filter((j) => j.activity === 'walk').length;
  const date = new Date(day.start), today = date.toDateString() === new Date().toDateString();
  const when = dateWords(day.start, { weekday: 'long', day: 'numeric', month: 'long' });
  // the name of the day: what its longest trip is called, or where it went
  const longest = [...day.items].sort((a, b) => b.distance_m - a.distance_m)[0];
  const part = longest ? new Date(longest.started_at).getHours() : 12, onFoot = `${part < 5 || part >= 21 ? 'A night' : part < 12 ? 'A morning' : part < 17 ? 'An afternoon' : 'An evening'} walk`;
  const name = longest?.title || (places.length > 1 ? `${places[0]} to ${places[places.length - 1]}` : places[0] && walks === day.items.length ? `Around ${places[0]}` : places[0]) || (walks === day.items.length ? (walks > 1 ? 'A day of walks' : onFoot) : 'Out and about');
  return {
    segs, places, photo, done: done.length > 0, live: done.length < day.items.length, newM, m, driven: parts[0], walked: parts[1], driving, walks, today, when, name,
    note: day.items.map((j) => j.note).find((n) => n && n.trim()) ?? null,
    /** changes when the day's line does, so its picture is drawn again */
    pic: segs.length && done.length === day.items.length ? `${day.key}_${day.items.length}_${Math.round(m)}` : null,
  };
}
export type DayFacts = ReturnType<typeof dayFacts>;
/** The day's name when the start of its first trip was missed: where it went, and no word on where it began, because nobody knows. */
export const nameOf = (f: Pick<DayFacts, 'name' | 'places'>, late: boolean) => (late && f.places.length > 1 && f.name === `${f.places[0]} to ${f.places[f.places.length - 1]}` ? `To ${f.places[f.places.length - 1]}` : f.name);
/** "Today", "Yesterday", or the day itself (with its year, once it is long enough ago to wonder). */
export function dayTitle(start: number, now = Date.now()): string {
  const d = new Date(start), at = new Date(now), before = new Date(at.getFullYear(), at.getMonth(), at.getDate() - 1);
  if (d.toDateString() === at.toDateString()) return 'Today';
  if (d.toDateString() === before.toDateString()) return 'Yesterday';
  return dateWords(start, { weekday: 'long', day: 'numeric', month: 'long', ...(now - start < 300 * 86_400_000 ? {} : { year: 'numeric' }) });
}
/** What a day is still waiting for, in a few words; nothing once it is all done. */
export const dayStatus = (day: Pick<Day, 'items'>) => (day.items.some((j) => j.status === 'recording' || j.status === 'paused') ? 'Recording now' : day.items.some((j) => j.status === 'pending') ? 'Waiting for reception' : day.items.some((j) => j.status === 'processing') ? 'Working out your roads' : '');
/** 6.0 km is just 6 km. */
export const kmWords = (m: number) => fmtKm(m).replace(/[.,]0(?=\D*$)/, '');
export const newWords = (f: DayFacts) => (f.newM >= 50 ? `${kmWords(f.newM)} of new road` : '');
/** "22 km", or on a day with both, "20 km driven, 1.4 km walked". */
export const goneWords = (f: Pick<DayFacts, 'm' | 'driven' | 'walked'>) => (f.driven >= 50 && f.walked >= 50 ? `${kmWords(f.driven)} driven, ${kmWords(f.walked)} walked` : f.m >= 50 ? kmWords(f.m) : '');
export const farWords = (f: DayFacts) => [goneWords(f), f.newM >= 50 ? (f.driven >= 50 && f.walked >= 50 ? newWords(f) : `${kmWords(f.newM)} of it new`) : ''].filter(Boolean).join(', ');

/** On the way to a month far down Journeys: which one, and how far down the list has been drawn. */
export interface MonthJump { section: number; reached: number; stuck?: number }
/** Ask again while the list keeps getting further; null once it has stopped (or nobody is asking). */
export function nextJump(j: MonthJump | null, reached: number): MonthJump | null {
  if (!j) return null;
  const stuck = reached > j.reached ? 0 : (j.stuck ?? 0) + 1;
  return stuck > 5 ? null : { section: j.section, reached: Math.max(reached, j.reached), stuck };
}
