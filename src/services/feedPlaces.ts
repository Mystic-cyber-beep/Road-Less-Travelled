import { FeedPlace, placeRadiusKm, adminOf } from '../core/postRegions';
import { kvGet, kvSet } from '../data/db';
import { Place as Found } from './geocode';
import { lookUp } from './placeSearch';

/**
 * Searching the feed by any real place in the world (a town, landmark, state or country), with or
 * without posts. Uses the same public map search as the rest of the app, with NO location bias:
 * Ubud or Florence come up the same from Adelaide as from anywhere. Only the typed text is sent.
 * A misspelt name is looked up once more under its likely spelling (core/townNames.ts).
 * Results are cached on the phone, so the same search works again offline.
 */
const CACHE = 'feed:places:v1:';
const DAY = 86_400_000;
const memo = new Map<string, FeedPlace[]>();

const ADMIN_TYPES = ['state', 'region', 'province', 'county', 'state_district'];
// streets, houses and shops aren't destinations for the feed
const SKIP_KEYS = ['highway', 'building', 'shop', 'amenity', 'office', 'craft', 'railway', 'public_transport', 'aeroway'];

export function asFeedPlace(r: Found): FeedPlace | null {
  if (r.key && SKIP_KEYS.includes(r.key)) return null;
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

/** Real places matching what was typed, anywhere in the world (cached; throws when offline with nothing cached). */
export async function searchFeedPlaces(q: string, within?: string, o: { pressed?: boolean } = {}): Promise<FeedPlace[]> {
  const query = q.trim();
  if (query.length < 2) return [];
  const key = `${query.toLowerCase()}|${within ?? ''}`;
  // nothing found while typing isn't the last word once Search is pressed
  const enough = (l: FeedPlace[]) => l.length > 0 || !o.pressed;
  if (memo.has(key) && enough(memo.get(key)!)) return memo.get(key)!;
  const cached = await kvGet<{ at: number; list: FeedPlace[] } | null>(CACHE + key, null).catch(() => null);
  if (cached && enough(cached.list) && Date.now() - cached.at < 30 * DAY) { memo.set(key, cached.list); return cached.list; }
  try {
    const found = (await lookUp(within ? `${query}, ${within}` : query, undefined, o)).list;
    const seen = new Set<string>();
    const list = found.map(asFeedPlace).filter((x): x is FeedPlace => !!x).filter((x) => {
      const k = `${x.name.toLowerCase()}|${x.sub.toLowerCase()}`;
      if (seen.has(k)) return false;
      seen.add(k); return true;
    }).slice(0, 8);
    memo.set(key, list);
    kvSet(CACHE + key, { at: Date.now(), list }).catch(() => {});
    return list;
  } catch (e) {
    if (cached) return cached.list; // an old answer beats none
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
