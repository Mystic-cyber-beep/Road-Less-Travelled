import { onAccountChange } from '../state/accountChange';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { CLIENT_RULES, HomePaid, homeKnown, ClientTime, DriveMark, Limit, SORTS, TravelWay, cleanWay, clientProblem, guessSort, onceMs, restate, travelMs, wayFor } from '../core/workClients';
import { Shift, Suggested, overlap, shiftProblem, shiftsFor, suggestShifts } from '../core/workShift';
import { fileName, subjectOf, weekFile } from '../core/workEmail';
import { LonLat, decodePolyline, haversine } from '../core/geo';
import { GpsPoint } from '../core/matcher';
import { hideZone } from '../core/hidden';
import { hideSecret } from './hideSecret';
import { privateSpots } from '../core/gems';
import { Purpose, isPurpose } from '../core/purpose';
import { isZone, phoneZone } from '../core/tripTime';
import { askWho, joinNumbers, joined, nameFor, nameKey, renamed, twinsIn, whichOf, whoFrom, withoutHours, withoutTrips } from '../core/workNames';
import { pdfFits, pdfOf } from '../core/workPdf';
import { weekFits, weekHtml, weekOf, weekPdf, weekRows } from '../core/workWeek';
import { HIDDEN, InsideInput, Measured, NOT_A, Numbers, Period, Places, Report, ReportKind, ReportPrefs, SHIFT_BREAK, Span, TripChoice, TripInput, WorkRow, buildReport, clientNumbers, csvOf, dur, htmlOf, joinSpans, limitsOn, measureSteps, numbered, partsSteps, periodsOf, sheetOf, workParts, turnSpan } from '../core/workReport';
import { OWN, getDb, kvGet, uuid } from '../data/db';
import { store } from '../state/store';
import { forgetCalendar, renameWaiting } from './workCalendar';
import type { Steps } from '../core/bySteps';
import { onForget } from '../state/forget';
import { inSteps } from './pauses';
import { knownPlaces } from './geocode';
import { changeHeld, holder } from './heldSetting';

/**
 * Work reports, worked out on this phone from trips the person marked Work. Nothing here reads any other
 * trip, asks the internet anything or sends anything: a copy leaves only through the phone's share sheet,
 * when the person presses Share.
 */
const KEY = 'work:report';

export const reportPrefs = () => kvGet<ReportPrefs>(KEY, {});
/** The numbers say which phone gave them. */
const own = (n?: Numbers) => (n && !n.id ? { ...n, id: uuid() } : n);
const named = (p: ReportPrefs): ReportPrefs => (own(p.clientNumbers) === p.clientNumbers && own(p.jobNumbers) === p.jobNumbers ? p : { ...p, ...(p.clientNumbers ? { clientNumbers: own(p.clientNumbers) } : {}), ...(p.jobNumbers ? { jobNumbers: own(p.jobNumbers) } : {}) });
let queue: Promise<unknown> = Promise.resolve();
/** One change at a time, so two quick ones can't undo each other. `who`: for something begun earlier, in more than one step. */
export function changePrefs(fn: (p: ReportPrefs) => ReportPrefs, who = holder()): Promise<void> {
  const run = changeHeld<ReportPrefs>(who, KEY, (p) => named(numbered(fn(numbered(p ?? {})))));
  queue = run.catch(() => {});
  return run;
}
export const changeTrip = (id: string, c: Partial<TripChoice>) => changePrefs((p) => ({ ...p, trips: { ...p.trips, [id]: { ...p.trips?.[id], ...c } } }));

/** A part switched to private or back, from what is saved at that moment: two quick ones both stay, however old the page's own list is. */
export const hidePart = (t: { id: string; started_at: number; ended_at: number | null }, span: Span, hide: boolean) =>
  changePrefs((p) => ({ ...p, trips: { ...p.trips, [t.id]: { ...p.trips?.[t.id], hidden: turnSpan(p.trips?.[t.id]?.hidden ?? [], span, hide, t) } } }));
/** The clock at one end. The other end is written down with it, as it is now or else `other`, so changing the start never moves the finish. */
export const tripClock = (id: string, c: { startTz?: string; endTz?: string }, other: string) =>
  changePrefs((p) => ({ ...p, trips: { ...p.trips, [id]: { ...p.trips?.[id], ...(c.startTz ? { endTz: p.trips?.[id]?.endTz ?? other } : {}), ...c } } }));
let marking: Promise<unknown> = Promise.resolve();
/** Trips marked as work or not, one press after another: on and then off at once ends as off. */
export function markWork(list: { id: string; to: Purpose | null }[], job: string | null): Promise<void> {
  const run = marking.then(async () => {
    const { setPurpose } = require('./journal') as typeof import('./journal');
    for (const x of list) { if (x.to === 'work' && job) await changeTrip(x.id, { job }); await setPurpose(x.id, x.to); }
  });
  marking = run.catch(() => {});
  return run;
}

