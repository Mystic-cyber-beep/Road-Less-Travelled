import type { LonLat } from './geo';
import type { Place, PlaceKind, RelatedPoint } from './places';
import { Steps, straight } from './bySteps';

/**
 * One card per real destination, whichever source a record came from: the bundled catalogue,
 * a live map download, a tile cached on the phone by an older version, or Wikidata.
 *
 * Why this exists (Samsung, 24 Dec 2026): Discoveries showed "Henley Beach", "Henley Beach Jetty"
 * and "Henley Beach" side by side, all with the jetty photo. The map has three records there: the
 * suburb Henley Beach (place=suburb, a node about 700 m inland, kept in the catalogue because it
 * links to Wikidata), the beach itself (natural=beach, only in live tiles) and the jetty
 * (man_made=pier). The old rule merged an identical name only within 400 m, so the suburb and the
 * beach stayed apart; the jetty has another name, so it stayed apart too; and the curated photo
 * entry for Henley matches any name containing "henley" within 1 km, so all three got the jetty.
 *
 * The rules, in order:
 *  1. the same record (id), or one already folded into a card (its aliases), is that card;
 *  2. the same Wikidata item within 3 km is one place;
 *  3. the same normalised name (case, accents, punctuation, "Mt"/"Mount", a leading "The") of
 *     compatible kinds within a distance that suits the kind: beaches, reserves and gardens are
 *     areas (2 km), lookouts and waterfalls are points (400 m), a business is only the same
 *     business of the same kind within 150 m (two cafés with one name are two branches);
 *  4. the same core name ("Fort Glanville" and "Fort Glanville Conservation Park") within 1.5 km;
 *  5. a jetty or pier becomes a related point of the beach with the same base name within 1.5 km
 *     ("Henley Beach Jetty" on "Henley Beach"): one promoted card, the jetty keeps its own
 *     coordinates and its name stays searchable.
 * The same photo is never a reason to merge (it is only ever a clue); different names that merely
 * share a word (Semaphore Park Beach, Semaphore Jetty) stay apart.
 */

/** Names are compared many thousands of times when a city's places are merged: each is worked out once. */
function remember<A extends string | null | undefined>(fn: (n: A) => string): (n: A) => string {
  const seen = new Map<A, string>();
  return (n) => {
    let v = seen.get(n);
    if (v === undefined) {
      if (seen.size > 20_000) seen.clear();
      seen.set(n, (v = fn(n)));
    }
    return v;
  };
}

/** Names compared the way people read them: "Henley  Beach", "henley beach" and "Henley Beach." are one. */
export const normName = remember((name: string | null | undefined): string =>
  (name ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’'`]/g, '')
    .replace(/&/g, ' and ')
    .replace(/\bmt\b\.?/g, 'mount')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/^the\s+/, ''));

