import { workSay } from './purpose';
import { LonLat, haversine } from './geo';
import { LifeJourney, LifeSummary, Period, countsInTotals, lifeSummary, periodRange } from './lifeMapped';
import { fmtCount, fmtKm, fmtShort, unitsAreMiles } from './units';

/**
 * "Today": one day (or week, month, year) as a picture and a few plain lines. Only what was recorded
 * is ever said; a day without a recording is a day the phone didn't record, never a day nothing was done.
 * No scores, streaks or comparisons with other days or people.
 */
export type LifeRow = LifeJourney & { title: string | null; role: string; photos?: string | null };

/** Work stays out until asked for, as in the day replay. */
export const seen = <J extends { purpose: string | null }>(rows: J[], work: boolean): J[] => (work ? rows : rows.filter((j) => j.purpose !== 'work'));
export const within = <J extends { started_at: number }>(rows: J[], r: { start: number; end: number }): J[] => rows.filter((j) => j.started_at >= r.start && j.started_at < r.end);

/** How many whole periods `t` is from now: 0 this one, -1 the one before. Never in the future. */
export function offsetOf(period: Period, t: number, now = Date.now()): number {
  if (period === 'all') return 0;
  const a = new Date(periodRange(period, t).start), b = new Date(periodRange(period, now).start);
  const n = period === 'year' ? a.getFullYear() - b.getFullYear()
    : period === 'month' ? (a.getFullYear() - b.getFullYear()) * 12 + a.getMonth() - b.getMonth()
    : Math.round((a.getTime() - b.getTime()) / 86400_000 / (period === 'week' ? 7 : 1)); // rounded: some days are 23 or 25 hours
  return Math.min(0, n);
}

/** From the start to the finish of each recording, time covered twice counted once. */
export function timeOut(js: { started_at: number; ended_at: number | null }[]): number {
  let sum = 0, to = -Infinity;
  for (const j of js.filter((x) => x.ended_at != null && x.ended_at > x.started_at).sort((a, b) => a.started_at - b.started_at)) {
    sum += Math.max(0, j.ended_at! - Math.max(j.started_at, to));
    to = Math.max(to, j.ended_at!);
  }
  return sum;
}

export interface LifeStop { at: number; end: number | null; name: string | null; lonlat: LonLat | null; journeyId: string | null }
/** A day's stops: those the recording shows or the person kept, named by a public place there when nobody has named them. */
export function stoppedAt(stops: LifeStop[], places: { name: string | null; at: number; lonlat: LonLat | null; journeyId: string }[]): LifeStop[] {
  const out = stops.map((s) => ({ ...s }));
  for (const p of places) {
    if (!p.name || out.some((s) => s.name === p.name)) continue;
    const s = p.lonlat && out.find((x) => x.lonlat && x.journeyId === p.journeyId && haversine(x.lonlat, p.lonlat!) <= 250);
    if (s) s.name ??= p.name;
    else out.push({ at: p.at, end: null, name: p.name, lonlat: p.lonlat, journeyId: p.journeyId });
  }
  return out.sort((a, b) => a.at - b.at);
}

const list = (names: string[], max: number) => {
  const more = names.length - max;
  if (more > 0) return `${names.slice(0, max).join(', ')} and ${more} more`;
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
};
/** A small walk is said in metres (or feet): "0.0 km" would hide it. */
export const howFar = (m: number) => (m < (unitsAreMiles() ? 400 : 950) ? fmtShort(m) : fmtKm(m));

export interface LifeFacts { s: LifeSummary; outMs: number; stops: LifeStop[]; photos: number }
export interface LifeLine { key: 'grew' | 'walk' | 'steps' | 'drive' | 'out' | 'stops' | 'places' | 'photos'; big: string; words: string; small?: string }

export function factsOf(rows: LifeRow[], r: { start: number; end: number; period: Period }, stops: LifeStop[] = [], photos = 0): LifeFacts {
  return { s: lifeSummary(rows, r), outMs: timeOut(within(rows, r).filter(countsInTotals)), stops, photos };
}

