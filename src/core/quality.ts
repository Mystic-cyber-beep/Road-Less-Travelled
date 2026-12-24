import { Place } from './places';

/**
 * How well checked a recommendation is, shown on every place card so nobody mistakes a raw map
 * pin for a vetted destination. A name heuristic, a single map tag or a provider's "exists" score
 * only ever makes a place MAPPED; reviewed means a person checked the place and its photo.
 *
 *  - reviewed:     a person checked the exact place (and its photo) for this app
 *  - corroborated: mapped, and linked to an independent record (Wikidata / Wikipedia)
 *  - mapped:       on OpenStreetMap only; not yet reviewed
 *  - community:    suggested by a member (test mode), checked by a person, reportable
 */
export type Tier = 'reviewed' | 'corroborated' | 'mapped' | 'community';

export const TIERS: Record<Tier, { label: string; detail: string; icon: string }> = {
  reviewed: { label: 'Reviewed', detail: 'The place and its photo were checked by a person', icon: 'shield-checkmark' },
  corroborated: { label: 'Mapped · on Wikidata', detail: 'On the map and in an independent record; not yet reviewed by us', icon: 'checkmark-circle-outline' },
  mapped: { label: 'Mapped · not reviewed', detail: 'From OpenStreetMap only: check access and opening before you go', icon: 'help-circle-outline' },
  community: { label: 'Member suggestion', detail: 'Suggested by a member and checked by a person (test)', icon: 'people-outline' },
};

export function placeTier(p: Pick<Place, 'source' | 'wikidata' | 'wikipedia' | 'route'> & { cat?: { tier: string } }, reviewedPhoto: boolean): Tier {
  if (p.source === 'community') return 'community';
  if (p.cat?.tier === 'reviewed') return 'reviewed';
  if (reviewedPhoto || (p.source === 'curated' && p.route)) return 'reviewed';
  if (p.wikidata || p.wikipedia) return 'corroborated';
  return 'mapped';
}

/** How much each kind of place is worth a trip on its own (themed businesses only when asked for). */
const KIND_APPEAL: Partial<Record<Place['kind'], number>> = {
  waterfall: 1, scenic: 1, lookout: 0.9, garden: 0.8, beach: 0.8, reserve: 0.7, heritage: 0.6, picnic: 0.45, camp: 0.4,
};
const TIER_BONUS: Record<Tier, number> = { reviewed: 1, corroborated: 0.5, community: 0.3, mapped: 0 };

/**
 * One ranking for every place the app recommends on its own (widget, Where to next, Explore
 * suggestions): worth the trip, checked, and suitable. Places the rules no longer accept score
 * -Infinity. A user's own list is not ranked here: what they chose to save stays theirs.
 */
export function suitability(p: Place, reviewedPhoto: boolean, isSuggestable: (p: Place) => boolean, generic: (n: string | null) => boolean): number {
  if (!p.name || !isSuggestable(p)) return -Infinity;
  const appeal = KIND_APPEAL[p.kind];
  if (appeal === undefined) return -Infinity;
  let s = appeal + TIER_BONUS[placeTier(p, reviewedPhoto)];
  if (generic(p.name) && !p.context) s -= 0.5;
  if (p.info.description) s += 0.1;
  if (p.info.access && /^(private|no|customers|permit)$/.test(p.info.access)) return -Infinity;
  return s;
}

/**
 * The "Where to next?" pick: the best-ranked places between 0.8 and 40 km, rotating daily among
 * the top five so it isn't always the same one. Null when nothing is good enough: the caller then
 * offers a neutral "Find a new road" instead of filler.
 */
export function pickNext<T extends Place & { distance: number }>(near: T[], score: (p: T) => number, day: number, minScore = 0.6): T | null {
  const ranked = near
    .filter((p) => p.distance > 800 && p.distance < 40_000)
    .map((p) => ({ p, s: score(p) - (p.distance / 40_000) * 0.5 }))
    .filter((x) => Number.isFinite(x.s) && x.s >= minScore)
    .sort((a, b) => b.s - a.s)
    .slice(0, 5);
  return ranked.length ? ranked[((day % ranked.length) + ranked.length) % ranked.length].p : null;
}
