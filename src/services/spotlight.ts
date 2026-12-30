import { useEffect, useState } from 'react';
import { CuratedPlace } from '../core/curated';
import * as C from '../core/communityPosts';
import { LonLat } from '../core/geo';
import { PlaceKind } from '../core/places';
import * as S from '../core/spotlight';
import { kvGet, kvSet } from '../data/db';
import { closureFor } from './closures';
import { communityState, currentActor, useCommunity } from './communityTest';

/**
 * Photo of the week, on this phone (test mode): the moderator's picks and the authors' consent
 * are kept with the test community (services/communityTest.ts); nothing is published. The rules
 * are in core/spotlight.ts.
 *
 *   const { spotlight } = useSpotlight('fleurieu');   // or useSpotlight() for the global photo
 *   spotlight?.asset ?? spotlight?.uri   → the picture
 *   spotlight.place                       → { id, name, lonlat, kind }: open the place / Save to trip
 *   spotlight.credit, .licence, .link     → shown on the photo
 *   spotlight.kind                        → 'editorial' | 'member' (label it)
 *   spotlight.regionLabel, .weekKey       → "Featured: Fleurieu Peninsula", "2026-W52"
 */
const KEY = 'spotlight:test:v1';
const CACHE_KEY = 'spotlight:current:v1';
const SCENIC: (PlaceKind | 'area')[] = ['waterfall', 'beach', 'lookout', 'reserve', 'scenic', 'garden'];

let state: S.SpotlightState | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());

async function load(): Promise<S.SpotlightState> {
  if (!state) state = { ...S.EMPTY_SPOTLIGHT, ...(await kvGet<S.SpotlightState | null>(KEY, null)) };
  return state;
}
async function commit(next: S.SpotlightState) {
  state = next;
  await kvSet(KEY, next);
  emit();
}

/* ---------- the editorial pool ---------- */

let pool: S.SpotlightCandidate[] | null = null;
/**
 * Reviewed, openly licensed photos of exact places from the curated list: scenic kinds only,
 * never a photo marked as not for the hero. Bundled photos (CI) are used first, so it works offline.
 */
export function editorialPool(): S.SpotlightCandidate[] {
  if (pool) return pool;
  const { CURATED_ASSETS } = require('../data/curatedAssets.generated') as typeof import('../data/curatedAssets.generated');
  const list = require('../data/curatedPlaces.json').places as CuratedPlace[];
  pool = list.flatMap((e): S.SpotlightCandidate[] => {
    if (!e.reviewed || e.spotlight === false || closureFor({ id: `curated:${e.id}`, name: e.title, lonlat: (e.curation?.lonlat ?? e.near) as LonLat })) return []; // never lead people to a place that is shut
    const kind = e.kinds.find((k) => SCENIC.includes(k));
    if (!kind) return [];
    const a = CURATED_ASSETS[e.id];
    const ph = e.photo;
    if (!a && !ph) return [];
    const w = a?.width ?? ph!.width, h = a?.height ?? ph!.height;
    return [{
      key: `editorial:${e.id}`, kind: 'editorial',
      ...(a ? { asset: a.image } : { uri: ph!.thumb }),
      place: { id: e.curation?.placeId ?? `curated:${e.id}`, name: e.title, lonlat: (e.curation?.lonlat ?? e.near) as LonLat, kind },
      author: a?.author ?? ph!.author, licence: a?.licence ?? ph!.licence, licenceUrl: a?.licenceUrl ?? ph!.licenceUrl, link: a?.page ?? ph!.page,
      ...(e.curation?.why ? { caption: e.curation.why } : {}),
      landscape: w > h * 1.15,
    }];
  });
  return pool;
}

/** A post's picture for the hero. A test post that reused its place's reviewed photo keeps that photo's credit. */
function imageOf(p: C.StoredPost): S.PostImage | null {
  if (!p.photo) return null;
  if (p.photo === 'place-photo') {
    const ed = editorialPool().find((c) => c.key === `editorial:${p.place.id.replace(/^curated:/, '')}` || c.place.id === p.place.id);
    return ed ? { uri: ed.uri, asset: ed.asset, author: ed.author, licence: ed.licence, licenceUrl: ed.licenceUrl, link: ed.link } : null;
  }
  return { uri: p.photo };
}

/* ---------- choosing and caching ---------- */

/** This week's photo for a region (region id such as "fleurieu", a country code such as "ID", or nothing for global). */
export async function currentSpotlight(region?: string | null, now = Date.now()): Promise<S.Spotlight | null> {
  const [st, community] = await Promise.all([load(), communityState()]);
  const sp = S.chooseSpotlight({ editorial: editorialPool(), community, state: st, region, now, imageOf });
  if (sp) {
    const scope = sp.scope === 'global' ? 'global' : sp.scope === 'country' ? `country:${sp.country}` : sp.region!;
    const next = S.noteShown(st, sp, scope);
    if (next !== st) await commit(next).catch(() => {});
    await kvSet(`${CACHE_KEY}:${region ?? 'global'}`, sp).catch(() => {});
  }
  return sp;
}

