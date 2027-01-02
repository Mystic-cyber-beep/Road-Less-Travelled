import { fmtKm } from '../theme';
import * as Location from 'expo-location';
import { pickSurprise, suggestRoads, Suggestion } from '../core/explore';
import { bounded } from '../core/bounded';
import { LonLat, haversine, projectToSegment } from '../core/geo';
import { ExplorationPlan, planExploration } from '../core/router';
import { getDb } from '../data/db';
import { mapState } from '../state/mapState';
import { store } from '../state/store';
import { usersForView } from './roadLayer';
import { PRIORITY, ROADS_BUSY, aboutHere, areaNetwork, ensureTiles, loadNetwork, roadsBusy, setRoadFocus, tilesAround, tilesForCorridor } from './roadData';
import { exploredIdSet } from './stats';

/** How long to wait for the phone to work out where it is (indoors it may never manage). */
export const FIND_MS = 12_000;

const at = (loc: Location.LocationObject | null | undefined): LonLat | null => (loc ? [loc.coords.longitude, loc.coords.latitude] : null);
const got = <T>(r: { state: string; value?: T }): T | null => (r.state === 'done' ? r.value ?? null : null);

/**
 * Where you are, or null. Never waits longer than a few seconds: a phone that can't get a fix now
 * may never answer, so then its own fix from the last half hour is used.
 *
 * `ask: false` is for a page that is only opening: if location isn't allowed yet the phone is not asked,
 * because nobody has pressed anything that needs it.
 * Nor does Google's "Location Accuracy" box open over the page then: only a press may bring that up (see googleBox.test).
 *
 * `fresh`: for a way that starts here. A minute or two old is a kilometre or two back along the road.
 *
 * `now`: for "Follow my location". As fresh, and when the phone can't say, null: never a place from before, which the map then
 * went to as if they were there (live run 135: up to 20 km off after Location had been off and on).
 */
export async function getHere({ ask = true, now = false, fresh = now }: { ask?: boolean; fresh?: boolean; now?: boolean } = {}): Promise<LonLat | null> {
  const before = () => (now ? null : mapState.userPos);
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted) {
      if (!ask) return before();
      const req = await Location.requestForegroundPermissionsAsync();
      if (!req.granted) return before();
    }
    const p = at(got(await bounded(() => Location.getLastKnownPositionAsync(fresh ? { maxAge: 15_000, requiredAccuracy: 60 } : { maxAge: 120_000, requiredAccuracy: 200 }), 4000)))
      ?? at(got(await bounded(() => Location.getCurrentPositionAsync({ accuracy: fresh ? Location.Accuracy.High : Location.Accuracy.Balanced, mayShowUserSettingsDialog: ask }), FIND_MS)))
      ?? (now ? null : at(got(await bounded(() => Location.getLastKnownPositionAsync({ maxAge: 30 * 60_000, requiredAccuracy: 1000 }), 4000))));
    if (!p) return before();
    mapState.userPos = p;
    return p;
  } catch {
    return before();
  }
}

/** The last place the phone knew it was, however long ago. Only for a start that says it's old. */
export async function lastKnownPlace(): Promise<LonLat | null> {
  return at(got(await bounded(() => Location.getLastKnownPositionAsync(), 4000)));
}

/** Why there's no location, in plain words: not allowed, or allowed but the phone can't find itself. */
export async function noLocationReason(): Promise<string> {
  const perm = got(await bounded(() => Location.getForegroundPermissionsAsync(), 4000));
  return perm?.granted ? 'Your phone couldn’t work out where you are just now.' : 'Location isn’t allowed for this app.';
}

/** Whose exploration counts as "explored" for suggestions: the current map view (me by default). */
async function viewExplored(): Promise<Set<string>> {
  const s = store.get();
  const ids = usersForView(s.viewMode.kind === 'none' ? { kind: 'me' } : s.viewMode, s.me.id, s.members);
  return exploredIdSet(ids);
}

const seen = new Set<string>();

/**
 * Surprise Me: start close by (a few tiles, usually already cached by the background
 * prefetch) and only widen the search if everything near is explored.
 */
export async function surpriseMe(onProgress: (msg: string) => void, again = false, isCancelled: () => boolean = () => false): Promise<Suggestion | null> {
  const here = (await getHere()) ?? mapState.center;
  setRoadFocus(aboutHere(here));
  if (!again) seen.clear();
  const s = store.get().settings;
  const explored = await viewExplored();
  const asked = Date.now();
  for (const radius of [2500, 6000, 14000, 30000]) {
    if (isCancelled()) return null;
    onProgress(radius > 2500 ? 'Looking a little further afield…' : 'Finding roads you haven’t explored…');
    const keys = tilesAround(aboutHere(here), radius);
    const failed = await ensureTiles(keys, (d, n) => n > 1 && onProgress(`Loading roads nearby ${d}/${n}…`), radius > 14000 ? 2 : 1);
    if (isCancelled()) return null;
    if (failed.length === keys.length) throw new Error((await roadsBusy(asked)) ? ROADS_BUSY : 'offline');
    const net = await areaNetwork(keys);
    const list = suggestRoads(net, here, explored, {
      allowUnsealed: s.allowUnsealed, allow4wd: s.allow4wd, preferDistance: radius / 2.5, maxDistance: radius, exclude: seen,
    });
    const pick = pickSurprise(list);
    if (pick) {
      seen.add(pick.key);
      return pick;
    }
  }
  return null;
}

