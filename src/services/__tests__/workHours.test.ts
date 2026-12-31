import { csvOf, htmlOf, sheetOf } from '../../core/workReport';
import { pdfOf } from '../../core/workPdf';
import { isAddress, subjectOf } from '../../core/workEmail';
import { SHIFT_RULES, stepTime, suggestShifts } from '../../core/workShift';
import type { Review } from '../workReport';
import { Trip, clocksBack, overnightShift, partPrivate, pickUpDropOff, twoJobs } from './workDays';

/** Hours somebody enters, beside what the phone recorded. Made-up people, public places. */
const shared: string[] = [], mailed: any[] = [];
let mockMail = true;
jest.mock('expo-sharing', () => ({ isAvailableAsync: async () => true, shareAsync: async (p: string) => { shared.push(p); } }));
jest.mock('expo-mail-composer', () => ({ isAvailableAsync: async () => mockMail, composeAsync: async (o: any) => { mailed.push(o); return { status: 'undetermined' }; } }));
jest.mock('../../core/units', () => { const u = jest.requireActual('../../core/units'); u.setUnits('km'); return { ...u, deviceLocale: () => 'en-AU' }; });

const NOW = Date.parse('2027-01-20T09:00:00+10:30'), at = (s: string) => Date.parse(`${s}+10:30`), H = 3600_000, M = 60_000;
let m: { w: typeof import('../workReport'); db: typeof import('../../data/db'); s: typeof import('../../state/store') }, net: jest.Mock;
beforeEach(async () => {
  jest.resetModules(); require('expo-sqlite').__resetAll(); shared.length = 0; mailed.length = 0; mockMail = true;
  (globalThis as any).fetch = net = jest.fn(async () => { throw new Error('no network in a report'); });
  m = { w: require('../workReport'), db: require('../../data/db'), s: require('../../state/store') };
  await m.w.changePrefs((p) => ({ ...p, tz: 'Australia/Adelaide', places: 'towns', initials: true }));
});
afterEach(() => expect(net).not.toHaveBeenCalled());
async function save(trips: Trip[]) {
  const db = await m.db.getDb(), me = m.s.store.get().me.id;
  for (const x of trips) {
    await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, activity, distance_m, purpose, title, updated_at) VALUES (?, ?, ?, ?, 'complete', 'driver', 'drive', 99999, 'work', ?, 0)", x.id, me, x.start, x.end, x.title ?? null);
    for (const p of x.fixes) await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES (?, ?, ?, ?, ?, ?, ?)', x.id, p.seg, p.t, p.lat, p.lon, p.acc, p.speed);
  }
}
const day = async (key?: string) => (await m.w.review('day', key))!;
const all = (r: Review) => [JSON.stringify(sheetOf(r.report, NOW)), htmlOf(sheetOf(r.report, NOW)), csvOf(r.report, NOW), pdfOf(sheetOf(r.report, NOW))];
/** What was recorded in a shift, and the rest of it, always make up the whole of it. */
const adds = (r: Review) => r.report.shifts.every((x) => { const t = x.totals; return Math.abs(t.movingMs.driver + t.movingMs.passenger + t.movingMs.walk + t.stoppedMs + t.pausedMs + t.missingMs + t.unknownMs + x.noTripMs - (x.end - x.start)) < 1000; });

