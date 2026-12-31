import { CLIENT_RULES, HomePaid, ClientTime, DriveMark, DriveSort, Limit, Shared, SharedRule, TravelPrefs, TravelWay, onceMs, sharedExtra, sharedTimes, travelMs } from './workClients';
import { asOne } from './workNames';
import { WorkWay, drivesForWork } from './workWays';
import { A_FEW, Steps, straight } from './bySteps';
import { DRIVE_TIME, legsSteps, parkedSteps, stretches } from './driveTime';
import { LonLat, haversine } from './geo';
import { DEFAULT_MATCH, GpsPoint, cleanSteps, drivenDistanceSteps, drivenPointsSteps } from './matcher';
import { clockAt, dayAt, zoneLabel } from './tripTime';
import { deviceLocale, fmtCount, fmtKm, unitLabel, unitsAreMiles } from './units';
import { walkDistanceSteps, walkPointsSteps } from './walk';
import { SHIFT_RULES, Shift, hoursOf, overlap, shiftsFor, spanOf } from './workShift';

/**
 * The work travel report: what this phone recorded on trips the person marked Work, for a shift, a day, a
 * week or a month. Pure: no storage, no network. The rules (docs/WORK_PILOT_CRITERIA.md):
 * - kilometres and times come from recorded fixes only. A gap is shown as a gap: its time has its own line
 *   and its distance is never added, even where the journey's own page joins it with a straight line;
 * - moving + stopped + paused + no location always equals start to finish;
 * - hours are only ever what the person entered (core/workShift.ts), and are never mixed with what was recorded;
 * - the phone keeps every trip as it was recorded. Leaving one out, or part of one, changes only the report;
 * - a part that was private is cut out before anything is measured, and what is left are trips of their own: the
 *   copy never says that something was cut, or where.
 */
export type ReportKind = 'shift' | 'day' | 'week' | 'month';
export type Travel = 'driver' | 'passenger' | 'walk';
export type Places = 'none' | 'stops' | 'towns' | 'names';

export interface WorkRow { id: string; started_at: number; ended_at: number | null; status: string; role: string; activity: string; distance_m: number; steps?: number | null }

/** `straightM`: between the fixes either side of it; null when it is at the start or the end of the trip. */
export interface Gap { from: number; to: number; straightM: number | null; at: 'start' | 'middle' | 'end' }
export interface Measured {
  /** a walk whose places couldn't be believed: the app's own distance, from the steps */
  bySteps?: boolean;
  meters: number; movingMs: number; stoppedMs: number; pausedMs: number; missingMs: number;
  /** parked for 3 minutes or longer, with travel before and after */
  stops: number;
  gaps: Gap[]; pauses: { from: number; to: number }[];
  /** counted as stopped, but the phone sent no location for more than 10 minutes at a time */
  quietMs: number;
  /** no fixes on this phone (a restored trip): only its start, finish and distance are known */
  restored: boolean;
  first: LonLat | null; last: LonLat | null;
}

const QUIET = 10 * 60_000;
const finished = (r: WorkRow): r is WorkRow & { ended_at: number } => r.ended_at != null && r.status !== 'recording' && r.status !== 'paused';

export const measure = (...a: Parameters<typeof measureSteps>): Measured => straight(measureSteps(...a));
/** The same with places to stop: a long day's fixes are many. */
export function* measureSteps(row: { started_at: number; ended_at: number; activity: string; distance_m: number }, fixes: (GpsPoint & { seg: number })[], ends?: [LonLat, LonLat] | null, walkAcc = 30): Steps<Measured> {
  const span = Math.max(0, row.ended_at - row.started_at), walk = row.activity === 'walk';
  const out: Measured = { meters: 0, movingMs: 0, stoppedMs: 0, pausedMs: 0, missingMs: 0, stops: 0, gaps: [], pauses: [], quietMs: 0, restored: false, first: null, last: null };
  if (!fixes.length) {
    return { ...out, restored: true, meters: Math.max(0, row.distance_m), missingMs: span, first: ends?.[0] ?? null, last: ends?.[1] ?? null };
  }
  const own = fixes.filter((p) => p.t >= row.started_at && p.t <= row.ended_at);
  const gap = (from: number, to: number, straightM: number | null, at: Gap['at']) => {
    if (to <= from) return;
    out.missingMs += to - from;
    if (to - from >= DRIVE_TIME.gap) out.gaps.push({ from, to, straightM, at });
  };
  let end = row.started_at; // everything up to here is accounted for
  let since = 0; // metres since the last stop
  let before: LonLat | null = null;
  const ll = (p: { lon: number; lat: number }): LonLat => [p.lon, p.lat];
  const segs = stretches(own) as (GpsPoint & { seg: number })[][];
  for (const [i, raw] of segs.entries()) {
    yield;
    const r0 = raw[0].t, r1 = raw[raw.length - 1].t;
    if (i) { out.pausedMs += r0 - end; if (r0 - end >= 60_000) out.pauses.push({ from: end, to: r0 }); } else gap(end, r0, null, 'start');
    end = r1;
    // the same quality rule as the distance, but keeping the fixes of a parked phone: they show the stop
    const p = (yield* cleanSteps(raw, { ...DEFAULT_MATCH, minSpacing: 0, maxAccuracy: walk ? walkAcc : 50 }, walk ? 7 : undefined)) as typeof raw;
    if (!p.length) { gap(r0, r1, null, 'middle'); continue; }
    out.first ??= ll(p[0]);
    if (before) since += haversine(before, ll(p[0]));
    before = out.last = ll(p[p.length - 1]);
    const tail = p[p.length - 1].t;
    gap(r0, p[0].t, null, i ? 'middle' : 'start');
    const runs = yield* parkedSteps(p);
    const metres = function* (x: typeof raw): Steps<number> { return walk ? yield* walkDistanceSteps(yield* walkPointsSteps(x.map((q) => ({ ...q, acc: q.acc ?? null })))) : yield* drivenDistanceSteps(yield* drivenPointsSteps(x)); };
    let from = 0, run = 0;
    for (let k = 1; k < p.length; k++) {
      if (k % A_FEW === 0) yield;
      while (run < runs.length && runs[run][1] < k) run++;
      const parked = run < runs.length && runs[run][0] < k, dt = p[k].t - p[k - 1].t, d = haversine(ll(p[k - 1]), ll(p[k]));
      if (parked) {
        out.stoppedMs += dt;
        if (dt >= QUIET) out.quietMs += dt;
        if (runs[run][0] === k - 1) { if (since >= 200) out.stops++; since = 0; }
        continue;
      }
      since += d;
      if (dt > DRIVE_TIME.gap && d > DRIVE_TIME.stopRadius) {
        gap(p[k - 1].t, p[k].t, d, 'middle');
        out.meters += yield* metres(p.slice(from, k));
        from = k;
      } else out.movingMs += dt;
    }
    out.meters += yield* metres(p.slice(from));
    gap(tail, r1, null, i === segs.length - 1 ? 'end' : 'middle');
  }
  if (out.stops && since < 200) out.stops--; // the last one is where the trip ended
  gap(end, row.ended_at, null, segs.length ? 'end' : 'middle');
  return out;
}

// ───────────────────────────── a trip that was partly private

export type Span = [number, number];
/** What is left of a trip once the private parts are out, in order. A sliver of under a minute isn't a trip. */
export function workParts(from: number, to: number, hidden: Span[] = []): Span[] {
  const out: Span[] = [];
  let at = from;
  for (const [a, b] of [...hidden].filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0])) {
    if (Math.min(a, to) - at >= 60_000) out.push([at, Math.min(a, to)]);
    at = Math.max(at, b);
  }
  if (at === from || to - at >= 60_000) out.push([at, to]);
  return out;
}
/** The parts of one trip somebody can take out: each is a drive and the stop at the end of it. */
export function* partsSteps(row: { started_at: number; ended_at: number }, fixes: (GpsPoint & { seg: number })[]): Steps<Span[]> {
  const own = yield* legsSteps(fixes.filter((p) => p.t >= row.started_at && p.t <= row.ended_at)), starts = own.slice(1).map((l) => l.from);
  return [row.started_at, ...starts].map((a, i): Span => [a, starts[i] ?? row.ended_at]);
}
/** Hidden parts, tidied: in order, joined where they touch, never outside the trip. */
export function joinSpans(all: Span[], from: number, to: number): Span[] {
  const out: Span[] = [];
  for (const [a, b] of all.map(([x, y]): Span => [Math.max(from, x), Math.min(to, y)]).filter(([x, y]) => y > x).sort((x, y) => x[0] - y[0])) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b); else out.push([a, b]);
  }
  return out;
}
/** One part switched to private, or back again, from what was private before. */
export const turnSpan = (all: Span[], x: Span, hide: boolean, t: { started_at: number; ended_at: number | null }): Span[] => joinSpans(hide ? [...all, x] : cutSpan(all, x), t.started_at, t.ended_at ?? t.started_at);
/**
 * What a page shows as private while its switches are still being saved: what is saved, and then every press on its way.
 * One that couldn't be saved is taken out again, and what was private before it stays private.
 */
export function privateNow(t: { started_at: number; ended_at: number | null }, saved: Span[] = []) {
  let waiting: { span: Span; hide: boolean }[] = [];
  return {
    read: (now: Span[]) => { saved = now; },
    press: (span: Span, hide: boolean) => { const one = { span, hide }; waiting.push(one); return (ok: boolean) => { waiting = waiting.filter((x) => x !== one); if (ok) saved = turnSpan(saved, span, hide, t); }; },
    now: () => waiting.reduce((all, x) => turnSpan(all, x.span, x.hide, t), saved),
  };
}
export interface PartNow { span: Span; hidden: boolean; /** null: cut just now, and not measured yet */ meters: number | null; stoppedMs: number; pausedMs: number }
/** A trip's parts as they are the moment something is switched, before they have been measured again. */
export const partsNow = (parts: { span: Span; meters: number; stoppedMs: number; pausedMs: number }[], hidden: Span[]): PartNow[] => parts.flatMap((p) => {
  const cuts = [...new Set([...p.span, ...hidden.flat().filter((x) => x > p.span[0] && x < p.span[1])])].sort((a, b) => a - b), whole = cuts.length === 2;
  return cuts.slice(1).map((b, i): PartNow => ({ span: [cuts[i], b], hidden: hidden.some(([x, y]) => x <= cuts[i] && y >= b), meters: whole ? p.meters : null, stoppedMs: whole ? p.stoppedMs : 0, pausedMs: whole ? p.pausedMs : 0 }));
});
export const cutSpan = (all: Span[], [a, b]: Span): Span[] => all.flatMap(([x, y]): Span[] => [[x, Math.min(y, a)], [Math.max(x, b), y]]).filter(([x, y]) => y > x);

// ───────────────────────────── shift, day, week or month

export interface Period { key: string; from: number; to: number; ids: string[]; /** hours entered that belong here */ shifts: string[]; /** client times that belong here */ clients: string[] }
/** With no hours entered, work trips closer together than this are looked at together. That is not a shift: only a typed start and finish are. */
export const SHIFT_BREAK = SHIFT_RULES.apartMs;

const addDays = (day: string, n: number) => { const [y, m, d] = day.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
export const mondayOf = (day: string) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));

