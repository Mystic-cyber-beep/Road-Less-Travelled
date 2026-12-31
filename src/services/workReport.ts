import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Shift, Suggested, overlap, shiftProblem, shiftsFor, suggestShifts } from '../core/workShift';
import { fileName, subjectOf } from '../core/workEmail';
import { LonLat, decodePolyline, haversine } from '../core/geo';
import { GpsPoint } from '../core/matcher';
import { hideZone } from '../core/tripFilm';
import { privateSpots } from '../core/gems';
import { isPurpose } from '../core/purpose';
import { isZone, phoneZone } from '../core/tripTime';
import { pdfFits, pdfOf } from '../core/workPdf';
import { HIDDEN, InsideInput, Measured, Period, Places, Report, ReportKind, ReportPrefs, SHIFT_BREAK, Span, TripChoice, TripInput, WorkRow, buildReport, csvOf, htmlOf, joinSpans, measure, partsOf, periodsOf, sheetOf, workParts } from '../core/workReport';
import { OWN, getDb, kvGet, kvSet, uuid } from '../data/db';
import { store } from '../state/store';
import { knownPlaces } from './geocode';

/**
 * Work reports, worked out on this phone from trips the person marked Work. Nothing here reads any other
 * trip, asks the internet anything or sends anything: a copy leaves only through the phone's share sheet,
 * when the person presses Share.
 */
const KEY = 'work:report';

export const reportPrefs = () => kvGet<ReportPrefs>(KEY, {});
let queue: Promise<unknown> = Promise.resolve();
/** One change at a time, so two quick ones can't undo each other. */
export function changePrefs(fn: (p: ReportPrefs) => ReportPrefs): Promise<void> {
  const run = queue.then(async () => { await kvSet(KEY, fn(await reportPrefs())); });
  queue = run.catch(() => {});
  return run;
}
export const changeTrip = (id: string, c: Partial<TripChoice>) => changePrefs((p) => ({ ...p, trips: { ...p.trips, [id]: { ...p.trips?.[id], ...c } } }));

/** From one purpose somebody chose to Work: kept, so the report can say it was changed. Marking an untagged trip isn't a change. */
export async function purposeChanged(id: string, was: string | null, now: string | null) {
  if (now !== 'work' || !isPurpose(was)) return;
  await changePrefs((p) => ({ ...p, trips: { ...p.trips, [id]: { ...p.trips?.[id], edited: p.trips?.[id]?.edited ?? Date.now() } } }));
}
const ofShift = (k: string, id: string) => k === `shift:${id}` || k.startsWith(`shift:${id}|`);
export async function forgetWorkTrip(id: string) {
  const p = await reportPrefs();
  if (p.trips?.[id] || Object.keys(p.notes ?? {}).some((k) => ofShift(k, id))) await changePrefs((x) => { const trips = { ...x.trips }, notes = { ...x.notes }; delete trips[id]; for (const k of Object.keys(notes)) if (ofShift(k, id)) delete notes[k]; return { ...x, trips, notes }; });
}
/** Every journey is being deleted: so are the notes and choices about them. How the report is set up stays. */
export const forgetWorkNotes = () => changePrefs(({ places, name, tz }) => ({ places, name, tz }));