test('a day with hours between the trips: offered from first trip to last, and only in the report once checked', async () => {
  await save(pickUpDropOff());
  const r = await day(), [x] = pickUpDropOff(), last = pickUpDropOff()[1];
  expect(r.suggest).toEqual([{ start: x.start, end: last.end, job: null, gap: [x.end, last.start] }]); // 8:37 to 3:30, one shift
  // "It was two shifts": the first half is entered, and the other half is still offered
  const half = await m.w.saveShift({ start: x.start, end: x.end, breakMs: 0 });
  expect((await day()).suggest).toEqual([{ start: last.start, end: last.end, job: null, gap: null }]);
  await m.w.removeShift(half);
  expect(r.report.shifts).toEqual([]);
  for (const text of all(r)) expect(text).not.toMatch(/Unpaid|Entered by/);
  await m.w.saveShift({ start: at('2027-01-14T08:00:00'), end: at('2027-01-14T16:00:00'), breakMs: 30 * M }, NOW);
  const q = await day(), s = q.report.shifts[0], sheet = sheetOf(q.report, NOW), words = sheet.days[0].shifts[0];
  expect([q.suggest, q.report.days.length, s.trips]).toEqual([[], 1, 2]);
  expect([s.hoursMs, s.totals.spanMs, s.noTripMs]).toEqual([7.5 * H, 64 * M, 8 * H - 64 * M]);
  expect(adds(q)).toBe(true);
  expect(sheet.big[3]).toEqual({ value: '7 h 30 min', label: 'of work, entered' });
  expect(words.entered).toEqual([['Start', '8:00 am'], ['Finish', '4:00 pm'], ['Start to finish', '8 h'], ['Unpaid breaks', '30 min'], ['Hours after breaks', '7 h 30 min']]);
  expect(words.phone.map(([a]) => a)).toEqual(['First trip started', 'Last trip finished', 'Driving', 'Stopped on a trip', 'No trip in this report']);
  expect(words.phone.slice(0, 2)).toEqual([['First trip started', '8:37 am'], ['Last trip finished', '3:30 pm']]); // still what the phone saw, not what was typed
  expect(sheet.about[0]).toMatch(/entered by the worker\. The phone didn’t measure them/);
  for (const text of all(q)) { expect(text).toContain('Entered by the worker'.slice(0, 7)); expect(text).toContain('not a timesheet, payroll record, NDIS claim or proof of working hours'); }
  expect(csvOf(q.report, NOW)).toMatch(/\r\n1,2027-01-14,08:00,2027-01-14,16:00,Adelaide time \(UTC\+10:30\),480,30,No,450,7\.50,2027-01-20,2027-01-14 08:37,2027-01-14 15:30,/);
});

test('hours with no trip at all are a day of their own', async () => {
  await m.w.saveShift({ start: at('2027-01-18T09:00:00'), end: at('2027-01-18T12:00:00'), breakMs: 0 }, NOW);
  const r = await day(), s = sheetOf(r.report, NOW);
  expect([r.period.key, r.report.trips.length, m.w.isReady(r.report)]).toEqual(['day:2027-01-18', 0, true]);
  expect(s.days[0].shifts[0].phone).toEqual([['No trip in this report', '3 h']]);
  expect(s.totals).toEqual([]);
  expect(s.big).toEqual([{ value: '3 h', label: 'of work, entered' }]);
  for (const text of all(r)) expect(text).toMatch(/3 h|,3\.00,/);
  expect((await m.w.review('month'))!.report.shifts).toHaveLength(1);
  await m.w.removeShift(r.report.shifts[0].id);
  expect(await m.w.review('day')).toBeNull();
});

test('overnight: the whole shift, and the trip after midnight, stay on the day it began', async () => {
  await save(overnightShift());
  expect((await m.w.review('day'))!.periods).toHaveLength(2);
  await m.w.saveShift({ start: at('2027-01-15T22:00:00'), end: at('2027-01-16T06:00:00'), breakMs: 0 }, NOW);
  const r = await day();
  expect([r.periods.length, r.period.key, r.report.days.length, r.report.trips.length]).toEqual([1, 'day:2027-01-15', 1, 2]);
  expect(r.report.shifts[0].hoursMs).toBe(8 * H);
  expect(adds(r)).toBe(true);
  expect(sheetOf(r.report, NOW).days[0].shifts[0].entered[1]).toEqual(['Finish', '6:00 am, Sat 16 Jan']);
});

test('the night the clocks go back, a shift is as long as it really was', async () => {
  await save(clocksBack());
  await m.w.saveShift({ start: Date.parse('2027-04-03T22:30:00+10:30'), end: Date.parse('2027-04-04T04:00:00+09:30'), breakMs: 30 * M }, NOW);
  const r = await day(), w = sheetOf(r.report, NOW).days[0].shifts[0];
  expect(r.report.shifts[0].hoursMs).toBe(6 * H); // 10:30 pm to 4 am looks like five and a half; six and a half passed
  expect(adds(r)).toBe(true);
  expect(w.entered[0][1]).toBe('10:30 pm UTC+10:30');
  expect(w.when).toContain('The clocks changed during this shift.');
});

