import { needsBoat, waterBetween } from '../core/closer';
import { driveReachKm } from '../core/driveEstimate';
import { LonLat, haversine } from '../core/geo';
import { MAX_BUDGET, Outing, OutingCandidate, fmtBudget, fmtDuration, hilly, legEstimate, outingWaypoints } from '../core/outings';
import { Place, placeLabel } from '../core/places';
import { Area, Ask, Candidate, Nearest, kmOut, looksFor, nearestMiss, onIt, onItsOwn, roadRank, thatFit, together } from '../core/somewhere';
import { fmtKm } from '../core/units';
import { dirtLine } from '../data/dirtRoads';
import { SCENIC_DRIVES } from '../data/scenicDrives';
import { visitStay, visitWalk } from './catalogue';
import { beenNear } from './closer';
import { arrivalFor, curatedFor, plannerNote } from './curation';
import { FoundRoad, aboutFind, findDirtRoads } from './findRoads';
import { KINDS, Spot, asSpot, everyPlace } from './discoverMap';
import { PlanEnd } from './outings';
import { inSteps } from './pauses';
import { fileKey } from './placeGallery';

/** "Somewhere to go": everything they said on the one page, answered from the places and roads in the app. */
export type WantId = 'dirt' | 'walk' | 'coast' | 'hills' | 'forest' | 'drive' | 'lookout' | 'waterfall' | 'park' | 'garden' | 'old' | 'picnic';
const kind = (id: string) => KINDS.find((k) => k.id === id)!.fits;
const TREES = /\b((rain)?forests?(?! range)|woodlands?|bushland|stringybarks?|native pines|through trees|trees along)\b/i;
/** What they can ask for: only what there is something to show for. */
export const WANTS: readonly { id: WantId; title: string; fits: (p: Place) => boolean }[] = [
  { id: 'dirt', title: 'Dirt road', fits: kind('dirt') },
  { id: 'walk', title: 'A walk', fits: kind('walk') },
  { id: 'coast', title: 'Coast', fits: (p) => kind('beach')(p) || p.route?.terrain === 'coast' },
  { id: 'hills', title: 'Hills', fits: hilly },
  { id: 'forest', title: 'Forest', fits: (p) => p.kind !== 'garden' && p.kind !== 'heritage' && TREES.test(`${p.name ?? ''} ${p.info.description ?? ''} ${curatedFor(p)?.curation.why ?? ''}`) },
  { id: 'drive', title: 'Scenic drive', fits: (p) => !!p.route },
  { id: 'lookout', title: 'Lookout', fits: kind('lookout') },
  { id: 'waterfall', title: 'Waterfall', fits: kind('waterfall') },
  { id: 'park', title: 'Park', fits: kind('park') },
  { id: 'garden', title: 'Garden', fits: kind('garden') },
  { id: 'old', title: 'History', fits: kind('old') },
  { id: 'picnic', title: 'Picnic spot', fits: kind('picnic') },
];

export interface Wish { minutes: number; /** null: where they are */ start: PlanEnd | null; /** null: back at the start */ finish: PlanEnd | null; area: (Area & { name?: string }) | null; wants: WantId[]; newOnly: boolean }
export interface Found { spot: Spot; totalMin: number; outing: Outing; /** they have been along it, or there */ been: boolean; /** what to know first about a dirt road */ note?: string }
export interface Answer {
  ask: Ask; wish: Wish; found: Found[]; /** with stops on the way */ days: Outing[];
  /** nothing fits: what would, by name */ next: Nearest | null; /** it can't be got to from the start in a day */ far: boolean; /** some fit, but they have been to them */ been: number;
  /** still asking the map for dirt roads */ looking: boolean;
  /** the map was asked for dirt roads: in how many places, how far out from the pin, and whether any of it couldn't be had */ looked: { places: number; km: number; offline: boolean } | null;
}

