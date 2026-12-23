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

export function placeTier(p: Pick<Place, 'source' | 'wikidata' | 'wikipedia' | 'route'>, reviewedPhoto: boolean): Tier {
  if (p.source === 'community') return 'community';
  if (reviewedPhoto || (p.source === 'curated' && p.route)) return 'reviewed';
  if (p.wikidata || p.wikipedia) return 'corroborated';
  return 'mapped';
}