const slot = (kind: ReportKind, day: string) => `${kind}:${kind === 'day' ? day : kind === 'week' ? mondayOf(day) : day.slice(0, 7)}`;
/**
 * Only periods with a work trip or entered hours in them, oldest first. Hours belong to the day, week and month they
 * started in, and so do the trips inside them, so an overnight shift stays in one piece. Any other trip belongs to the
 * day it started in.
 */
export function periodsOf(kind: ReportKind, rows: WorkRow[], tzOf: (id: string) => string, shifts: Shift[] = [], tz = 'UTC', jobOf: (id: string) => string | null = () => null, clients: ClientTime[] = [], /** which period a day is in, when it isn't the usual one (core/workForm.ts) */ keyOf = (day: string) => slot(kind, day)): Period[] {
  const out: Period[] = [], sorted = [...rows].sort((a, b) => a.started_at - b.started_at), endOf = (r: WorkRow) => Math.max(r.started_at, r.ended_at ?? r.started_at);
  const mine = (r: WorkRow) => shiftsFor({ start: r.started_at, end: endOf(r), job: jobOf(r.id) }, shifts);
  if (kind === 'shift') {
    // a recording left on through two shifts is in both: each counts only its own part of it
    for (const s of shifts) out.push({ key: `shift:${s.id}`, from: s.start, to: s.end, shifts: [s.id], clients: clients.filter((c) => shiftsFor(c, shifts)[0]?.id === s.id).map((c) => c.id), ids: sorted.filter((r) => mine(r).some((x) => x.id === s.id)).map((r) => r.id) });
    let p: Period | null = null;
    for (const r of sorted) {
      if (mine(r).length) continue;
      if (p && r.started_at - p.to < SHIFT_BREAK) { p.ids.push(r.id); p.to = Math.max(p.to, endOf(r)); } else out.push((p = { key: `shift:${r.id}`, from: r.started_at, to: endOf(r), ids: [r.id], shifts: [], clients: [] }));
    }
    for (const c of clients) { // with no hours entered around it: beside the trips of that time, or on its own
      if (shiftsFor(c, shifts).length) continue;
      const near = out.find((q) => !q.shifts.length && c.start < q.to + SHIFT_BREAK && c.end > q.from - SHIFT_BREAK);
      if (near) { near.clients.push(c.id); near.from = Math.min(near.from, c.start); near.to = Math.max(near.to, c.end); } else out.push({ key: `shift:${c.id}`, from: c.start, to: c.end, ids: [], shifts: [], clients: [c.id] });
    }
    return out.sort((a, b) => a.from - b.from);
  }
  const at = (key: string, from: number, to: number) => { let p = out.find((x) => x.key === key); if (!p) out.push((p = { key, from, to, ids: [], shifts: [], clients: [] })); p.from = Math.min(p.from, from); p.to = Math.max(p.to, to); return p; };
  for (const s of shifts) at(keyOf(dayAt(s.start, tz)), s.start, s.end).shifts.push(s.id);
  for (const c of clients) at(keyOf(dayAt((shiftsFor(c, shifts)[0] ?? c).start, tz)), c.start, c.end).clients.push(c.id);
  for (const r of sorted) { const s = mine(r)[0]; at(keyOf(s ? dayAt(s.start, tz) : dayAt(r.started_at, tzOf(r.id))), r.started_at, endOf(r)).ids.push(r.id); }
  return out.sort((a, b) => a.from - b.from);
}

// ───────────────────────────── the report

/** What the person chose or typed. Kept on this phone (services/workReport.ts). */
export interface TripChoice { out?: boolean; note?: string; startTz?: string; endTz?: string; /** when its purpose was changed to Work */ edited?: number; /** parts that weren't work: never in a report */ hidden?: Span[]; /** which of their jobs it was for */ job?: string; /** what each drive in it was for, as they said */ drives?: DriveMark[] }
/** `job`: only trips for that one; notes are kept apart for each (`noteKey`) */
/** Somebody who doesn't drive for work gets no places at all until they choose some. */
export const placesOf = (p: { places?: Places }, ways?: WorkWay[] | null): Places => p.places ?? (drivesForWork(ways) ? 'stops' : 'none');
/**
 * A copy with only stop numbers, or no places, has none of the person's own words in it: no
 * note, no trip's name, and no job's. Jobs get a number. Clients have one
 * everywhere until the person chooses to show initials. All of it stays on the phone.
 */
export const numbersOnly = (places: Places) => places === 'stops' || places === 'none';
/** Numbers that were given for good, and the highest ever given, so none is given twice. */
export interface Numbers { of: Record<string, number>; to: number; /** which phone gave them, so its own file is known again */ id?: string; /** phones it was set up from, and how far their numbers are the same people */ from?: Record<string, number> }
const give = (n: Numbers | undefined, names: string[]): Numbers | undefined => {
  const had = new Map(Object.entries(n?.of ?? {})), last = Math.max(n?.to ?? 0, 0, ...had.values()), fresh = [...new Set(names)].filter((x) => x && !had.has(x));
  return fresh.length ? { ...n, of: Object.fromEntries([...had, ...fresh.map((x, i): [string, number] => [x, last + i + 1])]), to: last + fresh.length } : n;
};
/**
 * Each client's own number, so "Client 1" is the same person in every report from this phone, and each job's. Given once, in
 * the order they were first put in, kept when their times are taken out, and never given to anybody else. The same object
 * comes back when all have one.
 */
export function numbered(p: ReportPrefs): ReportPrefs {
  const trips = Object.values(p.trips ?? {}), marks = trips.flatMap((x) => x.drives ?? []).sort((a, b) => a.span[0] - b.span[0]);
  const clients = give(p.clientNumbers, [...[...(p.clients ?? [])].sort((a, b) => a.entered - b.entered || a.start - b.start || a.who.localeCompare(b.who)).map((x) => x.who), ...marks.flatMap((d) => d.who ?? [])]);
  const jobs = give(p.jobNumbers, [...[...(p.shifts ?? [])].sort((a, b) => a.entered - b.entered || a.start - b.start).map((x) => x.job), ...trips.map((x) => x.job)].map((x) => x?.trim() ?? ''));
  return clients === p.clientNumbers && jobs === p.jobNumbers ? p : { ...p, ...(clients ? { clientNumbers: clients } : {}), ...(jobs ? { jobNumbers: jobs } : {}) };
}
const calledBy = (word: string, n?: Numbers) => new Map(Object.entries(n?.of ?? {}).map(([x, i]) => [x, `${word} ${i}`]));
export const clientNumbers = (p: ReportPrefs) => calledBy('Client', numbered(p).clientNumbers);
const jobNumbers = (p: ReportPrefs) => calledBy('Job', numbered(p).jobNumbers);
export interface ReportPrefs extends TravelPrefs { /** the worker's own pages: everything they typed is there, whatever goes in a copy */ own?: boolean; /** print the initials or nicknames they typed. Off until they choose it, wherever they show they went */ initials?: boolean; clientNumbers?: Numbers; jobNumbers?: Numbers; /** names that are alike but were said to be different people */ apart?: string[][]; /** how they work (kept in the purpose settings, not here) */ ways?: WorkWay[]; clients?: ClientTime[]; limits?: Record<string, Limit>; /** keep clients out of the report */ noClients?: boolean; shared?: SharedRule; homePaid?: HomePaid; /** show limits on a client's hours. Not said: only if one was already set */ showLimits?: boolean; shifts?: Shift[]; job?: string; places?: Places; name?: string; tz?: string; trips?: Record<string, TripChoice>; notes?: Record<string, string> }
export const limitsOn = (p: ReportPrefs) => p.showLimits ?? Object.keys(p.limits ?? {}).length > 0;
export const noteKey = (period: string, job?: string | null) => (job ? `${period}|${job}` : period);

/** One for each part of a trip that was work: `row` then starts and ends where the part does. */
export interface TripInput { row: WorkRow; m: Measured; towns?: [string | null, string | null] | null; title?: string | null; /** a second part of the same trip: its note is printed once */ later?: boolean; /** its drives, when any was sorted: they cover all of it */ legs?: { m: Measured; from: number; mark?: DriveMark }[] }
/** Work inside one shift: `row` and `m` cover only the part between its start and finish, `full` the whole of it. */
export interface InsideInput { row: WorkRow; m: Measured; full: Span }
export interface ReportTrip {
  id: string; n: number; start: number; end: number; startTz: string; endTz: string; travel: Travel; m: Measured;
  from: string; to: string; title: string | null; note: string | null; edited: number | null;
  /** what each drive in it was for. The kilometres and minutes add up to the trip's */
  drives: { from: number; sort: DriveSort | null; who: string[]; meters: number; ms: number }[];
}
export interface Sum { meters: number; ms: number; drives: number }
export interface ReportClient { who: string; /** with this client, each minute once */ ms: number; times: ClientTime[]; /** travel time, set or driven: never part of `ms` */ travelMs: number; drive: Sum }
export interface Totals {
  meters: Record<Travel, number>; movingMs: Record<Travel, number>;
  stoppedMs: number; pausedMs: number; missingMs: number; unknownMs: number; spanMs: number; stops: number; trips: number; overlapping: number; /** recorded twice over: taken off `spanMs` already */ overlapMs: number;
}
/** Hours the person entered, and beside them what the phone recorded in that time. Never added to each other. */
export interface ReportShift { id: string; n: number; start: number; end: number; breakMs: number; hoursMs: number; job: string | null; entered: number; changed: number | null; holiday: boolean; trips: number; first: number | null; last: number | null; totals: Totals; /** no trip in this report covers it */ noTripMs: number; /** overlap paid again inside it, when they are paid for each client */ extraMs: number; /** travel paid on top of it */ topMs: number }
/** One way travel was paid in this report, and for whom (nobody named when clients are kept off it). `old`: saved before anybody was asked. */
export interface TravelUsed { way: TravelWay | 'old'; who: string[] }
export interface Report {
  clients: ReportClient[];
  /** with any client, each minute once, and how much of that was two or more at once */
  clientMs: number; shared: Shared[]; sharedRule: SharedRule; /** overlap paid again, on top of the hours entered (0 when it counts once) */ extraMs: number; /** two clients overlap here, and they haven't said if they are paid for both */ askShared: boolean; /** days with hours, or one client's times, that overlap themselves: only two sets of hours that were joined, or two names said to be one person, can do that */ clash: Clash; /** all travel time, set or driven, also when clients aren't named. A drive for two is in it once */ travelMs: number;
  /** how much of it is paid on top of the hours, and how much more would be once those days have a start and finish */ topMs: number; waitMs: number; travelUsed: TravelUsed[];
  /** driving nobody has sorted, when somebody's travel is the time really driven */ toSortM: number;
  /** time with clients that no entered hours cover (when there are some) */
  clientOutsideMs: number;
  /** driving by what it was for, when any was sorted. `none` is what wasn't */
  drives: Record<DriveSort | 'none', Sum> | null;
  /** it leads with hours, and says nothing about driving where there was none */
  hoursFirst: boolean;
  /** what a walk is called: the phone can't tell one from a ride */
  foot: string;
  shifts: ReportShift[];
  /** recorded travel in this report that no entered hours cover (when there are some) */
  outsideMs: number;
  kind: ReportKind; key: string; job: string | null; from: number; to: number; tz: string; day: string; name: string; note: string; places: Places;
  trips: ReportTrip[]; totals: Totals; days: { day: string; at: number; tz: string; trips: ReportTrip[]; totals: Totals; shifts: ReportShift[]; clients: ClientTime[]; shared: Shared[]; extraMs: number; travelMs: number; topMs: number; waitMs: number; /** travel time for each client named */ travelBy: Record<string, number> }[];
  /** still being recorded: named, never counted */
  unfinished: number;
}

