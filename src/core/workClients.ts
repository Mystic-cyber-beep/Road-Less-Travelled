import { overlap } from './workShift';

/**
 * Time with each client, and what each drive was for: all of it said by the person, none of it worked out as pay.
 * Two clients can be on at once, so each client's time is its own, and wherever they are put together a minute counts
 * once. The rules nobody has confirmed yet are in CLIENT_RULES, to change in one place. Pure.
 */
export const CLIENT_RULES = {
  /** initials or a nickname: long enough for "Mrs next door", too short for a story */
  nameMax: 24,
  /** what a limit on a client's hours is counted over, unless the person says */
  limitPer: 'week' as LimitPer,
  /** a drive is offered as "with" a client when at least this much of it was in that client's time */
  mostly: 0.5,
  /** quick picks for a set travel time, in minutes. Every job differs, so any figure can be typed */
  travel: [30, 45, 60],
  travelMax: 600,
  /** time with two clients at once: paid `once`, or for `each` of them. It differs from job to job, so the person is asked the first time it happens. Until they say it counts once, with the question beside it */
  shared: 'once' as SharedRule,
  /** a drive that ended this long before a client's time (or began this long after it) is shown beside the travel time */
  driveNearMs: 2 * 3600_000, driveSlackMs: 20 * 60_000,
  /** a drive with no client is offered as leading to the next one's time when that starts within this. With somebody on already, only `driveSlackMs` */
  leadMs: 2 * 3600_000,
  longest: 24 * 3600_000,
};
/** Whether their work pays for driving to and from home. Not answered is the same as not sure: never claimed, never dropped. */
export type HomePaid = 'yes' | 'no' | 'unsure';
export const homeKnown = (p?: HomePaid) => p === 'yes' || p === 'no';
/** On top of the hours entered, or already in them. */
export type TravelHours = 'top' | 'in';
/**
 * How somebody's travel is paid, as they set it up: a set time each way or for the whole visit, the time really driven,
 * by the kilometre (only the kilometres are shown: no rate is known or suggested), or not at all.
 */
export type TravelWay = { by: 'set'; min: number; per: 'way' | 'visit'; hours: TravelHours } | { by: 'drove'; hours: TravelHours } | { by: 'km' } | { by: 'none' };
/** One that is what it should be, from a backup or a form. */
export function cleanWay(v: unknown): TravelWay | undefined {
  const x = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, hours = x.hours === 'top' || x.hours === 'in' ? x.hours : undefined;
  if (x.by === 'km' || x.by === 'none') return { by: x.by };
  if (x.by === 'drove' && hours) return { by: 'drove', hours };
  if (x.by === 'set' && hours && (x.per === 'way' || x.per === 'visit') && typeof x.min === 'number' && x.min > 0 && x.min <= CLIENT_RULES.travelMax) return { by: 'set', min: Math.round(x.min), per: x.per, hours };
}
export interface TravelPrefs { /** how their travel is paid. Not there: they haven't been asked, or haven't said */ travelPaid?: TravelWay; /** a client whose travel is paid another way */ travelFor?: Record<string, TravelWay>; /** from before they were asked: minutes each way for a client, on its own line and never added */ travel?: Record<string, number> }
/** How a new visit to this client starts out. A visit keeps its own copy, so changing this later moves nothing already saved. */
export function wayFor(p: TravelPrefs, who: string): TravelWay | undefined {
  const all = p.travelPaid, old = p.travel?.[who];
  return p.travelFor?.[who] ?? (all?.by === 'set' && all.per === 'way' && old ? { ...all, min: old } : all);
}
/** "45 min each way, on top of your hours": for their own screens. */
export const wayWords = (w: TravelWay): string => (w.by === 'km' ? 'By the kilometre' : w.by === 'none' ? 'It isn’t paid' : `${w.by === 'drove' ? 'The time you really drove' : `${w.min} min ${w.per === 'way' ? 'each way' : 'for the whole visit'}`}, ${w.hours === 'top' ? 'on top of your hours' : 'already in your hours'}`);
export type SharedRule = 'once' | 'each';
export type LimitPer = 'day' | 'week' | 'month';
export interface Limit { hours: number; per: LimitPer }
/** `who`: initials or a nickname, as typed */
export interface ClientTime {
  id: string; who: string; start: number; end: number; entered: number; changed?: number;
  /** travel time ticked for before and after, in minutes: the figure as it was that day, so changing a client's later rewrites nothing */
  there?: number; home?: number; /** the same, as one figure for the whole visit */ whole?: number;
  /** how travel was paid for this visit, as set up when it was saved. Not there: saved before that could be said, so it's only shown */
  travel?: TravelWay;
  /** when their calendar said it would be. Only for their own screen */
  planned?: [number, number];
  /** they have looked over which trips were for this time, so it isn't asked again */
  matched?: boolean;
  /** a drive to or from home near this time still has no answer: `held` while another time that day waits, `unsure` until they know if it's paid */
  homeOpen?: 'held' | 'unsure';
}
/** The set travel time ticked for a visit. Time really driven comes from the drives, not from here. */
export const travelMs = (x: Pick<ClientTime, 'there' | 'home' | 'whole'>) => ((x.there ?? 0) + (x.home ?? 0) + (x.whole ?? 0)) * 60_000;
const drives = (w?: TravelWay) => w?.by === 'drove' || w?.by === 'km';
/** A saved visit put onto another way, only when they ask for that. One with a set time and no travel ticked still has none. */
export function restate(c: ClientTime, w: TravelWay | undefined): ClientTime {
  if (!w) return c;
  const { there, home, whole, ...rest } = c, all = !!whole || drives(c.travel), any = all || !!there || !!home;
  if (w.by !== 'set') return { ...rest, travel: w };
  if (!any) return c;
  return { ...rest, travel: w, ...(w.per === 'visit' ? { whole: w.min } : { ...(all || there ? { there: w.min } : {}), ...(all || home ? { home: w.min } : {}) }) };
}

