import * as fs from 'fs';
import * as path from 'path';
import { calendarName, eachOnce, initialsFor, plannedBeside } from '../../core/workCalendar';

/** The phone's calendar beside the work report: what is read, what is kept, and that nothing of theirs is touched. Made-up people only. */
jest.mock('../../core/units', () => { const u = jest.requireActual('../../core/units'); u.setUnits('km'); return { ...u, deviceLocale: () => 'en-AU' }; });
const mockPhone = { asked: 0, granted: false, calls: [] as string[], events: [] as any[], made: [] as any[] };
jest.mock('expo-calendar', () => ({
  EntityTypes: { EVENT: 'event' },
  getCalendarPermissions: async () => ({ granted: mockPhone.granted }),
  requestCalendarPermissions: async () => { mockPhone.asked++; mockPhone.granted = true; return { granted: true, canAskAgain: true }; },
  getCalendars: async () => ['work', 'home', 'holidays'].map((id) => ({ id, title: id, source: { name: 'pat@example.com' }, allowsModifications: id !== 'holidays', createEvent: async (e: any) => { const x = { id: `made-${mockPhone.made.length}`, calendarId: id, allDay: false, ...e }; mockPhone.made.push(x); mockPhone.events.push(x); return x; }, update: async () => mockPhone.calls.push('update'), delete: async () => mockPhone.calls.push('delete') })),
  listEvents: async (ids: string[], a: Date, b: Date) => { mockPhone.calls.push(`list ${ids}`); return mockPhone.events.filter((e) => ids.includes(e.calendarId) && +new Date(e.startDate) < +b && +new Date(e.endDate) > +a); },
}));
const at = (s: string) => Date.parse(`2027-02-${s}:00+10:30`), TZ = 'Australia/Adelaide', H = 3600_000;
const event = (id: string, title: string, a: string, b: string, calendarId = 'work', more = {}) => ({ id, title, calendarId, startDate: new Date(at(a)), endDate: new Date(at(b)), allDay: false, notes: 'SECRET NOTES', location: '1 Secret Street', ...more });
let c: typeof import('../workCalendar'), w: typeof import('../workReport'), db: typeof import('../../data/db');
beforeEach(async () => {
  jest.resetModules(); require('expo-sqlite').__resetAll();
  Object.assign(mockPhone, { asked: 0, granted: false, calls: [], made: [], events: [event('1', 'Support shift with Jordan Example', '03T09:30', '03T13:15'), event('2', 'Morgan Sample pick up', '03T10:00', '03T15:30'), event('2', 'Morgan Sample pick up', '05T10:00', '05T15:30'), event('9', 'Support shift with Jordan Example', '03T09:30', '03T13:15', 'home'), event('3', 'Holiday', '02T00:00', '03T00:00', 'work', { allDay: true }), event('4', 'SECRET dentist', '04T09:00', '04T10:00', 'home')] });
  c = require('../workCalendar'); w = require('../workReport'); db = require('../../data/db'); await db.getDb(); await w.changePrefs((p) => ({ ...p, tz: TZ }));
});
const week = () => c.eventsIn(at('01T00:00'), at('08T00:00'));
/** Everything stored on the phone, as text. */
const stored = async () => JSON.stringify(await (await db.getDb()).getAllAsync('SELECT * FROM kv'));

test('initials offered from an event’s name, and never a whole name', () => {
  expect(['Support shift with Jordan Example', 'Morgan Sample pick up', 'AB', 'AB community access 9-1', 'Pick up Jordan', 'work', 'shift 9am to 3pm', 'Jordan Q Example', 'support with jordan', ''].map(initialsFor)).toEqual(['JE', 'MS', 'AB', 'AB', 'J', '', '', 'JQ', '', '']);
  expect(['AB', 'jordan example', 'Mrs next door', 'c2', '!'].map(calendarName)).toEqual(['AB', 'JE', 'MND', 'C2', 'Client']);
  expect(eachOnce([{ key: 'a', title: 'X', start: 1, end: 2 }, { key: 'b', title: 'x ', start: 1, end: 2 }]).map((e) => e.key)).toEqual(['a']);
});

test('nothing is read until they press, and then only the calendars they chose', async () => {
  expect([await c.calendarAllowed(), mockPhone.asked]).toEqual([false, 0]);
  expect(await c.askCalendar()).toBe('yes'); expect(await week()).toEqual([]); expect(mockPhone.calls).toEqual([]); // none chosen yet
  await c.readFrom(['work', 'gone']); expect((await week()).map((e) => [e.title, e.start])).toEqual([['Support shift with Jordan Example', at('03T09:30')], ['Morgan Sample pick up', at('03T10:00')], ['Morgan Sample pick up', at('05T10:00')]]);
  expect(mockPhone.calls).toEqual(['list work']);
  await c.readFrom(['work', 'home']); expect(await week()).toHaveLength(4); // the same event in both calendars is offered once
});

