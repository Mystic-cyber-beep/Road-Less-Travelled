import { csvOf, htmlOf, sheetOf } from '../../core/workReport';
import { weekHtml, weekOf } from '../../core/workWeek';
import { PLACE as P, trip } from './workDays';

/** Who is who: a client renamed, the same initials typed another way, what is deleted and what stays, and numbers from another phone. Made-up people, public places. */
jest.mock('../../core/units', () => { const u = jest.requireActual('../../core/units'); u.setUnits('km'); return { ...u, deviceLocale: () => 'en-AU' }; });
jest.mock('expo-sharing', () => ({ isAvailableAsync: async () => true, shareAsync: async () => {} }));
const mockMail: any[] = [];
jest.mock('expo-mail-composer', () => ({ isAvailableAsync: async () => true, composeAsync: async (m: any) => { mockMail.push(m); } }), { virtual: true });
const M = 60_000, H = 60 * M, TZ = 'Australia/Adelaide', at = (s: string) => Date.parse(`2027-02-${s}:00+10:30`), NOW = at('08T09:00'), DAY = 'day:2027-02-03', WEEK = 'week:2027-02-01', KM = { by: 'km' } as const;
const drive = () => trip('d1', '2027-02-03T09:00:00+10:30', P.unley, [{ to: P.norwood, mins: 10 }]), later = () => trip('d2', '2027-02-03T12:00:00+10:30', P.norwood, [{ to: P.unley, mins: 10 }]);
let w: typeof import('../workReport'), db: typeof import('../../data/db');
async function phone(trips = [drive(), later()]) {
  jest.resetModules(); require('expo-sqlite').__resetAll(); mockMail.length = 0;
  w = require('../workReport'); db = require('../../data/db'); const d = await db.getDb(), { store } = require('../../state/store');
  store.set({ purposePrefs: { work: true, ways: ['drive', 'people'] } });
  for (const x of trips) {
    await d.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, activity, distance_m, purpose, updated_at) VALUES (?, ?, ?, ?, 'complete', 'driver', 'drive', 99, 'work', 0)", x.id, store.get().me.id, x.start, x.end);
    for (const p of x.fixes) await d.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES (?, ?, ?, ?, ?, ?, ?)', x.id, p.seg, p.t, p.lat, p.lon, p.acc, p.speed);
  }
  await w.changePrefs((p) => ({ ...p, tz: TZ }));
}
const visit = (id: string, who: string, a = '03T09:00', b = '03T12:00', more: object = {}, limit?: any, same?: boolean) => w.saveClient({ id, who, start: at(a), end: at(b), ...more }, limit, NOW, same);
const get = async (key = DAY) => (await w.review(key.split(':')[0] as 'day', key))!.report;
const of = async () => (await w.reportPrefs()).clientNumbers?.of;
const mark = (id: string, who: string[]) => { const x = id === 'd1' ? drive() : later(); return w.sortDrives([{ id, span: [x.start, x.end], mark: { sort: 'with', who } }]); };