/** The plain lines under the picture. A line with nothing behind it isn't there: no zeros. */
/** `steps`: of the whole day, in words; only for a day, and only when the phone counted them. */
export function lifeLines(f: LifeFacts, period: Period, dur: (ms: number) => string, steps = ''): LifeLine[] {
  const { s } = f, day = period === 'day', out: LifeLine[] = [];
  const newM = s.newKm * 1000;
  if (!day && period !== 'all' && newM >= 50) out.push({ key: 'grew', big: howFar(newM), words: 'of new road on your map' });
  if (s.walks) {
    const m = s.walkKm * 1000;
    out.push({ key: 'walk', big: m >= 10 ? howFar(m) : s.walks === 1 ? 'A walk' : `${fmtCount(s.walks)} walks`, words: m >= 10 ? 'walked' : 'too small to measure', small: [s.steps ? `${fmtCount(s.steps)} steps` : '', day && steps ? `${steps} in the whole day` : ''].filter(Boolean).join(', ') || undefined });
  } else if (day && steps) out.push({ key: 'steps', big: steps.replace(/^at least /, '').replace(/ steps?$/, ''), words: steps.startsWith('at least') ? 'steps or more' : 'steps' });
  if (s.drives) {
    const m = s.driveKm * 1000;
    out.push({ key: 'drive', big: m >= 10 ? howFar(m) : s.drives === 1 ? 'A drive' : `${fmtCount(s.drives)} drives`, words: m >= 10 ? 'on the road' : 'too small to measure', small: day && newM >= 50 ? `${howFar(newM)} of it new to you` : undefined });
  }
  if (f.outMs >= 60_000) out.push({ key: 'out', big: dur(f.outMs), words: 'out' });
  if (day && f.stops.length) {
    const names = f.stops.flatMap((x) => (x.name ? [x.name] : [])), n = f.stops.length;
    out.push({ key: 'stops', big: n === 1 ? '1 stop' : `${n} stops`, words: '', small: names.length ? list(names, 3) : undefined });
  }
  if (!day && s.places.length) out.push({ key: 'places', big: s.places.length === 1 ? '1 place' : `${fmtCount(s.places.length)} places`, words: '', small: list(s.places.map((p) => p.name), 3) });
  if (f.photos) out.push({ key: 'photos', big: f.photos === 1 ? '1 photo' : `${fmtCount(f.photos)} photos`, words: '' });
  return out;
}

/** What the page is called, and the date under it. */
export function lifeTitle(period: Period, offset: number, now = Date.now(), loc?: string): { title: string; sub: string } {
  if (period === 'all') return { title: 'Your map', sub: 'Everything recorded so far' };
  const r = periodRange(period, now, offset), d = new Date(r.start), last = new Date(r.end - 1);
  const say = (x: Date, o: Intl.DateTimeFormatOptions) => x.toLocaleDateString(loc, o), year = d.getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' as const };
  if (period === 'day') {
    const full = say(d, { weekday: 'long', day: 'numeric', month: 'long', ...year });
    return offset === 0 ? { title: 'Today', sub: full } : offset === -1 ? { title: 'Yesterday', sub: full } : { title: say(d, { weekday: 'long' }), sub: say(d, { day: 'numeric', month: 'long', ...year }) };
  }
  if (period === 'week') return { title: offset === 0 ? 'This week' : offset === -1 ? 'Last week' : 'A week', sub: `${say(d, { day: 'numeric', month: 'long' })} to ${say(last, { day: 'numeric', month: 'long', ...year })}` };
  if (period === 'month') return { title: say(d, { month: 'long' }), sub: offset === 0 ? 'This month' : String(d.getFullYear()) };
  return { title: String(d.getFullYear()), sub: offset === 0 ? 'This year so far' : 'The whole year' };
}

