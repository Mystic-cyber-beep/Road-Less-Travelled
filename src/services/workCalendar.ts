import { CalEvent, ToCheck, calendarName, couldBeWork, eachOnce } from '../core/workCalendar';
import type { ClientTime } from '../core/workClients';
import { SHOW } from '../config/release';
import { kvGet, uuid } from '../data/db';
import { changeHeld, holder } from './heldSetting';

/**
 * The phone's own calendar, read only when the person presses "Use my calendar", and only the calendars they choose.
 * Events go from the phone to the screen and nowhere else: no title is kept, logged, backed up, exported or sent. We
 * add events when asked, and never change or delete one, ours included.
 */
type Lib = typeof import('expo-calendar');
let lib: Lib | null | undefined;
/** A build made before this was added, or one for the stores, hasn't got it. */
const calendar = (): Lib | null => { if (lib === undefined) try { lib = SHOW.workCalendar ? (require('expo-calendar') as Lib) : null; } catch { lib = null; } return lib ?? null; };
export const hasCalendar = () => calendar() != null;

/** On this phone only: not in the backup or the export. Ids and times, never a title. */
const KEY = 'work:calendar';
export interface CalendarPrefs { read: string[]; write: string | null; /** events already dealt with: where their time went */ taken: Record<string, true>; check: ToCheck[]; /** client times we have put in the calendar, and the event's id */ wrote: Record<string, string> }
const OURS = ' (work hours)';
const NONE: CalendarPrefs = { read: [], write: null, taken: {}, check: [], wrote: {} };
export const calendarPrefs = async (): Promise<CalendarPrefs> => ({ ...NONE, ...(await kvGet<Partial<CalendarPrefs>>(KEY, {})) });
let queue: Promise<unknown> = Promise.resolve();
function change(fn: (p: CalendarPrefs) => CalendarPrefs, who = holder()): Promise<void> { const run = changeHeld<Partial<CalendarPrefs>>(who, KEY, (p) => fn({ ...NONE, ...p })); queue = run.catch(() => {}); return run; }

export const calendarAllowed = async () => { const c = calendar(); return !!c && !!(await c.getCalendarPermissions().catch(() => null))?.granted; };
/** The phone's own question. Only ever from their press. */
export const askCalendar = async (): Promise<'yes' | 'no' | 'settings'> => { const c = calendar(), p = c ? await c.requestCalendarPermissions().catch(() => null) : null; return p?.granted ? 'yes' : p && p.canAskAgain === false ? 'settings' : 'no'; };

export interface OneCalendar { id: string; name: string; from: string; canAdd: boolean }
export async function calendars(): Promise<OneCalendar[]> {
  const c = calendar(); if (!c) return [];
  return (await c.getCalendars(c.EntityTypes.EVENT)).map((x) => ({ id: x.id, name: x.title || x.name || 'Calendar', from: x.source?.name && x.source.name !== x.title ? x.source.name : '', canAdd: !!x.allowsModifications }));
}
export const readFrom = (read: string[]) => change((p) => ({ ...p, read }));
export const writeTo = (write: string) => change((p) => ({ ...p, write }));

/** This stretch's events from the chosen calendars, without the ones we put there. For the screen only. */
export async function eventsIn(from: number, to: number): Promise<CalEvent[]> {
  const c = calendar(), p = await calendarPrefs(); if (!c || !p.read.length) return [];
  const here = new Set((await calendars()).map((x) => x.id)), ids = p.read.filter((id) => here.has(id)), ours = new Set(Object.values(p.wrote)); // one since removed from the phone is passed over
  if (!ids.length) return [];
  const all = (await c.listEvents(ids, new Date(from), new Date(to))).filter((e) => !ours.has(e.id) && !(e.title ?? '').endsWith(OURS)).map((e) => ({ id: e.id, title: e.title ?? '', start: +new Date(e.startDate), end: +new Date(e.endDate), allDay: e.allDay }));
  return eachOnce(all.filter((e) => couldBeWork(e) && e.start >= from && e.start < to).map((e) => ({ key: `${e.id}|${e.start}`, title: e.title, start: e.start, end: e.end })));
}

/** Ticked as work, with the initials they accepted: waiting to be checked, and counted nowhere until then. */
export const addToCheck = (all: { key: string; who: string; start: number; end: number }[]) => change((p) => {
  const add = all.filter((x) => !p.taken[x.key] && x.who.trim());
  return { ...p, taken: { ...p.taken, ...Object.fromEntries(add.map((x) => [x.key, true as const])) }, check: [...p.check, ...add.map(({ key, who, start, end }): ToCheck => ({ id: uuid(), key, who: who.trim().slice(0, 24), start, end }))].sort((a, b) => a.start - b.start) };
});
/** A client has a new name: so do their times still waiting. */
export const renameWaiting = (from: string, to: string, who = holder()) => change((p) => ({ ...p, check: p.check.map((x) => (x.who === from ? { ...x, who: to } : x)) }), who);
/** Checked: it is a client's time now. */
export const checked = (id: string) => change((p) => ({ ...p, check: p.check.filter((x) => x.id !== id) }));
/** Not work after all: the event can be ticked again. */
export const dropCheck = (id: string) => change((p) => { const x = p.check.find((y) => y.id === id), taken = { ...p.taken }; if (x) delete taken[x.key]; return { ...p, taken, check: p.check.filter((y) => y.id !== id) }; });

/** Put checked client times in the calendar they chose: initials and the time, nothing else. Each one once. */
export async function writeTimes(times: ClientTime[], tz: string): Promise<number> {
  const who = holder(), c = calendar(), p = await calendarPrefs(); if (!c || !p.write) return 0;
  const into = (await c.getCalendars(c.EntityTypes.EVENT)).find((x) => x.id === p.write && x.allowsModifications); if (!into) return 0;
  let n = 0;
  for (const t of times) {
    if (holder() !== who) break; // somebody else has signed in: the rest wait for their owner
    if ((await calendarPrefs()).wrote[t.id]) continue;
    const made = await into.createEvent({ title: `${calendarName(t.who)}${OURS}`, startDate: new Date(t.start), endDate: new Date(t.end), timeZone: tz, alarms: [] });
    await change((q) => ({ ...q, wrote: { ...q.wrote, [t.id]: made.id } }), who); n++;
  }
  return n;
}
/** Forget which calendars, and anything not checked yet. Their calendar, and the times they checked, stay as they are. */
export const stopCalendar = () => change((p) => ({ ...NONE, wrote: p.wrote }));
export const forgetCalendar = (who = holder()) => change(() => NONE, who);
