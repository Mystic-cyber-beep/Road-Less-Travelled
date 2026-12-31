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
  /** the buttons for a client's travel time, in minutes each way. How it is set differs from job to job, so any figure can be typed */
  travel: [30, 45, 60],
  travelMax: 600,
  /** travel time and the hours: `apart` is on top of them, `inside` is already in the start and finish. Only the words change, no figure does, so it can't be counted twice. Nobody has confirmed which */
  travelHours: 'apart' as 'apart' | 'inside',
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
export type SharedRule = 'once' | 'each';
export type LimitPer = 'day' | 'week' | 'month';
export interface Limit { hours: number; per: LimitPer }
/** `who`: initials or a nickname, as typed */
export interface ClientTime {
  id: string; who: string; start: number; end: number; entered: number; changed?: number;
  /** travel time ticked for before and after, in minutes: the figure as it was that day, so changing a client's later rewrites nothing */
  there?: number; home?: number;
  /** when their calendar said it would be. Only for their own screen */
  planned?: [number, number];
  /** they have looked over which trips were for this time, so it isn't asked again */
  matched?: boolean;
  /** a drive to or from home near this time still has no answer: `held` while another time that day waits, `unsure` until they know if it's paid */
  homeOpen?: 'held' | 'unsure';
}
export const travelMs = (x: Pick<ClientTime, 'there' | 'home'>) => ((x.there ?? 0) + (x.home ?? 0)) * 60_000;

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
