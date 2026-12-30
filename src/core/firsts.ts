import { LonLat, haversine } from './geo';
import { isLap, softArea } from './smallWalks';

/**
 * First times: quiet, private moments found in the person's own journeys. Each is said once, never repeated,
 * counted, compared with anyone else or taken away. Nothing here ever says that someone hasn't been out.
 */
export type FirstKind = 'first-walk' | 'first-drive' | 'lap' | 'drive-again' | 'beyond' | 'further' | 'street' | 'furthest';
export interface PastTrip {
  id: string; walk: boolean; start: number; end: number; meters: number; steps: number | null;
  line: LonLat[];
  /** a street this walk was the first to take, when the phone's own road map can tell */
  street?: string | null;
}
export interface Moment { kind: FirstKind; id: string; at: number; street?: string }

const DAY = 86_400_000;
export const FIRSTS = { recent: 3 * DAY, quiet: 14 * DAY, longWhile: 60 * DAY };

/** The exact words. No place, date, distance or time in anything that can be shared. */
export const FIRST_WORDS: Record<FirstKind, { title: string; text: string; share: string }> = {
  'first-walk': { title: 'Your first walk.', text: 'It’s on your map now, and it’s yours to keep.', share: 'My first walk is on my map.' },
  'first-drive': { title: 'Your first drive.', text: 'The road you took is on your map now.', share: 'My first drive is on my map.' },
  lap: { title: 'All the way round.', text: 'Out one way, back another. Your first full lap.', share: 'I walked my first full lap.' },
  'drive-again': { title: 'Out on the road.', text: 'This drive is on your map now.', share: 'I went for a drive, and it’s on my map.' },
  beyond: { title: 'A little further.', text: 'This walk went somewhere new for your walks.', share: 'I walked a little further than before.' },
  further: { title: 'Further than before.', text: 'This is the furthest you’ve walked from where you usually set off.', share: 'I walked further than I had before.' },
  street: { title: 'A new street.', text: 'It’s on your map now.', share: 'I walked down a street that was new to me.' },
  furthest: { title: 'New ground.', text: 'This is the furthest point on your map so far.', share: 'I reached the furthest point on my map so far.' },
};
export const firstText = (m: Moment) => (m.kind === 'street' && m.street ? `Your first walk along ${m.street}.` : FIRST_WORDS[m.kind].text);
export const shareWords = (k: FirstKind) => `${FIRST_WORDS[k].share}\n\nRoad Less Travelled`;

/** Something was really walked or driven: a phone that sat on a table never makes a moment. */
export const real = (t: PastTrip): boolean => (t.walk ? (t.steps ?? 0) >= 20 || t.meters >= 50 : t.meters >= 500);

const far = (from: LonLat, line: LonLat[]) => line.reduce((d, p) => Math.max(d, haversine(from, p)), 0);

/** Where walks and drives usually set off from: the start at least two of them share. Never shown or named. */
export function usualStart(trips: PastTrip[]): LonLat | null {
  const starts = trips.filter((t) => t.line.length).map((t) => t.line[0]).slice(-200);
  let best: LonLat | null = null, most = 1;
  for (const s of starts) {
    const n = starts.filter((x) => haversine(s, x) <= 80).length;
    if (n > most) { most = n; best = s; }
  }
  return best;
}

/** What was new about one trip, given everything recorded before it. The gentlest and biggest first wins; only ever one. */
export function momentOf(trip: PastTrip, history: PastTrip[]): Moment | null {
  if (!real(trip)) return null;
  const before = history.filter((t) => t.id !== trip.id && t.start < trip.start && real(t)), walks = before.filter((t) => t.walk), drives = before.filter((t) => !t.walk);
  const is = (kind: FirstKind, street?: string): Moment => ({ kind, id: trip.id, at: trip.end, ...(street ? { street } : {}) });
  if (trip.walk) {
    if (!walks.length) return is('first-walk');
    if (!trip.line.length || softArea(trip.line)) return null;
    if (isLap(trip.line) && !walks.some((t) => isLap(t.line))) return is('lap');
    // every walk so far stayed close in, in this same spot
    if (walks.every((t) => !t.line.length || softArea(t.line))) return walks.some((t) => t.line.length && haversine(t.line[0], trip.line[0]) < 100) && far(trip.line[0], trip.line) >= 60 ? is('beyond') : null;
    const start = usualStart(walks);
    if (start && walks.length >= 2 && haversine(start, trip.line[0]) <= 100) {
      const best = Math.max(...walks.filter((t) => t.line.length && haversine(start, t.line[0]) <= 100).map((t) => far(start, t.line)));
      if (far(start, trip.line) >= best + Math.max(60, best * 0.15)) return is('further');
    }
    return trip.street ? is('street', trip.street) : null;
  }
  if (!drives.length) return is('first-drive');
  if (trip.start - Math.max(...drives.map((t) => t.end)) >= FIRSTS.longWhile) return is('drive-again');
  const start = usualStart(before);
  if (start && before.length >= 3 && trip.line.length) {
    const best = Math.max(...before.filter((t) => t.line.length).map((t) => far(start, t.line)));
    if (far(start, trip.line) >= best * 1.15 + 1000) return is('furthest');
  }
  return null;
}

export interface Said { kind: FirstKind; id: string; shownAt: number; closed?: boolean }
/**
 * The one moment to show now, or null. Only from the last few days (years of old journeys never pour out as
 * news), never the same moment twice, and the same kind stays quiet for a fortnight. A card already on
 * screen stays until it is closed or a day has gone by.
 */
export function momentNow(trips: PastTrip[], said: Said[], now: number): Moment | null {
  const recent = trips.filter((t) => t.end <= now + 60_000 && now - t.end <= FIRSTS.recent).sort((a, b) => b.start - a.start);
  for (const t of recent) {
    const m = momentOf(t, trips);
    if (!m) continue;
    const old = said.find((s) => s.id === m.id);
    if (old) { if (!old.closed && now - old.shownAt < DAY) return m; continue; }
    if (said.some((s) => s.kind === m.kind && now - s.shownAt < FIRSTS.quiet)) continue;
    return m;
  }
  return null;
}
