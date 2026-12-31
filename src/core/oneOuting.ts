import { dateWords } from './units';

/**
 * Drive there, walk around, drive home: recorded as three trips, but one outing to whoever did it. Trips belong to the
 * same one when each starts soon after the one before it ended.
 */
interface Part { started_at: number; ended_at: number | null; activity?: string | null; distance_m: number }
export const SOON = 30 * 60_000;
export const onFoot = (j: { activity?: string | null }) => j.activity === 'walk';

/** Trips in the order they happened, those of one outing together. */
export function outingsOf<J extends Part>(trips: J[]): J[][] {
  const out: J[][] = [];
  for (const j of [...trips].sort((a, b) => a.started_at - b.started_at)) {
    const last = out[out.length - 1], before = last?.[last.length - 1];
    if (before?.ended_at && j.started_at - before.ended_at <= SOON) last.push(j); else out.push([j]);
  }
  return out;
}
/** Driven and walked: worth telling as one. Two short drives in a row are still just two drives. */
export const isMixed = (o: { activity?: string | null }[]) => o.some(onFoot) && o.some((j) => !onFoot(j));
/** What something without a name of its own is called: "Thursday evening". After midnight it is still the night before's. */
export function whenName(at: number): string {
  const h = new Date(at).getHours(), part = h < 5 || h >= 21 ? 'night' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
  return `${dateWords(h < 5 ? at - 5 * 3600_000 : at, { weekday: 'long' })} ${part}`;
}
/** How far of it was on wheels, and how far on foot. */
export const farOf = (o: Part[]) => o.reduce((s, j) => { s[onFoot(j) ? 'walked' : 'driven'] += j.distance_m; return s; }, { driven: 0, walked: 0 });