/** From a backup file: added where this phone has nothing of its own, and only if it is what it should be. */
export async function restoreWorkReport(data: any) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return;
  const obj = (v: any): Record<string, any> => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const num = Number.isFinite, text = (v: any) => (typeof v === 'string' ? v : undefined), zone = (v: any) => (isZone(v) ? v : undefined);
  const trips: Record<string, TripChoice> = {}, notes: Record<string, string> = {};
  for (const [id, c] of Object.entries(obj(data.trips))) {
    const x = obj(c);
    trips[id] = JSON.parse(JSON.stringify({ out: x.out === true || undefined, note: text(x.note), startTz: zone(x.startTz), endTz: zone(x.endTz), edited: Number.isFinite(x.edited) ? x.edited : undefined, job: text(x.job)?.slice(0, 40),
      hidden: Array.isArray(x.hidden) ? x.hidden.filter((h: any) => Array.isArray(h) && h.length === 2 && h.every(Number.isFinite)) : undefined }));
  }
  for (const [k, v] of Object.entries(obj(data.notes))) if (typeof v === 'string') notes[k] = v;
  const rest = JSON.parse(JSON.stringify({ places: (['none', 'stops', 'towns', 'names'] as Places[]).find((x) => x === data.places), name: text(data.name), tz: zone(data.tz) }));
  const shifts = (Array.isArray(data.shifts) ? data.shifts : []).map(obj).filter((x: any) => text(x.id) && num(x.start) && num(x.end) && x.end > x.start && num(x.breakMs) && x.breakMs >= 0 && num(x.entered))
    .map((x: any): Shift => JSON.parse(JSON.stringify({ id: x.id, start: x.start, end: x.end, breakMs: x.breakMs, job: text(x.job)?.slice(0, 40), entered: x.entered, changed: num(x.changed) ? x.changed : undefined })));
  if (shifts.length) await changePrefs((p) => { const had = p.shifts ?? [], add: Shift[] = []; for (const x of shifts) if (!shiftProblem(x, [...had, ...add]) && !had.some((y) => y.id === x.id)) add.push(x); return { ...p, shifts: [...had, ...add] }; });
  await changePrefs((p) => ({ ...rest, ...p, trips: { ...trips, ...p.trips }, notes: { ...notes, ...p.notes } }));
}

// ───────────────────────────── hours, entered by hand

/** Keep a shift, new or changed. A note already written for those trips moves with it. */
export async function saveShift(s: Omit<Shift, 'id' | 'entered' | 'changed'> & { id?: string }, now = Date.now()): Promise<string> {
  const id = s.id ?? uuid(), rows = await workTrips();
  await changePrefs((p) => {
    const had = p.shifts ?? [], was = had.find((x) => x.id === id), notes = { ...p.notes };
    if (shiftProblem({ ...s, id }, had)) throw new Error('shift');
    const next: Shift = JSON.parse(JSON.stringify({ id, start: s.start, end: s.end, breakMs: s.breakMs, job: s.job || undefined, entered: was?.entered ?? now, changed: was ? now : undefined }));
    if (!was) for (const r of rows) if (overlap({ start: r.started_at, end: r.ended_at ?? r.started_at }, next) > 0) for (const k of Object.keys(notes)) if (ofShift(k, r.id)) { const to = k.replace(`shift:${r.id}`, `shift:${id}`); notes[to] = [notes[to], notes[k]].filter(Boolean).join('\n'); delete notes[k]; }
    return { ...p, notes, shifts: [...had.filter((x) => x.id !== id), next].sort((a, b) => a.start - b.start) };
  });
  return id;
}
export const removeShift = (id: string) => changePrefs((p) => { const notes = { ...p.notes }; for (const k of Object.keys(notes)) if (ofShift(k, id)) delete notes[k]; return { ...p, notes, shifts: (p.shifts ?? []).filter((x) => x.id !== id) }; });

/** What the phone knows about a stretch of time, to help somebody check their hours. Only for their own screen. */
export async function around(start: number, end: number, job: string | null): Promise<{ trips: { start: number; end: number }[]; privateMs: number }> {
  const prefs = await reportPrefs(), out = { trips: [] as { start: number; end: number }[], privateMs: 0 };
  for (const r of await workTrips()) {
    const c = prefs.trips?.[r.id], x = { start: r.started_at, end: r.ended_at ?? r.started_at };
    if (!overlap(x, { start, end }) || (job && c?.job && c.job !== job)) continue;
    if (!c?.out) for (const [a, b] of workParts(x.start, x.end, c?.hidden)) if (overlap({ start: a, end: b }, { start, end })) out.trips.push({ start: a, end: b });
    for (const [a, b] of joinSpans(c?.hidden ?? [], x.start, x.end)) out.privateMs += overlap({ start: a, end: b }, { start, end });
  }
  return out;
}