/** A dirt road from the map as one to drive. All that can be said of it is what the map says. */
function roadPlace(r: FoundRoad, unsaid = 0): Place {
  const l = r.lonlats, at = (f: number) => l[Math.round((l.length - 1) * f)];
  return { id: r.id, kind: 'scenic', name: r.name, lonlat: l[0], source: 'osm', info: { description: `${r.dirtPct >= 99 ? 'Dirt all the way' : `About ${Math.round(r.dirtPct)}% dirt`}, by the map${unsaid ? `, which doesn’t say for about ${Math.round(unsaid)}% of it` : ''}.` },
    route: { to: l[l.length - 1], via: [0.2, 0.4, 0.6, 0.8].map(at), km: r.km, terrain: 'country', sealed: false } };
}
const driven = new Set(SCENIC_DRIVES.filter((d) => d.unsealed && !d.unseen).map((d) => d.id));
const newWords = (pct: number | null | undefined) => (pct == null ? '' : pct >= 99 ? ' All of it is new to you.' : pct < 1 ? ' You’ve driven all of it.' : ` ${Math.round(pct)}% of it is new to you.`);

/** How far from the middle the time could ever take them. */
export const reachOf = (a: Ask): Area => { const center: LonLat = [(a.start[0] + a.finish[0]) / 2, (a.start[1] + a.finish[1]) / 2]; return { center, km: Math.max(1, driveReachKm(a.minutes, center) / 2) }; };