/** From one purpose somebody chose to Work: kept, so the report can say it was changed. Marking an untagged trip isn't a change. */
export async function purposeChanged(id: string, was: string | null, now: string | null) {
  if (now !== 'work' || !isPurpose(was)) return;
  await changePrefs((p) => ({ ...p, trips: { ...p.trips, [id]: { ...p.trips?.[id], edited: p.trips?.[id]?.edited ?? Date.now() } } }));
}
const ofShift = (k: string, id: string) => k === `shift:${id}` || k.startsWith(`shift:${id}|`);
export async function forgetWorkTrip(id: string) {
  const who = holder();
  const p = await reportPrefs();
  if (p.trips?.[id] || Object.keys(p.notes ?? {}).some((k) => ofShift(k, id))) await changePrefs((x) => { const trips = { ...x.trips }, notes = { ...x.notes }; delete trips[id]; for (const k of Object.keys(notes)) if (ofShift(k, id)) delete notes[k]; return { ...x, trips, notes }; }, who);
}
const forms = () => require('./workForms') as typeof import('./workForms'); // it reads this file
/** Every journey is being deleted, and what was typed about each with it. Hours and client times typed by hand stay, with who they were for. */
export const forgetWorkNotes = async () => {
  const who = holder();
  await forgetCopies();
  await changePrefs((p) => {
    const tz = isZone(p.tz) ? p.tz : phoneZone(), left = new Set((['shift', 'day', 'week', 'month'] as ReportKind[]).flatMap((k) => periodsOf(k, [], () => tz, p.shifts, tz, undefined, p.clients).map((x) => x.key)));
    return withoutTrips(p, Object.fromEntries(Object.entries(p.notes ?? {}).filter(([k]) => left.has(k.split('|')[0]))));
  }, who);
  const p = await reportPrefs(); await forms().forgetFormNotes([...(p.shifts ?? []), ...(p.clients ?? [])], isZone(p.tz) ? p.tz : phoneZone(), who);
};
/** Hours, client times, notes about them and every client's name, when they ask for that. Trips stay, and stay work. */
export const forgetWorkHours = async () => { const who = holder(); await forgetCopies(); await forgetCalendar(who); await changePrefs(withoutHours, who); await forms().forgetFormWords(who); };
/** Two spellings of one person, or two people: as they answered. */
export const samePerson = async (names: string[]) => { const who = holder(); let one = names[0]; await changePrefs((p) => { const q = joined(p, names); one = nameFor(q, names[0]); return q; }, who); for (const x of names) if (x !== one) await renameWaiting(x, one, who); };
export const twoPeople = (names: string[]) => changePrefs((p) => ({ ...p, apart: [...(p.apart ?? []), names] }));

/** From a backup file: added where this phone has nothing of its own, and only if it is what it should be. */
export async function restoreWorkReport(data: any) {
  const who = holder();
  if (!data || typeof data !== 'object' || Array.isArray(data)) return;
  const obj = (v: any): Record<string, any> => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const num = Number.isFinite, text = (v: any) => (typeof v === 'string' ? v : undefined), zone = (v: any) => (isZone(v) ? v : undefined);
  const names = (v: any) => (Array.isArray(v) ? v.filter((n: any) => typeof n === 'string' && n.trim()).map((n: string) => n.trim().slice(0, CLIENT_RULES.nameMax)) : undefined);
  const marks = (v: any): DriveMark[] | undefined => (Array.isArray(v) ? v.map(obj).filter((d) => Array.isArray(d.span) && d.span.length === 2 && d.span.every(Number.isFinite) && SORTS.some((s) => s.key === d.sort)).map((d) => ({ span: [d.span[0], d.span[1]], sort: d.sort, who: names(d.who) })) : undefined);
  const trips: Record<string, TripChoice> = {}, notes: Record<string, string> = {};
  for (const [id, c] of Object.entries(obj(data.trips))) {
    const x = obj(c);
    trips[id] = JSON.parse(JSON.stringify({ out: x.out === true || undefined, note: text(x.note), startTz: zone(x.startTz), endTz: zone(x.endTz), edited: Number.isFinite(x.edited) ? x.edited : undefined, job: text(x.job)?.slice(0, 40), drives: marks(x.drives),
      hidden: Array.isArray(x.hidden) ? x.hidden.filter((h: any) => Array.isArray(h) && h.length === 2 && h.every(Number.isFinite)) : undefined }));
  }
  for (const [k, v] of Object.entries(obj(data.notes))) if (typeof v === 'string') notes[k] = v;
  const rest = JSON.parse(JSON.stringify({ places: (['none', 'stops', 'towns', 'names'] as Places[]).find((x) => x === data.places), name: text(data.name), tz: zone(data.tz), noClients: data.noClients === true || undefined, shared: data.shared === 'each' || data.shared === 'once' ? data.shared : undefined, homePaid: (['yes', 'no', 'unsure'] as HomePaid[]).find((x) => x === data.homePaid), travelPaid: cleanWay(data.travelPaid), showLimits: typeof data.showLimits === 'boolean' ? data.showLimits : undefined }));
  const mins = (v: any) => (num(v) && v > 0 && v <= CLIENT_RULES.travelMax ? Math.round(v) : undefined), travel = Object.fromEntries(Object.entries(obj(data.travel)).filter(([w, m]) => w.trim() && mins(m)).map(([w, m]) => [w.slice(0, CLIENT_RULES.nameMax), mins(m)!]));
  const clients = (Array.isArray(data.clients) ? data.clients : []).map(obj).filter((x: any) => text(x.id) && names([x.who])!.length && num(x.start) && num(x.end) && num(x.entered)).map((x: any): ClientTime => JSON.parse(JSON.stringify({ id: x.id, who: names([x.who])![0], start: x.start, end: x.end, entered: x.entered, changed: num(x.changed) ? x.changed : undefined, matched: x.matched === true || undefined, homeOpen: (['held', 'unsure'] as const).find((k) => k === x.homeOpen), there: mins(x.there), home: mins(x.home), whole: mins(x.whole), travel: cleanWay(x.travel), planned: Array.isArray(x.planned) && x.planned.length === 2 && x.planned.every(num) ? x.planned : undefined })));
  const travelFor = Object.fromEntries(Object.entries(obj(data.travelFor)).filter(([w, v]) => w.trim() && cleanWay(v)).map(([w, v]) => [w.slice(0, CLIENT_RULES.nameMax), cleanWay(v)!]));
  const limits = Object.fromEntries(Object.entries(obj(data.limits)).filter(([, l]) => num(obj(l).hours) && l.hours > 0 && ['day', 'week', 'month'].includes(l.per)).map(([w, l]) => [w, { hours: l.hours, per: l.per }]));
  const shifts = (Array.isArray(data.shifts) ? data.shifts : []).map(obj).filter((x: any) => text(x.id) && num(x.start) && num(x.end) && x.end > x.start && num(x.breakMs) && x.breakMs >= 0 && num(x.entered))
    .map((x: any): Shift => JSON.parse(JSON.stringify({ id: x.id, start: x.start, end: x.end, breakMs: x.breakMs, job: text(x.job)?.slice(0, 40), holiday: x.holiday === true || undefined, entered: x.entered, changed: num(x.changed) ? x.changed : undefined })));
  // numbers first, so everybody in the file keeps theirs. One this phone gave somebody else already isn't given twice
  if (data.clientNumbers || data.jobNumbers) await changePrefs((p) => JSON.parse(JSON.stringify({ ...p, clientNumbers: joinNumbers(p.clientNumbers, data.clientNumbers, uuid()), jobNumbers: joinNumbers(p.jobNumbers, data.jobNumbers, uuid()) })), who);
  const apart = (Array.isArray(data.apart) ? data.apart : []).map((x: any) => names(x) ?? []).filter((x: string[]) => x.length > 1);
  if (apart.length) await changePrefs((p) => ({ ...p, apart: [...(p.apart ?? []), ...apart.filter((x: string[]) => !(p.apart ?? []).some((y) => y.join('|') === x.join('|')))] }), who);
  if (shifts.length) await changePrefs((p) => { const had = p.shifts ?? [], add: Shift[] = []; for (const x of shifts) if (!shiftProblem(x, [...had, ...add]) && !had.some((y) => y.id === x.id)) add.push(x); return { ...p, shifts: [...had, ...add] }; }, who);
  if (clients.length) await changePrefs((p) => { const had = p.clients ?? [], add: ClientTime[] = []; for (const x of clients) if (!clientProblem(x, [...had, ...add]) && !had.some((y) => y.id === x.id)) add.push(x); return { ...p, clients: [...had, ...add] }; }, who);
  await changePrefs((p) => ({ ...rest, ...p, ...(Object.keys(limits).length ? { limits: { ...limits, ...p.limits } } : {}), ...(Object.keys(travel).length ? { travel: { ...travel, ...p.travel } } : {}), ...(Object.keys(travelFor).length ? { travelFor: { ...travelFor, ...p.travelFor } } : {}), trips: { ...trips, ...Object.fromEntries(Object.entries(p.trips ?? {}).map(([id, c]) => [id, c.drives ? { ...c, drives: whoFrom(c.drives, trips[id]?.drives) } : c])) }, notes: { ...notes, ...p.notes } }), who);
}