export type DriveSort = 'with' | 'between' | 'home';
export const SORTS: { key: DriveSort; label: string }[] = [{ key: 'with', label: 'With a client' }, { key: 'between', label: 'Between clients' }, { key: 'home', label: 'To or from home' }];
/** What one drive was for. A drive between clients can be for one of them, both or neither: `who` is only what was said. */
export interface DriveMark { span: [number, number]; sort: DriveSort; who?: string[] }

type Time = { start: number; end: number };
/** How long it was with every minute counted once. */
export function onceMs(all: Time[]): number {
  let sum = 0, at = -Infinity;
  for (const x of [...all].sort((a, b) => a.start - b.start)) { if (x.end > at) sum += x.end - Math.max(at, x.start); at = Math.max(at, x.end); }
  return sum;
}
/** The overlap to be paid again: a minute with two clients once more, with three twice more. Only inside these hours. */
export function sharedExtra(all: Pick<ClientTime, 'who' | 'start' | 'end'>[], hours: Time[]): number {
  const cut = all.flatMap((c) => hours.map((h) => ({ who: c.who, start: Math.max(c.start, h.start), end: Math.min(c.end, h.end) })).filter((x) => x.end > x.start));
  return [...new Set(cut.map((x) => x.who))].reduce((t, who) => t + onceMs(cut.filter((x) => x.who === who)), 0) - onceMs(cut);
}
export interface Shared extends Time { who: string[] }
/** Every stretch when two or more different clients were on at once. */
export function sharedTimes(all: Pick<ClientTime, 'who' | 'start' | 'end'>[]): Shared[] {
  const cuts = [...new Set(all.flatMap((x) => [x.start, x.end]))].sort((a, b) => a - b), out: Shared[] = [];
  for (let i = 1; i < cuts.length; i++) {
    const who = [...new Set(all.filter((x) => x.start <= cuts[i - 1] && x.end >= cuts[i]).map((x) => x.who))].sort(), last = out[out.length - 1];
    if (who.length < 2) continue;
    if (last && last.end === cuts[i - 1] && last.who.join() === who.join()) last.end = cuts[i]; else out.push({ start: cuts[i - 1], end: cuts[i], who });
  }
  return out;
}

export type ClientProblem = 'who' | 'order' | 'long' | 'overlap';
/** Two clients may overlap. The same one twice at once is a slip. */
export function clientProblem(c: Pick<ClientTime, 'who' | 'start' | 'end'> & { id?: string }, others: ClientTime[]): ClientProblem | null {
  if (c.end - c.start < 60_000) return 'order';
  if (c.end - c.start > CLIENT_RULES.longest) return 'long';
  if (!c.who.trim()) return 'who';
  return others.some((o) => o.id !== c.id && o.who === c.who.trim() && overlap(o, c) > 0) ? 'overlap' : null;
}

/** A guess to look over, never used until the person says so: with whoever was on, home at each end of the day, else between. A drive that leads to a client's time is theirs too, and so is the last one home after it. */
export function guessSort(drive: Time, times: ClientTime[], end: boolean): Omit<DriveMark, 'span'> {
  const len = Math.max(1, drive.end - drive.start), who = [...new Set(times.filter((c) => overlap(c, drive) / len >= CLIENT_RULES.mostly).map((c) => c.who))].sort();
  const reach = who.length ? CLIENT_RULES.driveSlackMs : CLIENT_RULES.leadMs, next = times.filter((c) => !who.includes(c.who) && c.start >= drive.start && c.start - drive.end <= reach), first = Math.min(...next.map((c) => c.start));
  const lead = [...new Set(next.filter((c) => c.start - first < 60_000).map((c) => c.who))], past = who.length || lead.length || !end ? [] : times.filter((c) => c.start < drive.start && drive.start - c.end <= CLIENT_RULES.leadMs), last = Math.max(...past.map((c) => c.end));
  const all = [...who, ...lead, ...new Set(past.filter((c) => last - c.end < 60_000).map((c) => c.who))].sort();
  return { sort: who.length ? 'with' : end ? 'home' : 'between', ...(all.length ? { who: all } : {}) };
}
