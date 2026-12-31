import { FeedPlace, placeRadiusKm, adminOf } from '../core/postRegions';
import { kvGet, kvSet } from '../data/db';
import { Place as Found, SearchOptions } from './geocode';
import { LookedUp, lookUp } from './placeSearch';
import { onForget } from '../state/forget';

/**
 * Searching the feed by any real place in the world (a town, landmark, state or country), with or
 * without posts. Uses the same public map search as the rest of the app, with NO location bias:
 * Ubud or Florence come up the same from Adelaide as from anywhere. Only the typed text is sent.
 * A misspelt name is looked up once more under its likely spelling (core/townNames.ts).
 * Results are cached on the phone, so the same search works again offline.
 */
const CACHE = 'feed:places:v1:';
const DAY = 86_400_000;
const memo = new Map<string, LookedUp>();
export const forgetFeedSearches = () => memo.clear();
onForget(forgetFeedSearches);

const ADMIN_TYPES = ['state', 'region', 'province', 'county', 'state_district'];
// streets, houses and shops aren't destinations for the feed
const SKIP_KEYS = ['highway', 'building', 'shop', 'amenity', 'office', 'craft', 'railway', 'public_transport', 'aeroway'];
// the same for our own cafés and shops, which say only what kind they are
const SKIP_KINDS = ['cafe', 'thrift'];

export function asFeedPlace(r: Found): FeedPlace | null {
  if (r.key ? SKIP_KEYS.includes(r.key) : SKIP_KINDS.includes(r.kind)) return null;
  const a = r.address ?? {};
  const country = a.countryCode ? a.countryCode.toUpperCase() : undefined;
  const level: FeedPlace['level'] = r.kind === 'country' ? 'country' : ADMIN_TYPES.includes(r.kind) ? 'admin' : 'place';
  const sub = level === 'country' ? 'Country' : [a.state && a.state !== r.name ? a.state : null, a.country].filter(Boolean).join(', ');
  const admin = level === 'admin' ? r.name : a.state;
  return {
    kind: 'place', name: r.name, sub, lonlat: r.lonlat, ...(r.bbox ? { bbox: r.bbox } : {}),
    ...(country ? { country } : {}), ...(admin ? { admin: country ? adminOf(country, admin)?.name ?? admin : admin } : {}),
    level, radiusKm: placeRadiusKm(r.lonlat, r.bbox),
  };
}

/** The map search for the feed: no position, and answers kept on the phone so the same search works again offline. Throws when offline with nothing kept. */
export async function feedLookUp(q: string, o: SearchOptions = {}): Promise<LookedUp> {
  const query = q.trim();
  if (query.length < 2) return { list: [], spellings: [] };
  const key = `${query.toLowerCase()}|`;
  // nothing found while typing isn't the last word once Search is pressed
  const enough = (r: LookedUp) => r.list.length > 0 || !o.pressed;
  const had = memo.get(key);
  if (had && enough(had)) return had;
  // (an entry from before 30 Dec 2026 has no `found`: it is asked for again)
  const cached = await kvGet<{ at: number; found?: LookedUp } | null>(CACHE + key, null).catch(() => null);
  if (cached?.found && enough(cached.found) && Date.now() - cached.at < 30 * DAY) { memo.set(key, cached.found); return cached.found; }
  try {
    const found = await lookUp(query, undefined, o);
    memo.set(key, found);
    kvSet(CACHE + key, { at: Date.now(), found }).catch(() => {});
    return found;
  } catch (e) {
    if (cached?.found && !o.signal?.aborted) return cached.found; // an old answer beats none
    throw e;
  }
}

// ——— recently chosen places (on this phone only) ———
const RECENT = 'feed:places:recent';
export const recentFeedPlaces = () => kvGet<FeedPlace[]>(RECENT, []);
export async function rememberFeedPlace(p: FeedPlace) {
  const list = (await recentFeedPlaces()).filter((x) => !(x.name === p.name && x.sub === p.sub));
  await kvSet(RECENT, [p, ...list].slice(0, 6));
}
