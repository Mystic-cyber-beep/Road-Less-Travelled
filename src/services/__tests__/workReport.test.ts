import * as fs from 'node:fs';
import * as path from 'node:path';
import { haversine } from '../../core/geo';
import { ABOUT, Measured, csvOf, htmlOf, partsNow, privateNow, sheetOf, totalsOf, turnSpan } from '../../core/workReport';
import type { Review } from '../workReport';
import { nameHints } from '../../core/nameHints';
import { pdfCanShow } from '../../core/pdf';
import { pdfFits, pdfOf } from '../../core/workPdf';
import { PLACE, Trip, clocksBack, clocksForward, courier, mixedDay, partPrivate, supportWorker, trip, truckDriver, twoJobs } from './workDays';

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
const all = (r: Review) => [JSON.stringify(sheetOf(r.report, NOW)), htmlOf(sheetOf(r.report, NOW)), csvOf(r.report, NOW), pdfWords(pdfOf(sheetOf(r.report, NOW)))];
/** The words in a PDF, with its escapes undone and lines joined. */
const pdfWords = (f: string) => [...f.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)].map((m) => m[1].replace(/\\(\d{3})/g, (_, o) => new TextDecoder('windows-1252').decode(Uint8Array.of(parseInt(o, 8)))).replace(/\\(.)/g, '$1')).join(' ');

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
  for (const [kind, title] of [['day', 'Wednesday 6 January 2027'], ['shift', 'From 9:40 pm, Wednesday 6 January 2027'], ['week', 'Week of Monday 4 January 2027']] as const) {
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

test('days and weeks: only those with work, Monday first; an eight-hour break starts another shift', async () => {
  await save([...supportWorker(), ...courier(), ...mixedDay(), trip('sunday', '2027-01-10T19:00:00+10:30', PLACE.unley, [{ to: PLACE.norwood, mins: 9 }]), trip('monday', '2027-01-11T00:10:00+10:30', PLACE.norwood, [{ to: PLACE.unley, mins: 9 }])]);
  expect((await m.w.review('day'))!.periods.map((p) => p.key)).toEqual(['day:2027-01-04', 'day:2027-01-05', 'day:2027-01-08', 'day:2027-01-10', 'day:2027-01-11']);
  const week = (await m.w.review('week', 'week:2027-01-04'))!;
  expect(week.periods).toHaveLength(2);
  expect(week.report.days.map((d) => [d.day, d.trips.length])).toEqual([['2027-01-04', 4], ['2027-01-05', 1], ['2027-01-08', 2], ['2027-01-10', 1]]);
  expect(totalsOf(week.report.trips).spanMs).toBe(week.report.days.reduce((s, d) => s + d.totals.spanMs, 0));
  expect((await m.w.review('shift'))!.periods.map((p) => p.ids.length)).toEqual([4, 1, 2, 2]);
  expect((await m.w.review('shift', null, { trip: 'robin-3' }))!.period.ids).toContain('robin-1');
});

test('towns come only from names already on the phone', async () => {
  await save(supportWorker());
  const known = (p: number[], place: string) => [`lat=${p[0].toFixed(2)}&lon=${p[1].toFixed(2)}`, { place, state: null, country: null, road: 'Private Road', label: '' }];
  await m.db.kvSet('geo:areas', [known(PLACE.unley, 'Unley'), known(PLACE.norwood, 'Norwood')]);
  await m.w.changePrefs((p) => ({ ...p, places: 'towns' }));
  const r = (await m.w.review('day'))!, ends = (x: Review) => x.report.trips.map((y) => [y.from, y.to]);
  // the day starts and ends in Unley: that may be home, so it is never named, coming or going
  expect(ends(r)).toEqual([['Place not shown', 'Norwood'], ['Norwood', 'Town not known'], ['Town not known', 'Town not known'], ['Town not known', 'Place not shown']]);
  expect(all(r).join()).not.toMatch(/Private Road|Unley/);
  // left out or not, it still isn't given away
  await m.w.changeTrip('robin-1', { out: true });
  expect(all((await m.w.review('day'))!).join()).not.toContain('Unley');
  // nor is a spot they often start or finish at outside work, in the middle of the day
  const { encodePolyline } = require('../../core/geo'), route = JSON.stringify([encodePolyline([[PLACE.norwood[1], PLACE.norwood[0]], [138.7, -34.9]])]);
  for (const id of ['x', 'y', 'z']) await (await m.db.getDb()).runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, activity, distance_m, route, updated_at) VALUES (?, ?, 1, 2, 'complete', 'driver', 'drive', 1, ?, 0)", id, m.s.store.get().me.id, route);
  expect(all((await m.w.review('day'))!).join()).not.toContain('Norwood');
});