const travelOf = (r: WorkRow): Travel => (r.activity === 'walk' ? 'walk' : r.role === 'passenger' ? 'passenger' : 'driver');

/** Nobody is on two trips at once: where recordings overlap, even by a second, that time counts once, for the one going furthest. Which it really was isn't known, and `overlapWords` says so. */
type Timed = Pick<ReportTrip, 'start' | 'end' | 'travel' | 'm'>;
export function totalsOf<X extends Timed>(trips: X[], each?: (x: X, part: number) => void): Totals {
  const z = () => ({ driver: 0, passenger: 0, walk: 0 });
  const out: Totals = { meters: z(), movingMs: z(), stoppedMs: 0, pausedMs: 0, missingMs: 0, unknownMs: 0, spanMs: 0, stops: 0, trips: trips.length, overlapping: 0, overlapMs: 0 };
  const add = (x: X, part: number) => {
    each?.(x, part);
    out.meters[x.travel] += x.m.meters * part;
    out.movingMs[x.travel] += x.m.movingMs * part;
    out.stoppedMs += x.m.stoppedMs * part; out.pausedMs += x.m.pausedMs * part;
    out[x.m.restored ? 'unknownMs' : 'missingMs'] += x.m.missingMs * part;
    out.spanMs += (x.end - x.start) * part; out.stops += x.m.stops * part;
  };
  const s = [...trips].sort((a, b) => a.start - b.start || a.end - b.end);
  for (let i = 0; i < s.length;) {
    let end = s[i].end, j = i + 1;
    while (j < s.length && s[j].start < end) end = Math.max(end, s[j++].end);
    const group = s.slice(i, j);
    i = j;
    if (group.length === 1) { add(group[0], 1); continue; }
    out.overlapping += group.length; out.overlapMs += group.reduce((t, x) => t + x.end - x.start, 0) - (end - group[0].start);
    const cuts = [...new Set(group.flatMap((x) => [x.start, x.end]))].sort((a, b) => a - b);
    for (let k = 1; k < cuts.length; k++) {
      const on = group.filter((x) => x.start <= cuts[k - 1] && x.end >= cuts[k]);
      if (!on.length) continue;
      const rate = (x: Timed) => x.m.meters / Math.max(1, x.end - x.start);
      const best = on.reduce((a, b) => (rate(b) > rate(a) ? b : a));
      add(best, (cuts[k] - cuts[k - 1]) / (best.end - best.start));
    }
  }
  out.stops = Math.round(out.stops);
  return out;
}

/** One trip's kilometres and minutes shared among its drives, so they always add up to the trip however it was cut. */
function shareOut(m: Measured, legs: NonNullable<TripInput['legs']>, noNames: boolean): ReportTrip['drives'] {
  const sum = (f: (x: Measured) => number) => legs.reduce((t, x) => t + f(x.m), 0), M = sum((x) => x.meters), T = sum((x) => x.movingMs), part = (v: number, all: number) => (all > 0 ? v / all : 1 / legs.length);
  return legs.map((x) => ({ from: x.from, sort: x.mark?.sort ?? null, who: noNames ? [] : x.mark?.who ?? [], meters: m.meters * part(x.m.meters, M), ms: m.movingMs * part(x.m.movingMs, T) }));
}
const SAME_PLACE = 200;
const apart = (a: { start: number; end: number }, b: { start: number; end: number }) => Math.max(0, a.start - b.end, b.start - a.end);
/** The ways travel was paid, in the order they first came up. The minutes aren't part of it: they are on each line. */
function usedIn(all: ClientTime[], noNames: boolean): TravelUsed[] {
  const out = new Map<string, TravelUsed>();
  for (const x of all) {
    const w = x.travel, set = !w || w.by === 'set';
    if (set && !travelMs(x)) continue;
    const key = !w ? 'old' : [w.by, 'hours' in w ? w.hours : '', w.by === 'set' ? w.per : ''].join(), had = out.get(key) ?? { way: w ?? 'old', who: [] };
    if (!noNames && !had.who.includes(x.who)) had.who.push(x.who);
    out.set(key, had);
  }
  return [...out.values()];
}
export function buildReport(kind: ReportKind, period: Period, inputs: TripInput[], typed: ReportPrefs, tz: string, job: string | null = null, shifts: Shift[] = [], inside: Record<string, InsideInput[]> = {}): Report {
  const ways = typed.ways, hoursFirst = !drivesForWork(ways), places = placesOf(typed, ways), bare = numbersOnly(places) && !typed.own;
  // names become numbers before anything is worked out, so no page or file made from this can hold one
  const number = typed.initials || typed.own ? null : clientNumbers(typed), jobNumber = bare ? jobNumbers(typed) : null, called = (who: string) => number?.get(who) ?? who, jobCalled = (j?: string | null) => (j && jobNumber ? jobNumber.get(j.trim()) ?? 'One job' : j) || null;
  const same = asOne(typed), one = new Map([...new Set((typed.clients ?? []).map((x) => x.who))].map((x) => [called(x), called(same(x))])), person = <C extends { who: string }>(all: C[]) => all.map((x) => ({ ...x, who: one.get(x.who) ?? x.who }));
  const prefs: ReportPrefs = number ? { ...typed, clients: typed.clients?.map((x) => ({ ...x, who: called(x.who) })) } : typed;
  if (number) inputs = inputs.map((x) => ({ ...x, legs: x.legs?.map((l) => (l.mark?.who?.length ? { ...l, mark: { ...l.mark, who: l.mark.who.map((w) => number.get(w) ?? 'A client') } } : l)) }));
  const known: LonLat[] = [];
  let made = 0; // stops with no position still get their own number
  const stop = (p: LonLat | null) => {
    const i = p ? known.findIndex((k) => haversine(k, p) <= SAME_PLACE) : -1;
    if (i < 0) { known[made] = p ?? [NaN, NaN]; made++; }
    return `Stop ${i < 0 ? made : i + 1}`;
  };
  const trips: ReportTrip[] = [], saidFor = new Map<ReportTrip, string[][]>();
  const mine = inputs.filter((x) => period.ids.includes(x.row.id) && !prefs.trips?.[x.row.id]?.out).sort((a, b) => a.row.started_at - b.row.started_at);
  for (const { row, m, towns, title, later, legs } of mine) {
    if (!finished(row)) continue;
    const c = prefs.trips?.[row.id] ?? {}, startTz = c.startTz ?? tz;
    const name = (i: 0 | 1, p: LonLat | null) => (places === 'stops' ? stop(p) : towns?.[i] ?? UNKNOWN);
    trips.push({
      id: row.id, n: trips.length + 1, start: row.started_at, end: Math.max(row.started_at, row.ended_at), startTz, endTz: c.endTz ?? startTz, travel: travelOf(row), m,
      from: name(0, m.first), to: name(1, m.last), title: places === 'names' ? title?.trim() || null : null, note: later || bare ? null : c.note?.trim() || null, edited: c.edited ?? null,
      drives: travelOf(row) === 'driver' ? shareOut(m, legs ?? [], !!prefs.noClients) : [],
    });
    saidFor.set(trips[trips.length - 1], (legs ?? []).map((x) => [...new Set(x.mark?.who ?? [])]));
  }
  // kept off the report by name, their travel time and shared time are still part of the person's own totals
  const everyone = (prefs.clients ?? []).filter((x) => period.clients.includes(x.id)).sort((a, b) => a.start - b.start || a.who.localeCompare(b.who)), times = prefs.noClients ? [] : everyone, shared = sharedTimes(person(times));
  const sharedRule = prefs.shared ?? CLIENT_RULES.shared;
  const hours: ReportShift[] = shifts.filter((x) => period.shifts.includes(x.id)).sort((a, b) => a.start - b.start).map((x, i) => {
    const own = (inside[x.id] ?? []).filter((y) => finished(y.row) && !prefs.trips?.[y.row.id]?.out), totals = totalsOf(own.map((y) => ({ start: y.row.started_at, end: y.row.ended_at!, travel: travelOf(y.row), m: y.m })));
    return { id: x.id, n: i + 1, start: x.start, end: x.end, breakMs: x.breakMs, hoursMs: hoursOf(x), job: jobCalled(x.job), entered: x.entered, changed: x.changed ?? null, holiday: !!x.holiday, trips: own.length, totals, noTripMs: Math.max(0, spanOf(x) - totals.spanMs), extraMs: sharedRule === 'each' ? sharedExtra(person(everyone), [x]) : 0, topMs: 0,
      first: own.length ? Math.min(...own.map((y) => y.full[0])) : null, last: own.length ? Math.max(...own.map((y) => y.full[1])) : null };
  });
  const jobOf = (id: string) => prefs.trips?.[id]?.job ?? null, entered = shifts.filter((x) => period.shifts.includes(x.id));
  const outsideMs = hours.length ? onceMs(trips.flatMap((x) => shiftsFor({ ...x, job: jobOf(x.id) }, entered).reduce((left, y) => cutSpan(left, [y.start, y.end]), [[x.start, x.end]] as Span[])).map(([start, end]) => ({ start, end }))) : 0;
  const zero = (): Sum => ({ meters: 0, ms: 0, drives: 0 }), sorted = { with: zero(), between: zero(), home: zero(), none: zero() }, forWho = new Map<string, Sum>();
  const drives = new Map<string, { x: ReportTrip; at: number; ms: number; who: string[] }>();
  const totals = totalsOf(trips, (x, part) => {
    x.drives.forEach((d, i) => { const k = `${x.n}|${i}`, y = drives.get(k) ?? { x, at: d.from, ms: 0, who: saidFor.get(x)?.[i] ?? [] }; y.ms += d.ms * part; drives.set(k, y); });
    const put = (s: Sum, d: ReportTrip['drives'][number]) => { s.meters += d.meters * part; s.ms += d.ms * part; };
    if (x.travel === 'driver') for (const d of x.drives.length ? x.drives : [{ from: x.start, sort: null, who: [], meters: x.m.meters, ms: x.m.movingMs }]) { put(sorted[d.sort ?? 'none'], d); for (const w of d.who) { if (!forWho.has(w)) forWho.set(w, zero()); put(forWho.get(w)!, d); } }
  });
  for (const x of trips) for (const d of x.drives) { sorted[d.sort ?? 'none'].drives++; for (const w of d.who) forWho.get(w)!.drives++; }
  const clients: ReportClient[] = [...new Set([...times.map((x) => x.who), ...forWho.keys()])].map((who) => { const own = times.filter((x) => x.who === who); return { who, times: own, ms: onceMs(own), travelMs: 0, drive: forWho.get(who) ?? zero() }; });
  const clientOutsideMs = hours.length ? onceMs(times) - onceMs(times.flatMap((x) => entered.filter((y) => overlap(x, y) > 0).map((y) => ({ start: Math.max(x.start, y.start), end: Math.min(x.end, y.end) })))) : 0;
  // with all their hours, not only this week's: a shift past midnight can meet the next week's first
  const twice = <X extends { id: string; start: number; end: number }>(here: X[], every: X[], alike: (a: X, b: X) => boolean) => [...new Set(here.filter((x) => every.some((y) => y.id !== x.id && alike(x, y) && overlap(x, y) > 0)).map((x) => dayAt(x.start, tz)))].sort();
  const clash: Clash = { hours: twice(entered, shifts, () => true), clients: twice(times, prefs.clients ?? [], (a, b) => a.who === b.who) };
  const days: Report['days'] = [], dayOf = (day: string, at: number, z: string) => { let d = days.find((y) => y.day === day); if (!d) days.push((d = { day, at, tz: z, trips: [], totals: null as never, shifts: [], clients: [], shared: [], extraMs: 0, travelMs: 0, topMs: 0, waitMs: 0, travelBy: {} })); return d; };
  // travel paid on top goes with the hours nearest to it that day; with none entered, there is nothing yet for it to be on top of
  const addTravel = (d: Report['days'][number], at: { start: number; end: number }, ms: number, who: string[], top: number) => {
    d.travelMs += ms;
    if (!prefs.noClients && ms) for (const w of who) d.travelBy[w] = (d.travelBy[w] ?? 0) + ms;
    const s = [...d.shifts].sort((a, b) => apart(a, at) - apart(b, at) || overlap(b, at) - overlap(a, at))[0];
    if (s) s.topMs += top; else d.waitMs += top;
  };
  for (const x of hours) dayOf(dayAt(x.start, tz), x.start, tz).shifts.push(x);
  for (const x of trips) { const own = shiftsFor({ ...x, job: jobOf(x.id) }, entered)[0]; dayOf(own ? dayAt(own.start, tz) : dayAt(x.start, x.startTz), x.start, x.startTz).trips.push(x); }
  for (const x of everyone) { const d = dayOf(dayAt((shiftsFor(x, entered)[0] ?? x).start, tz), x.start, tz); if (!prefs.noClients) d.clients.push(x); addTravel(d, x, travelMs(x), [x.who], x.travel?.by === 'set' && x.travel.hours === 'top' ? travelMs(x) : 0); }
  // the time really driven, for whoever is paid that way: each drive goes by the visit it was nearest to, and one for two counts once
  for (const y of drives.values()) {
    const span = { start: y.at, end: y.at + y.ms }, near = y.who.map((who) => ({ who, way: (prefs.clients ?? []).filter((c) => c.who === who).sort((a, b) => apart(a, span) - apart(b, span))[0]?.travel })).filter((v) => v.way?.by === 'drove'), whole = Math.round(y.ms / 60_000) * 60_000;
    if (!near.length || !whole) continue;
    // driving inside the start and finish is in the hours already, whatever they said: only the rest can go on top
    const out = Math.min(whole, Math.round((y.ms - shifts.reduce((t, s) => t + overlap(span, s), 0)) / 60_000) * 60_000);
    addTravel(days.find((d) => d.trips.includes(y.x))!, span, whole, near.map((v) => v.who), near.some((v) => v.way?.by === 'drove' && v.way.hours === 'top') ? Math.max(0, out) : 0);
  }
  days.sort((a, b) => a.day.localeCompare(b.day));
  for (const d of days) { d.totals = totalsOf(d.trips); d.shared = sharedTimes(person(d.clients)); d.extraMs = d.shifts.reduce((t, x) => t + x.extraMs, 0); d.topMs = d.shifts.reduce((t, x) => t + x.topMs, 0); }
  const all = (f: (d: Report['days'][number]) => number) => days.reduce((t, d) => t + f(d), 0), extraMs = all((d) => d.extraMs), travelUsed = usedIn(everyone, !!prefs.noClients);
  for (const c of clients) c.travelMs = all((d) => d.travelBy[c.who] ?? 0);
  return {
    hoursFirst, foot: ways?.includes('move') ? 'On foot or by bike' : TRAVEL.walk, kind, key: period.key, job: jobCalled(job), tz, shifts: hours, outsideMs, places, trips, days, totals, clients, clientMs: sharedRule === 'each' ? [...new Set(person(times).map((x) => x.who))].reduce((t, who) => t + onceMs(person(times).filter((x) => x.who === who)), 0) : onceMs(times), shared, sharedRule, extraMs, clash, askShared: !prefs.shared && sharedTimes(person(everyone)).length > 0, travelMs: all((d) => d.travelMs), topMs: all((d) => d.topMs), waitMs: all((d) => d.waitMs), travelUsed, toSortM: travelUsed.some((x) => x.way !== 'old' && x.way.by === 'drove') ? sorted.none.meters : 0, clientOutsideMs, drives: trips.some((x) => x.drives.some((d) => d.sort)) ? sorted : null, name: prefs.name?.trim() ?? '', note: bare ? '' : prefs.notes?.[noteKey(period.key, job)]?.trim() ?? '',
    from: Math.min(...[...trips, ...hours].map((x) => x.start), ...(trips.length || hours.length ? [] : [period.from])), to: Math.max(...[...trips, ...hours].map((x) => x.end), ...(trips.length || hours.length ? [] : [period.to])),
    day: kind === 'week' ? period.key.slice(5, 15) : kind === 'month' ? period.key.slice(6) : dayAt(period.from, period.shifts.length ? tz : prefs.trips?.[period.ids[0]]?.startTz ?? tz),
    unfinished: mine.filter((x) => !finished(x.row)).length,
  };
}

