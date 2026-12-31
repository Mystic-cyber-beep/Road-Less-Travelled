import { sumDriveTime } from '../../core/driveTime';
import { csvOf, htmlOf, sheetOf, warnings } from '../../core/workReport';
import { LINES, newForm } from '../../core/workForm';
import { formCsv, formHtml, formPage, formPdf } from '../../core/workFormPage';
import { fileName } from '../../core/workEmail';
import { pdfOf } from '../../core/workPdf';
import { weekHtml, weekOf, weekPdf, weekRows } from '../../core/workWeek';
import { PLACE as P, Step, Trip, trip } from './workDays';

/** What an independent look at the report asked for: gaps, overlapping recordings, the stops-only copy, and what it isn't. Made-up people, public places. */
jest.mock('../../core/units', () => { const u = jest.requireActual('../../core/units'); u.setUnits('km'); return { ...u, deviceLocale: () => 'en-AU' }; });
const M = 60_000, TZ = 'Australia/Adelaide', at = (s: string) => Date.parse(`2027-02-${s}+10:30`), NOW = at('08T09:00:00'), DAY = 'day:2027-02-03', WEEK = 'week:2027-02-01';
const NOT = 'ot a timesheet, payroll record, NDIS claim or proof of working hours';
const pdfWords = (f: string) => [...f.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)].map((x) => x[1].replace(/\\(\d{3})/g, (_, o) => new TextDecoder('windows-1252').decode(Uint8Array.of(parseInt(o, 8)))).replace(/\\(.)/g, '$1')).join(' ').replace(/\s+/g, ' ');
const plain = (h: string) => h.replace(/<style>[\s\S]*?<\/style>/, '').replace(/&#39;/g, "'").replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
let w: typeof import('../workReport');
async function phone(trips: Trip[]) {
  jest.resetModules(); require('expo-sqlite').__resetAll();
  w = require('../workReport'); const db = await require('../../data/db').getDb(), { store } = require('../../state/store');
  store.set({ purposePrefs: { work: true, ways: ['drive', 'people'] } });
  for (const x of trips) {
    await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, activity, distance_m, purpose, title, note, updated_at) VALUES (?, ?, ?, ?, 'complete', 'driver', ?, 99, ?, ?, ?, 0)", x.id, store.get().me.id, x.start, x.end, x.activity ?? 'drive', x.purpose, x.title ?? null, x.note ?? null);
    for (const p of x.fixes) await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES (?, ?, ?, ?, ?, ?, ?)', x.id, p.seg, p.t, p.lat, p.lon, p.acc, p.speed);
  }
  await w.changePrefs((p) => ({ ...p, tz: TZ }));
}
const get = async (key: string) => (await w.review(key.split(':')[0] as 'week', key))!.report;
/** Every page and file this phone could make of it, each in plain words, and the raw files too. */
async function files(keys: string[]) {
  const out: Record<string, string> = {};
  for (const key of keys) {
    const r = await get(key), s = sheetOf(r, NOW), week = r.kind === 'week' ? weekOf(r, NOW) : null;
    out[`${key} page`] = plain(htmlOf(s)); out[`${key} pdf`] = pdfWords(pdfOf(s)); out[`${key} csv`] = csvOf(r, NOW, week ? weekRows(r, week) : []); out[`${key} name`] = `${fileName(r)} `; out[`${key} screen`] = JSON.stringify(s).replace(/\\"/g, '"');
    if (week) { out[`${key} one page`] = plain(weekHtml(week)); out[`${key} one pdf`] = pdfWords(weekPdf(week)); }
  }
  for (const key of keys.filter((k) => k.startsWith('week'))) { // and a business's own form, with every line it can ask for
    const p = formPage(await get(key), { ...newForm('support', 'form-review-1', '2027-02-01'), business: 'Bluegum', lines: LINES.map((l) => ({ key: l.key })) }, {}, NOW);
    out[`${key} form page`] = plain(formHtml(p)); out[`${key} form pdf`] = pdfWords(formPdf(p)); out[`${key} form csv`] = formCsv(p); out[`${key} form screen`] = JSON.stringify(p);
  }
  return out;
}
const papers = (f: Record<string, string>) => Object.entries(f).filter(([k]) => !/name$/.test(k));
const drop = () => trip('drop', '2027-02-03T09:00:00+10:30', P.unley, [{ to: P.norwood, mins: 10 }]), pick = () => trip('pick', '2027-02-03T12:00:00+10:30', P.norwood, [{ to: P.unley, mins: 10 }]);
const own = () => trip('own', '2027-02-03T10:15:00+10:30', P.glenelg, [{ to: P.semaphore, mins: 25 }], { purpose: 'everyday', title: 'SECRET swim', note: 'SECRET' });
const HOURS = /Shift from|Shift:|of work, entered|Hours after breaks|Hours, entered|hours worked"|work-hours|-shift-/;

test('the hours between a drop-off and a pick-up have no work trip in the report, and nothing more is said, and driving alone never makes a shift', async () => {
  await phone([drop(), own(), pick()]);
  const shift = (await w.review('shift'))!, keys = [shift.period.key, DAY, WEEK, 'month:2027-02'];
  expect(shift.report.trips.map((x) => x.id)).toEqual(['drop', 'pick']); expect(shift.report.shifts).toEqual([]);
  const f = await files(keys);
  for (const [k, text] of papers(f)) {
    expect([k, text]).toEqual([k, expect.stringMatching(/2 h 50 min/)]); expect([k, text]).toEqual([k, expect.stringMatching(/no work trip in this report/i)]);
    if (!/csv|screen/.test(k)) expect([k, text]).toEqual([k, expect.stringMatching(/can’t say whether (that|the) time[^.]* was work, or paid/)]);
  }
  for (const [k, text] of Object.entries(f)) { expect([k, text.match(HOURS)]).toEqual([k, null]); expect(text).not.toMatch(/SECRET|swim|10:15|10:40|3 h 10|7 h/i); }
  // the personal trip leaves no trace: the same day without it is the same report, to the letter
  await phone([drop(), pick()]); expect(await files(keys)).toEqual(f);
});

test('a client’s time is not the worker’s hours, and the report doesn’t say it is', async () => {
  await phone([drop(), pick()]); await w.changePrefs((p) => ({ ...p, places: 'towns', initials: true })); await w.saveClient({ who: 'AB', start: at('03T09:00:00'), end: at('03T12:10:00') }, undefined, NOW);
  const s = sheetOf(await get(DAY), NOW); expect(s.title).toBe('Client times and travel'); expect(s.about[0]).toMatch(/no start and finish of work was entered/); expect(JSON.stringify(s)).not.toMatch(HOURS);
});

test('hours are there once the worker has put in a start and a finish, and only then', async () => {
  await phone([drop(), own(), pick()]);
  const r = (await w.review('day', DAY))!; expect(r.suggest).toHaveLength(1); expect(JSON.stringify(sheetOf(r.report, NOW))).not.toMatch(HOURS);
  await w.saveShift({ start: at('03T09:00:00'), end: at('03T12:30:00'), breakMs: 0 }, NOW);
  const s = sheetOf(await get(DAY), NOW); expect(s.days[0].shifts[0].entered).toContainEqual(['Start to finish', '3 h 30 min']);
  expect((await w.review('shift'))!.report.shifts).toHaveLength(1); for (const [, text] of papers(await files([DAY]))) expect(text).not.toMatch(/between (these )?trips: no work trip/i);
});

const driveWalk = () => {
  const steps: Step[] = [{ to: [P.norwood[0] - 0.004, P.norwood[1]], mins: 10 }];
  return [trip('d', '2027-02-03T09:00:00+10:30', P.unley, [{ to: P.norwood, mins: 10 }]), trip('w', '2027-02-03T09:09:30+10:30', P.norwood, steps, { activity: 'walk' })];
};
test('two recordings that overlap by half a minute are 19 minutes and 30 seconds, wherever time is added up', async () => {
  await phone(driveWalk());
  const r = await get(DAY), t = r.totals, parts = t.movingMs.driver + t.movingMs.passenger + t.movingMs.walk + t.stoppedMs + t.pausedMs + t.missingMs + t.unknownMs;
  expect(t.spanMs / M).toBeCloseTo(19.5, 6); expect(parts / M).toBeCloseTo(19.5, 6); expect(r.days[0].totals.spanMs / M).toBeCloseTo(19.5, 6);
  expect((await get(WEEK)).totals.spanMs / M).toBeCloseTo(19.5, 6);
  for (const [k, text] of papers(await files([DAY, WEEK]))) {
    if (!/one|form/.test(k)) expect([k, text]).toEqual([k, expect.stringContaining('19 min 30 sec')]);
    expect([k, text]).toEqual([k, expect.stringMatching(/For those 30 sec, the phone can’t be sure which trip the distance belongs to, or how much was driving and how much was on foot/)]);
  }
  const rows = sheetOf(r, NOW).parts[0].rows; expect(rows.slice(0, 2).map(([a, b]) => [a, b.replace(/^.*?, /, '')])).toEqual([['Driving', '10 min moving'], ['On foot', '9 min 30 sec moving']]);
  // hours around it: what no trip covers, and what is outside the hours, count that half minute once too
  await w.saveShift({ id: 's', start: at('03T09:00:00'), end: at('03T10:00:00'), breakMs: 0 }, NOW); expect((await get(DAY)).shifts[0].noTripMs / M).toBeCloseTo(40.5, 6);
  await w.saveShift({ id: 's', start: at('03T11:00:00'), end: at('03T12:00:00'), breakMs: 0 }, NOW); expect((await get(DAY)).outsideMs / M).toBeCloseTo(19.5, 6);
  // the Journeys page adds up driving time from the same recordings
  const ride = (a: number, b: number) => ({ started_at: a * M, ended_at: b * M, moving_ms: (b - a) * M, est_ms: 0 });
  expect(sumDriveTime([ride(0, 10), ride(9.5, 19.5)]).movingMs / M).toBeCloseTo(19.5, 6);
});
test('three at once, one inside another and trips that only touch', async () => {
  const long = trip('a', '2027-02-03T09:00:00+10:30', P.unley, [{ to: P.norwood, mins: 30 }]);
  await phone([long, trip('b', '2027-02-03T09:05:00+10:30', P.unley, [{ to: P.norwood, mins: 10 }]), trip('c', '2027-02-03T09:29:40+10:30', P.norwood, [{ to: P.unley, mins: 10 }]), trip('e', '2027-02-03T09:39:40+10:30', P.unley, [{ to: P.norwood, mins: 5 }])]);
  const r = await get(DAY); expect(r.totals.spanMs / 1000).toBeCloseTo(44 * 60 + 40, 3); expect(r.totals.overlapping).toBe(3);
  await phone([drop(), trip('next', '2027-02-03T09:10:00+10:30', P.norwood, [{ to: P.unley, mins: 10 }])]);
  const q = await get(DAY); expect([q.totals.spanMs / M, q.totals.overlapping]).toEqual([20, 0]); expect(warnings(q).join()).not.toMatch(/overlap/);
});

test('a stops-only copy has no client names, addresses, trip titles, notes, private trips or positions in it', async () => {
  const TITLE = 'Visit at 12 Wattlebird Crescent', NOTE = 'Took Quillon to 7 Bottlebrush Lane', TRIP_NOTE = 'Gate code for Marguerite', JOB = 'Quillon mornings';
  await phone([{ ...drop(), title: TITLE, note: 'JOURNAL-NOTE' }, own(), { ...pick(), title: 'Marguerite home' }]);
  await w.saveClient({ id: 'c1', who: 'Quillon', start: at('03T09:00:00'), end: at('03T12:10:00'), there: 15 }, undefined, NOW);
  await w.saveClient({ id: 'c2', who: 'Marguerite', start: at('03T11:00:00'), end: at('03T13:00:00') }, undefined, NOW);
  await w.saveShift({ start: at('03T09:00:00'), end: at('03T13:00:00'), breakMs: 0, job: JOB }, NOW);
  await w.changePrefs((p) => ({ ...p, places: 'stops', name: 'Robin', shared: 'each' }));
  await w.changeTrip('drop', { note: TRIP_NOTE, job: JOB });
  await w.sortDrives([{ id: 'pick', span: [pick().start, pick().end], mark: { sort: 'with', who: ['Marguerite'] } }]);
  const shift = (await w.review('shift'))!.period.key, keys = [shift, DAY, WEEK, 'month:2027-02'];
  await w.changePrefs((p) => ({ ...p, notes: Object.fromEntries(keys.map((k) => [k, NOTE])) }));
  const BAD = /Quillon|Marguerite|Wattlebird|Bottlebrush|Gate code|JOURNAL|SECRET|swim|Unley|Norwood|Glenelg|Semaphore|10:15|-3[45]\.\d{3,}|138\.\d{3,}/i;
  for (const places of ['stops', 'none'] as const) {
    await w.changePrefs((p) => ({ ...p, places }));
    const f = await files(keys), raw = await Promise.all(keys.map(async (k) => { const r = await get(k), s = sheetOf(r, NOW); return htmlOf(s) + pdfOf(s) + csvOf(r, NOW); }));
    for (const [k, text] of [...Object.entries(f), ...raw.map((x, i): [string, string] => [`raw ${i}`, x])]) expect([places, k, text.match(BAD)?.[0]]).toEqual([places, k, undefined]);
    // each person still has a line of their own, with their own time, and the totals are the same
    for (const [k, text] of papers(f)) { expect([k, text]).toEqual([k, expect.stringContaining('Client 1')]); expect(text).toContain('Client 2'); }
    if (places === 'stops') expect(f[`${DAY} page`]).toContain('Stop 1 to Stop 2');
  }
  const bare = await get(DAY); await w.changePrefs((p) => ({ ...p, places: 'towns' })); let named = await get(DAY); expect(named.clients.map((c) => c.who)).toEqual(['Client 1', 'Client 2']); expect(named.note).toBe(NOTE); // places are one choice, initials another
  await w.changePrefs((p) => ({ ...p, initials: true })); named = await get(DAY);
  expect([named.extraMs, named.travelMs, named.clientMs, named.clients.map((c) => c.ms)]).toEqual([bare.extraMs, bare.travelMs, bare.clientMs, bare.clients.map((c) => c.ms)]);
  expect(named.clients.map((c) => c.who)).toEqual(['Quillon', 'Marguerite']); expect(named.note).toBe(NOTE);
  // everything typed is still on the phone, and the worker's own pages still have it
  await w.changePrefs((p) => ({ ...p, places: 'stops', initials: undefined })); const r = (await w.review('day', DAY))!;
  expect([r.prefs.notes![DAY], r.prefs.trips!.drop.note, r.prefs.clients!.map((c) => c.who).sort()]).toEqual([NOTE, TRIP_NOTE, ['Marguerite', 'Quillon']]);
  expect(r.all.trips.find((x) => x.id === 'drop')!.note).toBe(TRIP_NOTE);
});

test('every page and file says what it is not', async () => {
  await phone([drop(), pick()]);
  for (const [k, text] of papers(await files([(await w.review('shift'))!.period.key, DAY, WEEK, 'month:2027-02']))) expect([k, text]).toEqual([k, expect.stringContaining(NOT)]);
  await phone([]); await w.saveShift({ start: at('03T09:00:00'), end: at('03T13:00:00'), breakMs: 0 }, NOW); // hours and no trip
  for (const [k, text] of papers(await files([DAY, WEEK]))) expect([k, text]).toEqual([k, expect.stringContaining(NOT)]);
  const { readFileSync } = require('fs'), src = (f: string) => readFileSync(`${__dirname}/../../${f}`, 'utf8');
  for (const f of ['app/work-report/index.tsx', 'app/work-report/hours.tsx']) expect(src(f)).toContain('{NOT_A');
});

test('Client 1 is the same person in every report, for good', async () => {
  await phone([]); const visit = (who: string, d: string, id = who + d) => w.saveClient({ id, who, start: at(`${d}T09:00:00`), end: at(`${d}T10:00:00`) }, undefined, NOW + Number(d)), names = async (key: string) => (await get(key)).clients.map((c) => c.who);
  await visit('MS', '04'); await visit('AB', '02'); await visit('AB', '05'); await visit('MS', '09'); // MS was put in first, though AB's day is earlier
  expect([await names('day:2027-02-02'), await names('day:2027-02-04'), await names('day:2027-02-05'), await names('week:2027-02-08')]).toEqual([['Client 2'], ['Client 1'], ['Client 2'], ['Client 1']]);
  await w.removeClient('MS04'); await w.removeClient('MS09'); await visit('ZZ', '03'); expect(await names('day:2027-02-03')).toEqual(['Client 3']); // 1 isn't given away
  await visit('MS', '10'); expect(await names('day:2027-02-10')).toEqual(['Client 1']); expect(await names('month:2027-02')).toEqual(['Client 2', 'Client 3', 'Client 1']);
  await w.changePrefs((p) => ({ ...p, initials: true })); expect(await names('day:2027-02-02')).toEqual(['AB']); await w.changePrefs((p) => ({ ...p, initials: undefined }));
  // in the person's own export, and back on a new phone; damaged numbers are left behind
  const kept = JSON.parse(JSON.stringify(await w.reportPrefs())); expect(kept.clientNumbers).toMatchObject({ of: { MS: 1, AB: 2, ZZ: 3 }, to: 3 });
  await phone([]); await w.restoreWorkReport(kept); expect((await w.reportPrefs()).clientNumbers!.of).toEqual(kept.clientNumbers.of); expect(await names('day:2027-02-10')).toEqual(['Client 1']);
  await phone([]); await visit('QQ', '01'); await w.restoreWorkReport({ ...kept, clientNumbers: { of: { ...kept.clientNumbers.of, BAD: -1, WORSE: 'x' }, to: 'y' } }); // a phone that had already begun: its own stays, nobody shares
  const of = (await w.reportPrefs()).clientNumbers!.of; expect(of).toEqual({ QQ: 1, AB: 2, ZZ: 3, MS: 4 });
  // everything deleted: the names go, and a new person still isn't somebody's old number
  await w.forgetWorkHours(); expect(JSON.stringify(await w.reportPrefs()).replace(/"id":"[^"]*"/g, '')).not.toMatch(/QQ|AB|ZZ|MS/); await visit('NEW', '05'); expect(await names('day:2027-02-05')).toEqual(['Client 5']);
});
test('records from before there were numbers get theirs once, in the order they were put in', async () => {
  await phone([]); const { kvSet, kvGet } = require('../../data/db'), c = (who: string, d: string, entered: number) => ({ id: who, who, start: at(`${d}T09:00:00`), end: at(`${d}T10:00:00`), entered });
  await kvSet('work:report', { tz: TZ, places: 'towns', clients: [c('LATE', '02', 200), c('EARLY', '03', 100)] });
  expect((await get(WEEK)).clients.map((x) => x.who)).toEqual(['Client 2', 'Client 1']); expect((await kvGet('work:report', {})).clientNumbers).toMatchObject({ of: { EARLY: 1, LATE: 2 }, to: 2 });
  await w.saveShift({ start: at('02T09:00:00'), end: at('02T12:00:00'), breakMs: 0, job: 'Zoo' }, NOW); await w.saveShift({ start: at('03T09:00:00'), end: at('03T12:00:00'), breakMs: 0, job: 'Ark' }, NOW + 1); await w.changePrefs((p) => ({ ...p, places: 'stops' }));
  expect((await get(WEEK)).shifts.map((x) => x.job)).toEqual(['Job 1', 'Job 2']);
});
test('two hours or more with nothing in it: start and finish are left empty, and only offered', async () => {
  await phone([drop(), pick()]); const [g] = (await w.review('day', DAY))!.suggest; expect(g.gap).toEqual([drop().end, pick().start]); expect(g.early).toBeUndefined();
  await phone([drop(), trip('soon', '2027-02-03T11:00:00+10:30', P.norwood, [{ to: P.unley, mins: 10 }])]); expect((await w.review('day', DAY))!.suggest[0].gap).toBeNull();
  await phone([drop(), pick(), trip('eve', '2027-02-03T18:00:00+10:30', P.unley, [{ to: P.norwood, mins: 10 }])]); expect((await w.review('day', DAY))!.suggest[0]).toMatchObject({ early: true, gap: [pick().end, at('03T18:00:00')] });
  const src = (f: string) => require('fs').readFileSync(`${__dirname}/../../${f}`, 'utf8'); expect(src('app/work-report/index.tsx')).toMatch(/x\.gap \? \{ ask: '1' \}/); expect(src('app/work-report/hours.tsx')).toMatch(/from && !ask \?[\s\S]*to && !ask \?/);
});