/** A name without the words that only say what sort of place it is: "Fort Glanville Conservation Park" → "fort glanville". */
export const coreName = remember((name: string | null): string =>
  (name ?? '')
    .toLowerCase()
    .replace(/[’'`]/g, '')
    .replace(/\b(conservation|national|recreation|regional|state|linear|botanic)\s+(park|reserve|garden|gardens|heritage area)\b/g, ' ')
    .replace(/\b(nature|conservation|game|flora and fauna)\s+reserve\b/g, ' ')
    .replace(/\b(historic|heritage|state heritage)\s+(site|area|precinct)\b/g, ' ')
    .replace(/\b(reserve|lookout|viewpoint|picnic (area|ground)|camp ?ground|campsite|camping area)\b/g, ' ')
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim());

/** Works out these names ahead of time, for mergeSamePlaces. */
export const warmNames = (list: Pick<Place, 'name'>[]) => { for (const p of list) if (p.name) { normName(p.name); coreName(p.name); } };

/**
 * For grouping related points only, never to merge two places: the name without a trailing
 * "Jetty"/"Pier" and then a trailing "Beach"/"Foreshore"/"Wetlands": "Henley Beach Jetty" and
 * "Henley Beach" → "henley"; "Semaphore Park Beach" → "semaphore park" (not "semaphore").
 */
export function baseName(name: string | null | undefined): string {
  return normName(name)
    .replace(/\s+(jetty|pier|boat ramp)$/, '')
    .replace(/\s+(beach|foreshore|wetlands?)$/, '')
    .trim();
}

/** A jetty or pier: a specific point that belongs with its beach rather than a card of its own. */
export function isPier(p: Pick<Place, 'kind' | 'name'> & { feature?: Place['feature'] }): boolean {
  return p.feature === 'pier' || (p.kind === 'beach' && /\b(jetty|pier)\b/i.test(p.name ?? ''));
}

const THEMED: PlaceKind[] = ['thrift', 'cafe', 'market', 'farm'];
/** How far apart two records with the same name can be and still be the same place, by kind. */
const SAME_NAME_M: Record<PlaceKind, number> = {
  beach: 2000, reserve: 2000, garden: 1500, camp: 1000, heritage: 800, picnic: 400, lookout: 400, waterfall: 400, scenic: 0,
  thrift: 150, cafe: 150, market: 300, farm: 300,
};

function kindsCompatible(a: Place, b: Place): boolean {
  if (a.kind === 'scenic' || b.kind === 'scenic') return false; // the reviewed drives are their own thing
  const ta = THEMED.includes(a.kind), tb = THEMED.includes(b.kind);
  if (ta || tb) return a.kind === b.kind; // a business is only ever the same business
  return true; // nature and heritage places: one destination is often mapped as several kinds
}

/** Every id a card stands for: its own, the records folded into it and its related points. */
export function idsOf(p: Pick<Place, 'id'> & { aliases?: string[] }): string[] {
  return [p.id, ...(p.aliases ?? [])];
}

/** True when two records are the same destination (rules 1–4 above). */
export function samePlace(a: Place, b: Place, dist: (x: LonLat, y: LonLat) => number): boolean {
  if (a.id === b.id) return true;
  if (a.aliases || b.aliases) {
    const ia = idsOf(a), ib = idsOf(b);
    if (ia.some((x) => ib.includes(x))) return true;
  }
  // cheap checks first and the distance last: most pairs are simply different places
  if (a.wikidata && a.wikidata === b.wikidata) return dist(a.lonlat, b.lonlat) < 3000;
  if (!a.name || !b.name || !kindsCompatible(a, b)) return false;
  const themed = THEMED.includes(a.kind);
  const na = normName(a.name);
  const sameName = !!na && na === normName(b.name);
  if (!sameName && themed) return false;
  const ca = sameName ? '' : coreName(a.name);
  if (!sameName && (ca.length < 4 || ca !== coreName(b.name))) return false;
  // a jetty is never the beach itself (that's rule 5, a related point)
  if (isPier(a) !== isPier(b)) return false;
  const d = dist(a.lonlat, b.lonlat);
  if (sameName) return d < Math.max(SAME_NAME_M[a.kind], SAME_NAME_M[b.kind]) && (!themed || d < SAME_NAME_M[a.kind]);
  return d < 1500;
}

const RANK: PlaceKind[] = ['waterfall', 'lookout', 'beach', 'heritage', 'garden', 'market', 'farm', 'thrift', 'cafe', 'picnic', 'camp', 'reserve', 'scenic'];
/** Where a card should sit: the beach itself before a jetty, a jetty before a suburb's centre. */
const POS: Record<NonNullable<Place['feature']> | 'none', number> = { none: 0, pier: 1, suburb: 2 };

/**
 * Same as mergeSamePlaces below, for any list (catalogue entries, live places, cached tiles, a mix).
 * The order of the input is kept (each card where its first record was), so the bundled catalogue,
 * which callers put first, leads when it has the place.
 */
export const mergeSamePlaces = <T extends Place>(list: T[], dist: (a: LonLat, b: LonLat) => number): T[] => straight(mergeSteps(list, dist));
/** The same, in small steps for a long list. */
export function* mergeSteps<T extends Place>(list: T[], dist: (a: LonLat, b: LonLat) => number): Steps<T[]> {
  if (list.length < 2) return list.slice();
  // what a record is (suburb, pier) when any copy of it says so: an older cached copy may not
  const feature = new Map<string, Place['feature']>();
  for (const p of list) if (p.feature) feature.set(p.id, p.feature);
  const items = list.map((p) => (!p.feature && feature.has(p.id) ? { ...p, feature: feature.get(p.id) } : p));

  // union-find over neighbours only (squares of about 2 km)
  const parent = items.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const union = (i: number, j: number) => { const a = find(i), b = find(j); if (a !== b) parent[Math.max(a, b)] = Math.min(a, b); };
  const SQ = 0.025;
  // two records can only be one place if they share an item, a name or a core name (samePlace), so only those are compared
  const alike = new Map<string, number[]>(), squares: [number, number][] = [];
  const byId = new Map<string, number>();
  for (const [i, p] of items.entries()) {
    if (i % 20 === 19) yield;
    const [x, y] = [Math.floor(p.lonlat[0] / SQ), Math.floor(p.lonlat[1] / SQ)];
    squares.push([x, y]);
    const name = p.name ? normName(p.name) : '', core = p.name ? coreName(p.name) : '';
    for (const k of [p.wikidata && `w${p.wikidata}`, name && `n${name}`, core.length > 3 && `c${core}`]) {
      if (!k) continue;
      const others = alike.get(k);
      if (!others) { alike.set(k, [i]); continue; }
      for (const j of others) if (Math.abs(squares[j][0] - x) < 2 && Math.abs(squares[j][1] - y) < 2 && find(i) !== find(j) && samePlace(items[j], p, dist)) union(i, j);
      others.push(i);
    }
    // the same id (or an alias of it) anywhere: one record, even if an old copy sits elsewhere
    for (const id of idsOf(p)) {
      const j = byId.get(id);
      if (j !== undefined) union(i, j); else byId.set(id, i);
    }
  }
  yield;

  const clusters = new Map<number, number[]>();
  items.forEach((_, i) => { const r = find(i); const c = clusters.get(r); if (c) c.push(i); else clusters.set(r, [i]); });
  const cards: { first: number; p: T }[] = [];
  for (const members of clusters.values()) cards.push({ first: members[0], p: mergeCluster(members.map((i) => items[i])) });
  cards.sort((a, b) => a.first - b.first);

  yield;

  // rule 5: a jetty (with no beach of its own in its card) joins the beach of the same base name
  const out = cards.map((c) => c.p);
  const absorbed = new Set<number>();
  for (const [i, pier] of out.entries()) {
    if (!isPier(pier) || !pier.name) continue;
    const base = baseName(pier.name);
    if (base.length < 3) continue;
    yield;
    let best: { j: number; d: number } | null = null;
    out.forEach((b, j) => {
      if (j === i || absorbed.has(j) || isPier(b) || b.kind !== 'beach' || baseName(b.name) !== base) return;
      const d = dist(b.lonlat, pier.lonlat);
      if (d < 1500 && (!best || d < best.d)) best = { j, d };
    });
    if (!best) continue;
    const j = (best as { j: number }).j;
    out[j] = withRelated(out[j], pier);
    absorbed.add(i);
  }
  return out.filter((_, i) => !absorbed.has(i));
}

function posOf(p: Place) { return POS[p.feature ?? 'none']; }

/** One card from records of one destination. */
function mergeCluster<T extends Place>(ps: T[]): T {
  if (ps.length === 1) return ps[0];
  // the most specific kind leads, then the record that came first (the bundled catalogue, which
  // callers put first): the card keeps a steady id whichever live or cached copies join it
  const order = ps.map((p, i) => ({ p, i })).sort((a, b) => RANK.indexOf(a.p.kind) - RANK.indexOf(b.p.kind) || a.i - b.i);
  const lead = order[0].p;
  const others = order.slice(1).map((x) => x.p);
  const all = [lead, ...others];
  const kinds = [...new Set(all.flatMap((p) => [p.kind, ...(p.also ?? [])]))].filter((k) => k !== lead.kind);
  // keep the name people would search for: the shorter one when both name the same place
  let name = lead.name;
  for (const o of others) if (o.name && name && coreName(o.name) === coreName(name) && o.name.length < name.length) name = o.name;
  if (!name) name = others.find((o) => o.name)?.name ?? null;
  // where to go: the beach itself rather than the suburb's centre
  const at = [...all].sort((a, b) => posOf(a) - posOf(b))[0].lonlat;
  const ids = [...new Set(all.flatMap(idsOf))].filter((x) => x !== lead.id);
  const aka = [...new Set(all.flatMap((p) => [p.name, ...(p.aka ?? [])]).filter((n): n is string => !!n && normName(n) !== normName(name)))];
  const related = dedupeRelated(all.flatMap((p) => p.related ?? []).filter((r) => r.id !== lead.id));
  let merged: any = {};
  for (const o of [...others].reverse()) merged = { ...merged, ...o };
  merged = {
    ...merged,
    ...lead,
    name,
    lonlat: at,
    wikidata: lead.wikidata ?? others.find((o) => o.wikidata)?.wikidata,
    wikipedia: lead.wikipedia ?? others.find((o) => o.wikipedia)?.wikipedia,
    info: Object.assign({}, ...[...others].reverse().map((o) => o.info), lead.info),
  };
  if (!merged.wikidata) delete merged.wikidata;
  if (!merged.wikipedia) delete merged.wikipedia;
  if (kinds.length) merged.also = kinds; else delete merged.also;
  if (ids.length) merged.aliases = ids; else delete merged.aliases;
  if (aka.length) merged.aka = aka; else delete merged.aka;
  if (related.length) merged.related = related; else delete merged.related;
  if (lead.feature !== 'pier' && all.some((p) => p.feature === 'suburb') && all.some((p) => !p.feature)) delete merged.feature; // the beach itself
  return merged as T;
}

function dedupeRelated(rs: RelatedPoint[]): RelatedPoint[] {
  const seen = new Set<string>();
  return rs.filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true)));
}

