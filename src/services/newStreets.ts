import { LonLat, expandBBox } from '../core/geo';
import { LOOP, NewStreet, StreetLoop, StreetMode, around, newStreets, streetLoops, walkedPieces } from '../core/newStreet';
import { RoadNetwork } from '../core/roads';
import { store } from '../state/store';
import { myWalks } from './closer';
import { getHere, noLocationReason } from './exploreActions';
import { knownPlaceName } from './geocode';
import { PRIORITY, ROADS_BUSY, ensureTiles, loadNetwork, roadsBusy, setRoadFocus, tilesAround, tilesWithoutCare, yieldToUI } from './roadData';
import { exploredIdSet } from './stats';

/**
 * "New street", with what the phone has: the road map (kept in 5 km squares, asked for by square and never by point, as
 * Surprise Me does) and this person's own roads and walks. The loop is worked out here, on the phone.
 */
export const NEAR_M = 1000;
export interface Around { totalM: number; doneM: number; streets: number; doneStreets: number; name: string | null }
export type StreetAnswer =
  | { ok: false; why: 'nowhere' | 'offline' | 'none'; text: string }
  | { ok: true; here: LonLat; net: RoadNetwork; done: Set<string>; streets: NewStreet[]; loops: StreetLoop[]; /** null when part of the road map is missing: a share of half the streets would be wrong */ around: Around | null; /** some roads couldn't be checked */ partial: boolean };

export async function newStreetsNear(mode: StreetMode, onProgress: (m: string) => void = () => {}, stopped: () => boolean = () => false): Promise<StreetAnswer | null> {
  const here = await getHere();
  if (!here) return { ok: false, why: 'nowhere', text: await noLocationReason() };
  setRoadFocus(here);
  const keys = tilesAround(here, Math.max(LOOP[mode].reach, NEAR_M) + 200);
  onProgress('Looking at the streets near you…');
  const asked = Date.now();
  const failed = new Set(await ensureTiles(keys, undefined, 1, false, PRIORITY.now));
  // roads saved before the app looked at who each one is for: asked for once more. The saved ones stay if that fails
  const old = await tilesWithoutCare(keys.filter((k) => !failed.has(k)));
  if (old.length) await ensureTiles(old, undefined, 1, true, PRIORITY.now);
  if (stopped()) return null;
  if (failed.size === keys.length) return { ok: false, why: 'offline', text: (await roadsBusy(asked)) ? ROADS_BUSY : 'The streets around here aren’t on this phone yet, and they couldn’t be fetched just now. Try again when you have reception.' };
  const net = await loadNetwork(keys);
  if (!net.pieces.length) return { ok: false, why: 'none', text: 'The map shows no public streets close to here.' };
  onProgress('Finding the ones that are new to you…');
  await yieldToUI();
  const done = await exploredIdSet([store.get().me.id]);
  const walks = await myWalks(expandBBox({ minLon: here[0], minLat: here[1], maxLon: here[0], maxLat: here[1] }, LOOP[mode].reach));
  for (const id of walkedPieces(net, walks)) done.add(id);
  if (stopped()) return null;
  const allowUnsealed = store.get().settings.allowUnsealed;
  const streets = newStreets(net, here, done, mode, allowUnsealed);
  const loops = streets.length ? await streetLoops(net, here, done, mode, { allowUnsealed, breathe: yieldToUI }) : [];
  if (stopped()) return null;
  const share = failed.size ? null : { ...around(net, here, done, NEAR_M), name: await knownPlaceName(here).catch(() => null) };
  return { ok: true, here, net, done, streets, loops, around: share?.totalM ? share : null, partial: failed.size > 0 || (await tilesWithoutCare(keys)).length > 0 };
}
