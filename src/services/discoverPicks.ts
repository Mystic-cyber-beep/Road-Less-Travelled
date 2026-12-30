import { heroIndex } from '../core/photoLicence';
import { LonLat } from '../core/geo';
import { slowMinutes } from '../core/driveEstimate';
import { sunsetAfter } from '../core/headBack';
import { Place } from '../core/places';
import { fmtClock, zoneOf } from '../core/sun';
import { WORTH_LEADING, Worth } from '../data/worthLeading';
import { Closer, closerPlaces } from './closer';
import { isShut } from './closures';
import { GalleryPhoto, catalogueGallery, curatedPhoto, fileKey, leadPhoto } from './placeGallery';

/**
 * What Discover shows: real places near here that aren't on this person's map, each with a photo somebody chose.
 * A place without one is still in "Everything near you" and on the map; it never stands at the top as a blank card.
 */
export interface Pick extends Closer { photo: GalleryPhoto; why: string; /** something true about today, or null */ today: string | null; top: boolean; sunset: boolean; dark: boolean }

const norm = (k: string) => fileKey(k).replace(/^(File|drive):/, '').replace(/^File:/, '');
export const worthOf = (g: GalleryPhoto | null): Worth | null => (g && !g.unseen ? WORTH_LEADING[norm(g.key)] ?? null : null);
/** The chosen photo of a place, wherever in its gallery it is; else one its page was reviewed with. Null: not for the top. */
export function goodPhoto(p: Place): { photo: GalleryPhoto; worth: Worth | null } | null {
  const all = [leadPhoto(p), curatedPhoto(p), ...catalogueGallery(p)].filter((g): g is GalleryPhoto => !!g && !g.unseen);
  const chosen = all.find(worthOf);
  if (chosen) return { photo: chosen, worth: worthOf(chosen) };
  const kept = curatedPhoto(p) ?? all.find((g) => g.first);
  return kept ? { photo: kept, worth: null } : null;
}

const MIN = 60_000, FIVE = 5 * MIN, HALF = 30 * MIN;
/**
 * One true thing about today: when they could be there by, or when to leave for the sunset. The drive is only an estimate, so
 * both allow for a slow one (slowMinutes), and "by" is the next half hour after that. Times are the place's own.
 */
export function todayLine(p: Place, min: number, sunset: boolean, now: number): string | null {
  const there = now + min * MIN, set = sunsetAfter(p.lonlat, there), clock = (t: number) => fmtClock(new Date(t), zoneOf('AU', p.lonlat)).replace(/\s/g, '\u00a0');
  if (sunset && set && set - now < 5 * 60 * MIN) return `Sunset’s at ${clock(set)}. Leave by ${clock(Math.floor((set - (slowMinutes(min) + 10) * MIN) / FIVE) * FIVE)} to catch it.`;
  return set && set - there > 60 * MIN ? `You could be there by ${clock(Math.ceil((now + slowMinutes(min) * MIN) / HALF) * HALF)}.` : null;
}

export function picksFrom(list: Closer[], now: number): Pick[] {
  const seen = new Set<string>(), out: Pick[] = [];
  for (const c of list) {
    const g = isShut(c.place) ? null : goodPhoto(c.place);
    if (!g || g.worth?.plain || (g.worth?.months && !g.worth.months.includes(new Date(now).getMonth() + 1)) || seen.has(norm(g.photo.key))) continue;
    seen.add(norm(g.photo.key));
    const sunset = !!g.worth?.sunset;
    out.push({ ...c, photo: g.photo, why: g.worth?.why ?? c.line, sunset, top: !!g.worth?.top, dark: c.easy.includes('Best in daylight'), today: todayLine(c.place, c.foot ?? c.min, sunset, now) });
  }
  return out.sort((a, b) => a.min - b.min);
}
/** Today's place: steady all day, another tomorrow. A sunset one when the sun is about to go down. Nothing at all rather than a poor one. */
export function topPick(list: Pick[], now: number): Pick | null {
  const inRange = list.filter((x) => x.min <= 60), light = inRange.filter((x) => !x.dark), near = light.length ? light : inRange, good = near.filter((x) => x.top), able = good.length ? good : near;
  const glow = able.filter((x) => x.sunset && x.today?.startsWith('Sunset')), from = glow.length ? glow : able;
  const mine = now - new Date(now).getTimezoneOffset() * MIN; // a new place at their midnight, not Greenwich's
  const one = from.length ? from[heroIndex(from.length, 'discover', mine)] : null;
  return one?.dark ? { ...one, today: 'It’ll be dark by the time you’re there. One for tomorrow.' } : one;
}
/** What the page last showed, so an opened place has its words at once. */
const known = new Map<string, Pick>();
export const knownPick = (id: string | undefined) => (id ? known.get(id) ?? null : null);
export async function discoverPicks(here: LonLat, now = Date.now()): Promise<{ top: Pick | null; rest: Pick[]; all: Pick[] }> {
  const all = picksFrom((await closerPlaces(here, now, true)).list, now), top = topPick(all, now);
  for (const x of all) known.set(x.place.id, x);
  return { top, rest: all.filter((x) => x.place.id !== top?.place.id), all };
}
