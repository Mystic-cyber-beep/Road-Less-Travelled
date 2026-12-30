import { fmtKm } from './units';
import { LonLat, haversine } from './geo';
import { ISO_COUNTRIES } from '../data/countries';
import { indexPlaces, matchPlaces } from './placeMatch';

/**
 * Where a community post is, for finding posts by destination: always the TAGGED PUBLIC PLACE's
 * region, never where the poster lives or was when they posted.
 *
 * The hierarchy is country (ISO 3166-1 alpha-2) → admin region (state, province, county; some
 * countries or places have none) → destination (the city, town or travel region people plan a
 * trip around). `locality` is the suburb, village or spot name shown on the card but not a filter
 * level. Keys are built from codes where they exist and from the parent chain otherwise, so two
 * places with the same name in different states or countries never fall together.
 */
export interface PostRegion {
  /** ISO 3166-1 alpha-2, upper case (AU, ID, HR, NZ…) */
  country: string;
  countryName: string;
  /** state / province / county: ISO 3166-2 code when known (AU-SA, ID-BA), else a slug of the name */
  admin?: { code?: string; name: string };
  /** a city, town or travel region (Adelaide & the coast, Fleurieu Peninsula, Ubud & the north) */
  destination?: string;
  /** the village, suburb or spot (Second Valley, Semaphore), shown on the card only */
  locality?: string;
  /** where the region came from: the reviewed catalogue, or the map search result tagged */
  source: 'catalogue' | 'map';
}

/** Short everyday names where the ISO name is long (the full list is in data/countries.ts). */
const SHORT_NAMES: Record<string, string> = { US: 'United States', GB: 'United Kingdom', RU: 'Russia', KR: 'South Korea', KP: 'North Korea', IR: 'Iran', SY: 'Syria', LA: 'Laos', BO: 'Bolivia', VE: 'Venezuela', TZ: 'Tanzania', MD: 'Moldova', FM: 'Micronesia', VA: 'Vatican City', PS: 'Palestine', TW: 'Taiwan', CD: 'DR Congo', CG: 'Republic of the Congo' };
/** Every ISO 3166-1 country and territory by code (posts can come from anywhere; any country can be chosen). */
export const COUNTRIES: Record<string, string> = Object.fromEntries(ISO_COUNTRIES.map(([c, n]) => [c, SHORT_NAMES[c] ?? n]));
/** Other names people type for a country ("USA", "Holland"…), by code. */
const COUNTRY_ALIASES: Record<string, string[]> = Object.fromEntries(ISO_COUNTRIES.map(([c, n, a]) => [c, [n, ...a, ...(c === 'NL' ? ['Holland'] : []), ...(c === 'GB' ? ['UK', 'Britain', 'England', 'Scotland', 'Wales'] : [])]]));

/** ISO 3166-2 codes for admin regions the catalogue uses, and common ones a map search returns by name. */
const ADMIN_CODES: Record<string, Record<string, string>> = {
  AU: { SA: 'AU-SA', 'south australia': 'AU-SA', VIC: 'AU-VIC', victoria: 'AU-VIC', NSW: 'AU-NSW', 'new south wales': 'AU-NSW', QLD: 'AU-QLD', queensland: 'AU-QLD',
    WA: 'AU-WA', 'western australia': 'AU-WA', TAS: 'AU-TAS', tasmania: 'AU-TAS', NT: 'AU-NT', 'northern territory': 'AU-NT', ACT: 'AU-ACT', 'australian capital territory': 'AU-ACT' },
  ID: { bali: 'ID-BA' },
  HR: { 'lika-senj county': 'HR-09', 'split-dalmatia county': 'HR-17', 'dubrovnik-neretva county': 'HR-19', 'istria county': 'HR-18', 'city of zagreb': 'HR-21' },
  NZ: { canterbury: 'NZ-CAN', otago: 'NZ-OTA', auckland: 'NZ-AUK', 'west coast': 'NZ-WTC', southland: 'NZ-STL', wellington: 'NZ-WGN' },
};
const ADMIN_NAMES: Record<string, string> = {
  'AU-SA': 'South Australia', 'AU-VIC': 'Victoria', 'AU-NSW': 'New South Wales', 'AU-QLD': 'Queensland', 'AU-WA': 'Western Australia',
  'AU-TAS': 'Tasmania', 'AU-NT': 'Northern Territory', 'AU-ACT': 'Australian Capital Territory', 'ID-BA': 'Bali',
};

