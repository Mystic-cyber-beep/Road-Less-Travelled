import { useEffect, useMemo, useState } from 'react';
import { onThisDay, shuffled } from '../core/feedMix';
import { LonLat, haversine } from '../core/geo';
import type { MemJourney } from '../core/memories';
import { PinSource, sourcePlace } from '../core/pins';
import { rightBoard } from '../core/rightBoard';
import { Place, whyGo } from '../core/places';
import { getDb, kvGet, kvSet } from '../data/db';
import { store, useApp } from '../state/store';
import { asPlace, regionLabel, searchCatalogue } from './catalogue';
import { asCuratedPlace, curatedDestinations } from './curation';
import { lastKnownPlace } from './exploreActions';
import { closureFor } from './closures';
import { GalleryPhoto, catalogueGallery, fileKey, leadPhoto } from './placeGallery';
import { boardPins, createBoard, lastBoard, loadPins, pinTo, sortBoards, usedBoard } from './pins';

/** A real, public place the Feed can show, with its licensed photos. */
export interface FeedPlace { id: string; place: Place; name: string; why: string; area: string; photos: GalleryPhoto[]; m: number | null; near: boolean; /** somebody has looked at its photo and it makes you want to go */ good: boolean; /** `why` was written about this very place */ said?: boolean; /** "Closed for now" */ shut?: string | null }
/** "Near you": an easy half-day there and back. */
const NEAR_M = 80_000;

/** Photos looked at one by one (30 Dec 2026): `dull` ones (a fenced mine, a sign, a brown aerial, a readable number plate, strangers' faces) aren't used in the Feed. */
const LOOKS = require('../data/feedLooks.json') as { good: string[]; dull: string[] };
const GOOD = new Set(LOOKS.good), DULL = new Set(LOOKS.dull);
/** 2: seen and lovely. 1: not looked at yet, but the kind of place that rarely disappoints. 0: left out. */
export function appeal(kind: string, g: GalleryPhoto): 0 | 1 | 2 {
  const k = fileKey(g.key);
  return DULL.has(k) ? 0 : GOOD.has(k) || g.asset ? 2 : kind === 'beach' || kind === 'waterfall' || kind === 'lookout' ? 1 : 0;
}

export const nice = (s: string) => s.replace(/\s*\((picks|pilot)\)\s*/gi, '').replace(/, [A-Z]{2,3}$/, '').trim();
/** "Closed for now" when a place is not one to head to (its ClosedNote says why), for the Feed. The one spot here that reads services/closures.ts. */
export const shutWords = (p: Pick<Place, 'id' | 'name' | 'lonlat'>): string | null => { const c = closureFor(p); return c?.hold ? c.label : null; };
function feedPlace(place: Place, area: string, here: LonLat | null): FeedPlace | null {
  const lead = leadPhoto(place);
  if (!lead || !place.name) return null;
  const shut = shutWords(place); // still lovely, and worth knowing about, but never something to go to today
  const seen = new Set<string>();
  const photos = [lead, ...catalogueGallery(place)].filter((g) => { const k = fileKey(g.key); return seen.has(k) ? false : !!seen.add(k); }).slice(0, 6);
  const m = here ? haversine(here, place.lonlat) : null;
  return { id: place.id, place, name: place.name, why: whyGo(place), area, photos, m, near: !shut && m != null && m < NEAR_M, good: !shut && appeal(place.kind, lead) === 2, ...(shut ? { shut } : {}) };
}

/** Places worth going to, only those whose photo is worth stopping for: the ones that have been looked at first. Better few than flat. */
export function feedPlaces(here: LonLat | null, seed: number): FeedPlace[] {
  const out: FeedPlace[] = [], ids = new Set<string>(), files = new Set<string>();
  const add = (p: FeedPlace | null) => { if (!p || ids.has(p.id) || files.has(fileKey(p.photos[0].key))) return; ids.add(p.id); files.add(fileKey(p.photos[0].key)); out.push(p); };
  const areas = new Map(searchCatalogue({ photo: true, tier: 'verified' }, 5000).map((e) => [e.id, nice(regionLabel(e))]));
  const picks = curatedDestinations().map((e) => { const p = asCuratedPlace(e); const f = feedPlace(p, areas.get(p.id) ?? '', here); return f && { ...f, why: e.curation.why, said: true }; });
  // somewhere to get out and walk about, not a building to stand in front of
  const rest = searchCatalogue({ kinds: ['lookout', 'waterfall', 'beach', 'reserve', 'garden', 'picnic'], photo: true, tier: 'verified', ...(here ? { near: here } : {}) }, 140).map((e) => feedPlace(asPlace(e), nice(regionLabel(e)), here));
  const all = [...shuffled(picks, seed), ...shuffled(rest, seed + 1)].filter((p): p is FeedPlace => !!p);
  for (const want of [2, 1] as const) for (const p of all) if (appeal(p.place.kind, p.photos[0]) === want) add(p);
  // one that is shut, now and then, a little way down: it says so, and what is open near it
  const shut = out.filter((p) => p.shut), open = out.filter((p) => !p.shut);
  return shut.length ? [...open.slice(0, 9), shut[0], ...open.slice(9)] : open;
}