const COLUMNS = 'id, started_at, ended_at, status, role, activity, distance_m';
/** The only way trips get into a report: marked Work by the person. A guess or an untagged trip never does. */
const workTrips = async () => (await getDb()).getAllAsync<WorkRow>(`SELECT ${COLUMNS} FROM journeys WHERE user_id = ? AND purpose = 'work' ORDER BY started_at`, store.get().me.id);

const measured = new Map<string, Measured>();
async function measureTrip(r: WorkRow): Promise<Measured> {
  if (r.ended_at == null) return measure({ ...r, ended_at: r.started_at }, []);
  const key = `${r.id}|${r.started_at}|${r.ended_at}|${r.status}|${r.activity}|${r.distance_m}`, had = measured.get(key);
  if (had) return had;
  const db = await getDb();
  const fixes = await db.getAllAsync<GpsPoint & { seg: number }>(`SELECT seg, t, lat, lon, acc, speed, heading FROM points WHERE journey_id = ? AND t <= ? AND ${OWN} ORDER BY t`, r.id, r.ended_at);
  let ends: [LonLat, LonLat] | null = null;
  if (!fixes.length) {
    try {
      const line = (JSON.parse((await db.getFirstAsync<{ route: string | null }>('SELECT route FROM journeys WHERE id = ?', r.id))?.route ?? '[]') as string[]).flatMap((e) => decodePolyline(e));
      if (line.length > 1) ends = [line[0], line[line.length - 1]];
    } catch {}
  }
  const m = measure({ ...r, ended_at: r.ended_at }, fixes, ends);
  if (measured.size > 400) measured.clear();
  measured.set(key, m);
  return m;
}

export interface Review {
  /** the jobs they have named, and the one this is for (null: all work) */
  jobs: string[]; job: string | null;
  /** work trips in this same time with no job chosen: they aren't in a report for one job */
  noJob: number;
  /** hours in this same time with no job chosen */
  noJobHours: number;
  /** hours to offer for work trips that have none yet: never in a report until they are checked */
  suggest: Suggested[];
  kind: ReportKind; period: Period; periods: Period[]; at: number; tz: string; prefs: ReportPrefs; report: Report;
  /** what the same trips look like whole, with none left out, for putting one back (this screen only, never exported) */
  all: Report;
}