export const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/** A name for matching: no accents or case, and common spelling variants folded (Victor Harbour = Victor Harbor). */
export const nameKey = (s: string) => slug(s).replace(/harbour/g, 'harbor').replace(/centre/g, 'center').replace(/^(mount|mt)-/, 'mt-').replace(/-(mount|mt)-/g, '-mt-').replace(/saint-/g, 'st-');

/** An admin region from a code or name ("SA", "South Australia", "Bali"), with its ISO code when known. */
export function adminOf(country: string, nameOrCode: string | null | undefined): PostRegion['admin'] | undefined {
  const raw = (nameOrCode ?? '').trim();
  if (!raw) return undefined;
  const codes = ADMIN_CODES[country] ?? {};
  const code = codes[raw] ?? codes[raw.toLowerCase()];
  return code ? { code, name: ADMIN_NAMES[code] ?? raw } : { name: raw };
}

/** A catalogue region record ({ name, state, country }) as a post region. */
export function regionFromCatalogue(r: { name: string; state: string; country: string }, locality?: string): PostRegion {
  const country = r.country.toUpperCase();
  const destination = r.name.replace(/\s*\((pilot|picks)\)\s*$/i, '').replace(/^Bali:\s*/i, '').trim();
  return {
    country, countryName: COUNTRIES[country] ?? country, admin: adminOf(country, r.state), destination,
    ...(locality && locality !== destination ? { locality } : {}), source: 'catalogue',
  };
}

/**
 * A map search result's address (Photon or Nominatim fields) as a post region. Only the place's
 * own address is used: these fields describe the tagged place, not the person.
 */