// ───────────────────────────── hours, entered by hand

/** Keep a shift, new or changed. A note already written for those trips moves with it. */
export async function saveShift(s: Omit<Shift, 'id' | 'entered' | 'changed'> & { id?: string }, now = Date.now()): Promise<string> {
  const who = holder(), id = s.id ?? uuid(), rows = await workTrips();
  await changePrefs((p) => {
    const had = p.shifts ?? [], was = had.find((x) => x.id === id), notes = { ...p.notes };
    if (shiftProblem({ ...s, id }, had)) throw new Error('shift');
    const next: Shift = JSON.parse(JSON.stringify({ id, start: s.start, end: s.end, breakMs: s.breakMs, job: s.job || undefined, holiday: s.holiday || undefined, entered: was?.entered ?? now, changed: was ? now : undefined }));
    if (!was) for (const r of rows) if (overlap({ start: r.started_at, end: r.ended_at ?? r.started_at }, next) > 0) for (const k of Object.keys(notes)) if (ofShift(k, r.id)) { const to = k.replace(`shift:${r.id}`, `shift:${id}`); notes[to] = [notes[to], notes[k]].filter(Boolean).join('\n'); delete notes[k]; }
    return { ...p, notes, shifts: [...had.filter((x) => x.id !== id), next].sort((a, b) => a.start - b.start) };
  }, who);
  return id;
}
export const removeShift = (id: string) => changePrefs((p) => { const notes = { ...p.notes }; for (const k of Object.keys(notes)) if (ofShift(k, id)) delete notes[k]; return { ...p, notes, shifts: (p.shifts ?? []).filter((x) => x.id !== id) }; });

// ───────────────────────────── clients, and what each drive was for: said by hand

/** `same`: the name was changed, and it is still the same person. Not said: only this visit was with somebody else. */
export async function saveClient(c: Omit<ClientTime, 'id' | 'entered' | 'changed'> & { id?: string }, limit?: Limit | null, now = Date.now(), same = false): Promise<string> {
  const id = c.id ?? uuid(), by = holder(); let called: [string, string] | null = null;
  await changePrefs((p) => {
    if (whichOf(p, c.who).length) throw new Error('which');
    const before = p.clients?.find((x) => x.id === id)?.who, typed = c.who.trim().replace(/\s+/g, ' '), known = nameFor(p, c.who);
    // the same name spelt another way on their own visit, or a new name for the same person: changed everywhere. A name somebody else has is somebody else
    const again = before != null && (nameKey(before) === nameKey(typed) ? c.who.trim() !== before && (known === before || known !== c.who.trim()) : same && askWho(p, before, typed));
    const who = again ? typed : known; if (again) { p = renamed(p, before!, who); called = [before!, who]; }
    const had = p.clients ?? [], was = had.find((x) => x.id === id), limits = { ...p.limits };
    if (clientProblem({ ...c, who, id }, had)) throw new Error('client');
    if (limit) limits[who] = limit; else if (limit === null) delete limits[who];
    const next: ClientTime = JSON.parse(JSON.stringify({ id, who, start: c.start, end: c.end, entered: was?.entered ?? now, changed: was ? now : undefined, there: c.there || undefined, home: c.home || undefined, whole: c.whole || undefined, travel: c.travel ?? was?.travel ?? (was ? undefined : wayFor(p, who)), planned: c.planned ?? was?.planned, ...(was?.matched && was.who === who && was.start === c.start && was.end === c.end ? { matched: true, homeOpen: was.homeOpen } : {}) }));
    return { ...p, limits, clients: [...had.filter((x) => x.id !== id), next].sort((a, b) => a.start - b.start) };
  });
  if (called) await renameWaiting(called[0], called[1], by);
  return id;
}
/** How travel is paid: for everybody, or for one client (null: the same as everybody). Visits already saved keep what they had. */
export const setTravelWay = (way: TravelWay | null, who?: string) => changePrefs((p) => {
  if (!who) return { ...p, travelPaid: way ?? undefined };
  const travelFor = { ...p.travelFor }, travel = { ...p.travel }; delete travel[who];
  if (way) travelFor[who] = way; else delete travelFor[who];
  return { ...p, travelFor, travel };
});
const restated = (p: ReportPrefs) => (p.clients ?? []).map((c) => restate(c, wayFor(p, c.who)));
const same = (a: ClientTime, b: ClientTime) => travelMs(a) === travelMs(b) && a.there === b.there && a.home === b.home && JSON.stringify(cleanWay(a.travel)) === JSON.stringify(cleanWay(b.travel));
/** How many saved visits have travel another way than they would now. */
export const visitsBehind = (p: ReportPrefs) => { const now = restated(p); return (p.clients ?? []).filter((c, i) => !same(c, now[i])).length; };
/** Only when they ask: every saved visit put onto the way travel is paid now. */
export const restateSaved = () => changePrefs((p) => ({ ...p, clients: restated(p) }));
/** Travel ticked at the start or the end of a shift. `way`: how it's paid, for a visit that hadn't said. */
export const tickTravel = (ticks: Record<string, { there?: number; home?: number; whole?: number; way?: TravelWay }>) => changePrefs((p) => ({ ...p, clients: (p.clients ?? []).map((c): ClientTime => { const k = ticks[c.id]; return k ? JSON.parse(JSON.stringify({ ...c, there: k.there || undefined, home: k.home || undefined, whole: k.whole || undefined, travel: c.travel ?? k.way })) : c; }) }));
export const removeClient = (id: string) => changePrefs((p) => ({ ...p, clients: (p.clients ?? []).filter((x) => x.id !== id) }));