/** The beach card with a jetty as a related point: one card, both positions kept, both names searchable. */
function withRelated<T extends Place>(beach: T, pier: Place): T {
  const point: RelatedPoint = { id: pier.id, name: pier.name ?? 'Jetty', kind: pier.kind, lonlat: pier.lonlat, ...(pier.wikidata ? { wikidata: pier.wikidata } : {}) };
  const related = dedupeRelated([...(beach.related ?? []), point, ...(pier.related ?? [])]);
  const aliases = [...new Set([...(beach.aliases ?? []), ...idsOf(pier)])].filter((x) => x !== beach.id);
  const aka = [...new Set([...(beach.aka ?? []), ...[pier.name, ...(pier.aka ?? [])].filter((n): n is string => !!n)])].filter((n) => normName(n) !== normName(beach.name));
  return { ...beach, related, aliases, ...(aka.length ? { aka } : {}) };
}

/** Does a card answer to this id (its own, a merged record's, or a related point's)? For saves and photos keyed by old ids. */
export const answersTo = (p: Pick<Place, 'id'> & { aliases?: string[] }, id: string) => idsOf(p).includes(id);

/** Every name a card answers to, for search and tagging ("Henley Beach Jetty" finds the Henley Beach card). */
export function namesOf(p: Pick<Place, 'name'> & { aka?: string[]; related?: RelatedPoint[] }): string[] {
  return [p.name, ...(p.aka ?? []), ...(p.related ?? []).map((r) => r.name)].filter((n): n is string => !!n);
}

/**
 * Lists never show one photo on two cards: the first card keeps it, later cards get `avoid` (the
 * key of the picture they must not lead with). Pass the key each card would lead with, or null.
 */
export function photoClashes<P extends { id: string }>(list: P[], keyOf: (p: P) => string | null): Map<string, string> {
  const seen = new Set<string>();
  const avoid = new Map<string, string>();
  for (const p of list) {
    const k = keyOf(p);
    if (!k) continue;
    const norm = k.replace(/^curated:/, '').replace(/_/g, ' ');
    if (seen.has(norm)) avoid.set(p.id, norm); else seen.add(norm);
  }
  return avoid;
}