test('a split day: two shifts, a recording left on between them, and every total still adds up', async () => {
  const [x] = partPrivate(); // one recording, 9:00 to 11:31
  await save([x]);
  const a = await m.w.saveShift({ start: at('2027-01-13T08:45:00'), end: at('2027-01-13T09:42:00'), breakMs: 0 }, NOW);
  await m.w.saveShift({ start: at('2027-01-13T10:37:00'), end: at('2027-01-13T12:00:00'), breakMs: 10 * M }, NOW);
  const r = await day(), s = sheetOf(r.report, NOW), whole = r.report.totals;
  expect(r.report.shifts.map((y) => y.hoursMs / M)).toEqual([57, 73]);
  expect(s.hours).toEqual([['Shifts', '2'], ['Start to finish, all together', '2 h 20 min'], ['Unpaid breaks', '10 min'], ['Hours after breaks', '2 h 10 min']]);
  expect(adds(r)).toBe(true);
  expect(Math.round(r.report.outsideMs / M)).toBe(55); // the part between them is said, not hidden
  expect(s.warnings).toContain('55 min of recorded travel is outside the hours entered.');
  const inside = r.report.shifts.reduce((t, y) => t + y.totals.meters.driver, 0);
  expect(inside).toBeLessThan(whole.meters.driver);
  // each shift by itself says the same as it did in the day
  const one = (await m.w.review('shift', `shift:${a}`))!;
  expect(one.report.shifts[0]).toEqual({ ...r.report.shifts[0], n: 1 });
  // taken out as private instead: nothing is outside, and the report doesn't mention it
  await m.w.changeTrip('ash-1', { hidden: [[at('2027-01-13T09:42:00'), at('2027-01-13T10:37:00')]] });
  const p = await day();
  expect(p.report.outsideMs).toBe(0);
  expect(p.report.shifts.map((y) => y.totals.meters.driver)).toEqual(r.report.shifts.map((y) => y.totals.meters.driver));
  for (const text of all(p)) expect(text).not.toMatch(/private/i);
});

test('private time inside a shift is told to the worker only, and never as private in the report', async () => {
  const [x] = partPrivate();
  await save([x]);
  await m.w.changeTrip('ash-1', { hidden: [[x.start + 42 * M, x.start + 97 * M]] });
  await m.w.saveShift({ start: x.start, end: x.end, breakMs: 0 }, NOW);
  expect((await m.w.around(x.start, x.end, null)).privateMs).toBe(55 * M);
  const r = await day();
  expect(Math.round(r.report.shifts[0].noTripMs / M)).toBe(55);
  expect(adds(r)).toBe(true);
  for (const text of all(r)) expect(text).not.toMatch(/private|taken out/i);
});

test('two jobs: offered apart, reported apart, and neither gives the other’s hours away', async () => {
  await save(twoJobs());
  for (const id of ['lee-am-1', 'lee-am-2']) await m.w.changeTrip(id, { job: 'Morning job' });
  for (const id of ['lee-pm-1', 'lee-pm-2']) await m.w.changeTrip(id, { job: 'Evening job' });
  const r = await day();
  expect(r.suggest.map((x) => x.job)).toEqual(['Morning job', 'Evening job']);
  for (const x of r.suggest) await m.w.saveShift({ start: x.start, end: x.end, breakMs: 0, job: x.job! }, NOW);
  expect((await day()).report.shifts).toHaveLength(2);
  await m.w.changePrefs((p) => ({ ...p, job: 'Morning job' }));
  const am = await day();
  expect(am.report.shifts.map((x) => x.job)).toEqual(['Morning job']);
  for (const text of all(am)) expect(text).not.toContain('Evening');
});

test('hours that overlap or make no sense are never kept, a change says when, and a shift’s note goes with it', async () => {
  await save(pickUpDropOff());
  await m.w.changePrefs((p) => ({ ...p, notes: { 'shift:max-1': 'about today' } }));
  const x = { start: at('2027-01-14T08:00:00'), end: at('2027-01-14T16:00:00'), breakMs: 0 }, id = await m.w.saveShift(x, NOW);
  await expect(m.w.saveShift({ ...x, start: x.end - M, end: x.end + H })).rejects.toThrow();
  await expect(m.w.saveShift({ start: x.end + H, end: x.end, breakMs: 0 })).rejects.toThrow();
  await expect(m.w.saveShift({ start: x.end, end: x.end + H, breakMs: H })).rejects.toThrow();
  await m.w.saveShift({ start: x.end, end: x.end + H, breakMs: 0 }); // straight after is fine
  expect((await m.w.review('shift', `shift:${id}`))!.report.note).toBe('about today');
  await m.w.saveShift({ ...x, id, breakMs: 15 * M }, NOW + 24 * H);
  expect(sheetOf((await day()).report, NOW).days[0].shifts[0].when).toBe('Entered Wed 20 Jan 2027, changed Thu 21 Jan 2027.');
});