/** The report for one shift, day or week: by its key, or the one around a moment or holding a trip, else the newest. Null when there are no work trips. `whole`: whichever job it was for. */
export async function review(kind: ReportKind, key?: string | null, or: { near?: number; trip?: string; whole?: boolean } = {}): Promise<Review | null> {
  await queue;
  const [every, prefs] = [await workTrips(), await reportPrefs()], tz = isZone(prefs.tz) ? prefs.tz : phoneZone();
  const jobOf = (id: string) => prefs.trips?.[id]?.job?.trim() || null, jobs = [...new Set([...every.map((x) => jobOf(x.id)), ...(prefs.shifts ?? []).map((x) => x.job)].filter((x): x is string => !!x))].sort();
  const job = !or.whole && prefs.job && jobs.includes(prefs.job) ? prefs.job : null, rows = job ? every.filter((x) => jobOf(x.id) === job) : every;
  const shifts = (prefs.shifts ?? []).filter((x) => !job || x.job === job), tzOf = (id: string) => prefs.trips?.[id]?.startTz ?? tz;
  const periods = periodsOf(kind, rows, tzOf, shifts, tz, jobOf);
  if (!periods.length) return null;
  let at = periods.findIndex((p) => p.key === key);
  if (at < 0) at = periods.findIndex((p) => (or.trip ? p.ids.includes(or.trip) : or.near != null && or.near >= p.from && or.near <= p.to));
  if (at < 0) at = periods.length - 1;
  const period = periods[at], whole: TripInput[] = [], kept: TripInput[] = [];
  const inside: Record<string, InsideInput[]> = {}, entered = shifts.filter((x) => period.shifts.includes(x.id));
  for (const row of rows) {
    const parts = row.ended_at == null ? [] : workParts(row.started_at, row.ended_at, prefs.trips?.[row.id]?.hidden).filter(([a, b]) => b > a);
    for (const [a, b] of parts) for (const x of shiftsFor({ start: a, end: b, job: jobOf(row.id) }, entered)) {
      const part = { ...row, started_at: Math.max(a, x.start), ended_at: Math.min(b, x.end) };
      (inside[x.id] ??= []).push({ row: part, m: await measureTrip(part), full: [a, b] });
    }
    if (!period.ids.includes(row.id)) continue;
    whole.push({ row, m: await measureTrip(row) });
    const hidden = prefs.trips?.[row.id]?.hidden;
    if (!hidden?.length || row.ended_at == null) kept.push(whole[whole.length - 1]);
    else for (const [from, to] of parts) { const part = { ...row, started_at: from, ended_at: to }; kept.push({ row: part, m: await measureTrip(part), later: kept.some((x) => x.row.id === row.id) }); }
    await new Promise((r) => setTimeout(r, 0)); // a long month: let the screen draw
  }
  if (prefs.places === 'towns' || prefs.places === 'names') await nameTowns(whole, kept);
  if (prefs.places === 'names') {
    const db = await getDb();
    for (const x of new Set([...whole, ...kept])) x.title = (await db.getFirstAsync<{ title: string | null }>("SELECT title FROM journeys WHERE id = ? AND purpose = 'work'", x.row.id))?.title;
  }
  const none = { ...prefs, trips: Object.fromEntries(Object.entries(prefs.trips ?? {}).map(([id, c]) => [id, { ...c, out: false }])) };
  const noJob = job ? every.filter((x) => !jobOf(x.id)).filter((x) => (kind === 'shift' ? x.started_at < period.to + SHIFT_BREAK && (x.ended_at ?? x.started_at) > period.from - SHIFT_BREAK : periodsOf(kind, [x], tzOf)[0].key === period.key)).length : 0;
  const noJobHours = job ? (prefs.shifts ?? []).filter((x) => !x.job && (kind === 'shift' ? overlap(x, { start: period.from, end: period.to }) > 0 : periodsOf(kind, [], tzOf, [x], tz)[0].key === period.key)).length : 0;
  const suggest = suggestShifts(kept.filter((x) => x.row.ended_at != null && !prefs.trips?.[x.row.id]?.out).map((x) => ({ start: x.row.started_at, end: x.row.ended_at!, job: jobOf(x.row.id) })), prefs.shifts ?? []);
  const ways = store.get().purposePrefs.ways;
  return { kind, period, periods, at, tz, prefs, jobs, job, noJob, noJobHours, suggest, report: buildReport(kind, period, kept, { ...prefs, ways }, tz, job, shifts, inside), all: buildReport(kind, period, whole, { ...none, ways }, tz, job) };
}

/** Long enough for somebody to have gone home in between: where they stopped and set off again isn't named. */
const HOME_BREAK = 3 * 3600_000;

/**
 * Town names the phone already knows. Home is never named: not where a run of work trips begins or ends, not the
 * person's usual spots outside work, and nowhere near them. Nor is the place where a private part was cut out.
 */