test('renamed, the same person keeps their number, drives, travel and limit, on every visit', async () => {
  await phone(); await visit('a', 'AB', '03T09:00', '03T10:00', {}, { hours: 6, per: 'week' }); await visit('b', 'AB', '03T11:00', '03T12:00'); await visit('z', 'ZZ', '03T14:00', '03T15:00');
  await w.setTravelWay(KM, 'AB'); await mark('d1', ['AB', 'ZZ']);
  const cal = require('../workCalendar') as typeof import('../workCalendar'); await cal.addToCheck(['AB', 'ZZ'].map((who, i) => ({ key: who, who, start: at('04T09:00') + i, end: at('04T10:00') })));
  await visit('a', 'ABC', '03T09:00', '03T10:00', {}, undefined, true);
  const p = await w.reportPrefs(); expect(p.clients!.map((c) => c.who)).toEqual(['ABC', 'ABC', 'ZZ']); expect([p.limits, p.travelFor, p.trips!.d1.drives![0].who]).toEqual([{ ABC: { hours: 6, per: 'week' } }, { ABC: KM }, ['ABC', 'ZZ']]);
  expect((await cal.calendarPrefs()).check.map((x) => x.who)).toEqual(['ABC', 'ZZ']); // a time still waiting to be checked is theirs too
  expect(await of()).toEqual({ ABC: 1, ZZ: 2 }); expect((await get()).clients.map((c) => [c.who, c.ms / H, c.drive.drives])).toEqual([['Client 1', 2, 1], ['Client 2', 1, 1]]);
});
test('renamed because it was somebody else: only that visit moves, and everything of the first one stays theirs', async () => {
  await phone(); await visit('a', 'AB', '03T09:00', '03T10:00', {}, { hours: 6, per: 'week' }); await visit('b', 'AB', '03T11:00', '03T12:00'); await w.setTravelWay(KM, 'AB'); await mark('d1', ['AB']);
  await visit('a', 'QR', '03T09:00', '03T10:00', {}, undefined, false);
  const p = await w.reportPrefs(); expect(p.clients!.map((c) => c.who)).toEqual(['QR', 'AB']); expect([Object.keys(p.limits!), Object.keys(p.travelFor!), p.trips!.d1.drives![0].who]).toEqual([['AB'], ['AB'], ['AB']]); expect(await of()).toEqual({ AB: 1, QR: 2 });
  await visit('b', 'QR', '03T11:00', '03T12:00', {}, undefined, true); expect(await of()).toEqual({ AB: 1, QR: 2 }); // a name somebody has already: that visit was with them, and nobody is joined
  expect((await w.reportPrefs()).trips!.d1.drives![0].who).toEqual(['AB']);
});

test('capitals and stray spaces don’t make somebody new, and their overlap isn’t paid twice', async () => {
  await phone(); await w.changePrefs((p) => ({ ...p, shared: 'each' })); await w.saveShift({ start: at('03T09:00'), end: at('03T15:00'), breakMs: 0 }, NOW);
  await visit('a', 'Mrs J', '03T09:00', '03T11:00'); await visit('b', '  mrs   j ', '03T12:00', '03T13:00'); expect((await w.reportPrefs()).clients!.map((c) => c.who)).toEqual(['Mrs J', 'Mrs J']); expect(await of()).toEqual({ 'Mrs J': 1 });
  await expect(visit('c', 'MRS J', '03T10:00', '03T12:30')).rejects.toThrow('client'); expect((await get()).extraMs).toBe(0);
  await visit('b', 'MRS J', '03T12:00', '03T13:00'); expect((await w.reportPrefs()).clients!.map((c) => c.who)).toEqual(['MRS J', 'MRS J']); expect(await of()).toEqual({ 'MRS J': 1 }); // spelt another way on purpose: the same person, everywhere
});
const old = async () => { await phone(); await db.kvSet('work:report', { tz: TZ, shared: 'each', shifts: [{ id: 's', start: at('03T09:00'), end: at('03T15:00'), breakMs: 0, entered: 1 }], limits: { ab: { hours: 5, per: 'week' } }, trips: { d1: { drives: [{ span: [drive().start, drive().end], sort: 'with', who: ['AB', 'ab'] }] } },
  clients: [{ id: 'a', who: 'AB', start: at('03T09:00'), end: at('03T12:00'), entered: 1 }, { id: 'b', who: 'ab', start: at('03T11:00'), end: at('03T14:00'), entered: 2 }] }); };
test('two spellings already saved: never joined without asking, never paid twice until they answer', async () => {
  await old(); let r = (await w.review('day', DAY))!; expect(r.twins).toEqual([['AB', 'ab']]); expect(r.prefs.clients!.map((c) => c.who)).toEqual(['AB', 'ab']);
  expect([r.report.extraMs, r.report.shared, r.report.clientMs / H]).toEqual([0, [], 5]);
  await w.samePerson(['AB', 'ab']); r = (await w.review('day', DAY))!; const p = r.prefs; expect(r.twins).toEqual([]);
  expect([p.clients!.map((c) => c.who), p.limits, p.trips!.d1.drives![0].who, await of()]).toEqual([['AB', 'AB'], { AB: { hours: 5, per: 'week' } }, ['AB'], { AB: 1 }]); expect([r.report.extraMs, r.report.clients[0].ms / H]).toEqual([0, 5]); expect(weekOf(await get(WEEK), NOW).days[0].clients[0].hours).toBe('5 h'); // each minute once in the day too
  await visit('z', 'ZZ', '03T14:00', '03T15:00'); expect((await of())!.ZZ).toBe(3); // the number that was joined isn't given to somebody new
  await old(); await w.review('day', DAY); await w.twoPeople(['AB', 'ab']); r = (await w.review('day', DAY))!; expect(r.twins).toEqual([]); expect([r.report.extraMs / H, r.report.clients.map((c) => c.who)]).toEqual([1, ['Client 1', 'Client 2']]);
  const kept = JSON.parse(JSON.stringify(await w.reportPrefs())); await phone(); await w.restoreWorkReport(kept); expect((await w.review('day', DAY))!.twins).toEqual([]);
});