test('hours are in the person’s own backup, come back once, and stay when every journey is deleted', async () => {
  await m.w.saveShift({ start: at('2027-01-18T09:00:00'), end: at('2027-01-18T12:00:00'), breakMs: 0 }, NOW);
  await m.w.keepAddress('robin@example.com');
  const file = JSON.parse(JSON.stringify((await require('../dataExport').exportData()).data));
  expect(JSON.stringify(file)).not.toContain('robin@example.com'); // kept on this phone only
  await m.w.restoreWorkReport({ ...file.workReport, shifts: [...file.workReport.shifts, { id: 'bad', start: 5, end: 1 }, 7] });
  expect((await m.w.reportPrefs()).shifts).toHaveLength(1);
  await m.w.changePrefs(() => ({}));
  await m.w.restoreWorkReport(file.workReport);
  expect((await m.w.reportPrefs()).shifts).toEqual(file.workReport.shifts);
  await require('../dataExport').deleteAllJourneys();
  expect((await m.w.reportPrefs()).shifts).toEqual(file.workReport.shifts); await m.w.forgetWorkHours(); expect((await m.w.reportPrefs()).shifts).toBeUndefined();
});

test('email: opens their own app with the approved report attached, or the share sheet when there is none', async () => {
  await save(pickUpDropOff());
  await m.w.changePrefs((p) => ({ ...p, name: 'Max Example' }));
  await m.w.saveShift({ start: at('2027-01-14T08:00:00'), end: at('2027-01-14T16:00:00'), breakMs: 0 }, NOW);
  expect(await m.w.emailReport('robin@example.com', 'pdf', NOW)).toBe('changed'); // nothing approved yet
  const r = await day();
  m.w.approve(r.report, 'day', r.period.key);
  expect(await m.w.emailReport('robin@example.com', 'pdf', NOW)).toBe('opened');
  expect(mailed[0]).toMatchObject({ recipients: ['robin@example.com'], subject: 'Work hours and travel, Thu 14 Jan 2027, Max Example' });
  expect(mailed[0].attachments[0]).toMatch(/\/work-hours-2027-01-14-max-example\.pdf$/);
  mockMail = false;
  expect(await m.w.emailReport('robin@example.com', 'pdf', NOW)).toBe('shared');
  expect(shared).toHaveLength(1);
  await m.w.changeTrip('max-1', { note: 'something new' });
  expect(await m.w.emailReport('robin@example.com', 'pdf', NOW)).toBe('changed');
  expect(await m.w.addresses()).toEqual([]); // kept only when they ask
  for (const x of ['a@b.com', 'c@d.com', 'A@b.com']) await m.w.keepAddress(x);
  expect(await m.w.addresses()).toEqual(['A@b.com', 'c@d.com']);
  await m.w.forgetAddress('c@d.com');
  expect(await m.w.addresses()).toEqual(['A@b.com']);
  expect(subjectOf((await m.w.review('month'))!.report)).toBe('Work hours and travel, January 2027, Max Example');
  expect(['a@b.co', 'a b@c.com', 'a@b', 'a@b.com,c@d.com', ''].map(isAddress)).toEqual([true, false, false, false, false]);
});

test('the rules somebody may want changed: the gap between shifts, and quarter-hour steps that never round by themselves', () => {
  const t = (h: number) => h * H;
  expect(suggestShifts([{ start: t(1), end: t(2), job: null }, { start: t(9.9), end: t(11), job: null }, { start: t(19.1), end: t(20), job: null }], [])).toHaveLength(2);
  expect(SHIFT_RULES.apartMs).toBe(8 * H);
  const at837 = at('2027-01-14T08:37:20');
  expect([stepTime(at837, 1, 37), stepTime(at837, -1, 37), stepTime(at('2027-01-14T08:45:00'), 1, 45), stepTime(at('2027-01-14T08:45:00'), -1, 45)]).toEqual(['08:45', '08:30', '09:00', '08:30'].map((c) => at(`2027-01-14T${c}:00`)));
});