/** The last photo shown for a region, if it is still this week's (shown at once, and when offline). */
export async function cachedSpotlight(region?: string | null, now = Date.now()): Promise<S.Spotlight | null> {
  const c = await kvGet<S.Spotlight | null>(`${CACHE_KEY}:${region ?? 'global'}`, null).catch(() => null);
  if (!c || c.weekKey !== S.weekKey(now) || c.expiresAt <= now) return null;
  // a bundled picture's number can change between app versions: take it from this build
  if (c.kind === 'editorial') {
    const e = editorialPool().find((x) => x.key === c.key);
    if (!e) return null;
    return { ...c, asset: e.asset, uri: e.uri };
  }
  return c;
}

/**
 * The Home hero's photo of the week. Shows the cached choice straight away, then works out this
 * week's photo; changes when the week ends, a moderator picks or removes one, or a post leaves.
 */
export function useSpotlight(region?: string | null): { spotlight: S.Spotlight | null; loading: boolean; refresh: () => void } {
  const { s: community } = useCommunity();
  const [sp, setSp] = useState<S.Spotlight | null>(null);
  const [loading, setLoading] = useState(true);
  const [v, setV] = useState(0);
  useEffect(() => {
    const f = () => setV((x) => x + 1);
    listeners.add(f);
    return () => { listeners.delete(f); };
  }, []);
  useEffect(() => {
    let live = true;
    cachedSpotlight(region).then((c) => { if (live && c) setSp((cur) => cur ?? c); }).catch(() => {});
    currentSpotlight(region)
      .then((x) => { if (live) setSp(x); })
      .catch(() => {})
      .finally(() => live && setLoading(false));
    // a new photo when the week ends while the app is open
    const t = setTimeout(() => setV((x) => x + 1), Math.min(S.weekEnds() - Date.now() + 1000, 2 ** 31 - 1));
    return () => { live = false; clearTimeout(t); };
  }, [region, community, v]);
  return { spotlight: sp, loading, refresh: () => setV((x) => x + 1) };
}

/* ---------- authors and the moderator (test mode) ---------- */

/** The author's two choices for a post (asked when posting; can be taken back any time). */
export async function setFeatureConsent(postId: string, feature: boolean, rights: boolean): Promise<void> {
  const who = currentActor();
  if (who === 'moderator') throw new S.SpotlightError('Switch to the post’s author');
  await commit(S.setConsent(await load(), await communityState(), who, postId, feature, rights));
}

export async function consentOf(postId: string): Promise<S.FeatureConsent | null> {
  return (await load()).consents[postId] ?? null;
}

/** Moderator: pick an eligible post as the photo of a week (this week unless said) for its region, a country or "global". */
export async function selectForWeek(postId: string, scope?: S.Scope, week = S.weekKey()): Promise<void> {
  await commit(S.selectForWeek(await load(), await communityState(), currentActor(), postId, week, scope));
}

/** Moderator: take a week's pick down (the editorial photo shows instead). */
export async function removeSelection(week: string, scope: S.Scope, note?: string): Promise<void> {
  await commit(S.removeSelection(await load(), currentActor(), week, scope, note));
}

/** Posts a moderator can pick, and why the others can't be. */
export async function moderatorView(): Promise<{ eligible: C.StoredPost[]; others: { post: C.StoredPost; why: string[] }[]; selections: S.Selection[] }> {
  const [st, community] = await Promise.all([load(), communityState()]);
  return {
    eligible: S.eligiblePosts(st, community),
    others: community.posts.filter((p) => !S.eligible(st, community, p.id)).map((post) => ({ post, why: S.ineligibility(st, community, post.id) })),
    selections: st.selections.filter((x) => !x.removed && x.weekKey >= S.shiftWeek(S.weekKey(), -1)),
  };
}

/** Clear the test picks, consents and history (the test community's own reset leaves these orphaned otherwise). */
export async function resetSpotlightTest(): Promise<void> {
  await commit(S.EMPTY_SPOTLIGHT);
  for (const r of ['global', ...S.SPOTLIGHT_REGIONS.map((x) => x.id), ...Object.keys(S.COUNTRIES)]) await kvSet(`${CACHE_KEY}:${r}`, null).catch(() => {});
}

export function useSpotlightState(): S.SpotlightState {
  const [, setV] = useState(0);
  useEffect(() => {
    const f = () => setV((x) => x + 1);
    listeners.add(f);
    load().then(f).catch(() => {});
    return () => { listeners.delete(f); };
  }, []);
  return state ?? S.EMPTY_SPOTLIGHT;
}

/** For tests: forget what's loaded. */
export const _resetSpotlightCache = () => { state = null; pool = null; };
