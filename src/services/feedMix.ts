import { useEffect, useMemo, useState } from 'react';
import { onThisDay, shuffled } from '../core/feedMix';
import { LonLat, haversine } from '../core/geo';
import type { MemJourney } from '../core/memories';
import { PinSource } from '../core/pins';
import { Place, whyGo } from '../core/places';
import { getDb, kvGet, kvSet } from '../data/db';
import { store, useApp } from '../state/store';
import { asPlace, regionLabel, searchCatalogue } from './catalogue';
import { asCuratedPlace, curatedDestinations } from './curation';
import { lastKnownPlace } from './exploreActions';
import { GalleryPhoto, catalogueGallery, fileKey, leadPhoto } from './placeGallery';
import { createBoard, loadPins, pinTo, sortBoards } from './pins';

/** A real, public place the Feed can show, with its licensed photos. */
export interface FeedPlace { id: string; place: Place; name: string; why: string; area: string; photos: GalleryPhoto[]; m: number | null; near: boolean }
/** "Near you": an easy half-day there and back. */
const NEAR_M = 80_000;

export const nice = (s: string) => s.replace(/\s*\((picks|pilot)\)\s*/gi, '').replace(/, [A-Z]{2,3}$/, '').trim();
function feedPlace(place: Place, area: string, here: LonLat | null): FeedPlace | null {
  const lead = leadPhoto(place);
  if (!lead || !place.name) return null;
  const seen = new Set<string>();
  const photos = [lead, ...catalogueGallery(place)].filter((g) => { const k = fileKey(g.key); return seen.has(k) ? false : !!seen.add(k); }).slice(0, 6);
  const m = here ? haversine(here, place.lonlat) : null;
  return { id: place.id, place, name: place.name, why: whyGo(place), area, photos, m, near: m != null && m < NEAR_M };
}

/** Places worth going to: the ones a person picked and checked first, then the checked map's, near before far. */
export function feedPlaces(here: LonLat | null, seed: number): FeedPlace[] {
  const out: FeedPlace[] = [], ids = new Set<string>(), files = new Set<string>();
  const add = (p: FeedPlace | null) => { if (!p || ids.has(p.id) || files.has(fileKey(p.photos[0].key))) return; ids.add(p.id); files.add(fileKey(p.photos[0].key)); out.push(p); };
  const areas = new Map(searchCatalogue({ photo: true, tier: 'verified' }, 5000).map((e) => [e.id, nice(regionLabel(e))]));
  const picks = curatedDestinations().map((e) => { const p = asCuratedPlace(e); const f = feedPlace(p, areas.get(p.id) ?? '', here); return f && { ...f, why: e.curation.why }; });
  // somewhere to get out and walk about, not a building to stand in front of
  const rest = searchCatalogue({ kinds: ['lookout', 'waterfall', 'beach', 'reserve', 'garden', 'picnic'], photo: true, tier: 'verified', ...(here ? { near: here } : {}) }, 140).map((e) => feedPlace(asPlace(e), nice(regionLabel(e)), here));
  for (const p of shuffled(picks, seed)) add(p);
  for (const p of shuffled(rest, seed + 1)) add(p);
  return out;
}

/** Where this phone last was, only if location is already allowed: the Feed never asks. */
export function useLastPlace(): { here: LonLat | null; again: () => Promise<void> } {
  const [here, setHere] = useState<LonLat | null>(null);
  const again = useMemo(() => () => lastKnownPlace().then((x) => { if (x) setHere((o) => (o && haversine(o, x) < 500 ? o : x)); }).catch(() => {}), []);
  useEffect(() => { again(); }, [again]);
  return { here, again };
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

// ——— hearts on places: private to this phone, never counted or shown to anyone ———
const LIKED = 'feed:liked', SEEN = 'feed:seen', BOARD = 'pins:lastBoard';
function useIdSet(key: string): [Set<string>, (id: string, on: boolean) => void] {
  const [ids, setIds] = useState<Set<string>>(new Set());
  useEffect(() => { kvGet<string[]>(key, []).then((x) => setIds(new Set(x))).catch(() => {}); }, [key]);
  const put = useMemo(() => (id: string, on: boolean) => setIds((old) => { if (old.has(id) === on) return old; const n = new Set(old); if (on) n.add(id); else n.delete(id); kvSet(key, [...n].slice(-800)).catch(() => {}); return n; }), [key]);
  return [ids, put];
}
export const useLikedPlaces = () => useIdSet(LIKED);
/** Posts you've scrolled past, so a ring round someone's picture means there is really something new. */
export const useSeenPosts = () => useIdSet(SEEN);

/** One tap to keep a place: on the board used last, or the newest, or a first one made for it. Returns the board's name. */
export async function quickPin(src: PinSource): Promise<string> {
  const s = await loadPins(), last = await kvGet<string | null>(BOARD, null);
  const board = s.boards.find((b) => b.id === last) ?? sortBoards(s)[0] ?? await createBoard({ name: 'Places to go' });
  await pinTo([board.id], src);
  await kvSet(BOARD, board.id);
  return board.name;
}
