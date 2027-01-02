import { sumDriveTime } from './driveTime';
import { countsInTotals, daysOut, daysWords } from './lifeMapped';
import { countOnce } from './overlap';
import { StepDay, stepCount } from './stepDays';
import { deviceLocale, fmtCount, fmtKm } from './units';

interface Trip { started_at: number; ended_at: number | null; status: string; distance_m: number; activity: string; moving_ms?: number | null; est_ms?: number | null }
export interface TopFact { id: 'today' | 'steps' | 'driving' | 'walking'; value: string; what: string; /** no trip at all */ none?: true }
/** The top of Journeys: one big line, and a few small ones under it. */
export interface JourneysTop { headline: string; facts: TopFact[] }

/** 3 h 5 min, and from ten hours on only the hours: it is read at a glance. */
const time = (ms: number) => { const m = Math.round(ms / 60_000), h = Math.floor(m / 60); return m < 60 ? `${m} min` : h >= 10 ? `${fmtCount(Math.round(m / 60))} h` : m % 60 ? `${h} h ${m % 60} min` : `${h} h`; };
/** `shown`: the trips on the page, after its filters. `any`: they have any trip at all. The same sums as Profile and the pages of days: a trip recorded twice counts once, parked time isn't driving. */
export function journeysTop(shown: Trip[], any: boolean, now = Date.now()): JourneysTop {
  const all = shown.filter(countsInTotals), far = (js: Trip[]) => countOnce(js, (j) => j.distance_m).total, m = far(all);
  if (!any) return { headline: '', facts: [] };
  if (!all.length) return { headline: 'Your first road is on its way', facts: [] };
  const over = `over ${daysWords(daysOut(all))}`.replace(/ /g, '\u00A0'), km = (x: number) => fmtKm(x, x > 0 && x < 9950 ? 1 : 0).replace(/[.,]0(?=\D*$)/, ''); // kept together, so a line never ends on its own number
  const day = new Date(now).toDateString(), of = all.filter((j) => new Date(j.started_at).toDateString() === day), today = far(of);
  const drives = all.filter((j) => j.activity !== 'walk'), walks = all.filter((j) => j.activity === 'walk'), driving = sumDriveTime(drives).movingMs, walked = far(walks), walking = sumDriveTime(walks).movingMs;
  const facts: TopFact[] = [{ id: 'today', value: km(today), what: 'today', ...(of.length ? {} : { none: true as const }) }];
  if (driving >= 60_000) facts.push({ id: 'driving', value: time(driving), what: 'driving' });
  // with only walks on the page, how far they went is the big line already
  if (!drives.length && walking >= 60_000) facts.push({ id: 'walking', value: time(walking), what: 'walking' });
  else if (drives.length && walked >= 50) facts.push({ id: 'walking', value: km(walked), what: 'on foot' });
  return { headline: m >= 500 ? `${fmtKm(m, 0).replace(' ', '\u00A0')} ${over}` : `${fmtCount(all.length)} ${all.length === 1 ? 'trip' : 'trips'} ${over}`, facts };
}

/**
 * Today's steps, as the phone counted them. `since`: counting began then. Nothing when it hasn't told of any: never a nought.
 * `off`: no longer counted, so there may be more. `walks`: what today's recorded walks have by themselves.
 */
export function stepsToday(d: StepDay | undefined, { now = Date.now(), since = null, off = false, walks = 0 }: { now?: number; since?: number | null; off?: boolean; walks?: number } = {}): TopFact | null {
  const { n, whole } = stepCount(d, now, walks);
  if (n <= 0) return null;
  const from = d && since != null && since > d.s + 60_000 && since < d.e ? since : null;
  return { id: 'steps', value: fmtCount(n), what: off ? 'steps or more today' : from ? `steps since ${timeWords(from)}` : !whole ? 'steps or more today' : n === 1 ? 'step today' : 'steps today' };
}
export const timeWords = (t: number) => new Date(t).toLocaleTimeString(deviceLocale(), { hour: 'numeric', minute: '2-digit' }).replace(/[\u202f ]/g, '\u00A0');
/** Today's steps with the others: after today's kilometres, or where "0 km today" would stand. */
export const withToday = (facts: TopFact[], steps: TopFact | null): TopFact[] => {
  if (!steps) return facts;
  const i = facts.findIndex((f) => f.id === 'today'), cut = i >= 0 && facts[i].none ? 1 : 0, at = i < 0 ? 0 : i + 1 - cut;
  return [...facts.slice(0, at), steps, ...facts.slice(at + cut)];
};