test('overnight when the clocks change: the length is the time that passed, and each time says which 2:30 it is', async () => {
  await save([...clocksBack(), ...clocksForward()]);
  const back = (await m.w.review('shift', 'shift:kit-1'))!.report, x = back.trips[0], text = htmlOf(sheetOf(back, NOW));
  expect(mins(x.end - x.start)).toBe(330); // 11 pm to 3:30 am looks like four and a half hours
  expect([mins(x.m.movingMs), mins(x.m.pausedMs), mins(x.m.missingMs)]).toEqual([290, 30, 10]);
  expect(adds(x)).toBe(true);
  expect(text).toContain('Trip 1: 11:00 pm Adelaide time (UTC+10:30) to 3:30 am Adelaide time (UTC+9:30) on Sun 4 Apr');
  expect(text).toContain('Recording paused from 2:20 am UTC+10:30 to 2:50 am UTC+10:30 (30 min).');
  expect(text).toContain('No location from 2:50 am UTC+10:30 to 2:00 am UTC+9:30 (10 min).');
  expect(text).toContain('The clocks changed during this trip. Its length is the time that really passed.');
  expect(text).toContain('Times are Adelaide time (UTC+10:30), then Adelaide time (UTC+9:30).');
  const fwd = (await m.w.review('shift', 'shift:kit-2'))!.report, y = fwd.trips[0];
  expect(mins(y.end - y.start)).toBe(180); // 12:30 am to 4:30 am on the clock
  expect(mins(y.m.stoppedMs)).toBeGreaterThanOrEqual(30);
  expect(sheetOf(fwd, NOW).days[0].trips[0].head).toMatch(/12:30 am .* to 4:30 am /);
  expect((await m.w.review('month'))!.periods.map((p) => p.key)).toEqual(['month:2027-04', 'month:2027-10']);
});

test('two jobs in a day: each has its own report, and neither gives the other away', async () => {
  await save(twoJobs());
  for (const id of ['lee-am-1', 'lee-am-2']) await m.w.changeTrip(id, { job: 'Morning job' });
  await m.w.changeTrip('lee-pm-1', { job: 'Evening job' });
  const whole = (await m.w.review('day'))!;
  expect([whole.jobs, whole.job, whole.report.trips.length]).toEqual([['Evening job', 'Morning job'], null, 4]);
  await m.w.changePrefs((p) => ({ ...p, places: 'towns', job: 'Morning job', notes: { 'day:2027-01-12': 'about everything', 'day:2027-01-12|Morning job': 'about the morning' } }));
  const am = (await m.w.review('day'))!;
  expect([am.report.trips.map((x) => x.id), mins(am.report.totals.spanMs), am.noJob]).toEqual([['lee-am-1', 'lee-am-2'], 30, 1]);
  for (const text of all(am)) { expect(text).toContain('Job: Morning job'); expect(text).toContain('about the morning'); expect(text).not.toMatch(/Evening|everything/); }
  await m.w.changePrefs((p) => ({ ...p, job: 'Evening job' }));
  expect((await m.w.review('shift'))!.report.trips.map((x) => x.id)).toEqual(['lee-pm-1']); // not merged with the morning
  expect((await m.w.review('shift', null, { trip: 'lee-am-1', whole: true }))!.all.trips).toHaveLength(4); // fixing a trip works whichever job is on screen
  // a job nobody has any trips for any more: all work, and it says so
  await m.w.changeTrip('lee-pm-1', { job: undefined });
  expect((await m.w.review('day'))!.job).toBeNull();
});

