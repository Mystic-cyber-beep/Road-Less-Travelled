import { needsBoat, waterBetween } from '../core/closer';
import { driveReachKm } from '../core/driveEstimate';
import { LonLat, haversine } from '../core/geo';
import { MAX_BUDGET, Outing, OutingCandidate, fmtBudget, fmtDuration, hilly, legEstimate, outingWaypoints } from '../core/outings';
import { Place, placeLabel } from '../core/places';
import { Area, Ask, Candidate, Nearest, nearestMiss, onIt, onItsOwn, thatFit, together } from '../core/somewhere';
import { fmtKm } from '../core/units';
import { dirtLine } from '../data/dirtRoads';
import { SCENIC_DRIVES } from '../data/scenicDrives';
import { visitStay, visitWalk } from './catalogue';
import { beenNear } from './closer';
import { arrivalFor, curatedFor, plannerNote } from './curation';
import { FoundRoad, findDirtRoads } from './dirtRoadsIn';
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
}

/** One of theirs or ours as a road to drive. Not checked by us is said first. */
function roadPlace(r: FoundRoad): Place {
  const l = r.lonlats, at = (f: number) => l[Math.round((l.length - 1) * f)];
  return { id: r.id, kind: 'scenic', name: r.name, lonlat: l[0], source: 'osm', info: { description: `${r.dirtPct >= 99 ? 'Dirt all the way' : `About ${Math.round(r.dirtPct)}% dirt`}, by the map. Look before you go.` },
    route: { to: l[l.length - 1], via: [0.2, 0.4, 0.6, 0.8].map(at), km: r.km, terrain: 'country', sealed: false } };
}
const driven = new Set(SCENIC_DRIVES.filter((d) => d.unsealed && !d.unseen).map((d) => d.id));
const newWords = (pct: number | null | undefined) => (pct == null ? '' : pct >= 99 ? ' All of it is new to you.' : pct < 1 ? ' You’ve driven all of it.' : ` ${Math.round(pct)}% of it is new to you.`);

/** How far from the middle the time could ever take them. */
export const reachOf = (a: Ask): Area => { const center: LonLat = [(a.start[0] + a.finish[0]) / 2, (a.start[1] + a.finish[1]) / 2]; return { center, km: Math.max(1, driveReachKm(a.minutes, center) / 2) }; };
/** Asking the map for roads over more than this takes too long. */
const WIDEST = 60;

