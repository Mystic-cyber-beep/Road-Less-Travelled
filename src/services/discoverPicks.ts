import { fmtKm, unitsAreMiles } from '../core/units';
import { driveBetween, slowMinutes, upToFive } from '../core/driveEstimate';
import { Dealt, Group, dayOf, deal, groupOf, remember } from '../core/deck';
import { LonLat, haversine } from '../core/geo';
import { sunsetAfter } from '../core/headBack';
import { Place } from '../core/places';
import { fmtClock, sunDown, sunTimes, zoneOf } from '../core/sun';
import { WORTH_LEADING, Worth } from '../data/worthLeading';
import { kvGet, kvSet } from '../data/db';
import { catalogue, asPlace, photoTaste } from './catalogue';
import { Closer, beenNear, closerPlaces } from './closer';
import { isShut } from './closures';
import { curatedDestinations, asCuratedPlace } from './curation';
import { scenicPlaces } from './outings';
import { onForget } from '../state/forget';
import { inSteps } from './pauses';
import { Steps, straight } from '../core/bySteps';
import { GalleryPhoto, curatedPhoto, fileKey, goodPhotos, photoName } from './placeGallery';

/**
 * What Discover shows: real places near here that aren't on this person's map, each with a photo somebody chose.
 * A place without one is still in "Everything near you" and on the map; it never stands at the top as a blank card.
 */
export interface Pick extends Closer { photo: GalleryPhoto; why: string; /** something true about today, or null */ today: string | null; top: boolean; sunset: boolean; dark: boolean; /** where the photo was taken */ spot: LonLat; group: Group }

const norm = (k: string) => fileKey(k).replace(/^(File|drive):/, '').replace(/^File:/, '');
export const worthOf = (g: GalleryPhoto | null): Worth | null => (g && !g.unseen ? WORTH_LEADING[norm(g.key)] ?? null : null);
const monthOf = (now: number) => new Date(now).getMonth() + 1;
/** The photo to lead with: one somebody chose, in its season (a fall after rain, red leaves in autumn), never a dull one. Null: not for the postcards. */
export function goodPhoto(p: Place, now = Date.now()): { photo: GalleryPhoto; worth: Worth | null } | null {
  const all = goodPhotos(p).filter((g) => !g.unseen), inSeason = all.filter((g) => { const m = worthOf(g)?.months; return !m || m.includes(monthOf(now)); }), best = (g: GalleryPhoto) => photoTaste(photoName(g)) === 'best';
  const kept = curatedPhoto(p), one = inSeason.find((g) => best(g) && worthOf(g)) ?? inSeason.find(worthOf) ?? inSeason.find(best) ?? inSeason.find((g) => g.key === kept?.key || g.first);
  return one ? { photo: one, worth: worthOf(one) } : null;
}

const MIN = 60_000, FIVE = 5 * MIN, TEN = 10 * MIN;
/** Times are the place's own. It is a short drive away, so outside Australia that is the clock on this phone. */
const clockAt = (p: LonLat, t: number) => fmtClock(new Date(t), p[0] > 112 && p[0] < 154 && p[1] < -11 ? zoneOf('AU', p) : undefined).replace(/\s/g, '\u00a0');
/**
 * One true thing about today: about when they could be there by, or when to leave for the sunset. The drive is only an estimate,
 * so both allow for a slow one (slowMinutes), to the next ten minutes, from the minutes as they are shown. Over an hour away it is too loose to say.
 */
export function todayLine(p: Place, min: number, sunset: boolean, now: number): string | null {
  const there = now + min * MIN, set = sunsetAfter(p.lonlat, there), by = Math.ceil((now + slowMinutes(upToFive(min)) * MIN) / TEN) * TEN;
  if (sunset && set && set - now < 5 * 60 * MIN) return `Sunset’s at ${clockAt(p.lonlat, set)}. Leave by ${clockAt(p.lonlat, Math.floor((set - (slowMinutes(min) + 10) * MIN) / FIVE) * FIVE)} to catch it.`;
  if (set === undefined) return min <= 60 ? `You could be there by about ${clockAt(p.lonlat, by)}.` : null; // the sun doesn’t set there just now
  if (!set || set - by < 20 * MIN) return 'It’ll be dark by the time you’re there.';
  return min <= 60 && set - there > 60 * MIN ? `You could be there by about ${clockAt(p.lonlat, by)}.` : null;
}

const pickOf = (c: Closer, now: number): Pick | null => {
  const g = isShut(c.place) ? null : goodPhoto(c.place, now);
  if (!g || g.worth?.plain) return null;
  const sunset = !!g.worth?.sunset;
  return { ...c, photo: g.photo, why: g.worth?.why ?? c.line, sunset, top: !!g.worth?.top, dark: c.easy.includes('Best in daylight'), today: todayLine(c.place, c.foot ?? c.min, sunset, now), spot: g.worth?.at ?? c.place.lonlat, group: g.worth?.as ?? groupOf(c.place.kind) };
};
export const picksFrom = (list: Closer[], now: number): Pick[] => straight(pickSteps(list, now));
function* pickSteps(list: Closer[], now: number): Steps<Pick[]> {
  const seen = new Set<string>(), out: Pick[] = [];
  for (const c of list) {
    yield;
    const x = pickOf(c, now);
    if (!x || seen.has(norm(x.photo.key))) continue;
    seen.add(norm(x.photo.key));
    out.push(x);
  }
  return out.sort((a, b) => a.min - b.min);
}
/** Good drives that start near here. The minutes are to where it starts. */
async function drives(here: LonLat): Promise<Closer[]> {
  const near = scenicPlaces().map((place) => ({ place, min: driveBetween(here, place.lonlat).min })).filter((x) => x.min <= 75), been = await beenNear(here, near.map((x) => ({ ...x.place, lonlat: x.place.route!.via[0] ?? x.place.route!.to })));
  return near.filter((x) => !been(x.place)).map(({ place, min }) => ({ place, min: Math.max(1, Math.round(min)), when: `A drive that starts about ${upToFive(min)} minutes away`, line: `${place.info.description}.`, photo: null, notes: ['The minutes are to where the drive starts.', ...(place.route!.sealed ? [] : ['Some of it is unsealed.'])], arrival: null, foot: null, easy: [] }));
}

