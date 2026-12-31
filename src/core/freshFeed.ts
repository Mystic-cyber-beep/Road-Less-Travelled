/** What the bolder Feeds show today. The same all day, different tomorrow, and nothing in it is random or needs the network. */
export interface Taste { /** the last day (a day number) each place was looked at in the Feed */ seen: Record<string, number>; /** where you have been, or driven right past */ been: Set<string>; saved: Set<string> }
export const NO_TASTE: Taste = { seen: {}, been: new Set(), saved: new Set() };

/** A number from 0 to 1 that belongs to this place on this day. */
export function luck(id: string, day: number): number {
  let h = (2166136261 ^ Math.imul(day, 2654435761)) >>> 0;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 2246822507) >>> 0; h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/**
 * Today's places, best first. The day decides most of it; a photo picked by eye counts for something. What you saw in the
 * last week waits its turn, what you have saved is already on your wall, and where you've been comes last.
 * What was seen today doesn't count, so nothing moves while you are looking.
 */
export function forToday<T extends { key: string; lead: number; m: number | null }>(xs: T[], day: number, taste: Taste, n = 14): T[] {
  const score = (x: T) => {
    const ago = day - (taste.seen[x.key] ?? -999), waited = ago > 0 && ago < 7 ? 8 - ago : 0;
    return luck(x.key, day) * 9 + Math.min(x.lead, 24) * 0.2 + waited + (taste.saved.has(x.key) ? 4 : 0) + (taste.been.has(x.key) ? 12 : 0);
  };
  const by = xs.map((x) => ({ x, s: score(x) })).sort((a, b) => a.s - b.s || (a.x.key < b.x.key ? -1 : 1)).map((y) => y.x);
  // a dream or two from far away and the rest somewhere you could really go, unless nearly everything is far
  const far = by.filter((x) => (x.m ?? 0) > 300_000), pool = by.length - far.length < 5 ? by : by.filter((x) => !far.slice(2).includes(x));
  // never a day with nothing close by, when there is something close by
  const near = pool.filter((x) => x.m != null && x.m < 40_000).slice(0, 4), rest = pool.filter((x) => !near.includes(x)).slice(0, Math.max(0, n - near.length));
  return pool.filter((x) => near.includes(x) || rest.includes(x));
}

/** Puts people's posts in among the places: one of theirs after the first, and then every third. A new one (this week) goes right at the top. */
export function withPeople<T extends { key: string; at?: number }>(places: T[], people: T[], now: number): T[] {
  const left = [...people], out: T[] = [], rest = [...places];
  if (left[0]?.at != null && now - left[0].at < 7 * 86_400_000) out.push(left.shift()!);
  while (rest.length || left.length) {
    if (rest.length) out.push(rest.shift()!);
    if (left.length) out.push(left.shift()!);
    out.push(...rest.splice(0, 1));
  }
  return out;
}

/** The first thing worth saying from a longer note, short enough for under a photo. */
export function fewWords(s: string | null | undefined, max = 72): string {
  const whole = (s ?? '').replace(/\s+/g, ' ').trim(); if (!whole) return '';
  const first = /^.{12,}?[.!?](?=\s|$)/.exec(whole)?.[0] ?? whole;
  if (first.length <= max) return first;
  const cut = /^.{20,}?(?=[,;:])/.exec(first)?.[0];
  if (cut && cut.length <= max) return `${cut}.`;
  return `${first.slice(0, max).replace(/\s+\S*$/, '')}…`;
}