// ───────────────────────────── in words: the screen, the page and the spreadsheet all say the same

/** Said on every page and in every file. */
export const NOT_A = 'This is not a timesheet, payroll record, NDIS claim or proof of working hours.';
export const ABOUT = [
  `This is a record of travel recorded by this phone. ${NOT_A} It is not tax or award advice.`,
  'Kilometres and times come from the phone’s GPS and haven’t been checked against a trip meter. Where the phone had no location, the gap is shown and nothing is added for it.',
  'Stops shorter than 3 minutes count as moving. Times are rounded to the minute, so a column may be a minute out.',
  'It covers only the trips listed here, which may not be all the travel that day. A shift or a trip that runs past midnight counts on the day it started.',
];
export const ABOUT_HOURS = 'Start, finish and breaks were entered by the worker. The phone didn’t measure them.';
/** Nothing here says hours were entered when only clients' times were. */
const enteredBy = (r: Pick<Report, 'shifts'>) => (r.shifts.length ? ABOUT_HOURS : 'Client times were entered by the worker. The phone didn’t measure them, and no start and finish of work was entered.');
const ABOUT_ONLY_HOURS = [`${NOT_A} It is not tax or award advice.`, 'It covers only the hours listed here. A shift that runs past midnight counts on the day it started.'];
const about = () => ABOUT.map((s) => (unitsAreMiles() ? s.replace('Kilometres', 'Miles') : s));

