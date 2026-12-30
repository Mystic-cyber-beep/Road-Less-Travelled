import * as fs from 'node:fs';
import * as path from 'node:path';
import { haversine } from '../../core/geo';
import { ABOUT, Measured, csvOf, htmlOf, sheetOf, totalsOf } from '../../core/workReport';
import type { Review } from '../workReport';
import { PLACE, Trip, courier, mixedDay, supportWorker, trip, truckDriver } from './workDays';

/** The work travel report, from trips stored the way the app stores them. Made-up people, public places. */
const shared: { path: string; text: string }[] = [];
jest.mock('expo-sharing', () => ({ isAvailableAsync: async () => true, shareAsync: async (p: string) => { shared.push({ path: p, text: require('node:fs').readFileSync(p.replace('file://', ''), 'utf8') }); } }));
jest.mock('../../core/units', () => { const u = jest.requireActual('../../core/units'); u.setUnits('km'); return { ...u, deviceLocale: () => 'en-AU' }; });

const NOW = Date.parse('2027-01-09T09:00:00+10:30');
let m: { w: typeof import('../workReport'); db: typeof import('../../data/db'); j: typeof import('../journal'); s: typeof import('../../state/store') };
let net: jest.Mock;
beforeEach(async () => {
  jest.resetModules();
  require('expo-sqlite').__resetAll();
  shared.length = 0;
  net = jest.fn(async () => { throw new Error('no network in a report'); });
  (globalThis as any).fetch = net;
  m = { w: require('../workReport'), db: require('../../data/db'), j: require('../journal'), s: require('../../state/store') };
  await m.w.changePrefs((p) => ({ ...p, tz: 'Australia/Adelaide' }));
});
afterEach(() => expect(net).not.toHaveBeenCalled());

async function save(trips: Trip[]) {
  const db = await m.db.getDb(), me = m.s.store.get().me.id;
  for (const x of trips) {
    await db.runAsync('INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, activity, distance_m, purpose, title, note, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 99999, ?, ?, ?, 0)',
      x.id, me, x.start, x.status === 'recording' ? null : x.end, x.status ?? 'complete', x.role ?? 'driver', x.activity ?? 'drive', x.purpose, x.title ?? null, x.note ?? null);
    for (const p of x.fixes) await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES (?, ?, ?, ?, ?, ?, ?)', x.id, p.seg, p.t, p.lat, p.lon, p.acc, p.speed);
  }
}
const mins = (ms: number) => Math.round(ms / 60_000);
const km = (a: number[], b: number[]) => haversine([a[1], a[0]], [b[1], b[0]]) / 1000;
const adds = (x: { m: Measured; start: number; end: number }) => x.m.movingMs + x.m.stoppedMs + x.m.pausedMs + x.m.missingMs === x.end - x.start;
const all = (r: Review) => [JSON.stringify(sheetOf(r.report, NOW)), htmlOf(sheetOf(r.report, NOW)), csvOf(r.report, NOW)];

test('support worker: short visits, a walk kept apart, and a gap shown but never filled', async () => {
  await save(supportWorker());
  const r = (await m.w.review('day'))!.report;
  expect(r.trips.map((x) => [mins(x.end - x.start), x.travel, x.from, x.to])).toEqual([[14, 'driver', 'Stop 1', 'Stop 2'], [11, 'driver', 'Stop 2', 'Stop 3'], [8, 'walk', 'Stop 3', 'Stop 4'], [18, 'driver', 'Stop 3', 'Stop 1']]);
  expect(r.trips.every(adds)).toBe(true);
  expect(r.trips[0].m.meters / 1000).toBeCloseTo(km(PLACE.unley, PLACE.norwood), 1); // from the fixes, not the 99.9 km stored
  const last = r.trips[3];
  expect(last.m.gaps).toHaveLength(1);
  expect(mins(last.m.missingMs)).toBe(6);
  expect(last.m.meters / 1000).toBeCloseTo(km(PLACE.burnside, [-34.945, 138.63]) + km([-34.95, 138.612], PLACE.unley), 1);
  expect(r.totals.meters.driver).toBeCloseTo(r.trips.filter((x) => x.travel === 'driver').reduce((s, x) => s + x.m.meters, 0), 3);
  expect(r.totals.meters.walk).toBeCloseTo(r.trips[2].m.meters, 3);
  const page = htmlOf(sheetOf(r, NOW));
  expect(page).toContain('No location from 11:29 am to 11:35 am (6 min). The two ends are 1.7 km apart in a straight line. That isn’t counted.');
  expect(page).toContain('The phone had no location for 6 min on 1 trip. Gaps are shown, not filled in.');
});