/** The places and the checked roads at once, then the dirt roads the map knows as they are found: `onPart` is given each answer as it stands. */
export async function findSomewhere(wish: Wish, here: LonLat | null, signal?: AbortSignal, onPart?: (a: Answer) => void): Promise<Answer | null> {
  const start = wish.start?.lonlat ?? here, stopped = () => !!signal?.aborted;
  if (!start) return null;
  const ask: Ask = { minutes: wish.minutes, start, finish: wish.finish?.lonlat ?? start, area: wish.area }, look = wish.area ?? reachOf(ask);
  const wants = WANTS.filter((w) => wish.wants.includes(w.id)), dirt = wish.wants.includes('dirt');
  const all = await everyPlace(stopped);
  if (!all || stopped()) return null;
  const facts = new Map<string, FoundRoad>(), cands: Candidate[] = [], rest: Candidate[] = [], been = new Set<string>();
  const take = async (places: Place[]) => {
    const some = await inSteps('map places', (function* () {
      const out: Candidate[] = [];
      for (const p of places) {
        yield;
        // what no day could reach isn't looked at any closer
        const r = facts.get(p.id), line = r?.lonlats ?? dirtLine(p.id), far = Math.min(...(p.route ? [p.lonlat, p.route.to] : [p.lonlat]).map((a) => legEstimate(start, a).min + legEstimate(a, ask.finish).min));
        if (far > MAX_BUDGET || waterBetween(start, p.lonlat) || needsBoat(p.info.description)) continue;
        const hits = wants.filter((w) => w.fits(p)).length, place = candidate(p), photo = asSpot(p, '').rank;
        // a dirt road is as good as the road is; anything else goes by its picture
        const c: Candidate = { place, on: onIt(place, line), hits, rank: p.route && !p.route.sealed ? roadRank(line ?? [p.lonlat, ...p.route.via, p.route.to], p.route.km, r?.newPct ?? null) + (r && !r.checked ? 0.15 : 0) : photo * 0.25 };
        (hits || !wants.length ? cands : rest).push(c); out.push(c);
      }
      return out;
    })(), stopped);
    if (!some || stopped()) return false;
    // a road counts once they have been along it, not past its start. The finder knows better, for those it has given
    const near = some.map((c) => ({ c, m: haversine(look.center, c.place.lonlat) })).sort((a, b) => a.m - b.m).slice(0, 400).map(({ c }) => middle(c.place)), was = await beenNear(look.center, near);
    for (const p of near) if (was(p)) been.add(p.id);
    return !stopped();
  };
  const known = (c: Candidate) => { const pct = facts.get(c.place.id)?.newPct; return pct != null ? pct < 50 : been.has(c.place.id); };
  const answer = async (looking: boolean, looked: Answer['looked']): Promise<Answer | null> => {
    const fresh = wish.newOnly ? cands.filter((c) => !known(c)) : cands, r = await inSteps('map places', (function* () {
      const fits = yield* thatFit(fresh, ask, dirt);
      if (fits.length) return { fits, days: yield* together(fits, [...fresh, ...rest.filter((c) => !wish.newOnly || !known(c))], ask), next: null, been: 0 };
      return { fits, days: [] as Outing[], next: yield* nearestMiss(fresh, ask), been: wish.newOnly ? (yield* thatFit(cands.filter(known), ask, false)).length : 0 };
    })(), stopped);
    if (!r || stopped()) return null;
    const shown = new Set<string>();
    const found = r.fits.slice(0, 60).map((f): Found => {
      const road = f.place.route, fact = facts.get(f.place.id), { spot } = asSpot(f.place, `About ${fmtDuration(f.totalMin)} in all. ${fmtDuration(f.thereMin)} to get there${road ? `, ${fmtKm(road.km * 1000, 0).replace(' ', '\u00a0')}\u00a0long` : ''}`);
      const k = spot.photo && fileKey(spot.photo.key), again = !!k && shown.has(k);
      if (k) shown.add(k);
      return { spot: { ...spot, ...(again ? { photo: null } : {}), ...(road && fact ? { line: fact.lonlats } : {}) }, totalMin: f.totalMin, outing: named(onItsOwn(f.place, ask), wish), been: known(f),
        ...(road && !road.sealed ? { note: `${fact && !fact.checked ? 'From the map. Nobody has checked it.' : driven.has(f.place.id) ? '' : 'From the map. We haven’t driven it yet.'}${newWords(fact?.newPct)}`.trim() } : {}) };
    });
    const lost = !r.next && !!wish.area && !found.length && !r.been && (waterBetween(start, wish.area.center) || legEstimate(start, wish.area.center).min + legEstimate(wish.area.center, ask.finish).min > MAX_BUDGET - 60);
    return { ask, wish, found, days: r.days.map((d) => named(d, wish)), next: r.next, far: lost, been: r.been, looking, looked };
  };

  if (!(await take(all))) return null;
  if (!dirt) return answer(false, null);
  const first = await answer(true, null);
  if (!first) return null;
  onPart?.(first);
  // too far to get to: there is nothing to look for there
  if (first.far) return { ...first, looking: false };
  const looks = wish.area ? [wish.area] : looksFor(ask, look, cands.concat(rest).map((c) => c.place.lonlat)), names = new Set(all.map((p) => p.id));
  const looked = { places: 0, km: 0, offline: false };
  let last: Answer | null = first;
  for (const [i, a] of looks.entries()) {
    const roads = await findDirtRoads({ center: a.center, km: a.km, avoidDriven: wish.newOnly, signal }).catch((): FoundRoad[] => []), about = aboutFind(roads);
    if (stopped()) return null;
    const more = roads.filter((r) => !facts.has(r.id) && r.lonlats.length > 1 && (r.checked || ![...facts.values()].some((o) => sameRoad(o, r))));
    for (const r of more) facts.set(r.id, r);
    // it leaves out the ones they have mostly driven, and ours are always given otherwise
    if (wish.newOnly && about) for (const c of [...cands, ...rest]) if (dirtLine(c.place.id) && !facts.has(c.place.id) && kmOut(c, a.center) <= a.km) been.add(c.place.id);
    looked.places++; looked.km = about?.reachedKm ?? 0; looked.offline ||= about?.offline ?? true;
    if (!(await take(more.filter((r) => !names.has(r.id)).map((r) => roadPlace(r, about?.unsaid[r.id]))))) return null;
    last = await answer(i < looks.length - 1, { ...looked });
    if (!last) return null;
    if (last.looking) onPart?.(last);
  }
  return last;
}
/** Two looks that meet can both find it. */
const sameRoad = (a: FoundRoad, b: FoundRoad) => a.name === b.name && a.lonlats.some((p) => haversine(p, b.lonlats[b.lonlats.length >> 1]) < 300);
const middle = (p: Place): Place => (p.route ? { ...p, lonlat: p.route.via[0] ?? p.route.to } : p);
const named = (o: Outing, w: Wish): Outing => ({ ...o, ...(w.start ? { startName: w.start.name } : {}), ...(w.finish ? { finish: { lonlat: w.finish.lonlat, name: w.finish.name } } : {}) });
/** With the walk somebody read up on counted, and the drive ending at the car park, as in a day out. */
function candidate(p: Place): OutingCandidate {
  const cur = curatedFor(p), park = p.route ? null : arrivalFor(p)?.lonlat ?? null, walk = cur ? cur.curation.walk?.min : visitWalk(p), stay = cur ? undefined : visitStay(p);
  return { ...p, exploredKmNear: 0, ...(cur || park || walk || stay ? { curated: { ...(cur ? plannerNote(cur) : { access: '' }), ...(walk ? { walkMin: walk } : {}), ...(park ? { arrival: park } : {}), ...(stay ? { stayMin: stay } : {}) } } : {}) };
}