export const dur = (ms: number) => { const m = Math.round(ms / 60_000), h = Math.floor(m / 60); return h ? (m % 60 ? `${h} h ${m % 60} min` : `${h} h`) : `${m} min`; };
/** To the second, where rounding to the minute would hide what was taken off. */
const exact = (ms: number) => { const s = Math.round(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return [h && `${h} h`, m && `${m} min`, s % 60 && `${s % 60} sec`].filter(Boolean).join(' ') || '0 min'; };
export const dist = (m: number) => fmtKm(m, 1);
export const timeAt = (t: number, tz: string, locale = deviceLocale()) => new Date(t).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit', timeZone: tz }).replace(/\u202f/g, ' ');
const longDay = (day: string, locale = deviceLocale()) => new Date(`${day}T12:00:00Z`).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const shortDay = (day: string, locale = deviceLocale()) => new Date(`${day}T12:00:00Z`).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(/,/g, '');
const monthName = (m: string, locale = deviceLocale()) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
export const TRAVEL: Record<Travel, string> = { driver: 'Driving', passenger: 'As a passenger', walk: 'On foot' };
const plural = (n: number, one: string, many = `${one}s`) => `${fmtCount(n)} ${n === 1 ? one : many}`;

/** `shifts`: with no hours entered there is no shift, however close together the trips were. */
export const periodTitle = (kind: ReportKind, p: { from: number; key: string; shifts: { length: number } }, tz: string) =>
  kind === 'month' ? monthName(p.key.slice(6)) : kind === 'week' ? `Week of ${longDay(p.key.slice(5, 15))}` : kind === 'day' ? longDay(p.key.slice(4)) : `${p.shifts.length ? 'Shift from' : 'From'} ${timeAt(p.from, tz)}, ${longDay(dayAt(p.from, tz))}`;

/** Daylight saving began or ended while the trip was going. */
const clocksChanged = (x: { start: number; end: number; startTz: string; endTz: string }) => x.startTz === x.endTz && zoneLabel(x.startTz, x.start) !== zoneLabel(x.endTz, x.end);

/** "10:05 pm to 4:20 am on Tue 5 Jan", with the zones when they differ from each other or from the report's own (`tz`). */
export function when(x: ReportTrip, tz: string): string {
  const zones = x.startTz !== x.endTz || x.startTz !== tz || clocksChanged(x), d1 = dayAt(x.start, x.startTz), d2 = dayAt(x.end, x.endTz);
  return `${timeAt(x.start, x.startTz)}${zones ? ` ${zoneLabel(x.startTz, x.start)}` : ''} to ${timeAt(x.end, x.endTz)}${zones ? ` ${zoneLabel(x.endTz, x.end)}` : ''}${d1 !== d2 ? ` on ${shortDay(d2)}` : ''}`;
}

const UNKNOWN = 'Town not known';
/** Where a day began or ended, which is usually home, and where a private part began. */
export const HIDDEN = 'Place not shown';
/** From where to where. Two ends in one town don't mean it stayed there, or came back to the same spot. */
export const travelWord = (r: Pick<Report, 'foot'>, k: Travel) => (k === 'walk' ? r.foot : TRAVEL[k]);
export const whereOf = (x: ReportTrip, places: Places) => places === 'none' ? '' : `${x.from !== x.to ? `${x.from} to ${x.to}` : places === 'stops' ? `${x.from} and back` : x.from === UNKNOWN ? 'Towns not known' : x.from === HIDDEN ? 'Places not shown' : `Starts and finishes in ${x.from}`}${x.title ? `. ${x.title}` : ''}`;

const MAX_LISTED = 8;
/** Gaps, pauses and anything else somebody reading the trip should know. */
export function tripNotes(x: ReportTrip, tz: string): string[] {
  const out: string[] = [], m = x.m;
  if (m.restored) out.push('This trip came back from a backup. The distance is the one saved then, and may include straight lines across gaps. How much of the time was moving isn’t known.');
  const turned = clocksChanged(x); // 2:30 am comes twice on that night: each time says which it is
  const at = (t: number) => `${timeAt(t, x.startTz)}${turned ? ` ${zoneLabel(x.startTz, t).replace(/^.*\(|\)$/g, '')}` : ''}`;
  const zone = !turned && (x.startTz !== x.endTz || x.startTz !== tz) ? ` ${zoneLabel(x.startTz, x.start).split(' (')[0]}` : '';
  const list = <G extends { from: number; to: number }>(all: G[], word: (g: G) => string, rest: string) => {
    for (const g of all.slice(0, MAX_LISTED)) out.push(word(g));
    const more = all.slice(MAX_LISTED);
    if (more.length) out.push(`${more.length} more ${rest}, ${dur(more.reduce((s, g) => s + g.to - g.from, 0))} in all.`);
  };
  if (!m.restored) list(m.gaps, (g) => `No location from ${at(g.from)} to ${at(g.to)}${zone} (${dur(g.to - g.from)}).${g.straightM ? ` The two ends are ${dist(g.straightM)} apart in a straight line. That isn’t counted.` : ''}`, 'gaps like this');
  list(m.pauses, (g) => `Recording paused from ${at(g.from)} to ${at(g.to)}${zone} (${dur(g.to - g.from)}).`, 'pauses');
  if (m.bySteps) out.push('The phone’s position jumped about on this walk, as it does indoors, so the distance comes from the steps it counted.');
  if (turned) out.push('The clocks changed during this trip. Its length is the time that really passed.');
  if (m.quietMs >= QUIET) out.push(`No location arrived for ${dur(m.quietMs)} while the phone seemed to stay in one place. That is counted as stopped.`);
  if (x.edited) out.push(`Purpose changed to Work on ${shortDay(dayAt(x.edited, x.startTz))}.`);
  return out;
}

const facts = (x: { meters: number; m: Pick<Measured, 'movingMs' | 'stoppedMs' | 'pausedMs' | 'missingMs' | 'stops' | 'restored'>; span: number }): [string, string][] => {
  const f: [string, string][] = [['Distance recorded', dist(x.meters)], ['Start to finish', dur(x.span)]];
  if (x.m.restored) return [...f, ['Moving or stopped', 'Not known']];
  f.push(['Moving', dur(x.m.movingMs)]);
  if (x.m.stoppedMs >= 30_000) f.push(['Stopped', `${dur(x.m.stoppedMs)}${x.m.stops ? `, ${plural(x.m.stops, 'stop')} on the way` : ''}`]);
  if (x.m.pausedMs >= 30_000) f.push(['Paused', dur(x.m.pausedMs)]);
  if (x.m.missingMs >= 30_000) f.push(['No location', dur(x.m.missingMs)]);
  return f;
};
export const tripFacts = (x: ReportTrip) => facts({ meters: x.m.meters, m: x.m, span: x.end - x.start });

/** Two recordings of one time: it counts once, and what can't be known about it is said. */
export function overlapWords(r: Pick<Report, 'trips' | 'totals' | 'foot'>): string | null {
  const t = r.totals; if (t.overlapMs < 1000) return null;
  const s = [...r.trips].sort((a, b) => a.start - b.start), kinds = TRAVELS.filter((k) => s.some((x, i) => x.travel === k && s.some((y, j) => i !== j && y.start < x.end && y.end > x.start)));
  const how: Record<Travel, string> = { driver: 'driving', passenger: 'as a passenger', walk: r.foot.toLowerCase() };
  return `${t.overlapping} trips overlap. Totals count that time once. For those ${exact(t.overlapMs)}, the phone can’t be sure which trip the distance belongs to${kinds.length > 1 ? `, or ${kinds.map((k) => `how much was ${how[k]}`).join(' and ')}` : ''}.`;
}

/** Time between the first trip and the last that no trip here covers. Only where no hours were entered: with hours, the shift has its own line for it. */
const gapMs = (x: { shifts: unknown[]; trips: ReportTrip[]; totals: Totals }) => { if (x.shifts.length || x.trips.length < 2) return 0; const g = Math.max(...x.trips.map((y) => y.end)) - Math.min(...x.trips.map((y) => y.start)) - x.totals.spanMs; return g >= 60_000 ? g : 0; };
const GAP = 'Between these trips: no work trip in this report'; // true whether or not something else was recorded then, and gives nothing away
/** Each day's gap in a report of several days. A gap from one day to the next is only the night. */
export const dayGap = (d: { shifts: unknown[]; trips: ReportTrip[]; totals: Totals }) => (gapMs(d) ? `${dur(gapMs(d))} between trips: no work trip in this report.` : '');
const oneRun = (r: Report) => r.kind === 'shift' || r.kind === 'day';
export const gapNotes = (r: Report): string[] => ((oneRun(r) ? gapMs(r) : r.days.some(gapMs)) ? ['Trips can’t say whether the time between them was work, or paid.'] : []);

/** Never which of them is right: only the worker knows. */
export interface Clash { hours: string[]; clients: string[] }
export const clashDays = (r: Pick<Report, 'clash'>) => [...new Set([...r.clash.hours, ...r.clash.clients])].sort();
export const clashWords = (r: Pick<Report, 'clash'>): string[] => {
  const on = (d: string[]) => `${both(d.map((x) => shortDay(x)))} ${d.length === 1 ? 'has' : 'have'}`, { hours, clients } = r.clash;
  return [...(hours.length ? [`${on(hours)} hours that overlap, and the total counts both.`] : []), ...(clients.length ? [`${on(clients)} times with one client that overlap. Each minute counts once.`] : [])];
};
/** Things to look at before sharing: said on the screen and printed at the top. */
export function warnings(r: Report): string[] {
  const out: string[] = [], t = r.totals;
  if (r.unfinished) out.push(`${r.unfinished === 1 ? 'One trip was' : `${r.unfinished} trips were`} still being recorded when this was made, so ${r.unfinished === 1 ? 'it isn’t' : 'they aren’t'} included.`);
  const gaps = r.trips.filter((x) => !x.m.restored && x.m.missingMs >= 60_000);
  if (gaps.length) out.push(`The phone had no location for ${dur(t.missingMs)} on ${plural(gaps.length, 'trip')}. Gaps are shown, not filled in.`);
  const back = r.trips.filter((x) => x.m.restored).length;
  if (back) out.push(`${plural(back, 'trip')} came back from a backup, with less detail.`);
  if (r.outsideMs >= 60_000) out.push(`${dur(r.outsideMs)} of recorded travel is outside the hours entered.`);
  if (r.clientOutsideMs >= 60_000) out.push(`${dur(r.clientOutsideMs)} with clients is outside the hours entered.`);
  if (r.waitMs) out.push(waitWords(r.waitMs));
  if (r.toSortM >= 50) out.push(toSortWords(r.toSortM));
  out.push(...clashWords(r));
  const twice = overlapWords(r); if (twice) out.push(twice);
  const edited = r.trips.filter((x) => x.edited).length;
  if (edited) out.push(`${plural(edited, 'trip')} had ${edited === 1 ? 'its' : 'their'} purpose changed to Work afterwards.`);
  return out;
}

export interface Sheet {
  /** the three numbers somebody looks for first */
  big: { value: string; label: string }[];
  /** a row for each day, when there is more than one */
  table: { head: string[]; rows: string[][] } | null;
  title: string; lines: string[]; warnings: string[]; totals: [string, string][];
  /** the sections above the days, in order */
  parts: { title: string; rows: [string, string][]; notes: string[] }[];
  /** hours come before travel */
  hoursFirst: boolean;
  /** all the hours in it, when there is more than one shift */
  hours: [string, string][] | null;
  days: { heading: string; sum: string; shifts: { head: string; entered: [string, string][]; phone: [string, string][]; when: string }[]; clients: [string, string][]; shared: string[]; trips: { sorted: string[]; head: string; where: string; facts: [string, string][]; notes: string[]; note: string | null }[] }[];
  note: string; about: string[];
}

const TRAVELS: Travel[] = ['driver', 'passenger', 'walk'];
export function totalRows(r: Report): [string, string][] {
  const t = r.totals, used = TRAVELS.filter((k) => r.trips.some((x) => x.travel === k));
  const time = t.overlapMs >= 1000 ? exact : dur; // so what was taken off can be seen, and the lines still add up
  const rows: [string, string][] = used.map((k) => [travelWord(r, k), `${dist(t.meters[k])}${r.trips.some((x) => x.travel === k && !x.m.restored) ? `, ${time(t.movingMs[k])} moving` : ''}`]);
  if (!r.hoursFirst || t.stoppedMs >= 30_000) rows.push(['Stopped', `${time(t.stoppedMs)}${t.stops ? `, ${plural(t.stops, 'stop')} on the way of 3 minutes or longer` : ''}`]);
  if (t.pausedMs >= 30_000) rows.push(['Recording paused', time(t.pausedMs)]);
  if (t.missingMs >= 30_000) rows.push(['No location', time(t.missingMs)]);
  if (t.unknownMs >= 30_000) rows.push(['From a backup, not known if moving or stopped', time(t.unknownMs)]);
  rows.push([r.trips.length > 1 ? `All ${r.trips.length} trips, start to finish` : 'Start to finish', time(t.spanMs)]);
  if (oneRun(r) && gapMs(r)) rows.push([GAP, dur(gapMs(r))]);
  return rows;
}

export interface Pay { worked: string; /** the overlap once more for each extra client, when each is paid */ again: string | null; /** travel paid on top of the hours */ travel: string | null; total: string; ms: number }
/** Hours to pay when something goes on top of the hours worked, and each part of it. In whole minutes, so it adds up as printed. Null when there is nothing to add, and the hours are just the hours. */
export function payOf(x: { shifts: { hoursMs: number }[]; extraMs: number; topMs: number }): Pay | null {
  if (!x.extraMs && !x.topMs) return null;
  const min = (ms: number) => Math.round(ms / 60_000) * 60_000, worked = min(x.shifts.reduce((t, y) => t + y.hoursMs, 0)), again = min(x.extraMs), travel = min(x.topMs), ms = worked + again + travel;
  return { worked: dur(worked), again: again ? dur(again) : null, travel: travel ? dur(travel) : null, total: dur(ms), ms };
}
/** For the screen: a figure stays with its unit when a line is full: never "7" on one line and "h" on the next. */
export const whole = (x: string) => x.replace(/(\d) (?=(h|min|km|mi)\b)/g, '$1\u00a0').replace(/(h) (?=\d)/g, '$1\u00a0');
/** The bigger figure never stands without how it is made up: this, or `payRows`, is beside it on every page and in every file. */
export const payWords = (p: Pay) => `${[`${p.worked} worked`, p.again && `${p.again} of overlap paid again`, p.travel && `${p.travel} of travel`].filter(Boolean).join(' + ')} = ${p.total} to pay.`;
const AGAIN = 'Overlap, paid again', ON_TOP = 'Travel, on top of the hours', TO_PAY = 'Hours to pay';
export const payRows = (p: Pay | null): [string, string][] => (p ? [...(p.again ? [[AGAIN, p.again] as [string, string]] : []), ...(p.travel ? [[ON_TOP, p.travel] as [string, string]] : []), [TO_PAY, p.total]] : []);
export const payBig = (p: Pay) => ({ value: p.total, label: p.again && p.travel ? 'to pay, all together' : `to pay, with ${p.again ? 'overlap' : 'travel'}` });
/** Columns for what is added, only when something is: the same ones in every table and spreadsheet. */
export const payCols = (r: Pick<Report, 'extraMs' | 'topMs'>): { head: string; of: (p: Pay | null) => string | null | undefined; ms: (x: { extraMs: number; topMs: number }) => number }[] => [...(r.extraMs ? [{ head: AGAIN, of: (p: Pay | null) => p?.again, ms: (x: { extraMs: number }) => x.extraMs }] : []), ...(r.topMs ? [{ head: ON_TOP, of: (p: Pay | null) => p?.travel, ms: (x: { topMs: number }) => x.topMs }] : [])];

/** Travel first, then hours, for a driver; hours first for everybody else. Whoever only walked or rode along gets that, not driving. */
export function bigOf(r: Report): Sheet['big'] {
  const t = r.totals, sum = r.shifts.reduce((h, x) => h + x.hoursMs, 0), pay = payOf(r), hours = r.shifts.length ? [{ value: dur(sum), label: 'of work, entered' }, ...(pay ? [payBig(pay)] : [])] : [];
  if (!hours.length && r.clients.length && r.clientMs) hours.push({ value: dur(onceMs(r.clients.flatMap((c) => c.times))), label: 'with clients, entered' });
  if (!r.trips.length) return hours;
  const k = TRAVELS.find((x) => t.meters[x] >= 50) ?? r.trips[0]?.travel ?? 'driver', known = r.trips.some((x) => x.travel === k && !x.m.restored);
  const travel = [{ value: dist(t.meters[k]), label: k === 'driver' ? 'driven' : k === 'walk' ? r.foot.toLowerCase() : 'as a passenger' },
    { value: known ? dur(t.movingMs[k]) : 'Not known', label: k === 'driver' ? 'driving' : 'moving' },
    { value: fmtCount(r.trips.length), label: r.trips.length === 1 ? 'trip' : 'trips' }];
  return r.hoursFirst ? [...hours, ...travel] : [...travel, ...hours];
}

/** One shift in words: what was entered, and what the phone recorded in that time. Each list adds up to start to finish. */
export function shiftWords(x: ReportShift, r: Pick<Report, 'tz' | 'foot' | 'hoursFirst'>, many: boolean): Sheet['days'][number]['shifts'][number] {
  const tz = r.tz, label = (t: number) => zoneLabel(tz, t), turned = label(x.start) !== label(x.end), d1 = dayAt(x.start, tz);
  const at = (t: number) => `${timeAt(t, tz)}${turned ? ` ${label(t).replace(/^.*\(|\)$/g, '')}` : ''}${dayAt(t, tz) !== d1 ? `, ${shortDay(dayAt(t, tz))}` : ''}`, on = (t: number) => `${shortDay(dayAt(t, tz))} ${dayAt(t, tz).slice(0, 4)}`;
  const t = x.totals, phone: [string, string][] = [];
  if (x.first != null) phone.push(['First trip started', at(x.first)], ['Last trip finished', at(x.last!)]);
  for (const k of TRAVELS) if (t.movingMs[k] >= 30_000 || t.meters[k] >= 50) phone.push([travelWord(r, k), `${dist(t.meters[k])}, ${dur(t.movingMs[k])}`]);
  if (t.stoppedMs >= 30_000) phone.push(['Stopped on a trip', `${dur(t.stoppedMs)}${t.stops ? `, ${plural(t.stops, 'stop')} on the way` : ''}`]);
  if (t.pausedMs >= 30_000) phone.push(['Recording paused', dur(t.pausedMs)]);
  if (t.missingMs >= 30_000) phone.push(['No location', dur(t.missingMs)]);
  if (t.unknownMs >= 30_000) phone.push(['From a backup, not known if moving or stopped', dur(t.unknownMs)]);
  if (!r.hoursFirst || x.trips) phone.push(['No trip in this report', dur(x.noTripMs)]);
  return {
    head: `${many ? `Shift ${x.n}` : 'Shift'}: ${dur(x.hoursMs)}${x.job ? `, ${x.job}` : ''}`,
    entered: [['Start', at(x.start)], ['Finish', at(x.end)], ['Start to finish', dur(x.end - x.start)], ['Unpaid breaks', x.breakMs ? dur(x.breakMs) : 'None'], ['Hours after breaks', dur(x.hoursMs)], ...payRows(payOf({ ...x, shifts: [x] })), ...(x.holiday ? [['Public holiday', 'Yes'] as [string, string]] : [])],
    phone, when: `Entered ${on(x.entered)}${x.changed ? `, changed ${on(x.changed)}` : ''}.${turned ? ' The clocks changed during this shift. Its length is the time that really passed.' : ''}${dayAt(x.end - 1, tz) !== d1 ? ` It finished on ${shortDay(dayAt(x.end, tz))} and counts on ${shortDay(d1)}, the day it started.` : ''}`,
  };
}
export const hoursRows = (r: Report): [string, string][] => { const sum = (f: (x: ReportShift) => number) => r.shifts.reduce((t, x) => t + f(x), 0); return [['Shifts', fmtCount(r.shifts.length)], ['Start to finish, all together', dur(sum((x) => x.end - x.start))], ['Unpaid breaks', sum((x) => x.breakMs) ? dur(sum((x) => x.breakMs)) : 'None'], ['Hours after breaks', dur(sum((x) => x.hoursMs))], ...payRows(payOf(r)), ...(r.shifts.some((x) => x.holiday) ? [['Of those, on a public holiday', dur(sum((x) => (x.holiday ? x.hoursMs : 0)))] as [string, string]] : [])]; };

/** A row for each day. Hours or travel first, and for hours-first no column that would be empty all the way down. */
function tableOf(r: Report): Sheet['table'] {
  const all = (o: Record<Travel, number>) => TRAVELS.reduce((s, k) => s + o[k], 0), T = r.totals, only = TRAVELS.filter((k) => T.meters[k] >= 50);
  type Day = Report['days'][number];
  const hours: [string, (d: Day) => string][] = r.shifts.length ? [['Hours entered', (d) => (d.shifts.length ? dur(d.shifts.reduce((h, x) => h + x.hoursMs, 0)) : 'None')]] : [];
  if (hours.length && r.hoursFirst && r.shifts.some((x) => x.breakMs)) hours.push(['Unpaid breaks', (d) => { const b = d.shifts.reduce((h, x) => h + x.breakMs, 0); return b ? dur(b) : 'None'; }]);
  const adds = payCols(r); if (adds.length) hours.push(...adds.map((c): [string, (d: Day) => string] => [c.head, (d) => c.of(payOf(d)) ?? 'None']), [TO_PAY, (d) => payOf(d)?.total ?? (d.shifts.length ? dur(d.shifts.reduce((h, x) => h + x.hoursMs, 0)) : 'None')]);
  const travel: [string, (d: Day) => string, boolean][] = [
    ['Trips', (d) => fmtCount(d.trips.length), !!r.trips.length],
    [only.length > 1 ? 'All distance' : r.hoursFirst && only[0] ? travelWord(r, only[0]) : 'Distance', ({ totals: t }) => dist(all(t.meters)), !!r.trips.length],
    ['Moving', ({ totals: t }) => (all(t.movingMs) || !t.unknownMs ? dur(all(t.movingMs)) : 'Not known'), !!r.trips.length],
    ['Stops on the way', ({ totals: t }) => fmtCount(t.stops), T.stops > 0],
    ['No location', ({ totals: t }) => (t.missingMs >= 30_000 ? dur(t.missingMs) : 'None'), T.missingMs >= 30_000],
  ];
  const shown = travel.filter((c) => !r.hoursFirst || c[2]).map(([a, f]): [string, (d: Day) => string] => [a, f]), cols = r.hoursFirst ? [...hours, ...shown] : [...shown, ...hours];
  return { head: ['Day', ...cols.map(([a]) => a)], rows: r.days.map((d) => [shortDay(d.day), ...cols.map(([, f]) => f(d))]) };
}

export const drove = (x: { meters: number; ms: number }) => `${dist(x.meters)}, ${dur(x.ms)}`;
export const SORTED: Record<DriveSort | 'none', string> = { with: 'With a client', between: 'Between clients', home: 'To or from home', none: 'Not said' };
/** Driving on its own, each kind apart. */
export const driveRows = (r: Report): [string, string][] => (!r.drives ? [] : [...(['with', 'between', 'home', 'none'] as const).filter((k) => r.drives![k].drives > 0 || r.drives![k].ms >= 30_000).map((k): [string, string] => [SORTED[k], drove(r.drives![k])]), ['All driving', drove({ meters: r.totals.meters.driver, ms: r.totals.movingMs.driver })]]);
const CLIENT_SUM: Record<SharedRule, string> = { once: 'With any client, each minute once', each: 'All clients added up, overlap in each' };
export const clientRows = (r: Report): [string, string][] => (!r.clients.length ? [] : [...r.clients.map((c): [string, string] => [c.who, [c.ms ? dur(c.ms) : 'No time entered', c.drive.drives ? `driving ${drove(c.drive)}` : ''].filter(Boolean).join('; ')]), ...(r.clientMs ? [[r.clients.length > 1 ? CLIENT_SUM[r.sharedRule] : 'With this client', dur(r.clientMs)] as [string, string]] : [])]);
export const both = (w: string[]) => (w.length > 1 ? `${w.slice(0, -1).join(', ')} and ${w[w.length - 1]}` : w[0]);
export const sharedWords = (x: Shared, tz: string, rule: SharedRule) => `${both(x.who)} at the same time, ${timeAt(x.start, tz)} to ${timeAt(x.end, tz)} (${dur(x.end - x.start)}). ${rule === 'each' ? 'It’s paid for each of them.' : 'It counts once in the total.'}`;
/** Which way shared time was counted: printed wherever it matters. */
export const ruleWords = (rule: SharedRule) => (rule === 'each' ? 'The worker says overlapping clients are each paid, so the hours to pay are more than the time worked.' : 'Time with more than one client at once is counted once.');
const clientNotes = (r: Report) => { const ms = r.shared.reduce((t, x) => t + x.end - x.start, 0); return [...(ms ? r.sharedRule === 'each' ? [r.extraMs ? `${ruleWords('each')}${r.topMs ? '' : ` ${payWords(payOf(r)!)}`}` : `${dur(ms)} was with more than one client at once.`] : [`${dur(ms)} was with more than one client at once, so the clients’ times add up to more than the total.`] : []), ...(r.trips.some((x) => x.drives.some((d) => d.who.length > 1)) ? ['A drive for two clients is listed under both. It counts once in all driving.'] : [])]; };
/** Each drive in the report, on its own when it was sorted, else the whole trip. */
const driveBits = (r: Pick<Report, 'trips'>) => r.trips.filter((x) => x.travel === 'driver').flatMap((x) => (x.drives.length ? x.drives.map((d, i) => ({ start: d.from, end: Math.min(x.drives[i + 1]?.from ?? x.end, d.from + Math.max(60_000, d.ms) + CLIENT_RULES.driveSlackMs), meters: d.meters, ms: d.ms })) : [{ start: x.start, end: x.end, meters: x.m.meters, ms: x.m.movingMs }]));
/** The drive to a client and the drive away: the nearest that ended about when their time began, and that began about when it ended. */
export function drivesBeside(r: Pick<Report, 'trips'>, c: ClientTime): { there: Sum | null; home: Sum | null } {
  const { driveNearMs: far, driveSlackMs: slack } = CLIENT_RULES, all = driveBits(r), sum = (x?: (typeof all)[number]): Sum | null => (x ? { meters: x.meters, ms: x.ms, drives: 1 } : null);
  return { there: sum(all.filter((x) => x.end <= c.start + slack && x.end >= c.start - far && x.start < c.start).sort((a, b) => b.end - a.end)[0]), home: sum(all.filter((x) => x.start >= c.end - slack && x.start <= c.end + far && x.end > c.end).sort((a, b) => a.start - b.start)[0]) };
}
const paidHow = (w: TravelWay) => (w.by === 'km' ? 'By the kilometre' : w.by === 'none' ? 'Not paid' : `${w.by === 'drove' ? 'The time driven' : w.per === 'way' ? 'A set time each way' : 'A set time for the visit'}, ${w.hours === 'top' ? 'on top of the hours' : 'already in the hours'}`);
/** "45 min. The phone recorded 12.3 km, 22 min". Two figures side by side, never one. */
export function travelLines(r: Pick<Report, 'trips'>, c: ClientTime): [string, string][] {
  const near = drivesBeside(r, c), say = (min: number, d: Sum | null) => `${dur(min * 60_000)} entered. ${d ? `The phone recorded ${drove(d)}` : 'The phone recorded no drive then'}`;
  return [...(c.there ? [[`${c.who}, travel there`, say(c.there, near.there)] as [string, string]] : []), ...(c.home ? [[`${c.who}, travel home`, say(c.home, near.home)] as [string, string]] : []), ...(c.whole ? [[`${c.who}, travel`, `${dur(c.whole * 60_000)} entered for the visit`] as [string, string]] : []), ...(c.travel && c.travel.by !== 'set' ? [[`${c.who}, travel`, paidHow(c.travel)] as [string, string]] : [])];
}
export const travelRows = (r: Report): [string, string][] => {
  const all = r.clients.filter((c) => c.travelMs), timed = all.length ? [...all.map((c): [string, string] => [c.who, dur(c.travelMs)]), ...(all.length > 1 ? [['All travel time', dur(r.travelMs)] as [string, string]] : [])] : r.travelMs ? [['All travel time', dur(r.travelMs)] as [string, string]] : [];
  return [...timed, ...r.travelUsed.flatMap((x): [string, string][] => (x.way !== 'old' && (x.way.by === 'km' || x.way.by === 'none' || !r.travelMs) ? [[x.who.length ? both(x.who) : 'Travel', paidHow(x.way)]] : []))];
};
const byDriving = (r: Report) => r.travelUsed.some((x) => x.way !== 'old' && x.way.by === 'drove');
export const travelTitle = (r: Report) => (r.travelUsed.every((x) => x.way === 'old') ? 'Travel time, entered by the worker' : 'Travel, as the worker says it’s paid');
/** Which way travel was paid, in plain words: under the travel time on every page and in every file. `brief`: the week's one page. */
export function travelNotes(r: Report, brief = false): string[] {
  const many = r.travelUsed.length > 1, notes = r.travelUsed.map(({ way: w, who }) => {
    if (w === 'old') return many ? `${who.length ? `Some travel time for ${both(who)}` : 'Some travel time'} is a set figure with nothing said about how it’s paid. It isn’t added to the hours.`
      : brief ? 'Travel time is a set figure for each client. It isn’t part of the hours, and it isn’t recorded driving.' : 'Travel time is a set figure for each client, ticked by the worker. It isn’t recorded driving, and it isn’t added to the hours or the driving here.';
    const a = `The worker says travel${many && who.length ? ` for ${both(who)}` : many ? ' for some visits' : ''} is `;
    if (w.by === 'km') return `${a}paid by the kilometre. The kilometres are shown, and no time or money is worked out from them.`;
    if (w.by === 'none') return `${a}not paid.`;
    return `${a}paid as ${w.by === 'drove' ? 'the time driven, from the drives this phone recorded' : `a set time ${w.per === 'way' ? 'each way' : 'for each visit'}, not recorded driving`}, and is ${w.hours === 'in' ? 'already in the hours, so nothing is added' : w.by === 'drove' ? 'on top of the hours. Driving between the start and finish is in the hours already, so only the rest is added' : 'on top of the hours'}.`;
  });
  if (byDriving(r) && r.trips.some((x) => x.drives.some((d) => d.who.length > 1))) notes.push('A drive for two clients is in each one’s travel time, and once in the total.');
  if (byDriving(r) && r.kind === 'shift') notes.push('Only driving in this shift is here. The drives before and after it are in the day’s report.');
  return notes;
}
export const waitWords = (ms: number) => `${dur(ms)} of travel is on top of hours that aren’t entered yet, so it isn’t in a total.`;
export const toSortWords = (m: number) => `${dist(m)} of driving isn’t sorted yet, so its time isn’t in the travel time.`;
/** What a trip's driving was for: a line for each drive when there were several. */
const sortedWords = (x: ReportTrip): string[] => { const say = (d: ReportTrip['drives'][number]) => `${SORTED[d.sort ?? 'none']}${d.who.length ? `, for ${both(d.who)}` : ''}`; return !x.drives.some((d) => d.sort) ? [] : x.drives.length === 1 ? [`${say(x.drives[0])}.`] : x.drives.map((d) => `Drive from ${timeAt(d.from, x.startTz)}: ${say(d).toLowerCase().replace(/, for .*$/, '')}${d.who.length ? `, for ${both(d.who)}` : ''}. ${drove(d)}.`); };
/** How the hours to pay are made up, where the clients' own part of the page doesn't already say it. */
const payNotes = (r: Report): string[] => (r.topMs || (r.extraMs && !r.clients.length) ? [[r.extraMs && !r.clients.length ? ruleWords('each') : '', payWords(payOf(r)!)].filter(Boolean).join(' ')] : []);
function partsShown(r: Report): Sheet['parts'] {
  const P = (title: string, rows: [string, string][], notes: string[] = []) => ({ title, rows, notes });
  const travel = [P('Travel, recorded by the phone', r.trips.length ? totalRows(r) : [], gapNotes(r)), P('Driving, sorted by the worker', driveRows(r), ['The phone recorded the kilometres and minutes. The worker said what each drive was for.'])];
  const hours = [P('Hours, entered by the worker', r.shifts.length > 1 || payOf(r) ? hoursRows(r) : [], payNotes(r)), P('Clients, entered by the worker', clientRows(r), clientNotes(r)), P(travelTitle(r), travelRows(r), travelNotes(r))];
  return (r.hoursFirst ? [...hours, ...travel] : [...travel, ...hours]).filter((x) => x.rows.length);
}

/** How the day page puts one shift and one client's time: tested to be the same figures as the PDF and the spreadsheet. */
export const spanWords = (x: { start: number; end: number }, tz: string) => `${timeAt(x.start, tz)} to ${timeAt(x.end, tz)}${dayAt(x.end, tz) !== dayAt(x.start, tz) ? `, ${shortDay(dayAt(x.end, tz))}` : ''}`;
export const shiftLine = (x: ReportShift, tz: string) => ({ head: spanWords(x, tz), sub: [dur(x.hoursMs), x.breakMs ? `${dur(x.breakMs)} unpaid taken off` : 'no unpaid break', ((p) => p && `${[p.again && `${p.again} of overlap paid again`, p.travel && `${p.travel} of travel on top`].filter(Boolean).join(' and ')}, so ${p.total} to pay`)(payOf({ ...x, shifts: [x] })), x.holiday ? 'public holiday' : null, x.job].filter(Boolean).join(' · ') });
export const clientLine = (x: ClientTime, tz: string) => ({ head: `${x.who}, ${spanWords(x, tz)}`, sub: dur(x.end - x.start) });

export const jobLine = (r: Pick<Report, 'job' | 'places'>) => (!r.job ? [] : [numbersOnly(r.places) ? `${r.job} only` : `Job: ${r.job}`]);

export function sheetOf(r: Report, madeAt: number): Sheet {
  const a = zoneLabel(r.tz, r.from), b = zoneLabel(r.tz, r.to);
  const zoneLine = `Times are ${a === b ? a : `${a}, then ${b}`}${r.trips.some((x) => x.startTz !== r.tz || x.endTz !== r.tz) ? ', unless a trip says another' : ''}.`;
    return {
    title: r.shifts.length ? r.hoursFirst && !r.trips.length ? 'Work hours' : 'Work hours and travel' : r.clientMs ? r.trips.length ? 'Client times and travel' : 'Client times' : 'Work travel recorded by phone',
    lines: [periodTitle(r.kind, r, r.shifts.length ? r.tz : r.trips[0]?.startTz ?? r.tz), ...(r.name ? [r.name] : []), ...jobLine(r), zoneLine,
      `Checked on the phone by the person who recorded it, ${timeAt(madeAt, r.tz)}, ${shortDay(dayAt(madeAt, r.tz))} ${dayAt(madeAt, r.tz).slice(0, 4)} (${zoneLabel(r.tz, madeAt).split(' (')[0]}).`],
    parts: partsShown(r), hoursFirst: r.hoursFirst, big: bigOf(r),
    table: r.days.length > 1 ? tableOf(r) : null,
    warnings: warnings(r), totals: r.trips.length ? totalRows(r) : [], hours: r.shifts.length > 1 || payOf(r) ? hoursRows(r) : null,
    days: r.days.map((d) => ({
      heading: longDay(d.day),
      shifts: d.shifts.map((x) => shiftWords(x, r, r.shifts.length > 1)),
      clients: d.clients.flatMap((x): [string, string][] => [[x.who, `${spanWords(x, r.tz)}, ${dur(x.end - x.start)}`], ...travelLines(r, x)]),
      shared: d.shared.map((x) => sharedWords(x, r.tz, r.sharedRule)),
      sum: d.trips.length || !r.hoursFirst ? [plural(d.trips.length, 'trip'), ...TRAVELS.filter((k) => d.totals.meters[k] >= 50).map((k) => `${dist(d.totals.meters[k])} ${travelWord(r, k).toLowerCase()}`), ...(oneRun(r) || !dayGap(d) ? [] : [dayGap(d)])].join(' · ') : '',
      trips: d.trips.map((x) => ({
        head: `Trip ${x.n}: ${when(x, r.tz)}`,
        where: [travelWord(r, x.travel), whereOf(x, r.places)].filter(Boolean).join('. '),
        sorted: sortedWords(x), facts: tripFacts(x), notes: tripNotes(x, r.tz), note: x.note,
      })),
    })),
    note: r.note, about: !r.trips.length ? [enteredBy(r), ...ABOUT_ONLY_HOURS] : r.shifts.length || r.clientMs ? [enteredBy(r), ...about()] : about(),
  };
}

export const esc = (s: string) => s.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[c]!);
/** One page that needs nothing from the internet: opens in any browser, and prints (or saves as a PDF) from there. */
export function htmlOf(s: Sheet): string {
  const rows = (f: [string, string][]) => f.map(([a, b]) => `<tr><th scope="row">${esc(a)}</th><td>${esc(b)}</td></tr>`).join('');
  const para = (t: string) => esc(t).replace(/\n/g, '<br>');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(s.title)}</title><style>