/** Said when a stretch has no recording. It is about the phone, never about the person. */
export function quietWords(period: Period, offset: number, any: boolean, workOnly: boolean): { title: string; text: string } {
  if (!any) return { title: 'Your map starts here', text: 'Record a walk or a drive and it’s drawn here. Round the backyard counts.' };
  if (workOnly) return workSay({ title: 'Only work was recorded', text: 'Work is left out unless you ask for it.' }, { title: 'Only private journeys', text: 'They’re left out unless you ask for them.' });
  const when = period === 'day' ? (offset === 0 ? 'yet today' : 'this day') : `${offset === 0 ? 'yet ' : ''}this ${period}`;
  return { title: `Nothing recorded ${when}`, text: 'The phone only knows what it records. The faint lines are your map up to here.' };
}

/** The days (or, for a year, months) with a recording, oldest first: a way in to each. Days without one aren't listed or counted. */
export function recordedIn(rows: LifeRow[], r: { start: number; end: number; period: Period }): { period: 'day' | 'month' | 'year'; start: number }[] {
  const p = r.period === 'all' ? 'year' : r.period === 'year' ? 'month' : 'day';
  return [...new Set(within(rows, r).filter(countsInTotals).map((j) => periodRange(p, j.started_at).start))].sort((a, b) => a - b).map((start) => ({ period: p, start }));
}
/** The nearest day before `t` with something on it. */
export function dayBefore(rows: LifeRow[], t: number): number | null {
  const at = rows.filter((j) => countsInTotals(j) && j.started_at < t).reduce((m, j) => Math.max(m, j.started_at), -Infinity);
  return Number.isFinite(at) ? periodRange('day', at).start : null;
}

export type Moment = { at: number; journey: LifeRow; stop?: undefined } | { at: number; stop: LifeStop; journey?: undefined };
/** The day in the order it happened. */
export const inTheOrder = (js: LifeRow[], stops: LifeStop[]): Moment[] =>
  [...js.map((journey) => ({ at: journey.started_at, journey })), ...stops.map((stop) => ({ at: stop.at, stop }))].sort((a, b) => a.at - b.at);

export interface PhotoPin { id: string; uri: string; lonlat: LonLat; n: number }
/** Photos whose place is known: at a stop, or taken while a line was being recorded. The rest are shown without a place. Close ones share a pin. */
export function photoPins(photos: { id: string; uri: string | null; missing?: boolean; takenAt?: number | null; assumed?: boolean; at?: LonLat | null }[], tracks: { t: number; p: LonLat }[][], apart: number): PhotoPin[] {
  const out: PhotoPin[] = [];
  for (const x of photos) {
    if (!x.uri || x.missing) continue;
    let p = x.at ?? null;
    if (!p && x.takenAt && !x.assumed) {
      let best = 2 * 60_000;
      for (const tr of tracks) for (const f of tr) { const d = Math.abs(f.t - x.takenAt); if (d < best) { best = d; p = f.p; } }
    }
    if (!p) continue;
    const by = out.find((o) => haversine(o.lonlat, p!) < apart);
    if (by) by.n++; else out.push({ id: x.id, uri: x.uri, lonlat: p, n: 1 });
  }
  return out;
}

/** Road pieces of a few metres each, joined end to end: from far out the map drops lines too short to see. */
export function joinPieces(pieces: [LonLat, LonLat][]): LonLat[][] {
  const key = (p: LonLat) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`, at = new Map<string, number[]>(), used = new Uint8Array(pieces.length), out: LonLat[][] = [];
  const add = (k: string, i: number) => { const l = at.get(k); if (l) l.push(i); else at.set(k, [i]); };
  pieces.forEach(([a, b], i) => { add(key(a), i); add(key(b), i); });
  const grow = (from: LonLat) => {
    const line: LonLat[] = [];
    for (let p = from; ;) {
      const k = key(p), i = at.get(k)!.find((x) => !used[x]);
      if (i == null) return line;
      used[i] = 1;
      p = key(pieces[i][0]) === k ? pieces[i][1] : pieces[i][0];
      line.push(p);
    }
  };
  pieces.forEach(([a, b], i) => {
    if (used[i]) return;
    used[i] = 1;
    const on = grow(b), back = grow(a);
    out.push([...back.reverse(), a, b, ...on]);
  });
  return out;
}
