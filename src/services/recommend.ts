import { haversine } from '../core/geo';
import { Place, isSuggestable } from '../core/places';
import { ITEM_REACH_KM, PlaceEvidence, Verdict, gate, recommendable, verdictOf } from '../core/verification';
import { catalogueEntryFor, inSeason } from './catalogue';
import { closureFor } from './closures';
import { curatedFor } from './curation';
import { isReported } from './placeReports';

/**
 * The recommendation gate, applied with what the phone knows: reviewed curated destinations, the
 * bundled Wikidata types of catalogue places (src/data/placeTypes.json), and this person's own
 * reports. One function for every surface, so a place can't be hidden on Home but suggested by the
 * widget or the planner.
 */
let types: Record<string, { p31: string[]; at?: [number, number] }> | null = null;
const typesOf = () => (types ??= (require('../data/placeTypes.json') as { items: typeof types }).items!);

export function evidenceFor(p: Place): PlaceEvidence {
  const cat = catalogueEntryFor(p as any) as any;
  // reviewed for the app, or its access and reason to go read on its own official page (evidence.pick.page)
  const reviewed = !!curatedFor(p) || !!cat?.evidence?.pick?.page;
  const q: string | undefined = p.wikidata ?? cat?.wikidata ?? cat?.evidence?.item?.id;
  const t = q ? typesOf()[q] : undefined;
  const reach = (ITEM_REACH_KM[p.kind] ?? 1.5) * 1000;
  return {
    reviewed,
    ...(t ? { wikidataTypes: t.p31, wikidataAtPlace: !!t.at && haversine(t.at, p.lonlat) <= reach } : {}),
    reported: isReported(p),
    rejected: cat?.tier === 'rejected',
  };
}

export function verdictFor(p: Place): Verdict {
  if (!isSuggestable(p)) return 'rejected';
  // shut until further notice, by its official page
  if (closureFor(p)) return 'unverified';
  // closed for the season: still on the map and in search, but not somewhere to send anyone today
  if (!inSeason(catalogueEntryFor(p as any))) return 'unverified';
  return verdictOf(p, evidenceFor(p));
}

export const isRecommendable = (p: Place) => recommendable(verdictFor(p));

/** Only places the app may suggest (themed businesses only when the person asked for that theme). */
export const recommendOnly = <T extends Place>(list: T[], opts: { themedAllowed?: boolean } = {}) => gate(list, verdictFor, opts);
