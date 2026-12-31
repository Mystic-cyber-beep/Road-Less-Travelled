import { bigOf, clientLine, csvOf, driveRows, dur, htmlOf, sharedWords, sheetOf, shiftLine, tripFacts, when } from '../../core/workReport';
import { pdfOf } from '../../core/workPdf';
import { clockAt } from '../../core/tripTime';
import { WorkWay } from '../../core/workWays';
import type { Shift } from '../../core/workShift';
import { Trip, courier, overlappingClients, overnightShift, parkedAndWalked, pickUpDropOff } from './workDays';

/** Every figure on the day page is the same figure in the PDF and the spreadsheet. Made-up people only. */
jest.mock('../../core/units', () => { const u = jest.requireActual('../../core/units'); u.setUnits('km'); return { ...u, deviceLocale: () => 'en-AU' }; });
const NOW = Date.parse('2027-02-20T09:00:00+10:30'), M = 60_000, TZ = 'Australia/Adelaide';
let w: typeof import('../workReport'), db: any;
async function start(trips: Trip[], ways: WorkWay[]) {
  jest.resetModules(); require('expo-sqlite').__resetAll();
  w = require('../workReport'); db = await require('../../data/db').getDb();
  const { store } = require('../../state/store'); store.set({ purposePrefs: { work: true, ways } });
  await w.changePrefs((p) => ({ ...p, tz: TZ, places: 'towns', initials: true }));
  const ownTo = (await db.getAllAsync('PRAGMA table_info(journeys)')).some((c: any) => c.name === 'own_to');
  for (const x of trips) {
    await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, activity, distance_m, purpose, updated_at) VALUES (?, ?, ?, ?, 'complete', 'driver', ?, 99, 'work', 0)", x.id, store.get().me.id, x.start, x.end, x.activity ?? 'drive');
    if (ownTo && x.fixes[x.fixes.length - 1].t > x.end) await db.runAsync('UPDATE journeys SET own_to = ? WHERE id = ?', x.end, x.id);
    for (const p of x.fixes) await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES (?, ?, ?, ?, ?, ?, ?)', x.id, p.seg, p.t, p.lat, p.lon, p.acc, p.speed);
  }
}
const pdfWords = (f: string) => [...f.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)].map((x) => x[1].replace(/\\(\d{3})/g, (_, o) => new TextDecoder('windows-1252').decode(Uint8Array.of(parseInt(o, 8)))).replace(/\\(.)/g, '$1')).join(' ').replace(/\s+/g, ' ');
const at = (s: string) => Date.parse(`${s}+10:30`), shift = (a: string, b: string, brk = 0, more: Partial<Shift> = {}) => w.saveShift({ start: at(a), end: at(b), breakMs: brk * M, ...more }, NOW);

