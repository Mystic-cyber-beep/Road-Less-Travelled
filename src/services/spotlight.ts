import { photoLook } from './catalogue';
import { useEffect, useState } from 'react';
import { SHOW } from '../config/release';
import { CuratedPlace } from '../core/curated';
import * as C from '../core/communityPosts';
import { LonLat } from '../core/geo';
import { PlaceKind } from '../core/places';
import * as S from '../core/spotlight';
import { kvGet, kvSet } from '../data/db';
import { closureFor } from './closures';
import { communityState, currentActor, useCommunity } from './communityTest';
import { leadPhoto } from './placeGallery';
import { onAccountChange } from '../state/accountChange';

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

onAccountChange(() => { state = null; emit(); });

async function load(): Promise<S.SpotlightState> {
  if (!state) { const kept = await kvGet<S.SpotlightState | null>(KEY, null); state ??= { ...S.EMPTY_SPOTLIGHT, ...kept }; } // two screens can ask at once
  return state;
}
async function commit(next: S.SpotlightState) {
  state = next;
  await kvSet(KEY, next);
  emit();
}

/* ---------- the editorial pool ---------- */

let pool: S.SpotlightCandidate[] | null = null;
/** Never lead people to a place that is shut. Hours of the day don't count: the photo is the same all week. */
const canLead = (p: { id: string; name: string | null; lonlat: LonLat }) => { const c = closureFor(p as any); return !c?.hold || c.state === 'times'; };

/**
 * Reviewed, openly licensed photos of exact places from the curated list: scenic kinds only,
 * never a photo marked as not for the hero. Bundled photos (CI) are used first, so it works offline.
 */