/** What the page last showed, so an opened place has its words at once. */
export type Known = Omit<Pick, 'photo' | 'spot' | 'group' | 'sunset' | 'top' | 'dark'> & { photo: GalleryPhoto | null };
const known = new Map<string, Known>();
onForget(() => known.clear()); // how far it was, and whether they had been
/** For a place found another way (on Discover's map, somewhere else in the world). What was worked out from here is never replaced. */
export const tellPick = (k: Known) => { if (!known.has(k.place.id)) known.set(k.place.id, k); };
export const knownPick = (id: string | undefined): Known | null => (id ? known.get(id) ?? null : null);

export interface Discover {
  /** today's postcards, the front one first, and today's other places */
  deck: Pick[]; more: Pick[];
  /** checked places near here with no photo good enough to show: nearest first */
  plain: Closer[];
  /** when little is near: real places a long way off, by distance only */
  far: (Pick & { away: number })[];
  all: Pick[];
  /** after dark: when the sun is next up here, and whether that is tomorrow */
  night: { up: string; tomorrow: boolean } | null;
}
const KEY = 'discover:dealt';
export function nightAt(here: LonLat, now: number): Discover['night'] {
  if (!sunDown(here, new Date(now))) return null;
  for (const d of [-1, 0, 1]) { const s = sunTimes(here[0], here[1], new Date(now + d * 86_400_000)); if (s && s.rise.getTime() > now) return { up: clockAt(here, s.rise.getTime()), tomorrow: dayOf(s.rise.getTime()) > dayOf(now) }; }
  return null;
}
/** A place too far to guess the drive: we know the straight line, and the road is never shorter. */
export const awayWords = (m: number) => { const ten = unitsAreMiles() ? 16_093.44 : 10_000; return `At least ${fmtKm(Math.floor(m / ten) * ten, 0)} away`; };
/** A long way off, for somewhere with little around it: good photos only, nearest first, no two together. */
function* farPicks(here: LonLat, now: number, not: Set<string>): Steps<Discover['far']> {
  const all = [...curatedDestinations().map(asCuratedPlace), ...catalogue().places.map(asPlace), ...scenicPlaces()].map((place) => ({ place, away: haversine(here, place.lonlat) })).filter((x) => x.away > 60_000 && x.away < 900_000 && x.place.name && !not.has(x.place.id)).sort((a, b) => a.away - b.away), out: Discover['far'] = [];
  for (const { place, away } of all) {
    if (out.length >= 7) break;
    yield;
    if (out.some((o) => haversine(o.spot, place.lonlat) < 25_000)) continue;
    const x = pickOf({ place, min: 999, when: '', line: place.info.description ?? '', photo: null, notes: [], arrival: null, foot: null, easy: [] }, now);
    if (x && x.top) out.push({ ...x, today: null, away, when: awayWords(away) });
  }
  return out;
}

export async function discoverPicks(here: LonLat, now = Date.now()): Promise<Discover> {
  const list = (await closerPlaces(here, now, true)).list, all = (await inSteps('map places', pickSteps([...list, ...(await drives(here))], now)))!, day = dayOf(now), night = nightAt(here, now);
  const glow = night ? [] : all.filter((x) => x.sunset && x.min <= 60 && x.today?.startsWith('Sunset')), past = await kvGet<Dealt[]>(KEY, []).catch(() => [] as Dealt[]);
  const lastLed = (id: string) => Math.max(0, ...past.filter((p) => p.day < day && p.deck[0] === id).map((p) => p.day));
  const first = glow.sort((a, b) => Number(b.top) - Number(a.top) || lastLed(a.place.id) - lastLed(b.place.id) || a.min - b.min)[0]?.place.id;
  const d = deal(all.map((x) => ({ id: x.place.id, group: x.group, top: x.top, min: x.min, spot: x.spot })), past, day, first);
  if (d.deck.length) await kvSet(KEY, remember(past, d)).catch(() => {});
  const of = (ids: string[]) => ids.map((id) => all.find((x) => x.place.id === id)!), deck = of(d.deck), more = of(d.more);
  const shown = [...deck, ...more], good = new Set(all.map((x) => x.place.id));
  const plain = list.filter((c) => !good.has(c.place.id) && !isShut(c.place) && shown.every((s) => haversine(s.spot, c.place.lonlat) > 1500));
  const far = all.length < 5 ? (await inSteps('map places', farPicks(here, now, new Set(list.map((c) => c.place.id)))))! : [];
  for (const x of [...far, ...all]) known.set(x.place.id, x);
  for (const c of plain) known.set(c.place.id, { ...c, photo: null, why: c.line, today: todayLine(c.place, c.foot ?? c.min, false, now) });
  return { deck, more, plain, all, night, far };
}