async function nameTowns(whole: TripInput[], kept: TripInput[]) {
  const s = [...whole].sort((a, b) => a.row.started_at - b.row.started_at), homes: (LonLat | null)[] = [];
  s.forEach((x, i) => {
    if (!i || x.row.started_at - (s[i - 1].row.ended_at ?? 0) >= HOME_BREAK) homes.push(x.m.first, s[i - 1]?.m.last ?? null);
    if (i === s.length - 1) homes.push(x.m.last);
  });
  const other = await (await getDb()).getAllAsync<{ route: string | null }>("SELECT route FROM journeys WHERE user_id = ? AND status = 'complete' AND (purpose IS NULL OR purpose <> 'work')", store.get().me.id);
  const ends = other.flatMap(({ route }) => { try { const l = (JSON.parse(route || '[]') as string[]).flatMap((e) => decodePolyline(e)); return l.length ? [l[0], l[l.length - 1]] : []; } catch { return []; } });
  const zones = [...homes, ...privateSpots(ends.map((lonlat) => ({ lonlat, work: false })))].filter((p): p is LonLat => !!p).map((p) => hideZone(p, 500));
  const all = [...new Set([...whole, ...kept])], names = await knownPlaces(all.flatMap((x) => [x.m.first, x.m.last]));
  const full = new Map(whole.map((x) => [x.row.id, x.row]));
  const name = (p: LonLat | null, n: string | null, cut: boolean) => (cut || (p && zones.some((z) => haversine(p, z.c) < z.r)) ? HIDDEN : n);
  all.forEach((x, i) => {
    const w = full.get(x.row.id)!;
    x.towns = [name(x.m.first, names[2 * i], x.row.started_at !== w.started_at), name(x.m.last, names[2 * i + 1], x.row.ended_at !== w.ended_at)];
  });
}

// ───────────────────────────── which trips were work

export interface Marked extends WorkRow { purpose: string | null; title: string | null }
/** The latest finished trips, whatever they were for, so somebody can say which were work. Only for their own screen. */
export const recentTrips = async (limit = 60) => (await getDb()).getAllAsync<Marked>(
  `SELECT ${COLUMNS}, purpose, title FROM journeys WHERE user_id = ? AND ended_at IS NOT NULL AND status NOT IN ('recording', 'paused') ORDER BY started_at DESC LIMIT ?`, store.get().me.id, limit);

export interface TripPart { span: Span; meters: number; stoppedMs: number; pausedMs: number; hidden: boolean }
/** A trip in the parts it falls into, each a drive and the stop after it, and which of them are private. */
export async function tripParts(id: string): Promise<{ row: WorkRow; parts: TripPart[]; hidden: Span[] } | null> {
  const row = (await workTrips()).find((x) => x.id === id);
  if (!row || row.ended_at == null) return null;
  const db = await getDb(), whole = { ...row, ended_at: row.ended_at };
  const fixes = await db.getAllAsync<GpsPoint & { seg: number }>(`SELECT seg, t, lat, lon, acc, speed, heading FROM points WHERE journey_id = ? AND t <= ? AND ${OWN} ORDER BY t`, id, row.ended_at);
  const hidden = joinSpans((await reportPrefs()).trips?.[id]?.hidden ?? [], whole.started_at, whole.ended_at);
  if (!fixes.length) return { row, parts: [], hidden };
  // cut again wherever a private part begins or ends, so what is shown is always what will happen
  const cuts = [...new Set([...partsOf(whole, fixes).map(([a]) => a), whole.ended_at, ...hidden.flat()])].sort((a, b) => a - b);
  const parts = cuts.slice(1).map((b, i): TripPart => {
    const m = measure({ ...whole, started_at: cuts[i], ended_at: b }, fixes);
    return { span: [cuts[i], b], meters: m.meters, stoppedMs: m.stoppedMs, pausedMs: m.pausedMs, hidden: hidden.some(([x, y]) => x <= cuts[i] && y >= b) };
  });
  return { row, parts, hidden };
}

const DIR = `${FileSystem.cacheDirectory}work-report/`;
/** Copies made for sharing don't stay on the phone: cleared whenever the report is opened or made again. */
export const clearCopies = () => FileSystem.deleteAsync(DIR, { idempotent: true }).catch(() => {});