export const MAX_ROUTE_KM = 90;

export async function explorationRoute(dest: LonLat, onProgress: (msg: string) => void): Promise<{ plan: ExplorationPlan | null; from: LonLat; reason?: string }> {
  const from = (await getHere()) ?? mapState.center;
  const dist = haversine(from, dest);
  if (dist > MAX_ROUTE_KM * 1000) {
    return { plan: null, from, reason: `That's ${fmtKm(dist, 0)} away. Exploration routes work for trips up to ${fmtKm(MAX_ROUTE_KM * 1000, 0)} — use Google Maps to get there, then try Surprise Me nearby.` };
  }
  const margin = Math.max(3000, dist * 0.3);
  const keys = tilesForCorridor(aboutHere(from), dest, margin);
  onProgress('Loading roads between here and there…');
  setRoadFocus(aboutHere(from));
  const asked = Date.now();
  const failed = await ensureTiles(keys, (d, n) => onProgress(`Loading roads ${d}/${n}…`), keys.length > 30 ? 2 : 1, false, PRIORITY.now);
  if (failed.length > keys.length / 3) return { plan: null, from, reason: (await roadsBusy(asked)) ? ROADS_BUSY : 'Couldn’t download road data — check your reception and try again.' };
  onProgress('Planning a route along new roads…');
  await new Promise((r) => setTimeout(r, 0));
  const net = await loadNetwork(keys);
  const s = store.get().settings;
  const plan = planExploration(net, from, dest, await viewExplored(), { allowUnsealed: s.allowUnsealed, allow4wd: s.allow4wd, maxDetour: s.maxDetour });
  return { plan, from, reason: plan ? undefined : 'Couldn’t find a drivable route — the destination may be off the road network.' };
}

export interface RoadInfo {
  name: string;
  explorers: { userId: string; name: string; color: string; emoji: string | null; /** only for yourself: family see which roads, never when or how often */ own?: { firstAt: number; times: number } }[];
}

/** Who has explored the road at this point? Considers everyone visible to you. */
export async function roadInfoAt(p: LonLat, zoom: number): Promise<RoadInfo | null> {
  const tol = Math.max(8, Math.min(60, 25 * 2 ** (15 - zoom)));
  const dLat = (tol + 60) / 111320, dLon = (tol + 60) / (111320 * Math.cos((p[1] * Math.PI) / 180));
  const db = await getDb(), who = usersForView({ kind: 'family' }, store.get().me.id, store.get().members); // never another account that was used on this phone
  const rows = await db.getAllAsync<any>(
    `SELECT * FROM explored WHERE lat1 BETWEEN ? AND ? AND lon1 BETWEEN ? AND ? AND user_id IN (${who.map(() => '?').join(',')})`,
    p[1] - dLat, p[1] + dLat, p[0] - dLon, p[0] + dLon, ...who,
  );
  let best: { d: number; row: any } | null = null;
  for (const r of rows) {
    const d = projectToSegment(p, [r.lon1, r.lat1], [r.lon2, r.lat2]).dist;
    if (d <= tol && (!best || d < best.d)) best = { d, row: r };
  }
  if (!best) return null;
  // everyone who explored this piece or its immediate neighbours on the same way
  const same = rows.filter((r) => r.piece_id === best!.row.piece_id || (r.way_id === best!.row.way_id && Math.abs(r.seq - best!.row.seq) < 1.01));
  const s = store.get();
  const byUser = new Map<string, { firstAt: number; times: number }>();
  for (const r of same) {
    const cur = byUser.get(r.user_id);
    byUser.set(r.user_id, { firstAt: Math.min(cur?.firstAt ?? Infinity, r.first_at), times: Math.max(cur?.times ?? 0, r.times) });
  }
  const explorers = [...byUser.entries()].map(([uid, v]) => {
    const m = uid === s.me.id ? { name: `${s.me.name || 'You'} (you)`, color: s.me.color, emoji: s.me.emoji } : s.members.find((x) => x.userId === uid);
    return { userId: uid, name: m?.name ?? 'Family member', color: m?.color ?? '#888', emoji: m?.emoji ?? null, own: uid === s.me.id ? v : undefined };
  });
  explorers.sort((a, b) => Number(!!b.own) - Number(!!a.own) || a.name.localeCompare(b.name)); // not by who was first: that would tell
  return { name: best.row.name ?? 'Unnamed road', explorers };
}