test('a trip that was part private: only the work is counted, and the copy doesn’t say anything was cut', async () => {
  await save(partPrivate());
  await m.db.kvSet('geo:areas', [[PLACE.victoriaSquare, 'City'], [PLACE.prospect, 'Prospect'], [PLACE.semaphore, 'SECRET-BEACH'], [PLACE.norwood, 'Norwood'], [PLACE.unley, 'Unley']].map(([p, place]: any) => [`lat=${p[0].toFixed(2)}&lon=${p[1].toFixed(2)}`, { place }]));
  const { parts } = (await m.w.tripParts('ash-1'))!, start = partPrivate()[0].start;
  expect(parts).toHaveLength(4); // each drive with the stop after it
  expect(parts.map((p) => mins(p.span[0] - start))).toEqual([0, 42, 97, 141]);
  expect(parts.reduce((s, p) => s + p.span[1] - p.span[0], 0)).toBe(151 * 60_000);
  const whole = (await m.w.review('day'))!.report;
  await m.w.changeTrip('ash-1', { hidden: [parts[1].span], note: 'Left it running' });
  for (const places of ['stops', 'towns', 'names'] as const) {
    await m.w.changePrefs((p) => ({ ...p, places }));
    const r = (await m.w.review('day'))!;
    expect(r.report.trips).toHaveLength(2);
    expect(r.report.trips.every(adds)).toBe(true);
    expect(r.report.totals.spanMs).toBe(whole.totals.spanMs - (parts[1].span[1] - parts[1].span[0]));
    expect(whole.totals.meters.driver - r.report.totals.meters.driver).toBeCloseTo(parts[1].meters, -2);
    expect(r.report.totals.meters.driver / 1000).toBeCloseTo(km(PLACE.victoriaSquare, PLACE.prospect) + km(PLACE.semaphore, PLACE.norwood) + km(PLACE.norwood, PLACE.unley), 0);
    for (const text of all(r)) { expect(text).not.toMatch(/SECRET|private|taken out|cut/i); expect(text.match(/Left it running/g) ?? []).toHaveLength(places === 'stops' ? 0 : 1); }
    expect(r.all.trips).toHaveLength(1); // whole, on their own screen
  }
  // all of it private is the same as leaving it out; none of it again puts everything back
  await m.w.changeTrip('ash-1', { hidden: [[start, partPrivate()[0].end]] });
  expect((await m.w.review('day'))!.report.trips).toHaveLength(0);
  await m.w.changeTrip('ash-1', { hidden: [] });
  expect((await m.w.review('day'))!.report.totals).toEqual(whole.totals);
  expect(await (await m.db.getDb()).getFirstAsync<any>("SELECT ended_at, purpose FROM journeys WHERE id = 'ash-1'")).toEqual({ ended_at: partPrivate()[0].end, purpose: 'work' });
});

test('week and month: a row for each day, and the days add up to the total', async () => {
  await save([...supportWorker(), ...courier(), ...truckDriver(), ...mixedDay()]);
  for (const kind of ['week', 'month'] as const) {
    const r = (await m.w.review(kind))!.report, s = sheetOf(r, NOW);
    expect(s.lines[0]).toMatch(kind === 'week' ? /^Week of Monday,? 4 January 2027$/ : /^January 2027$/);
    expect(s.table!.rows.map((x) => [x[0], x[1]])).toEqual([['Mon 4 Jan', '4'], ['Tue 5 Jan', '1'], ['Wed 6 Jan', '1'], ['Fri 8 Jan', '2']]);
    expect(r.days.reduce((t, d) => t + d.totals.meters.driver, 0)).toBeCloseTo(r.totals.meters.driver, 3);
    expect(r.days.reduce((t, d) => t + d.totals.movingMs.driver, 0)).toBeCloseTo(r.totals.movingMs.driver, 0);
    expect(csvOf(r, NOW)).toContain('Day by day');
  }
});

test('the PDF says everything the screen does, on numbered pages, and is a real PDF', async () => {
  await save([...supportWorker(), ...courier(), ...truckDriver(), ...mixedDay()]);
  await m.w.changePrefs((p) => ({ ...p, places: 'towns', name: 'Zoë (made up)', notes: { 'week:2027-01-04': 'First line\nsecond \\ line' } }));
  const r = (await m.w.review('week'))!, s = sheetOf(r.report, NOW), f = pdfOf(s), words = pdfWords(f).replace(/\s+/g, ' ');
  expect(f).toMatch(/^%PDF-1\.4\n/);
  expect(/^[\x09\x0a\x20-\x7e]*$/.test(f)).toBe(true); // plain letters only, so saving it as text can't damage it
  const at = Number(/startxref\n(\d+)/.exec(f)![1]);
  expect(f.slice(at, at + 4)).toBe('xref');
  [...f.slice(at).matchAll(/^(\d{10}) 00000 n /gm)].forEach((x, i) => expect(f.slice(+x[1])).toMatch(new RegExp(`^${i + 1} 0 obj`)));
  const pages = Number(/Page 1 of (\d+)/.exec(words)![1]);
  expect(f.match(/\/Type \/Page /g)).toHaveLength(pages);
  const flat = [s.title, ...s.lines, ...s.warnings, ...s.totals.flat(), ...s.days.flatMap((d) => [d.heading, d.sum, ...d.trips.flatMap((x) => [x.head, x.where, ...x.notes])]), ...s.about, 'Zoë (made up)', 'second \\ line'];
  const bare = (x: string) => x.replace(/\s+/g, '').replace(/−/g, '–');
  // a line can be split by the value beside it, so look for each word
  for (const x of flat) for (const w of x.split(/\s+/)) expect(bare(words)).toContain(bare(w));
  // letters the PDF's fonts don't have: it comes as a page instead, never with wrong letters
  expect(pdfFits(s)).toBe(true);
  expect(['Nguyễn', '小林', '🙂'].map(pdfCanShow)).toEqual([false, false, false]);
  expect(await m.w.shareReport(r.report, 'week', r.period.key, 'pdf', NOW)).toBe('shared');
  expect(shared[0].path).toMatch(/work-travel-week-of-2027-01-04-zoe-made-up\.pdf$/);
  expect(shared[0].text).toBe(f);
});