export function regionFromAddress(a: { countryCode?: string | null; country?: string | null; state?: string | null; county?: string | null; city?: string | null; town?: string | null; village?: string | null; locality?: string | null; isoAdmin?: string | null }): PostRegion | null {
  const country = (a.countryCode ?? '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) return null;
  let admin = adminOf(country, a.state ?? a.county);
  if (a.isoAdmin && /^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(a.isoAdmin) && admin) admin = { code: a.isoAdmin, name: admin.name };
  const destination = (a.city ?? a.town ?? (a.state ? a.county : null) ?? a.village ?? '').trim() || undefined;
  const loc = (a.locality ?? a.village ?? '').trim();
  return {
    country, countryName: COUNTRIES[country] ?? (a.country?.trim() || country), ...(admin ? { admin } : {}),
    ...(destination ? { destination } : {}), ...(loc && loc !== destination ? { locality: loc } : {}), source: 'map',
  };
}

/** Filter keys, from broad to narrow: "AU", "AU/au-sa", "AU/au-sa/fleurieu-peninsula". */
export function regionKeys(r: PostRegion | undefined | null): string[] {
  if (!r) return [];
  const c = r.country;
  const a = r.admin ? `${c}/${(r.admin.code ?? slug(r.admin.name)).toLowerCase()}` : `${c}/-`;
  const keys = [c];
  if (r.admin) keys.push(a);
  if (r.destination) keys.push(`${a}/${slug(r.destination)}`);
  return keys;
}

/** "Second Valley · Fleurieu Peninsula · South Australia", or "Region unknown". */
export function regionLine(r: PostRegion | undefined | null): string {
  if (!r) return 'Region unknown';
  const parts = [r.locality, r.destination, r.admin?.name ?? r.countryName].filter((x): x is string => !!x);
  if (r.admin && r.country !== 'AU') parts.push(r.countryName);
  return parts.filter((x, i) => parts.indexOf(x) === i).join(' · ');
}

// ---------------------------------------------------------------------------------------------
// What the feed is showing, and the index that makes filtering by it cheap

export type FeedScope =
  | { kind: 'all' }
  | { kind: 'nearby'; km: number }
  | { kind: 'region'; country: string; admin?: string; destination?: string }
  | FeedPlace;

/**
 * A real place chosen by searching (any town, landmark, state or country, with or without posts):
 * posts match by where their tagged public place is (inside its bounds, or within a radius of a town
 * or spot), or by the region names they carry. Never by where anyone lives or posted from.
 */
export interface FeedPlace {
  kind: 'place';
  name: string;
  /** "South Australia, Australia": tells same-name places apart */
  sub: string;
  lonlat: LonLat;
  /** west, south, east, north */
  bbox?: [number, number, number, number];
  country?: string;
  admin?: string;
  level: 'country' | 'admin' | 'place';
  /** for a town or spot: how far around it counts (km) */
  radiusKm: number;
}

/** How far around a searched town or spot counts: its own size, at least a few km, at most 60. */
export function placeRadiusKm(lonlat: LonLat, bbox?: [number, number, number, number]): number {
  if (!bbox) return 10;
  const half = Math.max(haversine(lonlat, [bbox[0], lonlat[1]]), haversine(lonlat, [bbox[2], lonlat[1]]), haversine(lonlat, [lonlat[0], bbox[1]]), haversine(lonlat, [lonlat[0], bbox[3]])) / 1000;
  return Math.round(Math.min(60, Math.max(6, half + 3)));
}

const inBox = (p: LonLat, b: [number, number, number, number], padDeg = 0) => p[0] >= b[0] - padDeg && p[0] <= b[2] + padDeg && p[1] >= b[1] - padDeg && p[1] <= b[3] + padDeg;

/** Does a post belong to a searched place? (country / state by region or bounds; a town or spot by distance or name) */
export function postAtPlace(p: { region?: PostRegion; place: { lonlat: LonLat; name?: string | null } }, f: FeedPlace): boolean {
  const r = p.region;
  if (f.level === 'country') return !!f.country && r?.country === f.country;
  if (f.level === 'admin') {
    if (r && f.country && r.country !== f.country) return false;
    if (r?.admin && f.admin && (nameKey(r.admin.name) === nameKey(f.admin) || nameKey(r.admin.name) === nameKey(f.name))) return true;
    return !!f.bbox && inBox(p.place.lonlat, f.bbox);
  }
  if (haversine(p.place.lonlat, f.lonlat) <= f.radiusKm * 1000) return true;
  if (f.bbox && inBox(p.place.lonlat, f.bbox, 0.02)) return true;
  // the same name in the post's own region (and the same country): a locality or destination
  const k = nameKey(f.name);
  return !!r && (!f.country || r.country === f.country) && [r.locality, r.destination, p.place.name].some((x) => !!x && nameKey(x) === k);
}
export const ALL: FeedScope = { kind: 'all' };

export const scopeKey = (s: FeedScope): string | null =>
  s.kind === 'place' ? `place:${nameKey(s.name)}@${s.lonlat[0].toFixed(2)},${s.lonlat[1].toFixed(2)}`
    : s.kind !== 'region' ? null : [s.country, s.admin, s.destination].filter(Boolean).join('/');

export interface RegionNode { key: string; name: string; level: 'country' | 'admin' | 'destination'; count: number; parent?: string; children: string[] }

export interface RegionIndex<P> {
  /** posts by region key (every level), newest-first order kept from the input */
  byKey: Map<string, P[]>;
  /** the picker's tree: every country, admin region and destination that has posts */
  nodes: Map<string, RegionNode>;
  countries: string[];
  /** posts by 1° grid cell, for Nearby */
  cells: Map<string, P[]>;
  unknown: number;
}

const cellOf = (p: LonLat) => `${Math.floor(p[1])}:${Math.floor(p[0])}`;

/**
 * One pass over the posts: every post lands under its country, admin region and destination keys
 * and its map cell. Built once per change of the post list (memoised by the caller), so changing
 * the filter is a lookup, never a scan.
 */
export function buildRegionIndex<P extends { region?: PostRegion; place: { lonlat: LonLat } }>(posts: P[]): RegionIndex<P> {
  const byKey = new Map<string, P[]>();
  const nodes = new Map<string, RegionNode>();
  const cells = new Map<string, P[]>();
  let unknown = 0;
  const node = (key: string, name: string, level: RegionNode['level'], parent?: string) => {
    let n = nodes.get(key);
    if (!n) {
      n = { key, name, level, count: 0, parent, children: [] };
      nodes.set(key, n);
      if (parent) nodes.get(parent)?.children.push(key);
    }
    n.count++;
  };
  for (const p of posts) {
    const c = cellOf(p.place.lonlat);
    (cells.get(c) ?? cells.set(c, []).get(c)!).push(p);
    const r = p.region;
    const keys = regionKeys(r);
    if (!r || !keys.length) { unknown++; continue; }
    keys.forEach((k) => (byKey.get(k) ?? byKey.set(k, []).get(k)!).push(p));
    node(keys[0], r.countryName, 'country');
    let parent = keys[0];
    if (r.admin) { node(keys[1], r.admin.name, 'admin', parent); parent = keys[1]; }
    if (r.destination) node(keys[keys.length - 1], r.destination, 'destination', parent);
  }
  const countries = [...nodes.values()].filter((n) => n.level === 'country').sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).map((n) => n.key);
  return { byKey, nodes, countries, cells, unknown };
}