/** "5 h of 6 h used this week": for the person's own screen. The limit is a figure they typed; nothing is done about it. */
export function limitWords(p: ReportPrefs, who: string, at: number, tz: string): string | null {
  const l = limitsOn(p) ? p.limits?.[who] : undefined, all = p.clients ?? [];
  if (!l) return null;
  const key = (s: number) => periodsOf(l.per, [], () => tz, [], tz, undefined, [{ id: '', who, start: s, end: s, entered: 0 }])[0].key;
  // counted on the day its shift started, like everywhere else
  const from = (c: { start: number; end: number }) => key((shiftsFor(c, p.shifts ?? [])[0] ?? c).start), now = from({ start: at, end: at + 1 });
  const used = onceMs(all.filter((c) => c.who === who && from(c) === now));
  return `${dur(used)} of ${dur(l.hours * 3600_000)} used ${l.per === 'day' ? 'that day' : `that ${l.per}`}${used > l.hours * 3600_000 ? ', over the limit you typed' : ''}`;
}

export interface Drive { id: string; span: Span; /** drives in the same shift, or with no long break between them */ run: number; /** there are hours for that day, and it was in none of them */ outside: boolean; meters: number; ms: number; mark: DriveMark | null; guess: Omit<DriveMark, 'span'> }
/** Every drive in this report, a long recording in its separate drives, with what was said about each and a guess for the rest. */
export const drivesIn = (r: Review) => drivesOf([...new Set(r.report.trips.filter((x) => x.travel === 'driver').map((x) => x.id))], r.prefs);
async function drivesOf(ids: string[], prefs: ReportPrefs): Promise<Drive[]> {
  const out: Drive[] = [], shifts = prefs.shifts ?? [], clients = prefs.clients ?? [];
  for (const id of ids) {
    const p = await tripParts(id), marks = prefs.trips?.[id]?.drives ?? [];
    if (!p || p.row.ended_at == null) continue;
    const m = p.parts.length ? null : await measureTrip(p.row), parts = m ? [{ span: [p.row.started_at, p.row.ended_at] as Span, meters: m.meters, movingMs: m.movingMs, hidden: false }] : p.parts;
    for (const x of parts) if (!x.hidden && (x.meters >= 50 || parts.length === 1)) out.push({ id, span: x.span, run: 0, outside: false, meters: x.meters, ms: x.movingMs, mark: marks.find((k) => k.span[0] <= x.span[0] && k.span[1] >= x.span[1]) ?? null, guess: { sort: 'between' } });
  }
  out.sort((a, b) => a.span[0] - b.span[0]);
  const t = (d: Drive) => shiftsFor({ start: d.span[0], end: d.span[1] }, shifts)[0]?.id;
  const same = (a: Drive | undefined, b: Drive) => { if (!a) return false; return t(a) || t(b) ? t(a) === t(b) : b.span[0] - a.span[1] < SHIFT_BREAK; };
  // a drive just outside the hours is still part of that day: only the first and last of it are the ones from and to home
  const joined = (a: Drive | undefined, b: Drive | undefined) => !!a && !!b && (same(a, b) || (!(t(a) && t(b)) && b.span[0] - a.span[1] <= CLIENT_RULES.leadMs));
  // the moving part only: the stop after a drive is usually where somebody was dropped off
  out.forEach((d, i) => {
    const near = i > 0 && d.span[0] - out[i - 1].span[1] < SHIFT_BREAK && !(t(out[i - 1]) && t(d)); d.run = i ? out[i - 1].run + (same(out[i - 1], d) || near ? 0 : 1) : 0;
    // a client in another shift isn't who this drive was leading to
    const own = t(d), theirs = clients.filter((c) => { const s = shiftsFor(c, shifts)[0]?.id; return !own || !s || s === own; });
    d.guess = guessSort(moving(d), theirs, !joined(out[i - 1], d) || !joined(d, out[i + 1]));
  });
  for (const d of out) d.outside = !t(d) && out.some((x) => x.run === d.run && t(x));
  return out;
}
type Sorted = { id: string; span: Span; mark: Omit<DriveMark, 'span'> | null };
const moving = (d: { span: Span; ms: number }) => ({ start: d.span[0], end: Math.min(d.span[1], d.span[0] + Math.max(60_000, d.ms)) });
/** `looked`: the client times whose trips they have now looked over. */
export const sortDrives = (all: Sorted[], looked: string[] = [], open: Record<string, ClientTime['homeOpen']> = {}) => changePrefs((p) => {
  const trips = { ...p.trips };
  for (const { id, span, mark } of all) { const rest = (trips[id]?.drives ?? []).filter((k) => k.span[1] <= span[0] || k.span[0] >= span[1]); trips[id] = { ...trips[id], drives: mark ? [...rest, { span, ...mark }].sort((a, b) => a.span[0] - b.span[0]) : rest }; }
  return { ...p, trips, ...(looked.length ? { clients: (p.clients ?? []).map((c) => (looked.includes(c.id) ? { ...c, matched: true, homeOpen: open[c.id] } : c)) } : {}) };
});