*{box-sizing:border-box}body{margin:0;background:#fff;color:#25332d;font:16px/1.45 system-ui,-apple-system,Roboto,sans-serif}main{max-width:720px;margin:0 auto;padding:20px 16px 40px}
h1{font-size:25px;line-height:1.2;margin:0 0 6px}h2{font-size:18px;margin:26px 0 2px}h3{font-size:16px;margin:0}p{margin:4px 0}.soft{color:#5a665f;font-size:14px}
.warn{border:2px solid #a94412;border-radius:10px;padding:10px 14px;margin:16px 0}.warn p:before{content:"• "}
table{width:100%;border-collapse:collapse;margin:8px 0}th,td{padding:6px 0;border-bottom:1px solid #d8cfbc;text-align:left;vertical-align:top;font-weight:400}td{text-align:right;font-weight:700;padding-left:12px}
.trip{border:1px solid #d8cfbc;border-radius:10px;padding:12px 14px;margin:10px 0;break-inside:avoid}.big{display:flex;gap:10px;margin:16px 0}.big div{flex:1;background:#eef4f2;border-radius:10px;padding:10px 12px}.big b{display:block;font-size:21px}.days td,.days th{text-align:right;padding-left:8px}.days td:first-child,.days th:first-child{text-align:left;padding-left:0}.by{margin-top:10px;font-weight:700;color:#0b5a5e}.gap{color:#a94412;font-size:14px}.about{margin-top:26px;border-top:2px solid #25332d;padding-top:10px;font-size:14px}
@media print{@page{size:auto;margin:13mm}body{font-size:10.5pt}main{padding:0;max-width:none}h2,h2+.soft{break-after:avoid}.trip{padding:8px 10px;margin:6px 0}th,td{padding:3px 0}.about,.warn{break-inside:avoid}}
</style></head><body><main>
<h1>${esc(s.title)}</h1>
${s.lines.map((l, i) => `<p${i ? ' class="soft"' : ''}>${i ? esc(l) : `<b>${esc(l)}</b>`}</p>`).join('\n')}
${s.warnings.length ? `<div class="warn"><b>Please note</b>${s.warnings.map((w) => `<p>${esc(w)}</p>`).join('')}</div>` : ''}
<div class="big"${s.big.length > 4 ? ' style="flex-wrap:wrap"' : ''}>${s.big.map((x) => `<div${s.big.length > 4 ? ' style="flex-basis:30%"' : ''}><b>${esc(x.value)}</b>${esc(x.label)}</div>`).join('')}</div>
${s.parts.map((p) => `<h2>${esc(p.title)}</h2><table>${rows(p.rows)}</table>${p.notes.map((n) => `<p class="soft">${esc(n)}</p>`).join('')}`).join('\n')}
${s.table ? `<h2>Day by day</h2><table class="days"><tr>${s.table.head.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr>${s.table.rows.map((x) => `<tr>${x.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>` : ''}
${s.note ? `<h2>Note from the person who recorded it</h2><p>${para(s.note)}</p>` : ''}
${s.days.map((d) => `<h2>${esc(d.heading)}</h2>${d.sum ? `<p class="soft">${esc(d.sum)}</p>` : ''}
${d.shifts.map((x) => `<div class="trip"><h3>${esc(x.head)}</h3><p class="by">Entered by the worker</p><table>${rows(x.entered)}</table>${x.phone.length ? `<p class="by">Recorded by the phone in that time</p><table>${rows(x.phone)}</table>` : ''}<p class="soft">${esc(x.when)}</p></div>`).join('\n')}
${d.clients.length ? `<div class="trip"><h3>Clients</h3><p class="by">Entered by the worker</p><table>${rows(d.clients)}</table>${d.shared.map((n) => `<p class="gap">${esc(n)}</p>`).join('')}</div>` : ''}
${d.trips.map((x) => `<div class="trip"><h3>${esc(x.head)}</h3><p>${esc(x.where)}</p>${x.sorted.map((n) => `<p>${esc(n)}</p>`).join('')}<table>${rows(x.facts)}</table>${x.notes.map((n) => `<p class="gap">${esc(n)}</p>`).join('')}${x.note ? `<p><b>Note:</b> ${para(x.note)}</p>` : ''}</div>`).join('\n')}`).join('\n')}
<div class="about"><b>What this is</b>${s.about.map((a) => `<p>${esc(a)}</p>`).join('')}</div>
</main></body></html>
`;
}

/** Text a spreadsheet would run as a formula is made plain. */
export const cell = (v: string | number | null) => {
  let s = v == null ? '' : String(v);
  if (typeof v === 'string' && /^\s*[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
/** One row for each trip, then the totals, then the same notes as the page. Dates 2027-01-04, times 24 hour. */
export function csvOf(r: Report, madeAt: number, week: string[][] = []): string {
  const u = unitLabel(), km = (m: number) => (m / (unitsAreMiles() ? 1609.344 : 1000)).toFixed(1), min = (ms: number) => String(Math.round(ms / 60_000));
  const s = sheetOf(r, madeAt), rows: (string | number | null)[][] = [];
  rows.push(['Trip', 'Start date', 'Start time', 'Start time zone', 'Finish date', 'Finish time', 'Finish time zone', 'Travel', ...(r.places === 'none' ? [] : ['From', 'To']), ...(r.places === 'names' ? ['Trip name'] : []), `Distance recorded (${u})`,
    'Start to finish (min)', 'Moving (min)', 'Stopped (min)', 'Stops of 3 min or longer', 'Paused (min)', 'No location (min)', `Across gaps in a straight line, not counted (${u})`, 'What to know', ...(numbersOnly(r.places) ? [] : ['Note'])]);
  for (const x of r.trips) {
    const m = x.m, no = m.restored ? '' : null;
    rows.push([x.n, dayAt(x.start, x.startTz), clockAt(x.start, x.startTz), zoneLabel(x.startTz, x.start), dayAt(x.end, x.endTz), clockAt(x.end, x.endTz), zoneLabel(x.endTz, x.end), travelWord(r, x.travel), ...(r.places === 'none' ? [] : [x.from, x.to]),
      ...(r.places === 'names' ? [x.title] : []), km(m.meters), min(x.end - x.start), no ?? min(m.movingMs), no ?? min(m.stoppedMs), no ?? m.stops, no ?? min(m.pausedMs), no ?? min(m.missingMs),
      no ?? km(m.gaps.reduce((a, g) => a + (g.straightM ?? 0), 0)), tripNotes(x, r.tz).join(' '), ...(numbersOnly(r.places) ? [] : [x.note])]);
  }
  if (!r.trips.length) rows.length = 0;
  else { rows.push([], ['Travel, recorded by the phone']); for (const t of s.totals) rows.push(t); if (!oneRun(r)) for (const d of r.days) if (gapMs(d)) rows.push([`${GAP}, ${shortDay(d.day)}`, dur(gapMs(d))]); rows.push(...gapNotes(r).map((n) => [n])); }
  const more = payCols(r), said = r.travelUsed.some((x) => x.way !== 'old'), one = r.clients.some((c) => c.times.some((x) => x.whole)), hours: typeof rows = [], phone = !r.hoursFirst || r.shifts.some((x) => x.trips);
  if (r.shifts.length) {
    const z = r.tz, first = (t: number | null) => (t == null ? '' : `${dayAt(t, z)} ${clockAt(t, z)}`);
    hours.push(['Hours, entered by the worker', ...(phone ? ['', '', '', '', '', '', '', '', '', '', '', ...(more.length ? [...more, '', ''].map(() => '') : []), 'Recorded by the phone in that time'] : [])],
      ['Shift', 'Start date', 'Start time', 'Finish date', 'Finish time', 'Time zone', 'Start to finish (min)', 'Unpaid breaks (min)', 'Public holiday', 'Hours after breaks (min)', 'Hours after breaks (hours)', ...(more.length ? [...more.map((c) => `${c.head} (min)`), 'Hours to pay (min)', 'Hours to pay (hours)'] : []), 'Entered or changed', ...(phone ? ['First trip started', 'Last trip finished', `Distance recorded (${u})`, 'Moving (min)', 'Stopped (min)', 'Paused (min)', 'No location or not known (min)', 'No trip in this report (min)'] : [])]);
    for (const x of r.shifts) { const t = x.totals, all = (o: Record<Travel, number>) => o.driver + o.passenger + o.walk; hours.push([x.n, dayAt(x.start, z), clockAt(x.start, z), dayAt(x.end, z), clockAt(x.end, z), [...new Set([zoneLabel(z, x.start), zoneLabel(z, x.end)])].join(', then '), min(x.end - x.start), min(x.breakMs), x.holiday ? 'Yes' : 'No', min(x.hoursMs), (x.hoursMs / 3600_000).toFixed(2), ...(more.length ? [...more.map((c) => min(c.ms(x))), min(x.hoursMs + x.extraMs + x.topMs), ((x.hoursMs + x.extraMs + x.topMs) / 3600_000).toFixed(2)] : []), dayAt(x.changed ?? x.entered, z), ...(phone ? [first(x.first), first(x.last), km(all(t.meters)), min(all(t.movingMs)), min(t.stoppedMs), min(t.pausedMs), min(t.missingMs + t.unknownMs), min(x.noTripMs)] : [])]); }
    if (s.hours) hours.push(...s.hours);
    hours.push(...payNotes(r).map((n) => [n]));
  }
  if (week.length) rows.unshift(...week, []);
  if (hours.length) { if (r.hoursFirst) rows.unshift(...hours, []); else rows.push([], ...hours); }
  if (r.clients.length) {
    rows.push([], ['Clients, entered by the worker'], ['Client', 'Start date', 'Start time', 'Finish date', 'Finish time', 'With this client (min)', 'With this client (hours)', 'Travel there, entered (min)', 'Travel home, entered (min)', ...(one ? ['Travel for the visit, entered (min)'] : []), ...(said ? ['How travel is paid'] : [])]);
    for (const c of r.clients) for (const x of c.times) rows.push([c.who, dayAt(x.start, r.tz), clockAt(x.start, r.tz), dayAt(x.end, r.tz), clockAt(x.end, r.tz), min(x.end - x.start), ((x.end - x.start) / 3600_000).toFixed(2), x.there ?? 0, x.home ?? 0, ...(one ? [x.whole ?? 0] : []), ...(said ? [x.travel && (x.travel.by !== 'set' || travelMs(x)) ? paidHow(x.travel) : ''] : [])]);
    rows.push([r.clients.length > 1 ? CLIENT_SUM[r.sharedRule] : 'With this client', '', '', '', '', min(r.clientMs), (r.clientMs / 3600_000).toFixed(2)], ...clientNotes(r).map((n) => [n]), ...(r.travelMs && !said ? travelNotes(r).map((n) => [n]) : []));
  }
  if (said) rows.push([], [travelTitle(r)], ...travelRows(r), ...travelNotes(r).map((n) => [n]));
  if (r.drives) {
    rows.push([], ['Driving, sorted by the worker'], ['What it was for', 'Date', 'Start time', 'For', `Distance recorded (${u})`, 'Moving (min)']);
    for (const x of r.trips) for (const d of x.drives) rows.push([SORTED[d.sort ?? 'none'], dayAt(d.from, x.startTz), clockAt(d.from, x.startTz), both(d.who) ?? '', km(d.meters), min(d.ms)]);
    rows.push([], ...driveRows(r));
  }
  if (s.table) rows.push([], ['Day by day'], s.table.head, ...s.table.rows);
  rows.push([], [s.title], ...s.lines.map((l) => [l]), ...s.warnings.map((l) => [l]));
  if (r.note) rows.push([], ['Note from the person who recorded it', r.note]);
  rows.push([], ['What this is'], ...s.about.map((l) => [l]));
  return `\uFEFF${rows.map((x) => x.map(cell).join(',')).join('\r\n')}\r\n`;
}