test('every journey deleted: hours and client times typed by hand stay, with who they were for. Work hours have their own delete', async () => {
  await phone(); await w.saveShift({ id: 's', start: at('03T09:00'), end: at('03T15:00'), breakMs: 0, job: 'Mornings' }, NOW); await visit('a', 'AB', '03T09:00', '03T12:00', {}, { hours: 6, per: 'week' }); await visit('b', 'CD', '04T09:00', '04T10:00'); await w.removeClient('b'); await mark('d1', ['AB', 'ONLYDRIVE']);
  await w.changeTrip('d1', { note: 'about the trip' }); await w.changePrefs((p) => ({ ...p, notes: { [DAY]: 'about the day', 'day:2027-01-01': 'a day with only trips' } }));
  await require('../dataExport').deleteAllJourneys(); let p = await w.reportPrefs();
  expect([p.shifts!.length, p.clients!.map((c) => c.who), p.limits, p.notes, p.trips]).toEqual([1, ['AB'], { AB: { hours: 6, per: 'week' } }, { [DAY]: 'about the day' }, undefined]);
  expect([p.clientNumbers!.of, p.clientNumbers!.to, p.jobNumbers!.of]).toEqual([{ AB: 1 }, 3, { Mornings: 1 }]); expect(JSON.stringify(p)).not.toMatch(/ONLYDRIVE|about the trip|only trips/);
  expect((await get()).clients.map((c) => [c.who, c.ms / H])).toEqual([['Client 1', 3]]);
  // and the other way round: the hours go, the journeys and what they were for stay
  await phone(); await w.saveShift({ start: at('03T09:00'), end: at('03T15:00'), breakMs: 0 }, NOW); await visit('a', 'AB'); await w.setTravelWay(KM, 'AB'); await mark('d1', ['AB']); await w.forgetWorkHours();
  p = await w.reportPrefs(); expect([p.shifts, p.clients, p.trips!.d1.drives![0].sort]).toEqual([undefined, undefined, 'with']); expect(JSON.stringify(p)).not.toMatch(/"AB"/); expect((await get()).trips).toHaveLength(2);
  await visit('n', 'NEW'); expect(await of()).toEqual({ NEW: 2 });
  await db.wipePersonalData(); /* what deleting everything does */ expect(await w.reportPrefs()).toEqual({});
  const src = require('fs').readFileSync(`${__dirname}/../../app/privacy.tsx`, 'utf8'); expect(src).toContain('Your typed work hours stay'); expect(src).toContain('title="Delete my work hours"');
});

