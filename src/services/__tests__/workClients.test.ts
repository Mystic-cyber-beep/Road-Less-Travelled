import { clientProblem, guessSort, onceMs, sharedTimes } from '../../core/workClients';
import { csvOf, driveRows, htmlOf, sheetOf } from '../../core/workReport';
import { pdfOf } from '../../core/workPdf';
import { overlappingClients } from './workDays';

/** Several clients in one day, some at the same time, and what each drive was for. Made-up people only. */
jest.mock('../../core/units', () => { const u = jest.requireActual('../../core/units'); u.setUnits('km'); return { ...u, deviceLocale: () => 'en-AU' }; });
const at = (s: string) => Date.parse(`2027-02-${s}:00+10:30`), H = 3600_000, NOW = at('10T09:00');
let w: typeof import('../workReport');
beforeEach(async () => {
  jest.resetModules(); require('expo-sqlite').__resetAll();
  w = require('../workReport');
  const { getDb } = require('../../data/db'), { store } = require('../../state/store'), db = await getDb();
  await w.changePrefs((p) => ({ ...p, tz: 'Australia/Adelaide', places: 'towns', initials: true }));
  for (const x of overlappingClients()) {
    await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, activity, distance_m, purpose, updated_at) VALUES (?, ?, ?, ?, 'complete', 'driver', 'drive', 99, 'work', 0)", x.id, store.get().me.id, x.start, x.end);
    for (const p of x.fixes) await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES (?, ?, ?, ?, ?, ?, ?)', x.id, p.seg, p.t, p.lat, p.lon, p.acc, p.speed);
  }
});
const client = (who: string, a: string, b: string, limit?: Parameters<typeof w.saveClient>[1]) => w.saveClient({ who, start: at(a), end: at(b) }, limit, NOW);
const day = async () => (await w.review('day', 'day:2027-02-03'))!;
const all = (r: Awaited<ReturnType<typeof day>>) => [htmlOf(sheetOf(r.report, NOW)), csvOf(r.report, NOW), pdfOf(sheetOf(r.report, NOW))];

test('the sums: a minute with two clients counts once', () => {
  const T = (who: string, start: number, end: number) => ({ who, start, end });
  expect(onceMs([T('A', 0, 3), T('B', 2, 5), T('A', 8, 9)])).toBe(6);
  expect(sharedTimes([T('A', 0, 4), T('B', 1, 6), T('C', 3, 5)])).toEqual([{ start: 1, end: 3, who: ['A', 'B'] }, { start: 3, end: 4, who: ['A', 'B', 'C'] }, { start: 4, end: 5, who: ['B', 'C'] }]);
  expect(sharedTimes([T('A', 0, 4), T('A', 4, 6)])).toEqual([]);
  const c = { id: 'x', who: 'A', start: 0, end: H, entered: 0 };
  expect([clientProblem({ who: 'B', start: 0, end: H }, [c]), clientProblem({ who: 'A', start: 0, end: H }, [c]), clientProblem({ who: ' ', start: 0, end: H }, []), clientProblem({ who: 'A', start: H, end: 0 }, [])]).toEqual([null, 'overlap', 'who', 'order']);
  expect(guessSort({ start: 0, end: 10 }, [], true)).toEqual({ sort: 'home' });
});

test('collect A, collect B, back for A, two hours later back for B', async () => {
  await client('AB', '03T09:15', '03T13:20'); await client('CD', '03T10:00', '03T15:30');
  await w.saveShift({ start: at('03T09:00'), end: at('03T16:00'), breakMs: 0 });
  const r = (await day()).report, s = sheetOf(r, NOW);
  expect(r.shifts[0].hoursMs).toBe(7 * H); // the shift is its own start to finish, whoever was on
  expect(r.clients.map((c) => [c.who, c.ms / 60_000])).toEqual([['AB', 245], ['CD', 330]]);
  expect(r.clientMs / 60_000).toBe(375); // not 575
  expect(r.shared).toEqual([{ start: at('03T10:00'), end: at('03T13:20'), who: ['AB', 'CD'] }]);
  expect(s.days[0].shared[0]).toBe('AB and CD at the same time, 10:00 am to 1:20 pm (3 h 20 min). It counts once in the total.');
  for (const text of all(await day())) { expect(text).toContain('AB'); expect(text).toContain('more than one client at once'); }
  await w.changePrefs((p) => ({ ...p, noClients: true }));
  for (const text of all(await day())) expect(text).not.toMatch(/\bAB\b|\bCD\b|with any client/i);
});