/** One of your own trips from this day in an earlier year (or a month ago). Never shown to anyone else. */
export function useMemoryToday(): { trip: MemJourney; label: string } | null {
  const v = useApp((s) => s.dataVersion);
  const [m, setM] = useState<{ trip: MemJourney; label: string } | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      const js = await (await getDb()).getAllAsync<MemJourney>("SELECT id, started_at, ended_at, distance_m, new_m, title, route, places, purpose, activity, photos, note FROM journeys WHERE user_id = ? AND status = 'complete'", store.get().me.id);
      if (live) setM(onThisDay(js, new Date()));
    })().catch(() => {});
    return () => { live = false; };
  }, [v]);
  return m;
}

/** Where you've been, and when, as far as this phone knows: places you've kept and stops it noticed. Only ever read here. */
export function useBeen(): (p: { id: string; lonlat: LonLat }) => number | null {
  const v = useApp((s) => s.dataVersion), [xs, setXs] = useState<{ id: string | null; at: LonLat; when: number }[]>([]);
  useEffect(() => {
    let live = true;
    (async () => {
      const db = await getDb(), me = store.get().me.id;
      const a = await db.getAllAsync<{ lat: number; lon: number; t: number }>('SELECT lat, lon, visited_at t FROM discoveries WHERE user_id = ? AND wish = 0 AND visited_at > 0', me);
      const b = await db.getAllAsync<{ place_id: string; lat: number | null; lon: number | null; t: number }>('SELECT place_id, lat, lon, at t FROM place_stops WHERE user_id = ?', me).catch(() => []);
      if (live) setXs([...a.map((r) => ({ id: null, at: [r.lon, r.lat] as LonLat, when: r.t })), ...b.filter((r) => r.lat != null && r.lon != null).map((r) => ({ id: r.place_id, at: [r.lon!, r.lat!] as LonLat, when: r.t }))].sort((x, y) => y.when - x.when));
    })().catch(() => {});
    return () => { live = false; };
  }, [v]);
  return useMemo(() => (p) => xs.find((x) => x.id === p.id || haversine(x.at, p.lonlat) < 180)?.when ?? null, [xs]);
}

// ——— hearts on places: private to this phone, never counted or shown to anyone ———
const LIKED = 'feed:liked';
function useIdSet(key: string): [Set<string>, (id: string, on: boolean) => void] {
  const [ids, setIds] = useState<Set<string>>(new Set());
  useEffect(() => { kvGet<string[]>(key, []).then((x) => setIds(new Set(x))).catch(() => {}); }, [key]);
  const put = useMemo(() => (id: string, on: boolean) => setIds((old) => { if (old.has(id) === on) return old; const n = new Set(old); if (on) n.add(id); else n.delete(id); kvSet(key, [...n].slice(-800)).catch(() => {}); return n; }), [key]);
  return [ids, put];
}
export const useLikedPlaces = () => useIdSet(LIKED);

/** One tap to keep a place, on the board it belongs on (core/rightBoard); a first one is made when none suits. Returns that board. */
export async function quickPin(src: PinSource): Promise<{ id: string; name: string }> {
  const s = await loadPins(), p = sourcePlace(src);
  const { regionForTaggedPlace } = require('./postRegion') as typeof import('./postRegion');
  let r: ReturnType<typeof regionForTaggedPlace> = null;
  try { r = regionForTaggedPlace({ id: p.id, lonlat: p.lonlat }, null); } catch {}
  const id = rightBoard(sortBoards(s).map((board) => ({ board, pins: boardPins(s, board.id) })), { name: p.name, kind: p.kind, lonlat: p.lonlat, areas: [r?.destination, r?.admin?.name, r?.countryName].filter((x): x is string => !!x) }, await lastBoard());
  const board = s.boards.find((b) => b.id === id) ?? s.boards.find((b) => b.name === 'Places to go') ?? await createBoard({ name: 'Places to go' });
  await pinTo([board.id], src);
  await usedBoard(board.id);
  return { id: board.id, name: board.name };
}