/** `page` is for words the PDF's letters can't show: it opens in any browser, in any language. */
export type Format = 'pdf' | 'page' | 'csv';
const KIND_OF = { pdf: ['pdf', 'application/pdf', 'com.adobe.pdf'], page: ['html', 'text/html', 'public.html'], csv: ['csv', 'text/csv', 'public.comma-separated-values-text'] } as const;
export const canPdf = pdfFits;
/**
 * Make the file and open the phone's share sheet. `seen` is the report the person checked: if a trip has
 * changed since (deleted, marked personal), nothing is shared and the new one has to be checked first.
 */
export async function shareReport(seen: Report, kind: ReportKind, key: string, format: Format, now = Date.now()): Promise<'shared' | 'changed' | 'unavailable'> {
  if (!(await unchanged(seen, kind, key))) return 'changed';
  if (!(await Sharing.isAvailableAsync())) return 'unavailable';
  const [, mimeType, UTI] = KIND_OF[format];
  await Sharing.shareAsync(await makeFile(seen, format, now), { mimeType, UTI, dialogTitle: 'Your work report' });
  return 'shared';
}
export const isReady = (r: Report | undefined | null) => !!r && (r.trips.length > 0 || r.shifts.length > 0);
async function unchanged(seen: Report, kind: ReportKind, key: string) {
  const r = await review(kind, key);
  return !!r && r.period.key === key && isReady(r.report) && JSON.stringify(r.report) === JSON.stringify(seen);
}
async function makeFile(r: Report, format: Format, now: number): Promise<string> {
  await clearCopies();
  await FileSystem.makeDirectoryAsync(DIR, { intermediates: true });
  const path = `${DIR}${fileName(r)}.${KIND_OF[format][0]}`, s = sheetOf(r, now);
  await FileSystem.writeAsStringAsync(path, format === 'pdf' ? pdfOf(s) : format === 'page' ? htmlOf(s) : csvOf(r, now));
  return path;
}

// ───────────────────────────── by email, from the person's own email app

/** The report somebody has just read and approved, on its way to the email page. Not kept anywhere. */
let approved: { seen: Report; kind: ReportKind; key: string } | null = null;
export const approve = (seen: Report, kind: ReportKind, key: string) => { approved = { seen, kind, key }; };
export const approvedReport = () => approved;

/** A build made before this was added hasn't got it: the share sheet, which lists email apps, is used instead. */
let mail: typeof import('expo-mail-composer') | null | undefined;
const composer = () => { if (mail === undefined) try { mail = require('expo-mail-composer') as typeof import('expo-mail-composer'); } catch { mail = null; } return mail ?? null; };

/**
 * Open the person's own email app with the report attached. They press Send there, or don't: nothing goes through us,
 * and Android doesn't say which, so neither do we.
 */
export async function emailReport(to: string, format: Format, now = Date.now()): Promise<'opened' | 'changed' | 'shared' | 'unavailable'> {
  if (!approved) return 'changed';
  const { seen, kind, key } = approved, m = composer();
  if (!m || !(await m.isAvailableAsync().catch(() => false))) return shareReport(seen, kind, key, format, now);
  if (!(await unchanged(seen, kind, key))) return 'changed';
  const subject = subjectOf(seen);
  await m.composeAsync({ recipients: [to], subject, body: `Hello,\n\nMy report is attached: ${subject}.\n\n${seen.name}`.trim(), attachments: [await makeFile(seen, format, now)] });
  return 'opened';
}

/** Addresses the person asked to keep. On this phone only: not in our backup, not in the export, never sent to us. */
const ADDRESSES = 'work:addresses';
export const addresses = () => kvGet<string[]>(ADDRESSES, []);
export const keepAddress = async (to: string) => kvSet(ADDRESSES, [to, ...(await addresses()).filter((x) => x.toLowerCase() !== to.toLowerCase())].slice(0, 5));
export const forgetAddress = async (to: string) => kvSet(ADDRESSES, (await addresses()).filter((x) => x !== to));