/** The posts for a scope, by lookup (All returns the list as it is; Nearby only checks nearby cells). */
export function postsIn<P extends { region?: PostRegion; place: { lonlat: LonLat } }>(all: P[], idx: RegionIndex<P>, scope: FeedScope, here?: LonLat | null): P[] {
  if (scope.kind === 'all') return all;
  if (scope.kind === 'place') return all.filter((p) => postAtPlace(p as any, scope));
  if (scope.kind === 'region') return idx.byKey.get(scopeKey(scope)!) ?? [];
  if (!here) return [];
  const m = scope.km * 1000;
  const span = Math.ceil(scope.km / 100) + 1; // 1° of latitude ≈ 111 km
  const lat = Math.floor(here[1]), lon = Math.floor(here[0]);
  const found = new Set<P>();
  for (let dy = -span; dy <= span; dy++) for (let dx = -span; dx <= span; dx++) {
    for (const p of idx.cells.get(`${lat + dy}:${lon + dx}`) ?? []) if (haversine(here, p.place.lonlat) <= m) found.add(p);
  }
  // keep the feed's own (newest first) order
  return all.filter((p) => found.has(p));
}

/** "Australia › South Australia › Fleurieu Peninsula" for a region scope (names from the index or the static list). */
export function scopeCrumbs(scope: FeedScope, nodes: Map<string, RegionNode>): string[] {
  if (scope.kind === 'all') return ['Everywhere'];
  if (scope.kind === 'nearby') return [`Nearby · within ${fmtKm(scope.km * 1000, 0)}`];
  if (scope.kind === 'place') return [scope.sub ? `${scope.name}, ${scope.sub}` : scope.name];
  const keys = [scope.country, scope.admin && scope.admin !== '-' && `${scope.country}/${scope.admin}`, scope.destination && `${scope.country}/${scope.admin ?? '-'}/${scope.destination}`].filter((x): x is string => !!x);
  return keys.map((k, i) => nodes.get(k)?.name ?? (i === 0 ? COUNTRIES[k] ?? k : k.split('/').pop()!.replace(/-/g, ' ')));
}

/** A region scope from an index key. */
export function scopeFromKey(key: string): FeedScope {
  const [country, admin, destination] = key.split('/');
  return { kind: 'region', country, ...(admin ? { admin } : {}), ...(destination ? { destination } : {}) };
}

export interface PlaceOption { key: string; name: string; sub: string; count: number; level: RegionNode['level'] }

/**
 * The picker's searchable list: every country, region and destination with posts (with counts),
 * plus the static country list (zero posts) so another country can be chosen and shown honestly empty.
 */