/** The day page as it is drawn (app/work-report/index.tsx uses these same functions), looked for figure by figure. */
async function same(key: string) {
  const r = (await w.review('day', key))!, x = r.report, pdf = pdfWords(pdfOf(sheetOf(x, NOW))), html = htmlOf(sheetOf(x, NOW)).replace(/&#39;/g, "'").replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '), csv = csvOf(x, NOW).split('\r\n').map((l) => l.replace(/^\uFEFF/, ''));
  const has = (words: string) => { expect(pdf).toContain(words); expect(html).toContain(words); }, row = (test: (l: string) => boolean, why: string) => expect([why, csv.some(test)]).toEqual([why, true]);
  const time = (t: number) => clockAt(t, r.tz), min = (ms: number) => String(Math.round(ms / M));
  expect(r.period.key).toBe(key);
  for (const b of bigOf(x)) has(b.value);
  for (const s of x.shifts) {
    const l = shiftLine(s, r.tz), [a, b] = l.head.split(' to '), own = sheetOf(x, NOW).days.flatMap((d) => d.shifts)[s.n - 1].entered;
    expect([own[0][1], own[1][1], own[4][1]]).toEqual([a, b, l.sub.split(' · ')[0]]); has(own[4][1]); has(a); has(b);
    row((c) => c.startsWith(`${s.n},`) && c.includes(`,${time(s.start)},`) && c.includes(`,${time(s.end)},`) && c.includes(`,${min(s.breakMs)},${s.holiday ? 'Yes' : 'No'},${min(s.hoursMs)},`), l.head);
  }
  const onPage = (r.prefs.clients ?? []).filter((c) => r.period.clients.includes(c.id));
  expect(x.clients.flatMap((c) => c.times)).toHaveLength(onPage.length);
  for (const c of onPage) { const l = clientLine(c, r.tz); has(`${l.head.replace(', ', ' ')}, ${l.sub}`); row((q) => q.startsWith(`${c.who},`) && q.includes(`,${time(c.start)},`) && q.includes(`,${time(c.end)},${min(c.end - c.start)},`), l.head); }
  for (const s of x.shared) has(sharedWords(s, r.tz, x.sharedRule));
  for (const [a, b] of driveRows(x)) { has(`${a} ${b}`); row((q) => q === `${a},"${b}"`, a); }
  for (const y of x.trips) { has(when(y, r.tz)); for (const [a, b] of tripFacts(y)) { expect(pdf).toContain(`${a} ${b}`); expect(html).toContain(b); } row((q) => q.startsWith(`${y.n},`) && q.includes(`,${time(y.start)},`) && q.includes(`,${(y.m.meters / 1000).toFixed(1)},${min(y.end - y.start)},`), when(y, r.tz)); }
  return x;
}
/** Entered hours are recorded time and the rest, with nothing left over. */
const adds = (x: Awaited<ReturnType<typeof same>>) => { for (const s of x.shifts) { const t = s.totals, sum = t.movingMs.driver + t.movingMs.passenger + t.movingMs.walk + t.stoppedMs + t.pausedMs + t.missingMs + t.unknownMs + s.noTripMs; expect(Math.abs(sum - (s.end - s.start))).toBeLessThan(1000); } };

test('several clients at once, with every drive sorted', async () => {
  await start(overlappingClients(), ['drive', 'people']);
  await shift('2027-02-03T09:00:00', '2027-02-03T16:00:00', 20, { holiday: true });
  await w.saveClient({ who: 'AB', start: at('2027-02-03T09:15:00'), end: at('2027-02-03T13:20:00') }, { hours: 6, per: 'week' }, NOW); await w.saveClient({ who: 'CD', start: at('2027-02-03T10:05:00'), end: at('2027-02-03T15:30:00') }, null, NOW);
  await w.sortDrives((await w.drivesIn((await w.review('day', 'day:2027-02-03'))!)).map((d) => ({ ...d, mark: d.guess })));
  const x = await same('day:2027-02-03'); adds(x);
  expect(driveRows(x)).toHaveLength(3); expect(x.shared).toHaveLength(1);
});
test('hours only, a break, a courier with pauses, and a night', async () => {
  await start([], ['people']); await shift('2027-02-08T09:00:00', '2027-02-08T17:00:00', 30); await same('day:2027-02-08');
  await start(pickUpDropOff(), ['drive']); await shift('2027-01-14T08:15:00', '2027-01-14T15:45:00', 45); adds(await same('day:2027-01-14'));
  await start(courier(), ['mix']); await shift('2027-01-05T07:45:00', '2027-01-05T10:40:00'); adds(await same('day:2027-01-05'));
  await start(overnightShift(), ['drive']); await shift('2027-01-15T22:00:00', '2027-01-16T06:00:00', 30); adds(await same('day:2027-01-15'));
});

test('parked and walked in: drive, walk, drive, and nothing counted twice', async () => {
  const trips = parkedAndWalked();
  await start(trips, ['drive', 'people']);
  await shift('2027-02-09T08:50:00', '2027-02-09T12:00:00');
  await w.saveClient({ who: 'AB', start: at('2027-02-09T09:15:00'), end: at('2027-02-09T11:30:00') }, null, NOW);
  const drives = await w.drivesIn((await w.review('day', 'day:2027-02-09'))!);
  expect(drives.map((d) => [d.id, d.guess.sort])).toEqual([['kim-drive', 'home'], ['kim-home', 'home']]); // the walk isn't a drive
  await w.sortDrives(drives.map((d) => ({ ...d, mark: d.guess })));
  const x = await same('day:2027-02-09'), t = x.totals, s = x.shifts[0]; adds(x);
  expect([x.trips.map((y) => y.travel), t.overlapping]).toEqual([['driver', 'walk', 'driver'], 0]);
  // the drive's phone went on recording as they walked: none of that is driving, or in the drive's time
  expect(x.trips[0].end).toBe(trips[0].end); expect(t.movingMs.driver / M).toBeCloseTo(14 + 15, 0); expect(t.movingMs.walk / M).toBeCloseTo(10, 0);
  expect(x.drives!.home.ms).toBeCloseTo(t.movingMs.driver, 3); expect(x.drives!.home.meters).toBeCloseTo(t.meters.driver, 3);
  expect(s.noTripMs).toBe(s.end - s.start - trips.reduce((q, y) => q + y.end - y.start, 0));
  expect(dur(s.hoursMs)).toBe('3 h 10 min');
});

test('a walk indoors is as far in the report as in Journeys, where the steps are believed', async () => {
  await start(parkedAndWalked(), ['people']);
  const far = async () => (await same('day:2027-02-09')).trips[1].m, raw = (await far()).meters;
  await db.runAsync("UPDATE journeys SET steps = 430, distance_m = 301 WHERE id = 'kim-walk'");
  const m = await far(); expect(m.meters).toBeCloseTo(301, 3); expect(m.bySteps).toBe(true); expect(raw).toBeGreaterThan(600);
  await db.runAsync("UPDATE journeys SET steps = 950, distance_m = ? WHERE id = 'kim-walk'", raw * 1.02);
  expect((await far()).bySteps).toBeUndefined();
});