test('courier: many stops in one recording, a paused lunch, and the rule for quick drop-offs said out loud', async () => {
  await save(courier());
  const r = (await m.w.review('shift'))!.report, x = r.trips[0];
  expect(x.m.stops).toBe(12); // 14 drop-offs, two of them only a minute
  expect(Math.abs(mins(x.m.stoppedMs) - 48)).toBeLessThanOrEqual(4); // the last few metres into a stop count with it
  expect(mins(x.m.pausedMs)).toBe(35);
  expect(Math.abs(mins(x.m.movingMs) - (14 * 6 + 2 + 12))).toBeLessThanOrEqual(4);
  expect(adds(x)).toBe(true);
  expect(JSON.stringify(sheetOf(r, NOW))).toMatch(/Recording paused from 9:12 am to 9:47 am \(35 min\)/);
  expect(ABOUT.join()).toContain('Stops shorter than 3 minutes count as moving');
});

test('truck driver: over midnight and into another time zone, true to the clock at each end', async () => {
  await save(truckDriver());
  for (const [kind, title] of [['day', 'Wednesday 6 January 2027'], ['shift', 'Shift from 9:40 pm, Wednesday 6 January 2027'], ['week', 'Week of Monday 4 January 2027']] as const) {
    const r = (await m.w.review(kind))!.report;
    expect(sheetOf(r, NOW).lines[0].replace(/(day),/, '$1')).toBe(title);
    expect(r.trips).toHaveLength(1); // whole, on the day it began
  }
  await m.w.changeTrip('alex-1', { endTz: 'Australia/Perth' });
  const r = (await m.w.review('day'))!.report, x = r.trips[0];
  expect(mins(x.end - x.start)).toBe(347); // real time passed, whatever the clocks say
  expect(adds(x)).toBe(true);
  expect(mins(x.m.missingMs)).toBe(85);
  expect(sheetOf(r, NOW).days[0].trips[0].head).toMatch(/^Trip 1: 9:40 pm Adelaide time \(UTC\+10:30\) to 12:57 am Perth time \(UTC\+8\) on Thu 7 Jan$/);
  expect(sheetOf(r, NOW).lines[1]).toBe('Times are Adelaide time (UTC+10:30), unless a trip says another.');
  await m.w.changeTrip('alex-1', { startTz: 'Australia/Perth' }); // all of it on another clock than the report's: it says so
  expect(sheetOf((await m.w.review('day'))!.report, NOW).days[0].trips[0].head).toMatch(/^Trip 1: 7:10 pm Perth time \(UTC\+8\) to/);
  expect(csvOf(r, NOW).split('\r\n')[1]).toMatch(/^1,2027-01-06,21:40,Adelaide time \(UTC\+10:30\),2027-01-07,00:57,Perth time \(UTC\+8\),Driving,Stop 1,Stop 2,/);
});

