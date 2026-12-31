import { useEffect, useState } from 'react';
import { A_FEW, Steps } from '../core/bySteps';
import { pathSteps } from '../core/chase';
import { LonLat, haversine, simplifySteps } from '../core/geo';
import { wayAroundSteps } from '../core/posterMap';
import { Told, Timeline, Totals, StoryLeg, StoryStop, timelineSteps, totalsSteps } from '../core/tripStory';
import { inSteps } from './pauses';

/**
 * A long trip, for any page that shows one. After hours of driving, thinning or measuring its line in one go stops the app for
 * seconds on a phone, so here it is done a little at a time, once, and kept for whoever asks next. No page does it for itself
 * (services/__tests__/longTrips.test.ts looks for that).
 */
export interface Lean { walk: boolean; line: LonLat[]; /** nothing nearer the way than this many metres was left out */ off: number }

/** Where the recording has a hole it stays a hole: no line is drawn across it. */
function* parts(line: LonLat[], walk: boolean): Steps<LonLat[][]> {
  const out: LonLat[][] = [[]];
  for (let i = 0; i < line.length; i++) { if (i % A_FEW === 0) yield; if (i && haversine(line[i - 1], line[i]) > (walk ? 150 : 600)) out.push([]); out[out.length - 1].push(line[i]); }
  return out.filter((l) => l.length > 1);
}
function* leanSteps(lines: LonLat[][], walk: boolean, raw: boolean): Steps<Lean[]> {
  const off = walk ? 3 : 6, out: Lean[] = [];
  for (const l of lines) for (const x of raw ? yield* parts(l, walk) : [l]) out.push({ walk, line: yield* simplifySteps(x, off), off });
  return out;
}
const kept = new Map<string, Promise<Lean[]>>(), KEEP = 8;
/** A trip's line without what can't be seen anyway. `route`: as it was saved; without one, `lines` is the recording itself, all in one. */
export function leanTrip(t: { id: string; walk: boolean; route: string | null; lines: LonLat[][] }): Promise<Lean[]> {
  const key = `${t.id} ${t.walk} ${t.route ?? t.lines.map((l) => l.length)}`, had = kept.get(key) ?? inSteps('measuring a trip', leanSteps(t.lines, t.walk, !t.route)).then((x) => x!);
  kept.delete(key); kept.set(key, had); // the newest last
  while (kept.size > KEEP) kept.delete(kept.keys().next().value!);
  return had;
}

// ───────────────────────── watching it again
const ways = new WeakMap<Timeline, GeoJSON.MultiPolygon | null>();
function* readySteps(legs: StoryLeg[], stops: StoryStop[], o: Told): Steps<Timeline> {
  const tl = yield* timelineSteps(legs, stops, o), lines: LonLat[][] = [];
  for (const i of tl.items) if (i.kind === 'move' && i.pts.length > 1) lines.push((yield* pathSteps(i)).line);
  ways.set(tl, yield* wayAroundSteps(lines));
  return tl;
}
/** A story ready to play, with the line of every part of it worked out (`pathOf` then only has to look it up). Null: nobody waits for it any more. */
export const readyTimeline = (legs: StoryLeg[], stops: StoryStop[], o: Told = {}, stopped?: () => boolean): Promise<Timeline | null> => inSteps('measuring a trip', readySteps(legs, stops, o), stopped);
/** The ground round everywhere it goes, for the names on its map. */
export const wayOf = (tl: Timeline): GeoJSON.MultiPolygon | null => ways.get(tl) ?? null;
export const totalsOf = (legs: StoryLeg[], stopped?: () => boolean): Promise<Totals | null> => inSteps('measuring a trip', totalsSteps(legs), stopped);

/**
 * The answer to long work, for a page: `make` is run again whenever `on` changes, and what was being worked out before is let go. Until it is
 * ready `now` is false and the last answer stays. `key`: another key starts with no answer at all, for something that must never be shown with what was there before.
 */
export function useSteps<R>(make: () => Steps<R> | null, on: unknown[], key: unknown = null): { is: R | null; now: boolean } {
  const [x, setX] = useState<{ is: R | null; on: unknown[]; key: unknown }>({ is: null, on: [], key });
  useEffect(() => {
    let live = true;
    const work = make();
    if (!work) setX({ is: null, on, key });
    else inSteps('measuring a trip', work, () => !live).then((is) => { if (live) setX({ is, on, key }); }, () => { if (live) setX({ is: null, on, key }); });
    return () => { live = false; };
  }, on);
  return { is: x.key === key ? x.is : null, now: x.on.length === on.length && on.every((v, i) => Object.is(v, x.on[i])) };
}
/** The story as a page plays it. `now`: false while it is being got ready. */
export const useTimeline = (story: { legs: StoryLeg[]; stops: StoryStop[] } | null, o: () => { stops?: StoryStop[] } & Told = () => ({}), more: unknown[] = []) =>
  useSteps<Timeline>(() => { if (!story) return null; const { stops = story.stops, ...told } = o(); return readySteps(story.legs, stops, told); }, [story, ...more]);
