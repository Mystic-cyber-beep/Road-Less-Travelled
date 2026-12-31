import { TravelWay, cleanWay, restate, travelMs, wayFor, wayWords } from '../../core/workClients';
import { Report, bigOf, csvOf, htmlOf, payOf, payWords, sheetOf } from '../../core/workReport';
import { pdfOf } from '../../core/workPdf';
import { weekHtml, weekOf, weekPdf, weekRows } from '../../core/workWeek';
import { PLACE as P, trip } from './workDays';

/** How travel is paid, set up by the person: each way it can be, a change later, and travel saved before anybody was asked. Made-up people, public places. */
jest.mock('../../core/units', () => { const u = jest.requireActual('../../core/units'); u.setUnits('km'); return { ...u, deviceLocale: () => 'en-AU' }; });
const M = 60_000, TZ = 'Australia/Adelaide', at = (s: string) => Date.parse(`2027-02-${s}:00+10:30`), NOW = at('08T09:00'), WEEK = 'week:2027-02-01', WED = 'day:2027-02-03';
const pdfWords = (f: string) => [...f.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)].map((x) => x[1].replace(/\\(\d{3})/g, (_, o) => new TextDecoder('windows-1252').decode(Uint8Array.of(parseInt(o, 8)))).replace(/\\(.)/g, '$1')).join(' ').replace(/\s+/g, ' ');
const plain = (h: string) => h.replace(/<style>[\s\S]*?<\/style>/, '').replace(/&#39;/g, "'").replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
let w: typeof import('../workReport'), n = 0;
/** Wednesday: 9 to 4 with AB then CD, a drive there before the start, one in between, and one home after the finish. */
const drives = () => [
  trip('out', '2027-02-03T08:30:00+10:30', P.unley, [{ to: P.norwood, mins: 20 }]), trip('mid', '2027-02-03T12:15:00+10:30', P.norwood, [{ to: P.burnside, mins: 15 }]), trip('back', '2027-02-03T16:05:00+10:30', P.burnside, [{ to: P.unley, mins: 25 }]),
];
beforeEach(async () => {
  jest.resetModules(); require('expo-sqlite').__resetAll(); n = 0;
  w = require('../workReport'); const db = await require('../../data/db').getDb(), { store } = require('../../state/store');
  store.set({ purposePrefs: { work: true, ways: ['drive', 'people'] } });
  for (const x of drives()) {
    await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, activity, distance_m, purpose, updated_at) VALUES (?, ?, ?, ?, 'complete', 'driver', 'drive', 99, 'work', 0)", x.id, store.get().me.id, x.start, x.end);
    for (const p of x.fixes) await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES (?, ?, ?, ?, ?, ?, ?)', x.id, p.seg, p.t, p.lat, p.lon, p.acc, p.speed);
  }
  await w.changePrefs((p) => ({ ...p, tz: TZ, places: 'towns', initials: true }));
});
const shift = (a = '03T09:00', b = '03T16:00') => w.saveShift({ id: `s${++n}`, start: at(a), end: at(b), breakMs: 0 }, NOW);
const visit = (who: string, a: string, b: string, o: object = {}) => w.saveClient({ id: who.toLowerCase(), who, start: at(a), end: at(b), ...o }, undefined, NOW);
const sort = (all: Record<string, string[]>) => w.sortDrives(drives().filter((x) => all[x.id]).map((x) => ({ id: x.id, span: [x.start, x.end] as [number, number], mark: { sort: 'with' as const, who: all[x.id] } })));
const get = async (key = WEEK) => (await w.review(key.split(':')[0] as 'week', key))!.report;
/** Every page and every file of one report has these, word for word. */
function everywhere(r: Report, has: string[], not: RegExp = /NDIS(?! claim or proof of working hours)|\baward rate|\$\d|cents/i) {
  const s = sheetOf(r, NOW), wk = r.kind === 'week' ? weekOf(r, NOW) : null, csv = csvOf(r, NOW, wk ? weekRows(r, wk) : []).replace(/"/g, '');
  const all = [plain(htmlOf(s)), pdfWords(pdfOf(s)), csv, ...(wk ? [plain(weekHtml(wk)), pdfWords(weekPdf(wk))] : [])];
  for (const text of all) { for (const x of has) expect(text).toContain(x); expect(text).not.toMatch(not); }
  if (wk) expect(weekPdf(wk)).toContain('/Count 1 ');
  return { s, wk, csv, all };
}
const SET: TravelWay = { by: 'set', min: 25, per: 'way', hours: 'top' };

test('a set time each way, typed: on top it’s added, already in the hours it isn’t', async () => {
  await w.setTravelWay(SET); await shift(); await visit('AB', '03T09:00', '03T12:00', { there: 25, home: 25 }); await visit('CD', '03T13:00', '03T16:00', { home: 25 });
  for (const key of [WEEK, WED, 'month:2027-02', 'shift:s1']) {
    const r = await get(key); expect([r.travelMs / M, r.topMs / M, payOf(r)]).toEqual([75, 75, { worked: '7 h', again: null, travel: '1 h 15 min', total: '8 h 15 min', ms: 495 * M }]);
    everywhere(r, ['7 h worked + 1 h 15 min of travel = 8 h 15 min to pay.', 'The worker says travel is paid as a set time each way, not recorded driving, and is on top of the hours.']);
    expect(bigOf(r)).toContainEqual({ value: '8 h 15 min', label: 'to pay, with travel' });
  }
  const wk = weekOf(await get(), NOW); expect(wk.total).toEqual({ hours: '7 h', travel: '1 h 15 min', km: wk.total.km, pay: [['Travel, on top of the hours', '1 h 15 min'], ['Hours to pay', '8 h 15 min']] });
  expect(wk.days[0].clients.map((c) => [c.who, c.travel])).toEqual([['AB', '50 min'], ['CD', '25 min']]);
  // the same, already in them: shown, and nothing is added
  await w.setTravelWay({ ...SET, hours: 'in' }); await w.restateSaved(); const r = await get();
  expect([r.travelMs / M, r.topMs, payOf(r), weekOf(r, NOW).total.pay]).toEqual([75, 0, null, []]); everywhere(r, ['1 h 15 min', 'already in the hours, so nothing is added.'], /to pay/i);
});

test('one set time for the whole visit', async () => {
  await w.setTravelWay({ by: 'set', min: 40, per: 'visit', hours: 'top' }); await shift(); await visit('AB', '03T09:00', '03T12:00', { whole: 40 }); await visit('CD', '03T13:00', '03T16:00'); // not ticked: none
  const { s, csv } = everywhere(await get(), ['7 h worked + 40 min of travel = 7 h 40 min to pay.', 'a set time for each visit']);
  expect(s.days[0].clients).toContainEqual(['AB, travel', '40 min entered for the visit']); expect(csv).toMatch(/AB,2027-02-03,09:00,2027-02-03,12:00,180,3\.00,0,0,40,A set time for the visit, on top of the hours/);
});

test('the time really driven: from the drives they sorted, each counted once, and never the part already in the hours', async () => {
  await w.setTravelWay({ by: 'drove', hours: 'top' }); await shift(); await visit('AB', '03T09:00', '03T12:00'); await visit('CD', '03T13:00', '03T16:00');
  const before = await get(); expect([before.travelMs, payOf(before), before.toSortM > 1000]).toEqual([0, null, true]);
  everywhere(before, ['of driving isn’t sorted yet, so its time isn’t in the travel time.']); expect(weekOf(before, NOW).days[0].clients[0].travel).toBe('Not sorted yet');
  await sort({ out: ['AB'], mid: ['AB', 'CD'], back: ['CD'] });
  for (const key of [WEEK, WED]) {
    const r = await get(key); expect([r.travelMs / M, r.topMs / M, r.toSortM]).toEqual([60, 45, 0]); // 20, 15 and 25 minutes; the 15 was between 9 and 4
    expect(r.clients.map((c) => [c.who, c.travelMs / M])).toEqual([['AB', 35], ['CD', 40]]);
    everywhere(r, ['7 h worked + 45 min of travel = 7 h 45 min to pay.', 'the time driven, from the drives this phone recorded', 'only the rest is added', 'A drive for two clients is in each one’s travel time, and once in the total.']);
  }
  const one = await get('shift:s1'); expect([one.topMs, one.travelMs / M]).toEqual([0, 15]); expect(sheetOf(one, NOW).parts.flatMap((p) => p.notes).join(' ')).toContain('The drives before and after it are in the day’s report.');
  // names kept off: the same total, and nobody named
  await w.changePrefs((p) => ({ ...p, noClients: true })); const { all } = everywhere(await get(), ['7 h worked + 45 min of travel = 7 h 45 min to pay.', '1 h']); for (const t of all) expect(t).not.toMatch(/\bAB\b|\bCD\b/);
});

test('a drive half in the hours: only the half before them goes on top', async () => {
  await w.setTravelWay({ by: 'drove', hours: 'top' }); await shift('03T08:40', '03T16:00'); await visit('AB', '03T09:00', '03T12:00'); await sort({ out: ['AB'] });
  const r = await get(WED); expect([r.travelMs / M, r.topMs / M]).toEqual([20, 10]); everywhere(r, ['7 h 20 min worked + 10 min of travel = 7 h 30 min to pay.']);
});

test('by the kilometre, or not paid: the report says so, and works out no time and no money', async () => {
  await w.setTravelWay({ by: 'km' }); await shift(); await visit('AB', '03T09:00', '03T12:00'); await visit('CD', '03T13:00', '03T16:00', { travel: { by: 'none' } }); await sort({ out: ['AB'] });
  const r = await get(), { s } = everywhere(r, ['The worker says travel for AB is paid by the kilometre. The kilometres are shown, and no time or money is worked out from them.', 'The worker says travel for CD is not paid.'], /to pay\b|\$|\bcents\b/i);
  expect([r.travelMs, payOf(r)]).toEqual([0, null]); expect(s.parts.find((p) => /^Travel, as/.test(p.title))!.rows).toEqual([['AB', 'By the kilometre'], ['CD', 'Not paid']]);
  await w.changePrefs((p) => ({ ...p, noClients: true })); everywhere(await get(), ['paid by the kilometre', 'is not paid.'], /\bAB\b|\bCD\b/);
});

test('overlap and travel on top together: hours, overlap, travel and total', async () => {
  await w.setTravelWay(SET); await w.changePrefs((p) => ({ ...p, shared: 'each' })); await shift(); await visit('AB', '03T09:00', '03T13:00', { there: 25 }); await visit('CD', '03T11:00', '03T16:00', { home: 25 });
  for (const key of [WEEK, WED]) { const r = await get(key); expect(payWords(payOf(r)!)).toBe('7 h worked + 2 h of overlap paid again + 50 min of travel = 9 h 50 min to pay.'); everywhere(r, [payWords(payOf(r)!), 'Overlap, paid again', 'Travel, on top of the hours', 'Hours to pay']); }
  const { textWidth } = require('../../core/pdf'); for (const label of ['to pay, all together', 'to pay, with overlap', 'to pay, with travel']) expect(textWidth(label, 9)).toBeLessThan(110); // it fits its box on the one-page week
  expect(bigOf(await get())).toContainEqual({ value: '9 h 50 min', label: 'to pay, all together' });
  expect(csvOf(await get(), NOW)).toMatch(/420,7\.00,120,50,590,9\.83,/);
});

test('one client, or one visit, can be paid another way', async () => {
  await w.setTravelWay(SET); await w.setTravelWay({ by: 'none' }, 'CD'); await shift(); await visit('AB', '03T09:00', '03T11:00', { there: 25 }); await visit('CD', '03T11:00', '03T13:00'); await visit('EF', '03T14:00', '03T16:00', { travel: { by: 'set', min: 90, per: 'visit', hours: 'in' }, whole: 90 });
  const p = await w.reportPrefs(); expect(p.clients!.map((c) => c.travel?.by)).toEqual(['set', 'none', 'set']); expect([wayFor(p, 'CD'), wayFor(p, 'EF')]).toEqual([{ by: 'none' }, SET]);
  const r = await get(); expect([r.travelMs / M, r.topMs / M]).toEqual([115, 25]); everywhere(r, ['7 h worked + 25 min of travel = 7 h 25 min to pay.', 'travel for AB is paid as a set time each way', 'travel for CD is not paid', 'travel for EF is paid as a set time for each visit']);
  await w.setTravelWay(null, 'CD'); expect(wayFor(await w.reportPrefs(), 'CD')).toEqual(SET);
});

test('a change later moves nothing already saved, until they ask for it', async () => {
  await w.setTravelWay(SET); await shift(); await visit('AB', '03T09:00', '03T12:00', { there: 25 }); await sort({ out: ['AB'] }); const was = await get(), a = [sheetOf(was, NOW), weekOf(was, NOW), csvOf(was, NOW)];
  expect(w.visitsBehind(await w.reportPrefs())).toBe(0);
  for (const way of [{ by: 'drove', hours: 'top' }, { by: 'km' }, { by: 'none' }, { ...SET, min: 60, hours: 'in' }] as TravelWay[]) { await w.setTravelWay(way); const r = await get(); expect([sheetOf(r, NOW), weekOf(r, NOW), csvOf(r, NOW)]).toEqual(a); expect(w.visitsBehind(await w.reportPrefs())).toBe(1); }
  // opened and saved again: still as it was
  await visit('AB', '03T09:00', '03T12:30', { there: 25 }); expect((await w.reportPrefs()).clients![0].travel).toEqual(SET);
  await w.setTravelWay({ by: 'drove', hours: 'top' }); await w.restateSaved(); expect([(await get()).travelMs / M, w.visitsBehind(await w.reportPrefs())]).toEqual([20, 0]);
});

test('travel from before they were asked keeps its line and its words, and is added to nothing', async () => {
  await w.changePrefs((p) => ({ ...p, travel: { AB: 45 } })); await shift(); await visit('AB', '03T09:00', '03T12:00', { there: 45, home: 45 }); await visit('CD', '03T13:00', '03T16:00');
  const r = await get(), a = [sheetOf(r, NOW), weekOf(r, NOW), csvOf(r, NOW)]; expect([r.clients[0].travelMs / M, r.topMs, payOf(r), r.travelUsed]).toEqual([90, 0, null, [{ way: 'old', who: ['AB'] }]]);
  everywhere(r, ['1 h 30 min', 'Travel time is a set figure for each client'], /to pay|The worker says travel/);
  await w.setTravelWay(SET); const p = await w.reportPrefs(), q = await get(); expect([sheetOf(q, NOW), weekOf(q, NOW), csvOf(q, NOW)]).toEqual(a);
  expect(wayFor(p, 'AB')).toEqual({ ...SET, min: 45 }); // the figure typed for AB is still AB's
  // beside a new one, each is said on its own
  await visit('EF', '03T12:00', '03T13:00', { there: 25 }); everywhere(await get(), ['Some travel time for AB is a set figure with nothing said about how it’s paid. It isn’t added to the hours.', '7 h worked + 25 min of travel = 7 h 25 min to pay.']);
  await w.restateSaved(); expect((await get()).topMs / M).toBe(115); expect((await w.reportPrefs()).clients!.find((c) => c.who === 'CD')!.travel).toBeUndefined(); // had none, has none
});

test('travel on a day with no hours entered waits: it’s in no total, and the report says so', async () => {
  await w.setTravelWay(SET); await shift(); await visit('AB', '03T09:00', '03T12:00', { there: 25 }); await visit('CD', '04T09:00', '04T12:00', { there: 25 });
  const r = await get(), wk = weekOf(r, NOW); expect([r.travelMs / M, r.topMs / M, r.waitMs / M]).toEqual([50, 25, 25]); expect(wk.sums.days.reduce((t, d) => t + d.payMs, 0)).toBe(wk.sums.payMs);
  everywhere(r, ['7 h worked + 25 min of travel = 7 h 25 min to pay.', '25 min of travel is on top of hours that aren’t entered yet, so it isn’t in a total.']);
});

test('ticked with the hours, kept in a backup, and only what it should be comes back', async () => {
  await visit('AB', '03T09:00', '03T12:00'); await w.setTravelWay(SET); await w.setTravelWay({ by: 'km' }, 'CD'); await w.tickTravel({ ab: { there: 25, way: SET } });
  const p = await w.reportPrefs(); expect(p.clients![0]).toMatchObject({ there: 25, travel: SET });
  await require('../../data/db').kvSet('work:report', {}); await w.restoreWorkReport({ ...p, travelFor: { ...p.travelFor, X: { by: 'gold' }, Y: { by: 'set', min: -4, per: 'way', hours: 'top' } } });
  const back = await w.reportPrefs(); expect([back.travelPaid, back.travelFor, back.clients]).toEqual([SET, { CD: { by: 'km' } }, p.clients]);
  await w.forgetWorkHours(); const left = await w.reportPrefs(); expect([left.travelPaid, left.travelFor, left.clients]).toEqual([SET, undefined, undefined]);
  expect([cleanWay({ by: 'drove' }), cleanWay({ by: 'set', min: 601, per: 'way', hours: 'in' }), cleanWay(null)]).toEqual([undefined, undefined, undefined]);
});

test('the words, and one way turned into another', () => {
  expect([SET, { by: 'drove', hours: 'in' }, { by: 'km' }, { by: 'none' }].map((x) => wayWords(x as TravelWay))).toEqual(['25 min each way, on top of your hours', 'The time you really drove, already in your hours', 'By the kilometre', 'It isn’t paid']);
  const c = { id: '1', who: 'AB', start: 0, end: 1, entered: 0, there: 45 }, whole: TravelWay = { by: 'set', min: 40, per: 'visit', hours: 'in' };
  expect([restate(c, whole), restate({ ...c, there: undefined, whole: 40 }, SET), restate(c, undefined)].map(travelMs)).toEqual([40 * M, 50 * M, 45 * M]);
  expect(restate(c, { by: 'km' })).toEqual({ id: '1', who: 'AB', start: 0, end: 1, entered: 0, travel: { by: 'km' } });
});
