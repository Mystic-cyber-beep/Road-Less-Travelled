import { sharedExtra } from '../../core/workClients';
import { bigOf, csvOf, htmlOf, payOf, payWords, sheetOf, shiftLine } from '../../core/workReport';
import { pdfOf } from '../../core/workPdf';
import { weekHtml, weekOf, weekPdf, weekRows } from '../../core/workWeek';

/** Two clients at once, when the worker is paid for both: what was worked, the overlap again, and the total, the same everywhere. Made-up people only. */
jest.mock('../../core/units', () => { const u = jest.requireActual('../../core/units'); u.setUnits('km'); return { ...u, deviceLocale: () => 'en-AU' }; });
const H = 3600_000, M = 60_000, TZ = 'Australia/Adelaide', at = (s: string) => Date.parse(`2027-02-${s}:00+10:30`), NOW = at('08T09:00');
const pdfWords = (f: string) => [...f.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)].map((x) => x[1].replace(/\\(\d{3})/g, (_, o) => new TextDecoder('windows-1252').decode(Uint8Array.of(parseInt(o, 8)))).replace(/\\(.)/g, '$1')).join(' ').replace(/\s+/g, ' ');
const plain = (h: string) => h.replace(/<style>[\s\S]*?<\/style>/, '').replace(/&#39;/g, "'").replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
let w: typeof import('../workReport'), n = 0;
beforeEach(async () => {
  jest.resetModules(); require('expo-sqlite').__resetAll(); n = 0;
  w = require('../workReport'); await require('../../data/db').getDb();
  require('../../state/store').store.set({ purposePrefs: { work: true, ways: ['drive', 'people'] } });
  await w.changePrefs((p) => ({ ...p, tz: TZ, places: 'towns', initials: true }));
});
const shift = (a: string, b: string, brk = 0) => w.saveShift({ id: `s${++n}`, start: at(a), end: at(b), breakMs: brk * M }, NOW);
const client = (who: string, a: string, b: string, id?: string) => w.saveClient({ id, who, start: at(a), end: at(b) }, undefined, NOW);
const says = (shared: 'once' | 'each') => w.changePrefs((p) => ({ ...p, shared }));
const get = async (kind: 'shift' | 'day' | 'week' | 'month', key?: string) => (await w.review(kind, key))!.report;
const four = async (day: string, id: string) => Promise.all([get('week', 'week:2027-02-01'), get('day', `day:2027-02-${day}`), get('month', 'month:2027-02'), get('shift', `shift:${id}`)]);
/** Every page and file of one report prints the same worked, again and total; the kilometres and travel never move. */
function everywhere(r: Awaited<ReturnType<typeof get>>, worked: string, again: string, total: string) {
  const words = `${worked} worked + ${again} of overlap paid again = ${total} to pay.`, s = sheetOf(r, NOW), wk = r.kind === 'week' ? weekOf(r, NOW) : null;
  expect(payWords(payOf(r)!)).toBe(words);
  expect(bigOf(r).slice(-2)).toEqual([{ value: worked, label: 'of work, entered' }, { value: total, label: 'to pay, with overlap' }]);
  const csv = csvOf(r, NOW, wk ? weekRows(r, wk) : []);
  for (const text of [plain(htmlOf(s)), pdfWords(pdfOf(s)), ...(wk ? [plain(weekHtml(wk)), pdfWords(weekPdf(wk))] : [])]) { expect(text).toContain(words); expect(text).toContain(`Overlap, paid again ${again}`); expect(text).toContain(`Hours to pay ${total}`); }
  expect(csv).toContain(words); expect(csv).toContain(`"Overlap, paid again",${again}\r\n`); expect(csv).toContain(`Hours to pay,${total}\r\n`);
  if (wk) { expect(wk.pay).toBe(words); expect(wk.big.slice(0, 2)).toEqual([{ value: worked, label: 'hours worked' }, { value: total, label: 'to pay, with overlap' }]); expect(wk.total).toMatchObject({ hours: worked, pay: [['Overlap, paid again', again], ['Hours to pay', total]] }); }
  for (const text of [htmlOf(s), csv]) expect(text).not.toMatch(/NDIS(?! claim or proof of working hours)|\baward rate|\$\d/i);
}
/** The made-up week of the pictures: 7 h, 7 h with two clients overlapping, and 4 h after a break. */
const madeUp = async () => {
  await shift('01T09:00', '01T16:00'); await shift('03T09:00', '03T16:00'); await shift('04T09:30', '04T14:00', 30);
  await client('AB', '01T09:30', '01T15:30'); await client('AB', '03T09:30', '03T13:15', 'ab'); await client('CD', '03T10:05', '03T15:30', 'cd'); await client('CD', '04T10:00', '04T13:30');
};

test('nobody is assumed to be one or the other: it asks when two clients first overlap, and counts once until they say', async () => {
  await shift('03T09:00', '03T16:00'); await client('AB', '03T09:30', '03T13:15'); expect((await get('week')).askShared).toBe(false);
  await client('CD', '03T13:15', '03T15:30', 'cd'); expect((await get('week')).askShared).toBe(false); // one after the other
  await client('CD', '03T10:05', '03T15:30', 'cd');
  const r = await get('week'); expect([r.askShared, r.extraMs, weekOf(r, NOW).pay, weekOf(r, NOW).total.hours]).toEqual([true, 0, null, '7 h']);
  await w.changePrefs((p) => ({ ...p, noClients: true })); expect((await get('week')).askShared).toBe(true); // names kept off, still theirs to answer
  await says('once'); expect((await get('week')).askShared).toBe(false);
  await says('each'); expect((await get('week')).askShared).toBe(false);
});

test('18 h worked and 3 h 10 min again is 21 h 10 min, on the week, the day, the month, the shift and in every file', async () => {
  await madeUp(); await says('each');
  const [week, day, month, one] = await four('03', 's2');
  everywhere(week, '18 h', '3 h 10 min', '21 h 10 min'); everywhere(month, '18 h', '3 h 10 min', '21 h 10 min');
  everywhere(day, '7 h', '3 h 10 min', '10 h 10 min'); everywhere(one, '7 h', '3 h 10 min', '10 h 10 min');
  expect(shiftLine(day.shifts[0], TZ).sub).toBe('7 h · no unpaid break · 3 h 10 min of overlap paid again, so 10 h 10 min to pay');
  // a day with no overlap has only its hours, and the days add up to the week
  const wk = weekOf(week, NOW); expect(wk.days.map((d) => [d.hours, d.notes.some((x) => /to pay/.test(x))])).toEqual([['7 h', false], ['7 h', true], ['4 h', false]]);
  expect(sheetOf(week, NOW).table!.rows.map((x) => x.slice(-3))).toEqual([['7 h', 'None', '7 h'], ['7 h', '3 h 10 min', '10 h 10 min'], ['4 h', 'None', '4 h']]);
});

test('changing the answer later: once is today’s figures again, and no other figure moves', async () => {
  await madeUp(); const before = await get('week'), a = weekOf(before, NOW);
  await says('each'); const both = await get('week'), b = weekOf(both, NOW);
  expect([both.totals, both.travelMs, both.drives, b.sums.meters, b.clients, b.total.hours]).toEqual([before.totals, before.travelMs, before.drives, a.sums.meters, a.clients, a.total.hours]);
  await says('once'); const once = await get('week');
  expect([weekOf(once, NOW), sheetOf(once, NOW), csvOf(once, NOW)]).toEqual([a, sheetOf(before, NOW), csvOf(before, NOW)]);
  // what was looked over before the answer changed can't be sent as if it were still the same
  w.approve(both, 'week', 'week:2027-02-01', true); expect(await w.shareReport(both, 'week', 'week:2027-02-01', 'week', NOW)).toBe('changed');
});

test('three at once is paid three times, and a client seen twice isn’t two clients', async () => {
  await shift('03T09:00', '03T16:00'); await client('AB', '03T09:00', '03T13:00'); await client('CD', '03T10:00', '03T14:00'); await client('EF', '03T11:00', '03T12:00'); await client('AB', '03T14:00', '03T16:00'); await says('each');
  everywhere(await get('day'), '7 h', '4 h', '11 h'); // two for 10 to 1, and a third for 11 to 12
  expect(sharedExtra([{ who: 'A', start: 0, end: 4 }, { who: 'A', start: 1, end: 3 }], [{ start: 0, end: 9 }])).toBe(0);
});

test('an unpaid break comes off once, however many clients were on', async () => {
  await shift('03T09:00', '03T16:00', 45); await client('AB', '03T09:00', '03T13:00'); await client('CD', '03T11:00', '03T16:00'); await says('each');
  everywhere(await get('day'), '6 h 15 min', '2 h', '8 h 15 min');
});

test('an overlap across midnight counts whole, on the day the shift started', async () => {
  await shift('03T20:00', '04T02:00'); await client('AB', '03T21:00', '04T01:00'); await client('CD', '03T23:00', '04T02:00'); await says('each');
  const [week, day] = await four('03', 's1'); everywhere(week, '6 h', '2 h', '8 h'); everywhere(day, '6 h', '2 h', '8 h');
  expect(week.days.map((d) => [d.day, d.extraMs / H])).toEqual([['2027-02-03', 2]]);
  // on past the finish: only what was inside the hours
  await client('GH', '04T01:30', '04T04:00'); everywhere(await get('week'), '6 h', '2 h 30 min', '8 h 30 min');
});

test('two shifts in a day each keep their own overlap', async () => {
  await shift('03T08:00', '03T12:00'); await shift('03T14:00', '03T18:00'); await client('AB', '03T09:00', '03T17:00'); await client('CD', '03T11:00', '03T15:00'); await says('each');
  const r = await get('day'); expect(r.shifts.map((x) => x.extraMs / H)).toEqual([1, 1]); everywhere(r, '8 h', '2 h', '10 h'); // the gap between shifts isn't work
});

test('a client’s time changed or taken out changes the overlap with it', async () => {
  await madeUp(); await says('each');
  await client('CD', '03T12:15', '03T15:30', 'cd'); everywhere(await get('week'), '18 h', '1 h', '19 h');
  await w.removeClient('cd'); const r = await get('week'); expect([r.extraMs, payOf(r), weekOf(r, NOW).pay, weekOf(r, NOW).big[0]]).toEqual([0, null, null, { value: '18 h', label: 'hours' }]);
});

test('names kept off the report: the same total, with how it is made up and nobody named', async () => {
  await madeUp(); await says('each'); await w.changePrefs((p) => ({ ...p, noClients: true }));
  const r = await get('week'); everywhere(r, '18 h', '3 h 10 min', '21 h 10 min'); expect(JSON.stringify([sheetOf(r, NOW), weekOf(r, NOW)])).not.toMatch(/\bAB\b|\bCD\b/);
});

test('with no hours entered there is no total to pay, and time with two clients isn’t shown as longer than it was', async () => {
  await client('AB', '03T09:00', '03T13:00'); await client('CD', '03T11:00', '03T16:00'); await says('each');
  const r = await get('day'); expect([payOf(r), bigOf(r)]).toEqual([null, [{ value: '7 h', label: 'with clients, entered' }]]);
  expect(weekOf(await get('week'), NOW).total).toMatchObject({ hours: 'Not entered', pay: [] });
});