/** Why there is nothing, in one line, and what would change that. */
export function nothingWords(a: Answer): { line: string; go: string | null } {
  const { next, wish } = a, t = fmtBudget(wish.minutes), within = wish.area ? ` within ${fmtKm(wish.area.km * 1000, 0)} of your pin` : '';
  if (next) {
    const needs = [next.longer ? fmtBudget(next.minutes) : '', next.wider ? `${fmtKm(next.km! * 1000, 0)} out` : ''].filter(Boolean).map((x) => x.replace(/ /g, '\u00a0')).join(' and ');
    return { line: `Nothing${a.been ? ' new' : ''} fits ${t}${within}. The nearest is ${next.name}: that needs ${needs}.`, go: `Make it ${needs}` };
  }
  if (a.far) return { line: `Your pin is too far from ${wish.start ? wish.start.name : 'where you are'} for one day.`, go: 'Start from the pin' };
  if (a.been) return { line: `You’ve already been to everything that fits ${t}${within}.`, go: null };
  return { line: `We don’t know of anything like that${within || ' you could get to in a day'} yet.`, go: null };
}

/** How far the map was looked through for dirt roads, when that isn't all of it. Never that it was. */
export function lookedWords({ looked, wish }: Pick<Answer, 'looked' | 'wish'>): string | null {
  if (!looked) return null;
  if (looked.offline) return 'We couldn’t get all of the map just now, so there may be dirt roads we missed. Try again with reception.';
  if (!wish.area) return looked.places > 1 ? `We looked for dirt roads in ${looked.places} areas you could get to, not everywhere.` : null;
  return looked.km < wish.area.km - 0.5 ? `We looked for dirt roads up to ${fmtKm(looked.km * 1000, 0)} out from your pin, not all ${fmtKm(wish.area.km * 1000, 0)}.` : null;
}

/**
 * The way for the maps app. A road: to the end of it they come to first, then along it through its points to the other end, and
 * on to the finish they chose. Just a place from where they are, and back: null, it has its own directions (car park and all).
 */
export function wayFor(f: Pick<Found, 'outing' | 'spot'>, { wish }: Pick<Answer, 'wish'>): { to: LonLat; waypoints: LonLat[]; names: string[]; origin?: LonLat } | null {
  const p = f.spot.place!, { start, finish } = wish;
  if (!start && !finish && !p.route) return null;
  const stops = outingWaypoints(f.outing), names = stops.map((_, i) => (p.route && !i ? `The start of ${placeLabel(p)}` : p.route && i < stops.length - 1 ? `Along the road ${i}` : placeLabel(p))), from = start ? { origin: start.lonlat } : {};
  return finish ? { to: finish.lonlat, waypoints: stops, names: [...names, finish.name], ...from } : { to: stops[stops.length - 1], waypoints: stops.slice(0, -1), names, ...from };
}
