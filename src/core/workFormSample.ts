import { WorkForm, payDays, payKey } from './workForm';
import { Answers, noteBox } from './workFormPage';
import { clockAt, dayAt } from './tripTime';
import { Report, ReportPrefs, TripInput, buildReport, periodsOf } from './workReport';

const M = 60_000;
/** Midnight at the start of that day on that clock, give or take a clock change. */
function at(day: string, clock: string, tz: string): number {
  const want = Date.parse(`${day}T${clock}:00Z`); let t = want;
  for (let i = 0; i < 2; i++) t += want - Date.parse(`${dayAt(t, tz)}T${clockAt(t, tz)}:00Z`);
  return t;
}
/**
 * A pay period of made-up work, for somebody setting a form up to see it filled in. Nobody in it is real, and it goes
 * through the same report as real work does.
 */
export function sampleReport(f: WorkForm, today: string, tz: string): { report: Report; names: string[]; answers: Answers } {
  const key = payKey(f.period)(today), [first] = payDays(key), days = f.period.weeks === 2 ? [0, 2, 3, 8, 10] : [0, 1, 3, 4], entered = at(first, '08:00', tz);
  const day = (n: number) => new Date(Date.parse(`${first}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10), T = (n: number, c: string) => at(day(n), c, tz);
  const shifts = days.map((n, i) => ({ id: `s${i}`, start: T(n, i % 2 ? '08:30' : '09:00'), end: T(n, i % 2 ? '14:30' : '16:00'), breakMs: i % 2 ? 0 : 30 * M, entered }));
  const paid = f.lines.some((l) => l.key === 'travel') ? { travel: { by: 'set' as const, min: 30, per: 'way' as const, hours: 'top' as const } } : {};
  const clients = days.flatMap((n, i) => [{ id: `a${i}`, who: 'AB', start: T(n, '09:30'), end: T(n, '12:30'), entered, there: 30, home: 30, ...paid }, ...(i % 2 ? [] : [{ id: `c${i}`, who: 'CD', start: T(n, '12:00'), end: T(n, '15:00'), entered, there: 30, ...paid }])]);
  const trips: TripInput[] = days.map((n, i) => {
    const start = T(n, '12:35'), end = start + (18 + i) * M, meters = 9400 + i * 2300;
    const m = { meters, movingMs: end - start, stoppedMs: 0, pausedMs: 0, missingMs: 0, stops: 0, gaps: [], pauses: [], quietMs: 0, first: null, last: null, restored: false };
    return { row: { id: `t${i}`, started_at: start, ended_at: end, status: 'complete', activity: 'drive', role: 'driver', distance_m: meters }, m: m, legs: [{ m: m, from: start, mark: { span: [start, end], sort: 'between', who: [i % 2 ? 'AB' : 'CD'] } }] };
  });
  const prefs: ReportPrefs = { tz, name: 'Sam Example', shifts, clients, places: 'towns', initials: true, shared: f.lines.some((l) => l.key === 'overlap') ? 'each' : 'once' };
  const p = periodsOf('week', trips.map((x) => x.row), () => tz, shifts, tz, undefined, clients, payKey(f.period))[0];
  return { report: buildReport('week', p, trips, prefs, tz, null, shifts), names: ['AB', 'CD'], answers: { [noteBox(p.key)]: 'Swapped a start with a workmate.' } };
}