test('work and personal in one day: nothing about the personal trips is in the report, its totals or its files', async () => {
  await save(mixedDay());
  for (const places of ['stops', 'towns', 'names'] as const) {
    await m.w.changePrefs((p) => ({ ...p, places }));
    const r = (await m.w.review('day'))!;
    expect(r.all.trips.map((x) => x.id)).toEqual(['jo-work-1', 'jo-work-2']);
    for (const text of all(r)) {
      expect(text).not.toMatch(/SECRET|PRIVATE-JOURNAL|jo-/);
      expect(text.includes('PRIVATE-NAME')).toBe(places === 'names'); // a name they typed only when they ask for it
      expect(text).not.toMatch(/-3[45]\.\d{3}|138\.\d{3}/); // no positions
    }
    expect(mins(r.report.totals.spanMs)).toBe(25);
  }
  // marked personal: gone at once. Marked Work: in, and it says the purpose was changed
  await m.j.setPurpose('jo-work-1', 'everyday');
  expect((await m.w.review('day'))!.report.trips.map((x) => x.id)).toEqual(['jo-work-2']);
  await m.j.setPurpose('jo-untagged', 'work'); // choosing for the first time isn't a change
  await m.j.setPurpose('jo-home', 'work');
  const r = (await m.w.review('day'))!.report;
  expect(r.trips.map((x) => [x.id, x.edited != null])).toEqual([['jo-home', true], ['jo-untagged', false], ['jo-work-2', false]]);
  expect(all((await m.w.review('day'))!)[1]).toContain('1 trip had its purpose changed to Work afterwards.');
});

test('a trip left out is gone from the numbers and the files, and the files don’t say one was left out', async () => {
  await save(supportWorker());
  const before = (await m.w.review('day'))!.report.totals.spanMs;
  await m.w.changeTrip('robin-2', { out: true, note: 'private reason' });
  const r = (await m.w.review('day'))!;
  expect(r.report.trips.map((x) => [x.id, x.n])).toEqual([['robin-1', 1], ['robin-3', 2], ['robin-4', 3]]);
  expect(before - r.report.totals.spanMs).toBe(11 * 60_000);
  expect(r.all.trips).toHaveLength(4); // still on the screen, to put back
  for (const text of all(r)) expect(text).not.toMatch(/left out|leave out|private reason|robin/i);
  const raw = await (await m.db.getDb()).getFirstAsync<any>("SELECT purpose, distance_m FROM journeys WHERE id = 'robin-2'");
  expect(raw).toEqual({ purpose: 'work', distance_m: 99999 }); // the journey itself is untouched
  await m.w.changeTrip('robin-2', { out: false });
  expect((await m.w.review('day'))!.report.totals.spanMs).toBe(before);
});

test('unfinished, restored, silent and doubled recordings are said as they are', async () => {
  const T = '2027-01-11T08:00:00+10:30', at = (min: number) => new Date(Date.parse(T) + min * 60_000).toISOString();
  await save([
    trip('a', T, PLACE.unley, [{ to: PLACE.norwood, mins: 10 }]),
    trip('a-again', at(2), PLACE.unley, [{ to: PLACE.norwood, mins: 7 }]), // the same drive, recorded twice
    { ...trip('back', at(30), PLACE.norwood, [{ to: PLACE.unley, mins: 10 }]), fixes: [] },
    trip('quiet', at(60), PLACE.unley, [{ to: PLACE.norwood, mins: 10 }, { quiet: 40 }, { to: PLACE.unley, mins: 10 }]),
    trip('now', at(150), PLACE.unley, [{ to: PLACE.norwood, mins: 5 }], { status: 'recording' }),
  ]);
  const r = (await m.w.review('day'))!.report, text = htmlOf(sheetOf(r, NOW));
  expect(r.trips.map((x) => x.id)).toEqual(['a', 'a-again', 'back', 'quiet']);
  expect(text).toContain('One trip was still being recorded when this was made, so it isn’t included.');
  expect(text).toContain('2 trips overlap. Totals count that time once.');
  expect(text).toContain('No location arrived for 40 min while the phone seemed to stay in one place. That is counted as stopped.');
  expect(text).toContain('This trip came back from a backup.');
  expect(mins(r.totals.spanMs)).toBe(10 + 10 + 60);
  expect(mins(r.totals.unknownMs)).toBe(10);
  const t = r.totals, moving = t.movingMs.driver + t.movingMs.passenger + t.movingMs.walk;
  expect(moving + t.stoppedMs + t.pausedMs + t.missingMs + t.unknownMs).toBeCloseTo(t.spanMs, 0);
  expect(t.meters.driver).toBeLessThan(99999 + 3.6 * km(PLACE.unley, PLACE.norwood) * 1000);
  // only one still being recorded: nothing to share
  await (await m.db.getDb()).runAsync("DELETE FROM journeys WHERE id <> 'now'");
  expect((await m.w.review('day'))!.report).toMatchObject({ trips: [], unfinished: 1 });
});