test('a note that seems to name somebody gets a nudge, and ordinary notes don’t', () => {
  for (const [text, hint] of [['Took Margaret to the doctor', 'Margaret'], ['margaret cancelled', 'margaret'], ['Waiting at Dimitri’s place', 'Dimitri'], ['Mrs Papadopoulos wasn’t home', 'Mrs Papadopoulos'], ['Went back to 14 Wattle Street', '14 Wattle Street'], ['call 0400 000 000', '0400 000 000'], ['Dropped off with Siobhan Quill', 'Siobhan Quill']])
    expect(nameHints(text)[0]).toContain(hint);
  for (const text of ['', 'Forgot to start the first trip', 'Road closed, went the long way', 'Traffic on South Road. It’s always bad on Monday', 'Fuel stop at the depot', 'I’ll add the GPS gap by hand', 'Picked up parts from Bunnings'])
    expect([text, nameHints(text)]).toEqual([text, []]);
});

test('choosing which trips were work shows every finished trip, on that screen only', async () => {
  await save([...mixedDay(), trip('now', '2027-01-08T16:00:00+10:30', PLACE.unley, [{ to: PLACE.norwood, mins: 5 }], { status: 'recording' })]);
  expect((await m.w.recentTrips()).map((x) => [x.id, x.purpose])).toEqual([['jo-work-2', 'work'], ['jo-adventure', 'adventure'], ['jo-untagged', null], ['jo-home', 'everyday'], ['jo-work-1', 'work']]);
});

test('sharing: exactly what was checked, one file at a time, and not if a trip has changed since', async () => {
  await save(supportWorker());
  const r = (await m.w.review('day'))!;
  expect(await m.w.shareReport(r.report, 'day', r.period.key, 'page', NOW)).toBe('shared');
  expect(shared[0].path).toMatch(/work-report\/work-travel-2027-01-04\.html$/);
  expect(shared[0].text).toBe(htmlOf(sheetOf(r.report, NOW)));
  expect(shared[0].text).not.toMatch(/https?:|<script|<img|src=/); // nothing is fetched when somebody opens it
  expect(await m.w.shareReport(r.report, 'day', r.period.key, 'csv', NOW)).toBe('shared');
  const dir = path.dirname(shared[1].path.replace('file://', ''));
  expect(fs.readdirSync(dir)).toEqual(['work-travel-2027-01-04.csv']); // the earlier copy is gone
  await m.j.setPurpose('robin-1', 'everyday');
  expect(await m.w.shareReport(r.report, 'day', r.period.key, 'csv', NOW)).toBe('changed');
  expect(shared).toHaveLength(2);
  await m.w.clearCopies();
  expect(fs.existsSync(dir)).toBe(false);
});

test('what people type can’t become code or a formula', async () => {
  await save(supportWorker().slice(0, 1));
  await m.w.changePrefs((p) => ({ ...p, places: 'towns', name: '=HYPERLINK("http://x")', notes: { 'day:2027-01-04': '<script>alert(1)</script>\nline two, "quoted"' } }));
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
  expect(ABOUT[0]).toBe('This is a record of travel recorded by this phone. This is not a timesheet, payroll record, NDIS claim or proof of working hours. It is not tax or award advice.');
  const src = ['index', 'trip', 'check', 'mark', 'private', 'setup', 'hours', 'email', 'client', 'drives'].map((f) => fs.readFileSync(path.join(__dirname, `../../app/work-report/${f}.tsx`), 'utf8')).join();
  expect(src).not.toMatch(/employer|boss|participant|timesheet|\bowed\b|overtime/i);
  expect(src).toContain('{NOT_A}');
});

/** What each part of the page shows, straight away and once it has been measured. */
const shown = (parts: { span: [number, number]; hidden: boolean }[]) => parts.map((p) => p.hidden);