export function placeOptions(nodes: Map<string, RegionNode>, text: string, limit = 60, short = false): PlaceOption[] {
  const q = slug(text);
  const out: PlaceOption[] = [];
  const sub = (n: RegionNode): string => {
    const chain: string[] = [];
    let p = n.parent ? nodes.get(n.parent) : undefined;
    while (p) { chain.push(p.name); p = p.parent ? nodes.get(p.parent) : undefined; }
    return chain.join(' · ') || (n.level === 'country' ? 'Country' : '');
  };
  const qk = nameKey(text);
  for (const n of nodes.values()) if (!q || slug(n.name).includes(q) || nameKey(n.name).includes(qk) || slug(sub(n)).includes(q)) out.push({ key: n.key, name: n.name, sub: sub(n), count: n.count, level: n.level });
  if (q) for (const [code, name] of Object.entries(COUNTRIES)) {
    if (!nodes.has(code) && ((COUNTRY_ALIASES[code] ?? [name]).some((n) => slug(n).includes(q)) || slug(name).includes(q) || code.toLowerCase() === q)) out.push({ key: code, name, sub: 'Country · no posts yet', count: 0, level: 'country' });
  }
  // a country with posts found by another of its names ("USA", "Holland")
  if (q) for (const n of nodes.values()) if (n.level === 'country' && !out.some((o) => o.key === n.key) && (COUNTRY_ALIASES[n.key] ?? []).some((a) => slug(a).includes(q))) out.push({ key: n.key, name: n.name, sub: 'Country', count: n.count, level: 'country' });
  // nothing by that spelling: names that are nearly it, marked so (picking one is up to the person).
  // Not for short words, which may simply be another place (Nice isn't a slip for Niue), unless this
  // list is all there is to search (`short`)
  if (q.length > (short ? 3 : 5) && !out.length) {
    const known: PlaceOption[] = [...[...nodes.values()].map((n) => ({ key: n.key, name: n.name, sub: sub(n), count: n.count, level: n.level })),
      ...Object.entries(COUNTRIES).filter(([c]) => !nodes.has(c)).map(([key, name]) => ({ key, name, sub: 'Country · no posts yet', count: 0, level: 'country' as const }))];
    return matchPlaces(indexPlaces(known, (o) => [o.name, ...(COUNTRY_ALIASES[o.key] ?? [])]), text, Math.min(limit, 6)).map((m) => ({ ...m.item, sub: ['Similar name', m.item.sub].filter(Boolean).join(' · ') }));
  }
  const rank = { country: 0, admin: 1, destination: 2 };
  return out.sort((a, b) => (b.count > 0 ? 1 : 0) - (a.count > 0 ? 1 : 0) || (q ? 0 : rank[a.level] - rank[b.level]) || b.count - a.count || a.name.localeCompare(b.name)).slice(0, limit);
}

/** The nearest catalogue place's region (within maxKm), for a tagged place that isn't itself a catalogue entry. */
export function nearestRegionId(p: LonLat, entries: { lonlat: LonLat; region: string }[], maxKm = 30): string | null {
  let best: { id: string; d: number } | null = null;
  for (const e of entries) {
    if (Math.abs(e.lonlat[1] - p[1]) > 0.5 || Math.abs(e.lonlat[0] - p[0]) > 0.6) continue;
    const d = haversine(p, e.lonlat);
    if (d <= maxKm * 1000 && (!best || d < best.d)) best = { id: e.region, d };
  }
  return best?.id ?? null;
}

/** Every country and territory, A–Z, with how many posts each has (none is fine: it can still be chosen). */
export function allCountries(nodes: Map<string, RegionNode>): { code: string; name: string; count: number }[] {
  return Object.entries(COUNTRIES).map(([code, name]) => ({ code, name, count: nodes.get(code)?.count ?? 0 })).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The feed's region shortcuts: the regions people have actually posted from, biggest first, as
 * one-tap chips under the search (South Australia · 4, Bali · 3, Split-Dalmatia · 1 …). A country
 * with states or provinces is shown by those, so the chips are regions you'd plan a trip around;
 * a country without them is shown whole. Nothing here is invented: every chip has posts.
 */
export function regionShortcuts(nodes: Map<string, RegionNode>, limit = 8): RegionNode[] {
  const byCount = (a: RegionNode, b: RegionNode) => b.count - a.count || a.name.localeCompare(b.name);
  const out: RegionNode[] = [];
  for (const c of [...nodes.values()].filter((n) => n.level === 'country' && n.count > 0).sort(byCount)) {
    const admins = c.children.map((k) => nodes.get(k)).filter((n): n is RegionNode => !!n && n.level === 'admin' && n.count > 0).sort(byCount);
    out.push(...(admins.length ? admins : [c]));
  }
  return out.sort(byCount).slice(0, limit);
}