/** One day's trips to look over beside its clients' times. Nothing in it counts until it is accepted. */
export interface Offer {
  /** a drive home that waits until every time that day is checked */
  held: boolean;
  key: string; at: number; times: ClientTime[];
  /** drives that look like a client's: `who` is who it would be for, `fresh` who is being asked about */
  drives: { d: Drive; who: string[]; fresh: string[]; sort: DriveMark['sort'] }[];
  /** the rest of that day's driving that nobody has said anything about. Empty while another time still waits to be checked */
  rest: Drive[];
  /** a drive then that isn't marked as anything: only ever asked about, never ticked for them */
  unmarked: { row: Marked; meters: number; ms: number; who: string[]; sort: DriveMark['sort']; job: string | null }[];
}
/** Whether a trip starts switched on. A drive to or from home goes by what their work pays, and nothing else. */
export const startsOn = (x: Offer['drives'][number], paid?: HomePaid) => (x.sort === 'home' ? paid === 'yes' : !x.d.outside);
export const switchOf = (d: Drive, who: string) => `${d.id}|${d.span[0]}|${who}`;
/** What one press keeps. `on`: the switches they touched. `rest`: who they gave the other drives to. */
export function answersOf(o: Offer, paid: HomePaid | undefined, on: Record<string, boolean> = {}, rest: Record<string, string[]> = {}): { sorted: Sorted[]; looked: string[]; open: Record<string, ClientTime['homeOpen']> } {
  const sorted: Sorted[] = [], open: Record<string, ClientTime['homeOpen']> = {}, said = (sort: DriveMark['sort'], who: string[]) => ({ sort, ...(who.length ? { who } : {}) });
  if (o.held) for (const c of o.times) open[c.id] = 'held';
  for (const x of o.drives) {
    const is = (w: string) => on[switchOf(x.d, w)] ?? startsOn(x, paid), kept = x.fresh.some(is), touched = x.fresh.some((w) => on[switchOf(x.d, w)] != null);
    if (!kept && !touched && x.sort === 'home' && !homeKnown(paid)) { for (const c of o.times) if (x.fresh.includes(c.who)) open[c.id] ??= 'unsure'; continue; } // no answer yet: not claimed, not dropped
    if (!kept && !touched && x.sort !== 'home' && x.d.outside) continue; // not said to be anybody's: left as it was
    const who = x.who.filter((w) => !x.fresh.includes(w) || is(w));
    sorted.push({ id: x.d.id, span: x.d.span, mark: said(!who.length && x.sort === 'with' ? 'between' : x.sort, who) });
  }
  for (const d of o.rest) sorted.push({ id: d.id, span: d.span, mark: said(d.guess.sort, rest[switchOf(d, '')] ?? []) });
  for (const x of o.unmarked) if (on[x.row.id]) sorted.push({ id: x.row.id, span: [x.row.started_at, x.row.ended_at!], mark: said(x.sort, x.who) });
  return { sorted, looked: o.times.map((c) => c.id), open };
}
/** "Fill it in for me", for one drive. Null: it could be a client's drive to or from home, and nobody has said if that's paid. */
export const fillFor = (d: Drive, paid?: HomePaid): Omit<DriveMark, 'span'> | null => (d.guess.sort !== 'home' || !d.guess.who || paid === 'yes' ? d.guess : paid === 'no' ? { sort: 'home' } : null);
/** Which trips look like these clients' times. Only drives marked Work, and drives nobody has marked, to ask about. */
export async function offers(ids: string[], waiting: { start: number; end: number }[] = []): Promise<Offer[]> {
  await queue;
  const prefs = await reportPrefs(), times = (prefs.clients ?? []).filter((c) => ids.includes(c.id) && (!c.matched || c.homeOpen === 'held' || (!!c.homeOpen && homeKnown(prefs.homePaid)))), shifts = prefs.shifts ?? [];
  if (!times.length || prefs.noClients) return [];
  const from = Math.min(...times.map((c) => c.start)) - 24 * 3600_000, to = Math.max(...times.map((c) => c.end)) + 24 * 3600_000, out: Offer[] = [], db = await getDb();
  const rows = (await workTrips()).filter((x) => x.ended_at != null && x.ended_at > from && x.started_at < to && x.role !== 'passenger' && x.activity !== 'walk' && !prefs.trips?.[x.id]?.out), all = await drivesOf(rows.map((x) => x.id), prefs);
  const fits = (who: string[] | undefined, x: { start: number; end: number }) => times.filter((c) => who?.includes(c.who) && c.start <= x.end + CLIENT_RULES.leadMs && c.end >= x.start - CLIENT_RULES.leadMs), put = (at: number, list: ClientTime[], run: number | null) => {
    let o = out.find((y) => (run != null && y.key === `run${run}`) || list.some((c) => y.times.includes(c)));
    if (!o) out.push((o = { key: run == null ? `at${at}` : `run${run}`, at, held: false, times: [], drives: [], rest: [], unmarked: [] }));
    for (const c of list) if (!o.times.includes(c)) o.times.push(c);
    return o;
  };
  // sorted already, before there was anything to ask: somebody whose drives all say what they were for, with this client in one
  const done = (c: ClientTime) => { if (c.matched) return false; const own = all.filter((d) => fits(d.guess.who, moving(d)).includes(c)); return own.length > 0 && own.every((d) => d.mark) && own.some((d) => d.mark!.who?.includes(c.who)); }, ask = times.filter((c) => !done(c));
  const soon = (d: Drive) => waiting.some((w) => w.start < d.span[1] + SHIFT_BREAK && w.end > d.span[0] - SHIFT_BREAK);
  for (const d of all) {
    // times looked over before are only asked about a drive home that was left without an answer
    const own = fits(d.guess.who, moving(d)).filter((c) => ask.includes(c) && (!c.matched || (!d.mark && d.guess.sort === 'home'))), fresh = [...new Set(own.map((c) => c.who))].filter((w) => !d.mark?.who?.includes(w)).sort();
    if (!own.length) continue;
    const o = put(d.span[0], own, d.run);
    if (d.guess.sort === 'home' && !own.some((c) => c.start >= d.span[0]) && soon(d)) { o.held = true; continue; }
    if (fresh.length) o.drives.push({ d, fresh, who: [...new Set([...(d.mark ? d.mark.who ?? [] : d.guess.who ?? []), ...fresh])].sort(), sort: d.guess.sort === 'with' ? 'with' : d.mark?.sort ?? d.guess.sort });
  }
  for (const row of await db.getAllAsync<Marked>(`SELECT ${COLUMNS}, purpose, title FROM journeys WHERE user_id = ? AND purpose IS NULL AND status = 'complete' AND role = 'driver' AND activity = 'drive' AND ended_at > ? AND started_at < ? ORDER BY started_at`, store.get().me.id, from, to)) {
    const x = { start: row.started_at, end: row.ended_at! }, s = shiftsFor(x, shifts)[0], by = (d: Drive) => Math.max(d.span[0] - x.end, x.start - d.span[1]) <= CLIENT_RULES.leadMs, edge = !all.some((d) => d.span[0] < x.start && by(d)) || !all.some((d) => d.span[0] > x.start && by(d));
    const g = guessSort(x, ask.filter((c) => !c.matched), edge), own = fits(g.who, x).filter((c) => !c.matched && (overlap(c, x) > 0 || Math.max(c.start - x.end, x.start - c.end) <= CLIENT_RULES.driveSlackMs));
    if (!own.length) continue;
    const parts = await partsIn(row);
    if (parts.length > 1) continue; // a long recording with several drives in it is looked at whole, where trips are marked
    const m = await measureTrip(row);
    if (m.meters >= 50) put(x.start, own, null).unmarked.push({ row, meters: m.meters, ms: m.movingMs, who: [...new Set(own.map((c) => c.who))].sort(), sort: g.sort, job: s?.job ?? null });
  }
  for (const o of out) {
    o.times.sort((a, b) => a.start - b.start); o.at = shiftsFor(o.times[0], shifts)[0]?.start ?? Math.min(o.times[0].start, o.at);
    const runs = new Set(o.drives.map((x) => x.d.run)), rest = all.filter((d) => runs.has(d.run) && !d.mark && !d.outside && !o.drives.some((x) => x.d === d) && !(d.guess.sort === 'home' && d.guess.who)); // a drive home that could be a client's isn't put down as nobody's
    if (!rest.some(soon)) o.rest = rest;
  }
  return out.filter((o) => o.drives.length || o.unmarked.length).sort((a, b) => a.at - b.at);
}
/** A trip cut where what it was for changes, for the report. Null when nobody has said. */
async function legsOf(row: WorkRow & { ended_at: number }, marks: DriveMark[] | undefined): Promise<TripInput['legs']> {
  const own = (marks ?? []).map((k) => ({ ...k, span: [Math.max(k.span[0], row.started_at), Math.min(k.span[1], row.ended_at)] as Span })).filter((k) => k.span[1] - k.span[0] >= 1000);
  if (!own.length) return undefined;
  const cuts = [...new Set([row.started_at, row.ended_at, ...own.flatMap((k) => k.span)])].sort((a, b) => a - b), out: NonNullable<TripInput['legs']> = [];
  for (let i = 1; i < cuts.length; i++) {
    const m = await measureTrip({ ...row, started_at: cuts[i - 1], ended_at: cuts[i] }), mark = own.find((k) => k.span[0] <= cuts[i - 1] && k.span[1] >= cuts[i]);
    if (mark || m.meters >= 50) out.push({ m, from: cuts[i - 1], mark });
  }
  return out;
}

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