test('a ticked event waits to be checked and counts for nothing; no event name, note or place is ever kept, exported or backed up', async () => {
  await c.askCalendar(); await c.readFrom(['work']); const [a, b] = await week();
  await c.addToCheck([a, b].map((e) => ({ ...e, who: initialsFor(e.title) })));
  expect(await w.review('week')).toBeNull(); // still nothing in any report
  const p = await c.calendarPrefs(); expect(p.check.map((x) => [x.who, x.start])).toEqual([['JE', a.start], ['MS', b.start]]);
  await w.saveClient({ who: 'JE', start: a.start, end: a.end, planned: [a.start, a.end] }); await c.checked(p.check[0].id);
  expect((await w.review('week'))!.report.clientMs).toBe(3.75 * H); expect((await c.calendarPrefs()).check).toHaveLength(1);
  const words = await stored(); for (const s of ['Jordan', 'Morgan', 'Example', 'Sample', 'SECRET', 'Secret', 'Support shift']) expect(words).not.toContain(s);
  // the calendar's own row is on this phone only: the export names each thing it takes, and this isn't one
  const root = path.join(__dirname, '../..'); for (const f of ['services/dataExport.ts', 'services/dataImport.ts', 'services/sync.ts']) expect(fs.readFileSync(path.join(root, f), 'utf8')).not.toContain('work:calendar');
  for (const f of ['services/workCalendar.ts', 'app/work-report/calendar.tsx', 'core/workCalendar.ts']) expect(fs.readFileSync(path.join(root, f), 'utf8')).not.toMatch(/console\.|fetch\(|supabase|logDiag/);
  await c.dropCheck((await c.calendarPrefs()).check[0].id); expect((await week()).filter((e) => e.key === b.key)).toHaveLength(1); expect((await c.calendarPrefs()).taken[b.key]).toBeUndefined();
});

test('checked times go back with initials only, once each, and nothing is ever changed or deleted', async () => {
  await c.askCalendar(); await c.readFrom(['work']);
  await w.saveClient({ who: 'Jordan Example', start: at('03T09:30'), end: at('03T13:15') }); const times = (await w.reportPrefs()).clients!;
  expect(await c.writeTimes(times, TZ)).toBe(0); // no calendar chosen
  await c.writeTo('holidays'); expect(await c.writeTimes(times, TZ)).toBe(0); // one that can't be added to
  await c.writeTo('work'); expect([await c.writeTimes(times, TZ), await c.writeTimes(times, TZ)]).toEqual([1, 0]);
  expect(mockPhone.made).toHaveLength(1); expect(mockPhone.made[0]).toMatchObject({ title: 'JE (work hours)', startDate: new Date(at('03T09:30')), endDate: new Date(at('03T13:15')), alarms: [] }); expect(JSON.stringify(mockPhone.made)).not.toMatch(/Jordan/);
  expect((await week()).map((e) => e.title)).not.toContain('JE (work hours)'); // ours isn't offered back
  await c.stopCalendar(); expect(await c.writeTimes(times, TZ)).toBe(0); await c.writeTo('work'); expect(await c.writeTimes(times, TZ)).toBe(0); // stopping doesn't make a second copy later
  expect(mockPhone.calls.filter((x) => /update|delete/.test(x))).toEqual([]);
  expect(fs.readFileSync(path.join(__dirname, '../workCalendar.ts'), 'utf8')).not.toMatch(/\.(update|delete|editInCalendar)\(/);
  const before = await c.calendarPrefs(); await w.forgetWorkNotes(); expect(await c.calendarPrefs()).toEqual(before); // the times stay, so what is in the calendar already is still known
  await w.forgetWorkHours(); expect(await c.calendarPrefs()).toMatchObject({ read: [], write: null, check: [], wrote: {} });
});

test('the calendar’s time beside the phone’s first and last trip', () => {
  const T = (a: string, b: string, who: string[] = []) => ({ start: at(a), end: at(b), drives: [{ who }] }) as any, plan = (a: string, b: string) => ({ start: at(a), end: at(b) });
  const trips = [T('03T09:16', '03T09:27'), T('03T10:05', '03T10:23', ['AB']), T('03T13:00', '03T13:15', ['AB'])];
  expect(plannedBeside(plan('03T09:30', '03T13:15'), trips, TZ)).toEqual({ words: 'Calendar: 9:30 am to 1:15 pm. Your phone: first trip 9:16 am, last one ended 1:15 pm.', look: false });
  expect(plannedBeside(plan('03T08:00', '03T13:15'), trips, TZ, 'AB')).toMatchObject({ look: true, words: expect.stringContaining('first trip 10:05 am') });
  expect(plannedBeside(plan('04T08:00', '04T10:00'), trips, TZ)).toMatchObject({ look: true, words: expect.stringContaining('no work trip') });
});

test('a store build has no calendar in it: no permission, no reason to give, no library on iPhone', () => {
  const plugin = require('../../../plugins/withWorkCalendar'), was = process.env.EXPO_PUBLIC_STORE;
  try {
    process.env.EXPO_PUBLIC_STORE = '1'; const store = plugin({ name: 'x', slug: 'x', _internal: { projectRoot: '.' } });
    expect(JSON.stringify([store.android ?? null, store.ios ?? null])).not.toMatch(/CALENDAR|Calendar/);
    expect(store._internal.pluginHistory['expo-calendar']).toBeTruthy(); // or Expo adds the permission by itself (seen with a real prebuild)
    delete process.env.EXPO_PUBLIC_STORE; const test = plugin({ name: 'x', slug: 'x', _internal: { projectRoot: '.' } });
    expect(test.android.permissions).toEqual(['android.permission.READ_CALENDAR', 'android.permission.WRITE_CALENDAR']);
  } finally { if (was === undefined) delete process.env.EXPO_PUBLIC_STORE; else process.env.EXPO_PUBLIC_STORE = was; }
  expect(fs.readFileSync(path.join(__dirname, '../../../scripts/play-permissions.txt'), 'utf8')).not.toContain('CALENDAR');
});