test('driving on its own: with a client, between, and home, adding up to all of it', async () => {
  await client('AB', '03T09:15', '03T13:20'); await client('CD', '03T10:00', '03T15:30');
  const drives = await w.drivesIn(await day());
  expect(drives.every((d) => !d.mark)).toBe(true);
  expect((await day()).report.drives).toBeNull(); // nothing is sorted until they say
  expect(drives.map((d) => d.guess.sort)).toEqual(['home', 'with', 'with', 'with', 'home']);
  await w.sortDrives(drives.map((d, i) => ({ ...d, mark: i === 2 ? { sort: 'between' as const, who: ['AB', 'CD'] } : d.guess })));
  const r = (await day()).report, k = r.drives!, sum = (f: 'meters' | 'ms') => k.with[f] + k.between[f] + k.home[f] + k.none[f];
  expect([k.with.drives, k.between.drives, k.home.drives, k.none.drives]).toEqual([2, 1, 2, 0]);
  expect(sum('meters')).toBeCloseTo(r.totals.meters.driver, 3); expect(sum('ms')).toBeCloseTo(r.totals.movingMs.driver, 3);
  expect(driveRows(r).map(([a]) => a)).toEqual(['With a client', 'Between clients', 'To or from home', 'All driving']);
  for (const text of all(await day())) expect(text).not.toMatch(/\bowed\b|\bpay\b|\$\d/);
  // for both: under each, and once in the total
  expect(r.clients.find((c) => c.who === 'AB')!.drive.drives).toBeGreaterThan(1);
  expect((await w.drivesIn(await day())).map((d) => d.mark?.sort)).toEqual(['home', 'with', 'between', 'with', 'home']);
});

test('one long recording is sorted drive by drive', async () => {
  const r = (await w.review('day', 'day:2027-02-05'))!, d = await w.drivesIn(r);
  expect(d).toHaveLength(2);
  await w.sortDrives([{ ...d[0], mark: { sort: 'with', who: ['AB'] } }]);
  const q = (await w.review('day', 'day:2027-02-05'))!.report, k = q.drives!;
  expect([k.with.drives, k.none.drives]).toEqual([1, 1]);
  expect(k.with.meters + k.none.meters).toBeCloseTo(q.totals.meters.driver, 3);
  expect(sheetOf(q, NOW).days[0].trips[0].sorted).toEqual([expect.stringMatching(/^Drive from 9:00 am: with a client, for AB\. /), expect.stringMatching(/: not said\. /)]);
});

test('a pick-up after midnight belongs to the shift that began the day before, and a public holiday is only named', async () => {
  await client('AB', '01T19:00', '02T00:45');
  expect((await w.review('day', 'day:2027-02-01'))!.suggest).toEqual([expect.objectContaining({ start: at('01T19:00'), end: at('02T00:45') })]); // offered whole, on the day it began
  await w.saveShift({ start: at('01T19:00'), end: at('02T01:00'), breakMs: 0, holiday: true });
  expect((await w.review('day', 'day:2027-02-02'))).toMatchObject({ period: { key: expect.not.stringContaining('02-02') } });
  const r = (await w.review('day', 'day:2027-02-01'))!, s = sheetOf(r.report, NOW), x = s.days[0].shifts[0];
  expect([s.days.length, r.report.trips.map((y) => y.id)]).toEqual([1, ['pat-late']]);
  expect(x.when).toContain('It finished on Tue 2 Feb and counts on Mon 1 Feb, the day it started.');
  expect(x.entered).toContainEqual(['Public holiday', 'Yes']);
});

test('a limit is only a figure they typed, for their own screen', async () => {
  await client('AB', '03T09:00', '03T12:00', { hours: 6, per: 'week' }); await client('AB', '04T09:00', '04T11:00'); await client('AB', '10T09:00', '10T13:00');
  const p = await w.reportPrefs();
  expect(w.limitWords(p, 'AB', at('04T09:00'), 'Australia/Adelaide')).toBe('5 h of 6 h used that week');
  expect(w.limitWords(p, 'CD', at('04T09:00'), 'Australia/Adelaide')).toBeNull();
  await client('AB', '05T09:00', '05T11:00');
  expect(w.limitWords(await w.reportPrefs(), 'AB', at('04T09:00'), 'Australia/Adelaide')).toBe('7 h of 6 h used that week, over the limit you typed');
  for (const text of all(await day())) expect(text).not.toMatch(/limit|6 h used/);
});

test('clients, limits, sorted drives and holidays come back from a backup, and nothing on the phone is replaced', async () => {
  await client('AB', '03T09:15', '03T13:20', { hours: 6, per: 'week' }); await w.saveShift({ start: at('03T09:00'), end: at('03T16:00'), breakMs: 0, holiday: true });
  const [d] = await w.drivesIn(await day()); await w.sortDrives([{ ...d, mark: { sort: 'home' } }]);
  const saved = JSON.parse(JSON.stringify(await w.reportPrefs()));
  await w.changePrefs(() => ({})); await w.restoreWorkReport({ ...saved, clients: [...saved.clients, { id: 7, who: {} }] });
  const back = await w.reportPrefs();
  expect([back.clients, back.limits, back.shifts, back.trips]).toEqual([saved.clients, saved.limits, saved.shifts, saved.trips]);
  await w.restoreWorkReport(saved); expect((await w.reportPrefs()).clients).toHaveLength(1);
});