test('poor fixes in a tunnel are a gap, not a straight line', async () => {
  const x = trip('tunnel', '2027-01-12T09:00:00+10:30', PLACE.unley, [{ to: PLACE.norwood, mins: 10 }, { to: PLACE.burnside, mins: 5 }, { to: PLACE.unley, mins: 10 }]);
  const a = x.start + 10 * 60_000, b = a + 5 * 60_000;
  x.fixes.forEach((p) => { if (p.t > a && p.t < b) p.acc = 400; });
  await save([x]);
  const y = (await m.w.review('day'))!.report.trips[0];
  expect(mins(y.m.missingMs)).toBe(5);
  expect(y.m.meters / 1000).toBeCloseTo(km(PLACE.unley, PLACE.norwood) + km(PLACE.burnside, PLACE.unley), 1);
  expect(adds(y)).toBe(true);
});

test('days and weeks: only those with work, Monday first; a five-hour break starts another shift', async () => {
  await save([...supportWorker(), ...courier(), ...mixedDay(), trip('sunday', '2027-01-10T19:00:00+10:30', PLACE.unley, [{ to: PLACE.norwood, mins: 9 }]), trip('monday', '2027-01-11T00:10:00+10:30', PLACE.norwood, [{ to: PLACE.unley, mins: 9 }])]);
  expect((await m.w.review('day'))!.periods.map((p) => p.key)).toEqual(['day:2027-01-04', 'day:2027-01-05', 'day:2027-01-08', 'day:2027-01-10', 'day:2027-01-11']);
  const week = (await m.w.review('week', 'week:2027-01-04'))!;
  expect(week.periods).toHaveLength(2);
  expect(week.report.days.map((d) => [d.day, d.trips.length])).toEqual([['2027-01-04', 4], ['2027-01-05', 1], ['2027-01-08', 2], ['2027-01-10', 1]]);
  expect(totalsOf(week.report.trips).spanMs).toBe(week.report.days.reduce((s, d) => s + d.totals.spanMs, 0));
  expect((await m.w.review('shift'))!.periods.map((p) => p.ids.length)).toEqual([4, 1, 2, 1, 1]);
  expect((await m.w.review('shift', null, { trip: 'robin-3' }))!.period.ids).toContain('robin-1');
});

test('towns come only from names already on the phone', async () => {
  await save(supportWorker().slice(0, 1));
  await m.db.kvSet('geo:areas', [['lat=-34.95&lon=138.61', { place: 'Unley', state: null, country: null, road: 'Private Road', label: '' }]]);
  await m.w.changePrefs((p) => ({ ...p, places: 'towns' }));
  const r = (await m.w.review('day'))!;
  expect([r.report.trips[0].from, r.report.trips[0].to]).toEqual(['Unley', 'Town not known']);
  expect(all(r).join()).not.toContain('Private Road');
  // both ends in one town isn't "there and back"
  await save(mixedDay().slice(4));
  await m.db.kvSet('geo:areas', [['lat=-34.88&lon=138.59', { place: 'Prospect' }], ['lat=-34.93&lon=138.60', { place: 'Prospect' }]]);
  expect(sheetOf((await m.w.review('day'))!.report, NOW).days[0].trips[0].where).toBe('Driving. Starts and finishes in Prospect');
  await m.db.kvSet('geo:areas', []);
  expect(sheetOf((await m.w.review('day'))!.report, NOW).days[0].trips[0].where).toBe('Driving. Towns not known');
});

