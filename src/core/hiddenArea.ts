import { LonLat, haversine } from './geo';

/**
 * Hidden areas for live sharing: somewhere private (home, work, where trips keep ending) is never in the middle of the area
 * where nobody is shown, and the area is a different size for everybody. Chosen once, by chance, kept on this phone and never
 * sent or shown. Chosen again each time, it would say more with every trip; so an area, once made, stays as it is.
 */
export interface HiddenArea { at: LonLat; r: number }
/** Somewhere private is at least this far inside the edge, whichever way somebody goes. */
export const INSIDE_M = 450;
/** Made with some room over, so that it will also do for somewhere a few doors away: trip ends move about a little. */
const OFFSET = [250, 450], MORE = [INSIDE_M + 150, INSIDE_M + 350];
/** Sharing ends up to this much before the edge, a different distance every time; and it isn't started this close to it. */
export const EARLY_M = 300;
const between = ([a, b]: number[], x: number) => a + (b - a) * x;
const covers = (a: HiddenArea, p: LonLat) => haversine(a.at, p) + INSIDE_M <= a.r;

export function newArea(p: LonLat, random: () => number): HiddenArea {
  const off = between(OFFSET, random()), way = random() * 2 * Math.PI, r = off + between(MORE, random());
  return { at: [p[0] + (Math.sin(way) * off) / (111_320 * Math.cos((p[1] * Math.PI) / 180)), p[1] + (Math.cos(way) * off) / 110_574], r: Math.round(r) };
}
/** `all` is to be kept (also those not needed now: going back there must not make a new one); `now` is where nobody is shown. */
export function hiddenAreas(spots: LonLat[], had: HiddenArea[], random: () => number): { all: HiddenArea[]; now: HiddenArea[] } {
  const all = [...had];
  for (const p of spots) if (!all.some((a) => covers(a, p))) all.push(newArea(p, random));
  return { all, now: all.filter((a) => spots.some((p) => covers(a, p))) };
}
/** Inside one, or perhaps inside one: the position may be out by `acc` metres. */
export const inHidden = (p: LonLat, acc: number | null, areas: HiddenArea[]) => areas.some((a) => haversine(a.at, p) - (acc ?? 100) < a.r);