export async function findSomewhere(wish: Wish, here: LonLat | null, signal?: AbortSignal): Promise<Answer | null> {
  const start = wish.start?.lonlat ?? here, stopped = () => !!signal?.aborted;
  if (!start) return null;
  const ask: Ask = { minutes: wish.minutes, start, finish: wish.finish?.lonlat ?? start, area: wish.area }, look = wish.area ?? reachOf(ask);
  const wants = WANTS.filter((w) => wish.wants.includes(w.id)), roads = !wants.length || wish.wants.some((w) => w === 'dirt' || w === 'drive');
  const [all, more] = await Promise.all([everyPlace(stopped), roads ? findDirtRoads({ center: look.center, km: Math.min(WIDEST, look.km), avoidDriven: wish.newOnly, signal }).catch((): FoundRoad[] => []) : []]);
  if (!all || stopped()) return null;
  const facts = new Map(more.map((r) => [r.id, r])), names = new Set(all.filter((p) => p.route).map((p) => p.id));
  const lines = new Map<string, LonLat[]>(more.map((r) => [r.id, r.lonlats]));
  const places = [...all, ...more.filter((r) => !names.has(r.id) && r.lonlats.length > 1).map(roadPlace)];
  const rest: Candidate[] = [], cands = await inSteps('map places', (function* () {
    const out: Candidate[] = [];
    for (const p of places) {
      yield;
      // what no day could reach isn't looked at any closer
      const line = lines.get(p.id) ?? dirtLine(p.id), far = Math.min(...(p.route ? [p.lonlat, p.route.to] : [p.lonlat]).map((a) => legEstimate(start, a).min + legEstimate(a, ask.finish).min));
      if (far > MAX_BUDGET || waterBetween(start, p.lonlat) || needsBoat(p.info.description)) continue;
      const hits = wants.filter((w) => w.fits(p)).length, place = candidate(p), r = facts.get(p.id);
      const c: Candidate = { place, on: onIt(place, line), hits, rank: asSpot(p, '').rank * 0.25 + (r && !r.checked ? 0.3 : 0) + (r?.newPct != null ? (1 - r.newPct / 100) * 0.5 : 0) };
      (hits || !wants.length ? out : rest).push(c);
    }
    return out;
  })(), stopped);
  if (!cands || stopped()) return null;
  // somewhere they have been is no find; a road counts once they have been along it, not past its start
  const near = [...cands, ...rest].map((c) => ({ c, m: haversine(look.center, c.place.lonlat) })).sort((a, b) => a.m - b.m).slice(0, 400).map(({ c }) => middle(c.place));
  const ids = new Set(near.map((p) => p.id)), was = await beenNear(look.center, near);
  const known = (c: Candidate) => { const pct = facts.get(c.place.id)?.newPct; return pct != null ? pct < 50 : ids.has(c.place.id) && was(middle(c.place)); };
  if (stopped()) return null;
  const fresh = wish.newOnly ? cands.filter((c) => !known(c)) : cands, r = await inSteps('map places', (function* () {
    const fits = yield* thatFit(fresh, ask, wish.wants.includes('dirt'));
    if (fits.length) return { fits, days: yield* together(fits, [...fresh, ...rest.filter((c) => !wish.newOnly || !known(c))], ask), next: null, been: 0 };
    return { fits, days: [] as Outing[], next: yield* nearestMiss(fresh, ask), been: wish.newOnly ? (yield* thatFit(cands.filter(known), ask, false)).length : 0 };
  })(), stopped);
  if (!r || stopped()) return null;
  const shown = new Set<string>();
  const found = r.fits.slice(0, 60).map((f): Found => {
    const road = f.place.route, { spot } = asSpot(f.place, `About ${fmtDuration(f.totalMin)} in all. ${fmtDuration(f.thereMin)} to get there${road ? `, ${fmtKm(road.km * 1000, 0).replace(' ', '\u00a0')}\u00a0long` : ''}`);
    const k = spot.photo && fileKey(spot.photo.key), again = !!k && shown.has(k);
    if (k) shown.add(k);
    const line = road && lines.get(f.place.id);
    return { spot: again ? { ...spot, photo: null, ...(line ? { line } : {}) } : { ...spot, ...(line ? { line } : {}) }, totalMin: f.totalMin, outing: named(onItsOwn(f.place, ask), wish), been: known(f), ...(road && !road.sealed ? { note: `${driven.has(f.place.id) ? '' : 'From the map. We haven’t driven it yet.'}${newWords(facts.get(f.place.id)?.newPct)}`.trim() } : {}) };
  });
  const lost = !r.next && !!wish.area && !found.length && !r.been && (waterBetween(start, wish.area.center) || legEstimate(start, wish.area.center).min + legEstimate(wish.area.center, ask.finish).min > MAX_BUDGET - 60);
  return { ask, wish, found, days: r.days.map((d) => named(d, wish)), next: r.next, far: lost, been: r.been };
}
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
    const needs = [next.longer ? fmtBudget(next.minutes) : '', next.wider ? `${fmtKm(next.km! * 1000, 0)} out` : ''].filter(Boolean).join(' and ');
    return { line: `Nothing${a.been ? ' new' : ''} fits ${t}${within}. The nearest is ${next.name}: that needs ${needs}.`, go: `Make it ${needs}` };
  }
  if (a.far) return { line: `Your pin is too far from ${wish.start ? wish.start.name : 'where you are'} for one day.`, go: 'Start from the pin' };
  if (a.been) return { line: `You’ve already been to everything that fits ${t}${within}.`, go: null };
  return { line: `We don’t know of anything like that${within || ' you could get to in a day'} yet.`, go: null };
}

/**
 * The way for the maps app. A road: to the end of it they come to first, then along it through its points to the other end, and
 * on to the finish they chose. Just a place from where they are, and back: null, it has its own directions (car park and all).
 */
export function wayFor(f: Pick<Found, 'outing' | 'spot'>, { wish }: Pick<Answer, 'wish'>): { to: LonLat; waypoints: LonLat[]; names: string[]; origin?: LonLat } | null {
  const p = f.spot.place!, { start, finish } = wish;
  if (!start && !finish && !p.route) return null;
  const stops = outingWaypoints(f.outing), names = stops.map((_, i) => (p.route && !i ? `The start of ${placeLabel(p)}` : placeLabel(p))), from = start ? { origin: start.lonlat } : {};
  return finish ? { to: finish.lonlat, waypoints: stops, names: [...names, finish.name], ...from } : { to: stops[stops.length - 1], waypoints: stops.slice(0, -1), names, ...from };
}