export const editorialPool = (): S.SpotlightCandidate[] => ownPhotos().filter((c) => canLead(c.place));
function ownPhotos(): S.SpotlightCandidate[] {
  if (pool) return pool;
  const { CURATED_ASSETS } = require('../data/curatedAssets.generated') as typeof import('../data/curatedAssets.generated');
  const list = require('../data/curatedPlaces.json').places as CuratedPlace[];
  pool = list.flatMap((e): S.SpotlightCandidate[] => {
    if (!e.reviewed || e.spotlight === false) return [];
    const kind = e.kinds.find((k) => SCENIC.includes(k));
    if (!kind) return [];
    const a = CURATED_ASSETS[e.id];
    const ph = e.photo;
    if ((!a && !ph) || photoLook(a?.file ?? e.file ?? '') === 'held') return [];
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

/** A member's photo that wouldn't load: Home shows one of ours instead of nothing, and tries it again next time the app opens. */
const broken = new Set<string>();
export function photoFailed(postId?: string) { if (postId && !broken.has(postId)) { broken.add(postId); emit(); } }

/** A post's picture for the hero: the very one its post shows in the Feed. A test post that reused its place's photo keeps that photo's credit. */
function imageOf(p: C.StoredPost): S.PostImage | null {
  if (!p.photo || broken.has(p.id)) return null;
  if (p.photo === 'place-photo') {
    const g = leadPhoto({ id: p.place.id, kind: p.place.kind === 'area' ? 'scenic' : p.place.kind, name: p.place.name, lonlat: p.place.lonlat, source: 'curated', info: {} });
    if (!g) return null;
    const [author, licence] = g.short.replace(/^(©|Photo:) ?/, '').split(' · ');
    return { uri: g.uri, asset: g.asset, author, licence, link: g.link };
  }
  return { uri: p.photo };
}

/**
 * The photo everyone sees must be the same all week with no reception too, so it comes from the photos that are inside
 * the app whenever there are enough of them to go round.
 */
const ENOUGH = 8;
function everyonesPool(): S.SpotlightCandidate[] {
  const all = editorialPool(), inside = all.filter((c) => c.asset != null);
  return inside.length >= ENOUGH ? inside : all;
}

/* ---------- choosing and caching ---------- */

/**
 * The one photo on everybody's Home, from Monday to Sunday. Today it is one of our own looked-at, openly licensed
 * photos, credited to whoever really took it. When the Feed is live, a member's photo that a moderator picked "for
 * everyone" comes first: only one whose owner asked for it to be featured, of a public place, that has been checked
 * (all in core/spotlight.ts), and it goes as soon as the owner takes it back.
 */
export const photoOfTheWeek = (now = Date.now()) => currentSpotlight(null, now);
export const usePhotoOfTheWeek = () => useSpotlight(null).spotlight;

/** This week's photo for a region (region id such as "fleurieu", a country code such as "ID", or nothing for global). */
export async function currentSpotlight(region?: string | null, now = Date.now()): Promise<S.Spotlight | null> {
  const posts = await communityState(), had = await load();
  const who = currentActor();
  const community = SHOW.community ? { ...posts, posts: posts.posts.filter((p) => canLead(p.place)) } : C.EMPTY_COMMUNITY; // a version without the Feed never shows a post
  const st = S.fillWeek(had, community, now);
  if (st !== had) await commit(st);
  const sp = S.chooseSpotlight({ editorial: region ? editorialPool() : everyonesPool(), community, state: st, region, now, imageOf, viewer: who === 'moderator' ? null : who });
  if (sp) {
    const scope = sp.scope === 'global' ? 'global' : sp.scope === 'country' ? `country:${sp.country}` : sp.region!;
    const cur = state ?? st, next = S.noteShown(cur, sp, scope); // somebody may have picked or changed their mind meanwhile
    if (next !== cur) await commit(next).catch(() => {});
    await kvSet(`${CACHE_KEY}:${region ?? 'global'}`, sp).catch(() => {});
  }
  return sp;
}

/** The last photo shown for a region, if it is still this week's (shown at once, and when offline). */
export async function cachedSpotlight(region?: string | null, now = Date.now()): Promise<S.Spotlight | null> {
  const c = await kvGet<S.Spotlight | null>(`${CACHE_KEY}:${region ?? 'global'}`, null).catch(() => null);
  if (!c || c.weekKey !== S.weekKey(now) || c.expiresAt <= now || (c.kind === 'member' && !SHOW.community)) return null;
  if (!canLead(c.place)) return null;
  // a bundled picture's number can change between app versions: take it from this build
  if (c.kind === 'editorial') {
    const e = editorialPool().find((x) => x.key === c.key);
    if (!e) return null;
    return { ...c, asset: e.asset, uri: e.uri };
  }
  // a member's photo is never shown from memory alone: it may have been taken back, reported or blocked since
  const cur = await currentSpotlight(region, now);
  return cur?.key === c.key ? cur : null;
}

/**
 * The Home hero's photo of the week. Shows the cached choice straight away, then works out this
 * week's photo; changes when the week ends, a moderator picks or removes one, or a post leaves.
 */
export function useSpotlight(region?: string | null): { spotlight: S.Spotlight | null; loading: boolean; refresh: () => void } {
  const { s: community, actor } = useCommunity();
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
  }, [region, community, actor, v]);
  return { spotlight: sp, loading, refresh: () => setV((x) => x + 1) };
}

/* ---------- authors and the moderator (test mode) ---------- */

/** The author's two choices for a post (asked when posting; can be taken back any time). */
export async function setFeatureConsent(postId: string, feature: boolean, rights: boolean): Promise<void> {
  const who = currentActor();
  if (who === 'moderator') throw new S.SpotlightError('Switch to the post’s author');
  const community = await communityState();
  await commit(S.setConsent(await load(), community, who, postId, feature, rights));
}

export async function consentOf(postId: string): Promise<S.FeatureConsent | null> {
  return (await load()).consents[postId] ?? null;
}

/** Moderator: pick an eligible post as the photo of a week (this week unless said) for its region, a country or "global". */
export async function selectForWeek(postId: string, scope?: S.Scope, week = S.weekKey()): Promise<void> {
  const community = await communityState();
  const why = community.posts.filter((p) => p.id === postId).flatMap(cantShow)[0];
  if (why) throw new S.SpotlightError(`Can’t feature this post: ${why.toLowerCase()}`);
  await commit(S.selectForWeek(await load(), community, currentActor(), postId, week, scope));
}

/** Moderator: take a week's pick down (the editorial photo shows instead). */
export async function removeSelection(week: string, scope: S.Scope, note?: string): Promise<void> {
  await commit(S.removeSelection(await load(), currentActor(), week, scope, note));
}

/** Home would quietly show another photo for these, so they can't be picked at all. */
const cantShow = (p: C.StoredPost): string[] => [...(canLead(p.place) ? [] : ['The place is closed for now']), ...(p.photo && !imageOf(p) ? ['Its photo can’t be shown'] : [])];

/** The photos to pick from, in the order the rule in core/spotlight.ts (WHO_PICKS) says, and why the others can't be. */
export async function moderatorView(): Promise<{ eligible: (C.StoredPost & { loved: number })[]; others: { post: C.StoredPost; why: string[] }[]; selections: S.Selection[] }> {
  const [st, community] = await Promise.all([load(), communityState()]);
  return {
    eligible: S.shortlist(st, { ...community, posts: community.posts.filter((p) => !cantShow(p).length) }).map((p) => ({ ...C.forShowing(p), loved: S.lovedBy(community, p) })),
    others: community.posts.map((post) => ({ post: C.forShowing(post), why: [...S.ineligibility(st, community, post.id), ...cantShow(post)] })).filter((x) => x.why.length),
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