const COLUMNS = 'id, started_at, ended_at, status, role, activity, distance_m, steps';
/** The only way trips get into a report: marked Work by the person. A guess or an untagged trip never does. */
const workTrips = async () => (await getDb()).getAllAsync<WorkRow>(`SELECT ${COLUMNS} FROM journeys WHERE user_id = ? AND purpose = 'work' ORDER BY started_at`, store.get().me.id);

/** A long day is gone through a little at a time. */
const stepped = async <R,>(work: Steps<R>): Promise<R> => (await inSteps('measuring a trip', work))!;
const measured = new Map<string, Measured>();
let round = 0;
onForget(() => { round++; measured.clear(); });
async function measureTrip(r: WorkRow): Promise<Measured> {
  if (r.ended_at == null) return stepped(measureSteps({ ...r, ended_at: r.started_at }, []));
  const key = `${r.id}|${r.started_at}|${r.ended_at}|${r.status}|${r.activity}|${r.distance_m}|${r.steps ?? ''}`, had = measured.get(key), mine = round;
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
  let m = await stepped(measureSteps({ ...r, ended_at: r.ended_at }, fixes, ends));
  // a walk is as far here as everywhere else in the app, which goes by the steps when the places jump about (indoors)
  if (r.activity === 'walk' && r.steps && m.meters > 0) {
    const all = await db.getFirstAsync<WorkRow & { ended_at: number }>(`SELECT ${COLUMNS} FROM journeys WHERE id = ? AND status = 'complete' AND ended_at IS NOT NULL`, r.id);
    if (all && all.distance_m > 0) {
      const raw = all.started_at === r.started_at && all.ended_at === r.ended_at ? m.meters : (await stepped(measureSteps(all, await db.getAllAsync<GpsPoint & { seg: number }>(`SELECT seg, t, lat, lon, acc, speed, heading FROM points WHERE journey_id = ? AND t <= ? AND ${OWN} ORDER BY t`, r.id, all.ended_at)))).meters;
      if (raw > 0 && Math.abs(all.distance_m / raw - 1) > 0.1) {
        // rough places are still somebody walking about, not a phone with no location
        const meters = (m.meters * all.distance_m) / raw;
        m = { ...(await stepped(measureSteps({ ...r, ended_at: r.ended_at }, fixes, ends, 100))), meters, bySteps: true };
      }
    }
  }
  if (measured.size > 400) measured.clear();
  if (mine === round) measured.set(key, m);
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
  /** what each client is called in a copy that names nobody. This screen only */
  numbers: Map<string, string> | null;
  /** names alike but for capitals or spaces, to ask about */
  twins: string[][];
}

