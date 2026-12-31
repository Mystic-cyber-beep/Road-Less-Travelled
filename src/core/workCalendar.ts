import type { ClientTime } from './workClients';
import { dayAt } from './tripTime';
import { Report, spanWords, timeAt } from './workReport';

/**
 * The phone's calendar beside the work report. An event's name can be somebody's full name, so it is only ever shown on
 * the person's own screen: what is kept is the initials they accept and the times. Pure.
 */
export interface CalEvent { /** this one time of it, also when it repeats */ key: string; title: string; start: number; end: number }
/** A time from the calendar that hasn't been checked. It counts for nothing until it is. */
export interface ToCheck { id: string; key: string; who: string; start: number; end: number }

/** Words that say what it is, not who it's with. */
const WORDS = new Set(('support supported shift shifts work working job with pick up pickup drop off dropoff collect take taking transport driving drive appointment appt client clients visit session community access care home house respite day night morning afternoon evening sleepover active the and at for from to in on of a an am pm mr mrs ms miss dr hours hour hrs hr min mins till until tbc confirmed cancelled canceled ndis meet meeting call shopping gym swimming swim lunch dinner breakfast outing personal domestic social').split(' '));
/** Initials to offer for an event: "Support shift with Jordan Example, 9 to 1" gives JE. Only ever an offer, and empty when it can't tell. */
export function initialsFor(title: string): string {
  const own = title.trim();
  if (/^\p{Lu}{2,3}\d?$/u.test(own)) return own;
  const names = (title.match(/[\p{L}][\p{L}’'-]*/gu) ?? []).filter((w) => !WORDS.has(w.toLowerCase().replace(/[’']s$/, '')));
  const short = names.find((w) => /^\p{Lu}{2,3}$/u.test(w));
  return short ?? names.filter((w) => /^\p{Lu}/u.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
}
/** What goes into the calendar for a client: never more than initials, whatever was typed. */
export const calendarName = (who: string) => (/^[\p{L}\p{N}]{1,3}$/u.test(who.trim()) ? who.trim().toUpperCase() : (who.match(/[\p{L}\p{N}]+/gu) ?? []).map((w) => w[0].toUpperCase()).slice(0, 3).join('')) || 'Client';

/** Only things that could be a client's time: not all-day events, nor anything longer than a day. */
export const couldBeWork = (e: { start: number; end: number; allDay?: boolean }) => !e.allDay && e.end - e.start >= 5 * 60_000 && e.end - e.start <= 24 * 3600_000;
/** Two calendars often hold the same event (work's and their own): offered once. */
export function eachOnce(all: CalEvent[]): CalEvent[] {
  const seen = new Set<string>();
  return [...all].sort((a, b) => a.start - b.start || a.end - b.end).filter((e) => { const k = `${e.start}|${e.end}|${e.title.trim().toLowerCase()}`; return !seen.has(k) && !!seen.add(k); });
}

const FAR = 30 * 60_000;
/** What the calendar said beside the phone's first and last trip then: for them if their drives were sorted, else any trip around that time. */
export function plannedBeside(planned: { start: number; end: number }, trips: Report['trips'], tz: string, who?: string): { words: string; look: boolean } {
  const near = (x: { start: number; end: number }) => x.start < planned.end + FAR && x.end > planned.start - FAR, about = trips.filter(near), named = who ? about.filter((x) => x.drives.some((d) => d.who.includes(who))) : [], own = named.length ? named : about;
  const cal = `Calendar: ${spanWords(planned, tz)}.`;
  if (!own.length) return { words: `${cal} Your phone recorded no work trip then.`, look: true };
  const first = Math.min(...own.map((x) => x.start)), last = Math.max(...own.map((x) => x.end)), edges = own.flatMap((x) => [x.start, x.end]), off = (t: number) => Math.min(...edges.map((e) => Math.abs(e - t))) > FAR;
  const day = dayAt(first, tz) !== dayAt(last, tz) ? ' the next day' : '';
  return { words: `${cal} Your phone: first trip ${timeAt(first, tz)}, last one ended ${timeAt(last, tz)}${day}.`, look: off(planned.start) || off(planned.end) };
}
/** Checked times that aren't in the calendar yet. */
export const notWritten = (clients: ClientTime[], wrote: Record<string, unknown>, from: number, to: number) => clients.filter((c) => c.start >= from && c.start < to && !wrote[c.id]);