test('sharing: exactly what was checked, one file at a time, and not if a trip has changed since', async () => {
  await save(supportWorker());
  const r = (await m.w.review('day'))!;
  expect(await m.w.shareReport(r.report, 'day', r.period.key, 'page', NOW)).toBe('shared');
  expect(shared[0].path).toMatch(/work-report\/work-travel-day-2027-01-04\.html$/);
  expect(shared[0].text).toBe(htmlOf(sheetOf(r.report, NOW)));
  expect(shared[0].text).not.toMatch(/https?:|<script|<img|src=/); // nothing is fetched when somebody opens it
  expect(await m.w.shareReport(r.report, 'day', r.period.key, 'csv', NOW)).toBe('shared');
  const dir = path.dirname(shared[1].path.replace('file://', ''));
  expect(fs.readdirSync(dir)).toEqual(['work-travel-day-2027-01-04.csv']); // the earlier copy is gone
  await m.j.setPurpose('robin-1', 'everyday');
  expect(await m.w.shareReport(r.report, 'day', r.period.key, 'csv', NOW)).toBe('changed');
  expect(shared).toHaveLength(2);
  await m.w.clearCopies();
  expect(fs.existsSync(dir)).toBe(false);
});

test('what people type can’t become code or a formula', async () => {
  await save(supportWorker().slice(0, 1));
  await m.w.changePrefs((p) => ({ ...p, name: '=HYPERLINK("http://x")', notes: { 'day:2027-01-04': '<script>alert(1)</script>\nline two, "quoted"' } }));
  await m.w.changeTrip('robin-1', { note: '+61 minutes' });
  const r = (await m.w.review('day'))!, page = htmlOf(sheetOf(r.report, NOW)), csv = csvOf(r.report, NOW);
  expect(page).toContain('&lt;script&gt;alert(1)&lt;/script&gt;<br>line two');
  expect(page).not.toContain('<script');
  expect(csv).toContain(`"'=HYPERLINK(""http://x"")"`);
  expect(csv).toContain(`,'+61 minutes\r\n`);
  expect(csv).toContain('"<script>alert(1)</script>\nline two, ""quoted"""');
  const [head, row] = csv.replace('\uFEFF', '').split('\r\n').map((l) => l.match(/("([^"]|"")*"|[^,]*)(,|$)/g)!.filter((c) => c).length);
  expect(row).toBe(head);
});

test('notes and choices are in the person’s own backup, come back, never replace newer ones, and go with a deleted trip', async () => {
  await save(supportWorker().slice(0, 2));
  await m.w.changeTrip('robin-1', { note: 'kept' });
  await m.w.changeTrip('robin-2', { note: 'goes', out: true });
  await m.w.changePrefs((p) => ({ ...p, notes: { 'day:2027-01-04': 'day note' } }));
  const file = JSON.parse(JSON.stringify((await require('../dataExport').exportData()).data));
  await m.w.changePrefs(() => ({ trips: { 'robin-1': { note: 'newer' } } }));
  await m.w.restoreWorkReport({ ...file.workReport, places: 'everything', tz: 'Nowhere/Land', trips: { ...file.workReport.trips, bad: 7 } });
  expect(await m.w.reportPrefs()).toEqual({ trips: { 'robin-1': { note: 'newer' }, 'robin-2': { note: 'goes', out: true }, bad: {} }, notes: { 'day:2027-01-04': 'day note' } });
  await m.w.forgetWorkTrip('robin-2');
  expect((await m.w.reportPrefs()).trips).not.toHaveProperty('robin-2');
  await m.w.restoreWorkReport('nonsense');
  await require('../dataExport').deleteAllJourneys();
  expect(JSON.stringify(await m.w.reportPrefs())).not.toMatch(/newer|day note/);
  expect(await m.w.review('day')).toBeNull();
});

test('the words: a travel record, and no more than that', () => {
  expect(ABOUT[0]).toBe('This is a record of travel recorded by this phone. It is not payroll, tax or award advice, and it is not proof of hours worked.');
  const src = ['index', 'trip', 'check'].map((f) => fs.readFileSync(path.join(__dirname, `../../app/work-report/${f}.tsx`), 'utf8')).join();
  expect(src).not.toMatch(/employer|boss|client|participant|timesheet/i);
  expect(src).toContain('Not payroll, tax or award advice, and not proof of hours worked.');
});
