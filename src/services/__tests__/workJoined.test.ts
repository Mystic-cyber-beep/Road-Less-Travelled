import { FakeSupabase, startFakeSupabase } from '../../../test/fake-supabase';
import { joinKept } from '../../data/joinKept';
import { ReportPrefs, csvOf, htmlOf, sheetOf, warnings } from '../../core/workReport';
import { pdfOf } from '../../core/workPdf';
import { weekOf } from '../../core/workWeek';
import { newForm } from '../../core/workForm';

/**
 * One person's hours, typed on one phone signed in and not signed in: joined without counting anything twice in silence. And a
 * save that is under way while somebody else signs in goes to whoever pressed Save. Made-up people.
 */
jest.setTimeout(120_000);
jest.mock('@react-native-community/netinfo', () => ({ fetch: async () => ({ isConnected: true, isInternetReachable: true }), addEventListener: () => () => {} }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
const at = (h: number, d = 3) => Date.UTC(2027, 1, d, h), H = 3600_000, NOW = at(0, 10);
const shift = (id: string, a: number, b: number, more = {}) => ({ id, start: a, end: b, breakMs: 0, entered: 1, ...more }), visit = (id: string, who: string, a: number, b: number, more = {}) => ({ id, who, start: a, end: b, entered: 1, ...more });

test('the same start, end, break and client is one shift, with both notes; different ones are both kept', () => {
  const r = joinKept('work:report',
    { shifts: [shift('a', at(0), at(6), { job: 'Gum' }), shift('b', at(0, 4), at(6, 4))], notes: { 'shift:a': 'Mine', 'shift:a|Gum': 'G', 'week:1': 'W' }, clients: [visit('c', 'AB', at(1), at(2), { there: 10 })] },
    { shifts: [shift('x', at(0), at(6), { job: 'Gum', holiday: true, entered: 9 }), shift('y', at(0, 4), at(6, 4), { breakMs: 60_000 }), shift('z', at(1, 4), at(5, 4))], notes: { 'shift:x': 'Also', 'shift:x|Gum': 'G', 'shift:z': 'Z' }, clients: [visit('v', 'AB', at(1), at(2), { home: 5 }), visit('w', 'CD', at(1), at(2)), visit('u', 'ab', at(1), at(2))] }) as ReportPrefs;
  expect(r.shifts!.map((s) => s.id).sort()).toEqual(['a', 'b', 'y', 'z']); expect(r.shifts!.find((s) => s.id === 'a')).toEqual(shift('a', at(0), at(6), { job: 'Gum', holiday: true }));
  expect(r.notes!['shift:a']).toMatch(/Mine[\s\S]*Also|Also[\s\S]*Mine/); expect(r.notes!['shift:a|Gum']).toBe('G'); expect(r.notes!['shift:z']).toBe('Z'); expect(Object.keys(r.notes!).filter((k) => k.includes(':x'))).toEqual([]);
  expect(r.clients!.map((c) => c.id).sort()).toEqual(['c', 'u', 'w']); expect(r.clients!.find((c) => c.id === 'c')).toMatchObject({ there: 10, home: 5 }); // another spelling is asked about, not guessed
  // another job, or a break somewhere else, is another shift; and what isn't what it should be breaks nothing
  expect((joinKept('work:report', { shifts: [shift('a', 1, 2, { job: 'G' })] }, { shifts: [shift('x', 1, 2)] }) as any).shifts).toHaveLength(2);
  expect(joinKept('work:report', { shifts: 'no', notes: null }, { shifts: [null], notes: 3 })).toBeTruthy(); expect(joinKept('work:report', null, { name: 'A' })).toEqual({ name: 'A' });
});

test('a visit typed twice and already in their calendar isn’t offered to it again', async () => {
  for (const kept of [{ wrote: { b: 'e0' } }, { wrote: { c: 'e9' } }, null]) {
    require('expo-sqlite').__resetAll(); const p = app(), db = await p.db.getDb(), { comeBack } = require('../../data/accountThings') as typeof import('../../data/accountThings');
    await p.db.kvSet('kept:one:work:report', { clients: [visit('c', 'AB', at(1), at(2))] }); if (kept) await p.db.kvSet('kept:one:work:calendar', kept);
    await p.db.kvSet('work:report', { clients: [visit('v', 'AB', at(1), at(2)), visit('w', 'CD', at(1), at(2))] }); await p.db.kvSet('work:calendar', { wrote: { v: 'e1' } });
    await p.db.inTransaction(() => comeBack(db, 'one')); const all = (await p.db.kvGet<any>('work:report', null)).clients, wrote = (await p.cal.calendarPrefs()).wrote;
    expect(all.map((c: any) => c.id).sort()).toEqual(['c', 'w']); expect(wrote).toMatchObject({ ...kept?.wrote, c: (kept?.wrote as any)?.c ?? 'e1' }); expect(Object.values(wrote)).toContain('e1'); // each event is still known as ours
    expect((require('../../core/workCalendar') as typeof import('../../core/workCalendar')).notWritten(all, wrote, 0, NOW).map((c) => c.id)).toEqual(['w']);
  }
});

const PG = process.env.RLT_PG_HOST, d = PG ? describe : describe.skip, g = globalThis as any, realFetch = g.fetch;
const app = () => { jest.resetModules(); return { cloud: require('../cloud') as typeof import('../cloud'), work: require('../workReport') as typeof import('../workReport'), forms: require('../workForms') as typeof import('../workForms'), cal: require('../workCalendar') as typeof import('../workCalendar'), exp: require('../dataExport') as typeof import('../dataExport'), db: require('../../data/db') as typeof import('../../data/db'), store: (require('../../state/store') as typeof import('../../state/store')).store }; };
const week = async (p: ReturnType<typeof app>, prefs: object) => { await p.db.kvSet('work:report', { tz: 'UTC', ...prefs }); return (await p.work.review('week'))!.report; };

describe('hours that overlap', () => {
  let p: ReturnType<typeof app>; beforeEach(() => { require('expo-sqlite').__resetAll(); p = app(); });
  test('the week says which day, on the page and in every copy, and that both are counted', async () => {
    const r = await week(p, { shifts: [shift('a', at(0), at(6)), shift('b', at(1), at(5)), shift('c', at(0, 4), at(6, 4))] }), w = weekOf(r, NOW), s = sheetOf(r, NOW), SAID = /Wed,? (3 Feb|Feb 3) has hours that overlap/;
    expect(r.clash).toEqual({ hours: ['2027-02-03'], clients: [] }); expect(warnings(r).join()).toMatch(SAID); expect(w.missing.join()).toMatch(SAID); expect(w.days.map((x) => x.notes.some((n) => /overlap/.test(n)))).toEqual([true, false]);
    for (const text of [JSON.stringify(s), htmlOf(s), csvOf(r, NOW), pdfOf(s)]) expect(text.replace(/\s+/g, ' ')).toMatch(/has hours that overlap/);
    expect(w.sums.hoursMs).toBe(16 * H); // never guessed which is right
    const F = require('../../core/workFormPage') as typeof import('../../core/workFormPage'); expect(JSON.stringify(F.formPage(r, newForm('support', 'form-0001-aaaa', '2027-02-01'), {}, NOW))).toMatch(/has hours that overlap/);
  });
  test('across midnight into another week, and one client twice at once; two clients at once are the worker’s own business', async () => {
    const n = await week(p, { shifts: [shift('a', Date.UTC(2027, 1, 7, 20), Date.UTC(2027, 1, 8, 4)), shift('b', Date.UTC(2027, 1, 8, 2), Date.UTC(2027, 1, 8, 9))] }); expect(n.clash.hours).toEqual(['2027-02-08']);
    expect((await p.work.review('week', 'week:2027-02-01'))!.report.clash.hours).toEqual(['2027-02-07']);
    const c = await week(p, { shared: 'each', clients: [visit('a', 'AB', at(1), at(4)), visit('b', 'CD', at(2), at(5)), visit('c', 'AB', at(3), at(6))] }); expect(c.clash).toEqual({ hours: [], clients: ['2027-02-03'] }); expect(warnings(c).join()).toMatch(/one client.*overlap/); expect(warnings(c).join()).not.toMatch(/AB/);
    const two = await week(p, { shared: 'each', clients: [visit('a', 'AB', at(1), at(4)), visit('b', 'CD', at(2), at(5))] }); expect(two.clash).toEqual({ hours: [], clients: [] }); expect(warnings(two)).toEqual([]);
  });
  test('the pages ask: a card on the report and the form, and once more before the week is sent', () => {
    const read = (f: string) => require('fs').readFileSync(`${__dirname}/../../app/work-report/${f}.tsx`, 'utf8') as string;
    expect(read('index')).toMatch(/<ClashAsk/); expect(read('index')).toMatch(/clashDays\(report\)\.length && !sure/); expect(read('form')).toMatch(/<ClashAsk/); expect(read('check')).toMatch(/<ClashAsk/);
  });
});

test('the last copy made for sharing goes when the app opens; the delete questions say what stays in the calendar', () => {
  const read = (f: string) => require('fs').readFileSync(`${__dirname}/../../${f}`, 'utf8') as string;
  expect(read('services/bootstrap.ts')).toMatch(/clearOldExports\(86400_000\)[^\n]*\n[^\n]*workReport'\)\.clearCopies\(\)/);
  expect(read('app/privacy.tsx').match(/\$\{IN_CALENDAR\}|\+ IN_CALENDAR/g)).toHaveLength(2); expect(read('app/privacy.tsx')).toMatch(/IN_CALENDAR = SHOW\.workCalendar \? ' Times you added to your calendar stay there\.' : ''/);
});

d('a save under way when somebody else signs in', () => {
  let fake: FakeSupabase; beforeAll(async () => { fake = await startFakeSupabase({ host: PG!, port: Number(process.env.RLT_PG_PORT ?? 5432), user: process.env.RLT_PG_USER ?? 'postgres' }, { migrations: true }); });
  afterAll(async () => { g.fetch = realFetch; await fake?.close(); });
  const pass = 'correct-horse-1', mail = (k: string) => `joined-${k}@example.com`;
  test('it goes to whoever it was for from its beginning, at every moment of changing over', async () => {
    require('expo-sqlite').__resetAll(); const p = app(); await p.cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey });
    const f = newForm('support', 'form-both-0001', '2027-02-01');
    await p.cloud.signUp(mail('a'), pass); const a = p.store.get().me.id; await p.forms.saveForm(f); await p.work.changePrefs((x) => ({ ...x, name: 'Ada' })); await p.cloud.signOut();
    await p.cloud.signUp(mail('b'), pass); const b = p.store.get().me.id; await p.forms.saveForm(f); await p.work.changePrefs((x) => ({ ...x, name: 'Bea' }));
    const by: Record<string, string[]> = { [a]: [], [b]: [] }; let i = 0;
    const db0 = await p.db.getDb(), real = db0.runAsync.bind(db0), saves: Promise<unknown>[] = []; let on = false;
    const save = () => { const k = `n${i++}`; by[p.store.get().me.id].push(k); saves.push(p.work.changePrefs((x) => ({ ...x, notes: { ...x.notes, [k]: k } })), p.forms.saveAnswers(`f-${k}`, { t: k }), p.cal.addToCheck([{ key: k, who: k, start: 1, end: 2 }]), p.work.keepAddress(`${k}@example.com`)); };
    // at every write of changing over, somebody presses Save; and all the time around it
    (db0 as any).runAsync = async (...x: any[]) => { if (on && !JSON.stringify(x.slice(1)).match(/n\d/)) save(); return (real as any)(...x); };
    for (const who of ['a', 'b', 'a', 'b']) {
      await p.cloud.signOut(); let done = false; on = true; const signing = p.cloud.signIn(mail(who), pass).then(() => { done = true; });
      while (!done) { save(); await new Promise((r) => setTimeout(r, 1)); }
      await signing; on = false; await Promise.all(saves);
    }
    (db0 as any).runAsync = real;
    const read = async () => ({ name: (await p.work.reportPrefs()).name, notes: Object.keys((await p.work.reportPrefs()).notes ?? {}), forms: Object.keys((await p.forms.keptForms()).answers), cal: (await p.cal.calendarPrefs()).check.map((x) => x.who), to: await p.work.addresses() });
    const right = (x: Awaited<ReturnType<typeof read>>, name: string, id: string) => { const o = by[id]; expect([x.name, [...x.notes].sort(), [...x.forms].sort(), [...x.cal].sort()]).toEqual([name, [...o].sort(), o.map((k) => `f-${k}`).sort(), [...o].sort()]); expect(x.to).toEqual(o.slice(-5).reverse().map((k) => `${k}@example.com`)); };
    right(await read(), 'Bea', b); expect(by[a].length).toBeGreaterThan(5); expect(by[b].length).toBeGreaterThan(5);
    await p.cloud.signOut(); await p.cloud.signIn(mail('a'), pass); right(await read(), 'Ada', a);
    // one that began before everything was deleted puts nothing back
    const late = p.work.changePrefs((x) => ({ ...x, name: 'Back again' })).catch(() => {}); await p.exp.deleteEverything(); await late; const db = await p.db.getDb(); expect(JSON.stringify(await db.getAllAsync('SELECT * FROM kv'))).not.toMatch(/Back again|Ada/);
  });
});
