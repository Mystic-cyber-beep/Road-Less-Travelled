import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { LonLat, decodePolyline } from '../core/geo';
import { GpsPoint } from '../core/matcher';
import { isPurpose } from '../core/purpose';
import { isZone, phoneZone } from '../core/tripTime';
import { Measured, Period, Places, Report, ReportKind, ReportPrefs, TripChoice, TripInput, WorkRow, buildReport, csvOf, htmlOf, measure, periodsOf, sheetOf } from '../core/workReport';
import { OWN, getDb, kvGet, kvSet } from '../data/db';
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
export async function forgetWorkTrip(id: string) {
  const p = await reportPrefs();
  if (p.trips?.[id] || p.notes?.[`shift:${id}`]) await changePrefs((x) => { const trips = { ...x.trips }, notes = { ...x.notes }; delete trips[id]; delete notes[`shift:${id}`]; return { ...x, trips, notes }; });
}
/** Every journey is being deleted: so are the notes and choices about them. How the report is set up stays. */
export const forgetWorkNotes = () => changePrefs(({ places, name, tz }) => ({ places, name, tz }));

/** From a backup file: added where this phone has nothing of its own, and only if it is what it should be. */
export async function restoreWorkReport(data: any) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return;
  const obj = (v: any): Record<string, any> => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const text = (v: any) => (typeof v === 'string' ? v : undefined), zone = (v: any) => (isZone(v) ? v : undefined);
  const trips: Record<string, TripChoice> = {}, notes: Record<string, string> = {};
  for (const [id, c] of Object.entries(obj(data.trips))) {
    const x = obj(c);
    trips[id] = JSON.parse(JSON.stringify({ out: x.out === true || undefined, note: text(x.note), startTz: zone(x.startTz), endTz: zone(x.endTz), edited: Number.isFinite(x.edited) ? x.edited : undefined }));
  }
  for (const [k, v] of Object.entries(obj(data.notes))) if (typeof v === 'string') notes[k] = v;
  const rest = JSON.parse(JSON.stringify({ places: (['stops', 'towns', 'names'] as Places[]).find((x) => x === data.places), name: text(data.name), tz: zone(data.tz) }));
  await changePrefs((p) => ({ ...rest, ...p, trips: { ...trips, ...p.trips }, notes: { ...notes, ...p.notes } }));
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
  kind: ReportKind; period: Period; periods: Period[]; at: number; tz: string; prefs: ReportPrefs; report: Report;
  /** what the same trips look like with none left out, for putting one back (this screen only, never exported) */
  all: Report;
}

/** The report for one shift, day or week: by its key, or the one around a moment or holding a trip, else the newest. Null when there are no work trips. */
export async function review(kind: ReportKind, key?: string | null, or: { near?: number; trip?: string } = {}): Promise<Review | null> {
  await queue;
  const [rows, prefs] = [await workTrips(), await reportPrefs()], tz = isZone(prefs.tz) ? prefs.tz : phoneZone();
  const periods = periodsOf(kind, rows, (id) => prefs.trips?.[id]?.startTz ?? tz);
  if (!periods.length) return null;
  let at = periods.findIndex((p) => p.key === key);
  if (at < 0) at = periods.findIndex((p) => (or.trip ? p.ids.includes(or.trip) : or.near != null && or.near >= p.from && or.near <= p.to));
  if (at < 0) at = periods.length - 1;
  const period = periods[at], inputs: TripInput[] = [];
  for (const row of rows.filter((r) => period.ids.includes(r.id))) {
    inputs.push({ row, m: await measureTrip(row) });
    await new Promise((r) => setTimeout(r, 0)); // a long week: let the screen draw
  }
  if (prefs.places && prefs.places !== 'stops') {
    const names = await knownPlaces(inputs.flatMap((x) => [x.m.first, x.m.last]));
    inputs.forEach((x, i) => { x.towns = [names[2 * i], names[2 * i + 1]]; });
  }
  if (prefs.places === 'names') {
    const db = await getDb();
    for (const x of inputs) x.title = (await db.getFirstAsync<{ title: string | null }>("SELECT title FROM journeys WHERE id = ? AND purpose = 'work'", x.row.id))?.title;
  }
  const none = { ...prefs, trips: Object.fromEntries(Object.entries(prefs.trips ?? {}).map(([id, c]) => [id, { ...c, out: false }])) };
  return { kind, period, periods, at, tz, prefs, report: buildReport(kind, period, inputs, prefs, tz), all: buildReport(kind, period, inputs, none, tz) };
}

const DIR = `${FileSystem.cacheDirectory}work-report/`;
/** Copies made for sharing don't stay on the phone: cleared whenever the report is opened or made again. */
export const clearCopies = () => FileSystem.deleteAsync(DIR, { idempotent: true }).catch(() => {});

export type Format = 'page' | 'csv';
/**
 * Make the file and open the phone's share sheet. `seen` is the report the person checked: if a trip has
 * changed since (deleted, marked personal), nothing is shared and the new one has to be checked first.
 */
export async function shareReport(seen: Report, kind: ReportKind, key: string, format: Format, now = Date.now()): Promise<'shared' | 'changed' | 'unavailable'> {
  const r = await review(kind, key);
  if (!r || r.period.key !== key || !r.report.trips.length || JSON.stringify(r.report) !== JSON.stringify(seen)) return 'changed';
  if (!(await Sharing.isAvailableAsync())) return 'unavailable';
  await clearCopies();
  await FileSystem.makeDirectoryAsync(DIR, { intermediates: true });
  const page = format === 'page', path = `${DIR}work-travel-${kind}-${r.report.day}.${page ? 'html' : 'csv'}`;
  await FileSystem.writeAsStringAsync(path, page ? htmlOf(sheetOf(r.report, now)) : csvOf(r.report, now));
  await Sharing.shareAsync(path, page ? { mimeType: 'text/html', UTI: 'public.html', dialogTitle: 'Your work report' } : { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text', dialogTitle: 'Your work report' });
  return 'shared';
}