type Asked = { near?: number; trip?: string; whole?: boolean; /** a business's own pay period */ keyOf?: (day: string) => string };
/** The report for one shift, day or week: by its key, or the one around a moment or holding a trip, else the newest. Null when there are no work trips. `whole`: whichever job it was for. */
export async function review(kind: ReportKind, key?: string | null, or: Asked = {}): Promise<Review | null> {
  await queue;
  const kept0 = await reportPrefs(); if (numbered(kept0) !== kept0) await changePrefs((p) => p); // from before clients had numbers: once
  // adding up a long day takes a while: what was made private, left out or taken out of work meanwhile is never in the answer
  for (;;) { await queue; const was = await notIn(), r = await addUp(kind, key, or); await queue; if (was === (await notIn())) return r; }
}
const notIn = async () => JSON.stringify([(await workTrips()).map((x) => x.id), Object.entries((await reportPrefs()).trips ?? {}).map(([id, c]) => [id, c.hidden, c.out])]);
async function addUp(kind: ReportKind, key: string | null | undefined, or: Asked): Promise<Review | null> {
  const [every, prefs] = [await workTrips(), await reportPrefs()], tz = isZone(prefs.tz) ? prefs.tz : phoneZone();
  const jobOf = (id: string) => prefs.trips?.[id]?.job?.trim() || null, jobs = [...new Set([...every.map((x) => jobOf(x.id)), ...(prefs.shifts ?? []).map((x) => x.job)].filter((x): x is string => !!x))].sort();
  const job = !or.whole && prefs.job && jobs.includes(prefs.job) ? prefs.job : null, rows = job ? every.filter((x) => jobOf(x.id) === job) : every;
  const shifts = (prefs.shifts ?? []).filter((x) => !job || x.job === job), tzOf = (id: string) => prefs.trips?.[id]?.startTz ?? tz;
  // a report for one job has the clients seen in that job's hours
  const clients = (prefs.clients ?? []).filter((c) => !job || shiftsFor(c, prefs.shifts ?? [])[0]?.job === job);
  const periods = periodsOf(kind, rows, tzOf, shifts, tz, jobOf, clients, or.keyOf);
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
    if (!hidden?.length || row.ended_at == null) kept.push({ ...whole[whole.length - 1], legs: row.ended_at == null ? undefined : await legsOf({ ...row, ended_at: row.ended_at }, prefs.trips?.[row.id]?.drives) });
    else for (const [from, to] of parts) { const part = { ...row, started_at: from, ended_at: to }; kept.push({ row: part, m: await measureTrip(part), legs: await legsOf(part, prefs.trips?.[row.id]?.drives), later: kept.some((x) => x.row.id === row.id) }); }
    await new Promise((r) => setTimeout(r, 0)); // a long month: let the screen draw
  }
  if (prefs.places === 'towns' || prefs.places === 'names') await nameTowns(whole, kept);
  if (prefs.places === 'names') {
    const db = await getDb();
    for (const x of new Set([...whole, ...kept])) x.title = (await db.getFirstAsync<{ title: string | null }>("SELECT title FROM journeys WHERE id = ? AND purpose = 'work'", x.row.id))?.title;
  }
  const none = { ...prefs, trips: Object.fromEntries(Object.entries(prefs.trips ?? {}).map(([id, c]) => [id, { ...c, out: false }])) };
  const noJob = job ? every.filter((x) => !jobOf(x.id)).filter((x) => (kind === 'shift' ? x.started_at < period.to + SHIFT_BREAK && (x.ended_at ?? x.started_at) > period.from - SHIFT_BREAK : periodsOf(kind, [x], tzOf, [], tz, undefined, [], or.keyOf)[0].key === period.key)).length : 0;
  const noJobHours = job ? (prefs.shifts ?? []).filter((x) => !x.job && (kind === 'shift' ? overlap(x, { start: period.from, end: period.to }) > 0 : periodsOf(kind, [], tzOf, [x], tz, undefined, [], or.keyOf)[0].key === period.key)).length : 0;
  // from every work trip, not only this day's: a pick-up after midnight belongs to the shift before it
  const items = rows.filter((x) => x.ended_at != null && !prefs.trips?.[x.id]?.out).flatMap((x) => workParts(x.started_at, x.ended_at!, prefs.trips?.[x.id]?.hidden).filter(([a, b]) => b > a).map(([a, b]) => ({ start: a, end: b, job: jobOf(x.id), here: period.ids.includes(x.id) })));
  if (!jobs.length) items.push(...clients.map((c) => ({ start: c.start, end: c.end, job: null, here: period.clients.includes(c.id) })));
  const suggest = suggestShifts(items, prefs.shifts ?? []).filter((s) => items.some((x) => x.here && x.job === s.job && x.start < s.end && x.end > s.start));
  const ways = store.get().purposePrefs.ways;
  return { kind, period, periods, at, tz, prefs, jobs, job, noJob, noJobHours, suggest, report: buildReport(kind, period, kept, { ...prefs, ways }, tz, job, shifts, inside), all: buildReport(kind, period, whole, { ...none, ways, own: true }, tz, job), twins: twinsIn(prefs), numbers: prefs.initials ? null : clientNumbers(prefs) };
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
  const secret = await hideSecret(), zones = [...homes, ...privateSpots(ends.map((lonlat) => ({ lonlat, work: false })))].filter((p): p is LonLat => !!p).map((p) => hideZone(p, 500, secret));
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

