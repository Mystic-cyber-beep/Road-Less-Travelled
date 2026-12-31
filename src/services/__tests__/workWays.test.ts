import fs from 'fs';
import path from 'path';
import { PURPOSES, applyPurposePrefs, newTripPurpose, purposesShown, usesWork, workSay } from '../../core/purpose';
import { quietWords } from '../../core/today';
import { csvOf, htmlOf, sheetOf } from '../../core/workReport';
import { WorkWay, drivesForWork } from '../../core/workWays';
import { Trip, pickUpDropOff } from './workDays';

/** Work is a choice, and somebody who never drives gets a report about hours. Made-up people only. */
const src = (f: string) => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');
jest.mock('../../core/units', () => { const u = jest.requireActual('../../core/units'); u.setUnits('km'); return { ...u, deviceLocale: () => 'en-AU' }; });
async function morning(trips: Trip[], how: WorkWay[]) {
  jest.resetModules(); require('expo-sqlite').__resetAll();
  const w = require('../workReport') as typeof import('../workReport'), { getDb } = require('../../data/db') as typeof import('../../data/db'), { store } = require('../../state/store') as typeof import('../../state/store');
  const ways = (x: WorkWay[]) => store.set({ purposePrefs: { ...store.get().purposePrefs, work: true, ways: x } });
  ways(how); await w.changePrefs((p) => ({ ...p, tz: 'Australia/Adelaide' }));
  const db = await getDb();
  for (const x of trips) {
    await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, activity, distance_m, purpose, updated_at) VALUES (?, ?, ?, ?, 'complete', 'driver', ?, 99, 'work', 0)", x.id, store.get().me.id, x.start, x.end, x.activity ?? 'drive');
    for (const p of x.fixes) await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES (?, ?, ?, ?, ?, ?, ?)', x.id, p.seg, p.t, p.lat, p.lon, p.acc, p.speed);
  }
  return { w, ways };
}
const at = (s: string) => Date.parse(`${s}+10:30`), H = 3600_000;
afterEach(() => applyPurposePrefs({ work: true }));

test('work is off until chosen, and nothing then says so', () => {
  expect(usesWork({})).toBe(false); expect(usesWork(undefined)).toBe(false);
  applyPurposePrefs({});
  expect(purposesShown()).toEqual(['adventure', 'everyday']);
  expect(purposesShown((k) => k === 'work')).toContain('work'); // trips marked earlier are still counted, by another name
  expect(PURPOSES.work.label).toBe('Private');
  expect(JSON.stringify([PURPOSES.work.label, PURPOSES.work.blurb, workSay('Work', 'Private')])).not.toMatch(/work/i);
  expect(JSON.stringify(quietWords('day', 0, true, true))).not.toMatch(/work/i);
  applyPurposePrefs({ work: true });
  expect(purposesShown()).toContain('work'); expect(PURPOSES.work.label).toBe('Work');
  // the only way in, and the pages themselves, wait for it too
  expect(src('app/(tabs)/profile.tsx')).toContain('{SHOW.workReport ? work && <Way id="work"');
  expect(src('app/(tabs)/journeys.tsx')).not.toContain('/work-report');
  expect(src('app/_layout.tsx')).toContain('<Stack.Protected guard={SHOW.workReport}><Stack.Protected guard={work}>');
});

test('somebody who had chosen Work for every trip keeps it; turning it off stops the marking and loses nothing', () => {
  expect(usesWork({ defaultPurpose: 'work' })).toBe(true);
  expect(newTripPurpose({ defaultPurpose: 'work' })).toBe('work');
  expect(newTripPurpose({ defaultPurpose: 'work', work: false })).toBeNull();
  expect(newTripPurpose({ defaultPurpose: 'work', work: true })).toBe('work');
  expect(newTripPurpose({ defaultPurpose: 'everyday', work: false })).toBe('everyday');
});

test('who drives', () => {
  for (const [ways, yes] of [[undefined, true], [[], true], [['drive'], true], [['people', 'drive'], true], [['mix'], true], [['people'], false], [['move'], false]] as [WorkWay[] | undefined, boolean][]) expect(drivesForWork(ways)).toBe(yes);
});

const everything = (r: Parameters<typeof sheetOf>[0]) => { const s = sheetOf(r, at('2027-01-20T09:00:00')); return { s, html: htmlOf(s).replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, ' '), csv: csvOf(r, at('2027-01-20T09:00:00')) }; };