test('a file from another phone never gives a new name a number at or below the highest already given here', async () => {
  await phone(); for (const [i, x] of ['P1', 'P2', 'P3'].entries()) await visit(x, x, `0${i + 1}T09:00`, `0${i + 1}T10:00`); const theirs = JSON.parse(JSON.stringify(await w.reportPrefs()));
  // here: five given, only two names still known
  await phone(); for (const x of ['A', 'B', 'C', 'D', 'E']) await visit(x, x, '03T09:00', '03T10:00'); for (const x of ['C', 'D', 'E']) await w.removeClient(x); await require('../dataExport').deleteAllJourneys(); const mine = JSON.parse(JSON.stringify(await w.reportPrefs()));
  expect(await of()).toEqual({ A: 1, B: 2 }); await w.restoreWorkReport(theirs); const got = (await of())!; expect([got.A, got.B]).toEqual([1, 2]); expect(Math.min(got.P1, got.P2, got.P3)).toBe(6); expect(new Set(Object.values(got)).size).toBe(5);
  // this phone's own file, after its names were deleted: everybody has their own number again
  await phone(); for (const x of ['A', 'B', 'C']) await visit(x, x, '03T09:00', '03T10:00'); const own = JSON.parse(JSON.stringify(await w.reportPrefs())); await w.forgetWorkHours(); await w.restoreWorkReport(own); expect(await of()).toEqual({ A: 1, B: 2, C: 3 });
  // a new phone takes them all, and knows its own again even after that
  await phone(); await w.restoreWorkReport(own); expect(await of()).toEqual({ A: 1, B: 2, C: 3 }); await visit('D', 'D', '04T09:00', '04T10:00'); await w.forgetWorkHours(); await w.restoreWorkReport(own); expect(await of()).toEqual({ A: 1, B: 2, C: 3 });
  await visit('F', 'F', '05T09:00', '05T10:00'); expect((await of())!.F).toBe(5); expect(mine.clientNumbers.to).toBe(5);
});
test('a file never switches initials on', async () => {
  await phone(); await w.restoreWorkReport({ initials: true, places: 'towns' }); expect((await w.reportPrefs()).initials).toBeUndefined(); expect((await w.reportPrefs()).places).toBe('towns');
  await w.changePrefs((p) => ({ ...p, initials: true })); await w.restoreWorkReport({ initials: false }); expect((await w.reportPrefs()).initials).toBe(true);
});
test('the time between trips says only what is true, and the email itself says what the report isn’t', async () => {
  await phone(); const r = await get(), k = await get(WEEK);
  for (const text of [htmlOf(sheetOf(r, NOW)), csvOf(r, NOW), weekHtml(weekOf(k, NOW)), csvOf(k, NOW)]) { expect(text).toMatch(/no work trip in this report/i); expect(text).not.toMatch(/not recorded|not classified/i); }
  w.approve(r, 'day', DAY); expect(await w.emailReport('robin@example.com', 'pdf', NOW)).toBe('opened'); expect(mockMail[0].body).toContain('This is not a timesheet, payroll record, NDIS claim or proof of working hours.');
});
test('work hours deleted, then a backup put back: who was on each drive comes back too, and nothing said since is changed', async () => {
  await phone(); await visit('a', 'AB'); await mark('d1', ['AB']); await mark('d2', ['AB', 'CD']); const file = JSON.parse(JSON.stringify(await w.reportPrefs()));
  await w.forgetWorkHours(); await w.changeTrip('d1', { note: 'since' }); await mark('d2', ['ZZ']); await w.restoreWorkReport(file);
  let t = (await w.reportPrefs()).trips!; expect([t.d1.drives!.map((d) => [d.sort, d.who]), t.d1.note, t.d2.drives![0].who]).toEqual([[['with', ['AB']]], 'since', ['ZZ']]); expect((await of())!.AB).toBe(1);
  // sorted another way since: that is their answer, and nobody is put on it
  await w.forgetWorkHours(); const x = drive(); await w.sortDrives([{ id: 'd1', span: [x.start, x.end], mark: { sort: 'home' } }]); await w.restoreWorkReport(file);
  t = (await w.reportPrefs()).trips!; expect([t.d1.drives!.map((d) => [d.sort, d.who]), t.d2.drives![0].who]).toEqual([[['home', undefined]], ['AB', 'CD']]);
});
test('two people alike but for capitals: a third way to type it asks which, and is never given to one of them', async () => {
  await old(); await w.twoPeople(['AB', 'ab']); const N = require('../../core/workNames') as typeof import('../../core/workNames'), before = await w.reportPrefs();
  await expect(visit('c', 'Ab', '05T09:00', '05T10:00')).rejects.toThrow('which'); await expect(visit('a', ' aB ', '03T09:00', '03T10:00')).rejects.toThrow('which'); expect(await w.reportPrefs()).toEqual(before);
  await visit('c', ' ab ', '05T09:00', '05T10:00'); expect((await w.reportPrefs()).clients!.map((c) => c.who)).toEqual(['AB', 'ab', 'ab']); // typed just as one of them is
  expect([N.whichOf(before, 'Ab'), N.whichOf(before, 'AB'), N.whichOf(before, 'ZZ')]).toEqual([['AB', 'ab'], [], []]);
  await w.samePerson(['AB', 'ab']); await visit('d', 'Ab', '06T09:00', '06T10:00'); expect(new Set((await w.reportPrefs()).clients!.map((c) => c.who)).size).toBe(1); // one person: nothing to ask
});