test('two quick switches while the trip is still being measured: both parts stay out of the report', async () => {
  await save(partPrivate());
  const { row, parts } = (await m.w.tripParts('ash-1'))!, [a, b, c] = parts.map((p) => p.span);
  let still = true;
  const measuring = m.w.tripParts('ash-1').then(() => { still = false; }), report = m.w.review('day');
  const one = m.w.hidePart(row, a, true), two = m.w.hidePart(row, c, true), atOnce = turnSpan(turnSpan([], a, true, row), c, true, row);
  expect(still).toBe(true);
  expect(shown(partsNow(parts, atOnce))).toEqual([true, false, true, false]); // on the page before anything is saved or measured
  await Promise.all([one, two, measuring]);
  expect((await m.w.reportPrefs()).trips?.['ash-1']?.hidden).toEqual([a, c]);
  expect(shown((await m.w.tripParts('ash-1'))!.parts)).toEqual([true, false, true, false]);
  // a report that was being added up meanwhile has neither of them
  for (const r of [(await report)!.report, (await m.w.review('day'))!.report]) expect(r.trips.map((x) => [x.start, x.end])).toEqual([b, parts[3].span]);

  // on and off again, and times somebody chose themselves, one straight after another
  const mid: [number, number] = [b[0] + 60_000, b[0] + 120_000];
  await Promise.all([m.w.hidePart(row, a, false), m.w.hidePart(row, mid, true), m.w.hidePart(row, parts[3].span, true), m.w.hidePart(row, parts[3].span, false)]);
  expect((await m.w.reportPrefs()).trips?.['ash-1']?.hidden).toEqual([mid, c]);
  const now = partsNow(parts, [mid, c]);
  expect(shown(now)).toEqual([false, false, true, false, true, false]); // the middle one is cut where the private part begins and ends
  expect(now.map((p) => p.meters == null)).toEqual([false, true, true, true, false, false]); // and not measured yet
  expect(now.map((p) => p.span)).toEqual((await m.w.tripParts('ash-1'))!.parts.map((p) => p.span));
});

test('a report being made while a part is switched to private is not shared with that part in it', async () => {
  await save(partPrivate());
  const r = (await m.w.review('day'))!, { row, parts } = (await m.w.tripParts('ash-1'))!;
  const sharing = m.w.shareReport(r.report, 'day', r.period.key, 'page');
  await m.w.hidePart(row, parts[1].span, true);
  expect(await sharing).toBe('changed'); expect(shared).toHaveLength(0);
});

test('work on, then off again at once: it ends as not work, whatever each one waits for', async () => {
  await save([{ ...partPrivate()[0], purpose: null as any }]);
  await Promise.all([m.w.markWork([{ id: 'ash-1', to: 'work' }], 'Morning job'), m.w.markWork([{ id: 'ash-1', to: null }], null)]);
  const of = async () => (await (await m.db.getDb()).getFirstAsync<any>("SELECT purpose FROM journeys WHERE id = 'ash-1'"))!.purpose;
  expect(await of()).toBeNull();
  // and wherever else it is chosen: the last one chosen is the one kept
  await m.j.setPurpose('ash-1', 'everyday');
  await Promise.all([m.j.setPurpose('ash-1', 'work'), m.j.setPurpose('ash-1', 'adventure')]);
  expect(await of()).toBe('adventure');
});

test('the clock at each end, changed one straight after the other: both stay', async () => {
  await save(partPrivate());
  const was = 'Australia/Adelaide';
  await Promise.all([m.w.tripClock('ash-1', { endTz: 'Australia/Perth' }, was), m.w.tripClock('ash-1', { startTz: 'Australia/Darwin' }, was)]);
  expect((await m.w.reportPrefs()).trips?.['ash-1']).toMatchObject({ startTz: 'Australia/Darwin', endTz: 'Australia/Perth' });
});

test('a switch that couldn’t be saved goes back, and what was private before it stays private', () => {
  const t = { started_at: 0, ended_at: 100 }, l = privateNow(t, [[10, 30]]);
  const over = l.press([20, 50], true), other = l.press([70, 80], true);
  expect(l.now()).toEqual([[10, 50], [70, 80]]);
  over(false); expect(l.now()).toEqual([[10, 30], [70, 80]]); // the other press is still on its way
  other(true); expect(l.now()).toEqual([[10, 30], [70, 80]]);
  const again = l.press([10, 30], true); again(false); expect(l.now()).toEqual([[10, 30], [70, 80]]);
  const off = l.press([10, 30], false); expect(l.now()).toEqual([[70, 80]]); off(false); expect(l.now()).toEqual([[10, 30], [70, 80]]);
  l.read([[5, 6]]); expect(l.now()).toEqual([[5, 6]]);
});