export interface TripPart { span: Span; meters: number; movingMs: number; stoppedMs: number; pausedMs: number; hidden: boolean }
const fixesOf = async (row: WorkRow) => (await getDb()).getAllAsync<GpsPoint & { seg: number }>(`SELECT seg, t, lat, lon, acc, speed, heading FROM points WHERE journey_id = ? AND t <= ? AND ${OWN} ORDER BY t`, row.id, row.ended_at);
const partsIn = async (row: WorkRow) => { const fixes = await fixesOf(row); return fixes.length ? stepped(partsSteps({ ...row, ended_at: row.ended_at! }, fixes)) : []; };
/** A trip in the parts it falls into, each a drive and the stop after it, and which of them are private. */
export async function tripParts(id: string): Promise<{ row: WorkRow; parts: TripPart[]; hidden: Span[] } | null> {
  await queue;
  const row = (await workTrips()).find((x) => x.id === id);
  if (!row || row.ended_at == null) return null;
  const whole = { ...row, ended_at: row.ended_at }, fixes = await fixesOf(row);
  const hidden = joinSpans((await reportPrefs()).trips?.[id]?.hidden ?? [], whole.started_at, whole.ended_at);
  if (!fixes.length) return { row, parts: [], hidden };
  // cut again wherever a private part begins or ends, so what is shown is always what will happen
  const cuts = [...new Set([...(await stepped(partsSteps(whole, fixes))).map(([a]) => a), whole.ended_at, ...hidden.flat()])].sort((a, b) => a - b);
  const parts: TripPart[] = [];
  for (const [i, b] of cuts.slice(1).entries()) {
    const m = await stepped(measureSteps({ ...whole, started_at: cuts[i], ended_at: b }, fixes));
    parts.push({ span: [cuts[i], b], meters: m.meters, movingMs: m.movingMs, stoppedMs: m.stoppedMs, pausedMs: m.pausedMs, hidden: hidden.some(([x, y]) => x <= cuts[i] && y >= b) });
  }
  return { row, parts, hidden };
}

export const DIR = `${FileSystem.cacheDirectory}work-report/`;
/** Copies made for sharing don't stay on the phone: cleared whenever the report is opened or made again, and when the app opens (bootstrap.ts). */
export const clearCopies = () => FileSystem.deleteAsync(DIR, { idempotent: true }).catch(() => {});

/** `page` is for words the PDF's letters can't show: it opens in any browser, in any language. */
/** `week`: the one page for payroll, as a PDF, or as a page when its letters need it. */
export type Format = 'pdf' | 'page' | 'csv' | 'week';
const KIND_OF = { pdf: ['pdf', 'application/pdf', 'com.adobe.pdf'], page: ['html', 'text/html', 'public.html'], csv: ['csv', 'text/csv', 'public.comma-separated-values-text'] } as const;
export const canPdf = pdfFits;
/**
 * Make the file and open the phone's share sheet. `seen` is the report the person checked: if a trip has
 * changed since (deleted, marked personal), nothing is shared and the new one has to be checked first.
 */
export async function shareReport(seen: Report, kind: ReportKind, key: string, format: Format, now = Date.now()): Promise<'shared' | 'changed' | 'unavailable'> {
  if (!(await unchanged(seen, kind, key))) return 'changed';
  if (!(await Sharing.isAvailableAsync())) return 'unavailable';
  const [, mimeType, UTI] = KIND_OF[format === 'week' ? (weekFits(weekOf(seen, now)) ? 'pdf' : 'page') : format];
  await Sharing.shareAsync(await makeFile(seen, format, now), { mimeType, UTI, dialogTitle: 'Your work report' });
  return 'shared';
}
export const isReady = (r: Report | undefined | null) => !!r && (r.trips.length > 0 || r.shifts.length > 0 || r.clientMs > 0);
async function unchanged(seen: Report, kind: ReportKind, key: string) {
  const r = await review(kind, key);
  return !!r && r.period.key === key && isReady(r.report) && JSON.stringify(r.report) === JSON.stringify(seen);
}
async function makeFile(r: Report, format: Format, now: number): Promise<string> {
  await clearCopies();
  await FileSystem.makeDirectoryAsync(DIR, { intermediates: true });
  if (format === 'week') {
    const w = weekOf(r, now), pdf = weekFits(w), path = `${DIR}${weekFile(r)}.${pdf ? 'pdf' : 'html'}`;
    await FileSystem.writeAsStringAsync(path, pdf ? weekPdf(w) : weekHtml(w));
    return path;
  }
  const path = `${DIR}${fileName(r)}.${KIND_OF[format][0]}`, s = sheetOf(r, now);
  await FileSystem.writeAsStringAsync(path, format === 'pdf' ? pdfOf(s) : format === 'page' ? htmlOf(s) : csvOf(r, now, r.kind === 'week' ? weekRows(r, weekOf(r, now)) : []));
  return path;
}

// ───────────────────────────── by email, from the person's own email app

/** The report somebody has just read and approved, on its way to the email page. Not kept anywhere. */
let approved: { seen: Report; kind: ReportKind; key: string; week: boolean } | null = null;
/** What they typed is being deleted, or somebody else has signed in: the last copy made for sharing goes, and the report on its way to the email page. */
export const forgetCopies = () => { approved = null; return clearCopies(); };
onAccountChange(forgetCopies);
export const approve = (seen: Report, kind: ReportKind, key: string, week = false) => { approved = { seen, kind, key, week }; };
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
  await m.composeAsync({ recipients: [to], subject, body: `Hello,\n\nMy report is attached: ${subject}.\n\n${NOT_A}\n\n${seen.name}`.trim(), attachments: [await makeFile(seen, format, now)] });
  return 'opened';
}

/** Addresses the person asked to keep. On this phone only: not in our backup, not in the export, never sent to us. */
const ADDRESSES = 'work:addresses';
export const addresses = () => kvGet<string[]>(ADDRESSES, []);
export const keepAddress = (to: string) => changeHeld<string[]>(holder(), ADDRESSES, (l) => [to, ...(l ?? []).filter((x) => x.toLowerCase() !== to.toLowerCase())].slice(0, 5));
export const forgetAddress = (to: string) => changeHeld<string[]>(holder(), ADDRESSES, (l) => (l ?? []).filter((x) => x !== to));
