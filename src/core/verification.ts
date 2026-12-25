import { Place, PlaceKind, THEMED_KINDS } from './places';

/**
 * The recommendation gate (release blocker, 25 Dec 2026): a place the app RECOMMENDS on its own
 * (Home, the widget, Where to next, Discover's default list, the planner's destinations and stops,
 * "Find a hidden gem nearby") must have independent evidence that it really is what it says, that
 * the public can get there, and that it is worth the trip. A raw map tag plus a name is NOT that:
 * two "lookouts" the founder followed on a real trip were not lookouts.
 *
 *  - verified:       a reviewer checked the exact place, its public access and why it's worth going
 *                    (curated destinations, docs/catalogue/CURATION.md; reviewed scenic drives)
 *  - type-confirmed: two independent records agree on what it is (the map's tag AND its Wikidata
 *                    item's "instance of"), the item stands at the place, nothing says it's private,
 *                    AND that type is itself public (a declared national/conservation/recreation park,
 *                    a beach, a botanic garden). Labelled "details not reviewed".
 *  - unverified:     the map alone. Shown only when someone explicitly searches or asks to see
 *                    unverified map places, labelled as such. Never recommended.
 *  - rejected:       reported as wrong by this person, rejected by review, private, or not a place
 *                    (a hall, a covenant). Never shown as a suggestion; saved pins and history stay.
 *
 * Nothing here deletes data: the map and search stay complete, and what people saved stays theirs.
 */
export type Verdict = 'verified' | 'type-confirmed' | 'unverified' | 'rejected';

export interface PlaceEvidence {
  /** a reviewed curated destination (exact place, access, why) */
  reviewed?: boolean;
  /** what the place's Wikidata item says it is ("instance of" ids) and whether it stands at the place */
  wikidataTypes?: string[];
  wikidataAtPlace?: boolean;
  /** this person reported it as wrong (hidden for them at once) */
  reported?: boolean;
  /** a reviewer rejected the record */
  rejected?: boolean;
}

/**
 * Wikidata classes that confirm each kind (instance of). Checked against the item, so a hall, a
 * road or a suburb that merely shares a name never confirms a lookout or a waterfall.
 */
export const CONFIRMING_TYPES: Partial<Record<PlaceKind, string[]>> = {
  // A Wikidata type only counts where the type ITSELF means the public may visit: a declared public
  // park or a beach. A waterfall, cave, garden or heritage site can be on private land or closed, so
  // it needs a reviewer (curated) before the app suggests it, however sure we are of what it is.
  // A lookout is only ever recommended once reviewed: a hill, point or suburb of the same name is not one.
  beach: ['Q40080' /* beach */, 'Q3257686' /* beach (Australian gazetteer class) */], // not Q188509 (a suburb called "… Beach")
  // parks people visit; not marine parks, game reserves, aquatic reserves or wilderness protection areas
  reserve: ['Q46169' /* national park */, 'Q18618819' /* national park of South Australia */, 'Q28941950' /* conservation park */,
    'Q5162993' /* conservation park (SA class) */, 'Q28942311' /* recreation park */, 'Q1761072' /* state park */],
  garden: ['Q167346' /* botanical garden */],
};
/** How far a Wikidata item's point may be from the mapped place (parks are big; a waterfall isn't). */
export const ITEM_REACH_KM: Partial<Record<PlaceKind, number>> = { reserve: 20, garden: 3, beach: 3 };

const EXCLUDED_NAMES = /\b(hall|institute|church hall|community centre|community center|clubrooms?|sports? ground|oval|depot|substation|reservoir tower|water tank|car ?park|cemetery|school)\b/i;

/** The verdict for one place, from its own record and the evidence about it. */
export function verdictOf(p: Pick<Place, 'kind' | 'name' | 'source' | 'route' | 'info'> & { also?: PlaceKind[] }, e: PlaceEvidence): Verdict {
  if (e.reported || e.rejected) return 'rejected';
  if (!p.name?.trim()) return 'rejected';
  if (p.info.access && /^(private|no|customers|permit|military|delivery)$/.test(p.info.access)) return 'rejected';
  if (e.reviewed) return 'verified';
  // the reviewed scenic drives (src/data/scenicDrives.ts) are checked routes on public roads
  if (p.source === 'curated' && p.route) return 'verified';
  if (EXCLUDED_NAMES.test(p.name) && p.kind !== 'heritage') return 'rejected';
  const ok = CONFIRMING_TYPES[p.kind];
  if (ok && e.wikidataAtPlace && (e.wikidataTypes ?? []).some((q) => ok.includes(q))) return 'type-confirmed';
  return 'unverified';
}

/** May the app suggest this on its own? (Themed businesses are only ever shown when asked for, labelled.) */
export const recommendable = (v: Verdict) => v === 'verified' || v === 'type-confirmed';

export const VERDICT_LABEL: Record<Verdict, string> = {
  verified: 'Verified: place, access and why it’s worth going checked',
  'type-confirmed': 'A public park or beach, confirmed by two sources · details not reviewed',
  unverified: 'Not verified: check before you go',
  rejected: 'Hidden: reported or not a public destination',
};

/** Recommendation surfaces never pad: they take only recommendable places, best first. */
export function gate<T extends Place>(list: T[], verdict: (p: T) => Verdict, opts: { themedAllowed?: boolean } = {}): T[] {
  return list.filter((p) => {
    if (THEMED_KINDS.includes(p.kind)) return !!opts.themedAllowed && verdict(p) !== 'rejected';
    return recommendable(verdict(p));
  });
}