test('hours with no trips: no kilometres, no driving, no empty boxes', async () => {
  const m = await morning([], ['people']);
  await m.w.saveShift({ start: at('2027-01-18T09:00:00'), end: at('2027-01-18T17:00:00'), breakMs: H / 2 });
  await m.w.saveShift({ start: at('2027-01-19T09:00:00'), end: at('2027-01-19T12:00:00'), breakMs: 0 });
  const { s, html, csv } = everything((await m.w.review('week'))!.report);
  expect(s.title).toBe('Work hours');
  expect(s.big).toEqual([{ value: '10 h 30 min', label: 'of work, entered' }]);
  expect(s.table!.head).toEqual(['Day', 'Hours entered', 'Unpaid breaks']);
  expect(s.days.every((d) => !d.sum && !d.shifts[0].phone.length)).toBe(true);
  for (const x of [html, csv]) expect(x).not.toMatch(/\bkm\b|driv|recorded by the phone|GPS|\btrips?\b|Stop \d/i);
  expect(html).toContain('not a timesheet, payroll record, NDIS claim or proof of working hours');
  expect(csv.replace(/^\uFEFF/, '')).toMatch(/^"Hours, entered by the worker"/);
  expect(csv).toContain(',7.50,');
});

test('walking shows once there is some, and places only when chosen', async () => {
  const walk = pickUpDropOff().slice(0, 1).map((x) => ({ ...x, activity: 'walk', fixes: x.fixes.map((f, i) => ({ ...f, lat: x.fixes[0].lat + i * 0.00005, lon: x.fixes[0].lon })) }));
  const m = await morning(walk, ['move']);
  await m.w.saveShift({ start: at('2027-01-14T08:00:00'), end: at('2027-01-14T12:00:00'), breakMs: 0 });
  const { s, html, csv } = everything((await m.w.review('day'))!.report);
  expect(s.big[0]).toEqual({ value: '4 h', label: 'of work, entered' });
  expect(s.big[1].label).toBe('on foot or by bike');
  expect(html).not.toMatch(/Driving|Stop \d/);
  expect(csv.indexOf('Hours, entered')).toBeLessThan(csv.indexOf('Distance recorded'));
  expect(csv).not.toContain(',From,To,');
  await m.w.changePrefs((p) => ({ ...p, places: 'stops' }));
  expect(everything((await m.w.review('day'))!.report).html).toMatch(/Stop 1/);
});

test('a driver gets kilometres and driving first, with the same hours in it', async () => {
  const m = await morning(pickUpDropOff(), ['drive']);
  await m.w.saveShift({ start: at('2027-01-14T08:30:00'), end: at('2027-01-14T15:30:00'), breakMs: 0 });
  const drive = everything((await m.w.review('day'))!.report).s;
  expect(drive.big.map((x) => x.label)).toEqual(['driven', 'driving', 'trips', 'of work, entered']);
  m.ways(['people']);
  const people = everything((await m.w.review('day'))!.report).s;
  expect(people.big.map((x) => x.label)).toEqual(['of work, entered', 'driven', 'driving', 'trips']); // driving that happened is never hidden
  expect(people.days[0].shifts[0].entered).toEqual(drive.days[0].shifts[0].entered);
});

test('after the update, one trip marked Work is enough for work to start on, and turning it off stays off', async () => {
  const run = async (marked: string | null, prefs: object | null) => {
    jest.resetModules(); require('expo-sqlite').__resetAll();
    const d = require('../../data/db') as typeof import('../../data/db'), j = require('../journal') as typeof import('../journal'), db = await d.getDb();
    if (prefs) await d.kvSet('purpose:prefs', prefs);
    await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, activity, distance_m, purpose, updated_at) VALUES ('a', 'local', 1, 2, 'complete', 'driver', 'drive', 99, ?, 0)", marked);
    const next = await j.settleWork((prefs ?? {}) as any);
    return [usesWork(next), usesWork(await d.kvGet('purpose:prefs', {}))];
  };
  expect(await run('work', null)).toEqual([true, true]);
  expect(await run('work', { workPrivate: false, defaultPurpose: 'everyday' })).toEqual([true, true]);
  expect(await run('work', { work: false })).toEqual([false, false]);
  expect(await run('everyday', null)).toEqual([false, false]); expect(await run(null, {})).toEqual([false, false]);
  expect(src('services/bootstrap.ts')).toMatch(/settleWork\(kept\)[\s\S]*applyPurposePrefs\(purposePrefs\)/); // before anything is drawn
});
