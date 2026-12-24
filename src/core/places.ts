import { LonLat } from './geo';

/**
 * Built-in "places worth exploring": lookouts, waterfalls, beaches, picnic spots, nature
 * reserves and campgrounds from OpenStreetMap (ODbL, attribution shown in the app).
 *
 * This is the first, test catalogue (see the handover: "use a clearly identified sample/local
 * test catalogue until the real data source, licensing and coverage are verified"). The data
 * model is deliberately source-agnostic: `source` says where a place came from, so curated
 * places, government open data and community Hidden Gems can join the same map later.
 */

export type PlaceKind = 'lookout' | 'waterfall' | 'beach' | 'picnic' | 'reserve' | 'camp' | 'garden' | 'heritage' | 'scenic' | 'thrift' | 'cafe' | 'market' | 'farm';
/** Places for themed days out (op shops, cafés, markets, farm gates): businesses, so hours and facts matter more. */
export const THEMED_KINDS: PlaceKind[] = ['thrift', 'cafe', 'market', 'farm'];
export type PlaceSource = 'osm' | 'curated' | 'community';

export interface Place {
  id: string; // e.g. "osm:n123"
  kind: PlaceKind;
  name: string | null; // null when the map has no name (shown as the kind's label)
  lonlat: LonLat;
  source: PlaceSource;
  /** facts worth showing before someone goes, when the map has them */
  info: {
    fee?: string; hours?: string; access?: string; description?: string; wheelchair?: string; website?: string; ele?: number;
    /** dietary and organic tags exactly as mapped ("only", "yes", "no"): facts from the map, never a safety guarantee */
    diet?: { vegan?: string; vegetarian?: string; gluten_free?: string; organic?: string };
    /** op shops: who runs it ("charity") or what it sells second-hand */
    shop?: string;
    /** the brand the map gives a business (a chain or franchise); never used to claim a place is independent */
    brand?: string;
  };
  /** the Wikidata item the map itself links this place to (e.g. "Q1234"): the main way photos are found */
  wikidata?: string;
  /** the map's own Wikipedia link ("en:Title"), used to find the Wikidata item when there's no direct link */
  wikipedia?: string;
  /** other kinds when one destination was mapped twice (a fort inside a conservation park) */
  also?: PlaceKind[];
  /** scenic drives only: the road itself, from lonlat to `to` through `via`, about `km` long */
  route?: { to: LonLat; via: LonLat[]; km: number; terrain: 'hills' | 'coast' | 'country'; sealed: boolean };
  /** shown after a generic name so it's clear which place it is ("Cascades" · near Morialta Conservation Park) */
  context?: string;
}

export const PLACE_KINDS: Record<PlaceKind, { label: string; icon: string; color: string; discovery: string }> = {
  lookout: { label: 'Lookout', icon: 'eye', color: '#7A5AA6', discovery: 'lookout' },
  waterfall: { label: 'Waterfall', icon: 'water', color: '#2F7FB8', discovery: 'waterfall' },
  beach: { label: 'Beach', icon: 'umbrella', color: '#2A9DB5', discovery: 'beach' },
  picnic: { label: 'Picnic spot', icon: 'restaurant', color: '#C9822B', discovery: 'picnic' },
  reserve: { label: 'Nature reserve', icon: 'leaf', color: '#3E7D4F', discovery: 'walk' },
  camp: { label: 'Campground', icon: 'bonfire', color: '#B5563A', discovery: 'camp' },
  garden: { label: 'Garden', icon: 'flower', color: '#C0577A', discovery: 'walk' },
  heritage: { label: 'Heritage site', icon: 'library', color: '#7A6A4F', discovery: 'history' },
  scenic: { label: 'Scenic drive', icon: 'car-sport', color: '#4E7D5B', discovery: 'other' },
  thrift: { label: 'Op shop & vintage', icon: 'shirt', color: '#A0527A', discovery: 'other' },
  cafe: { label: 'Café', icon: 'cafe', color: '#8A5A3C', discovery: 'food' },
  market: { label: 'Market', icon: 'basket', color: '#C2702E', discovery: 'food' },
  farm: { label: 'Farm gate', icon: 'nutrition', color: '#6C8A2E', discovery: 'food' },
};

export const placeLabel = (p: Place) => p.name ?? PLACE_KINDS[p.kind].label;
/** "Heritage site · Nature reserve" when one destination is more than one kind of place. */
export const kindsLabel = (p: Place) => [p.kind, ...(p.also ?? [])].map((k) => PLACE_KINDS[k].label).join(' · ');

/** Places are fetched and cached in squares of this many degrees (about 11 km). */
export const PLACE_TILE_DEG = 0.1;

export const placeTileKey = (lon: number, lat: number) => `${Math.floor(lon / PLACE_TILE_DEG)}_${Math.floor(lat / PLACE_TILE_DEG)}`;

export function placeTileBBox(key: string): [number, number, number, number] {
  const [x, y] = key.split('_').map(Number);
  const r = (v: number) => Math.round(v * 1e6) / 1e6;
  return [r(x * PLACE_TILE_DEG), r(y * PLACE_TILE_DEG), r((x + 1) * PLACE_TILE_DEG), r((y + 1) * PLACE_TILE_DEG)];
}

/**
 * Tile keys covering a [west, south, east, north] box, nearest the centre first, at most `max`.
 * Only tiles within reach of the centre are ever looked at: a zoomed-out map (a whole country or
 * the world) would otherwise mean millions of tiles listed and sorted on every map move, which
 * froze the app (Samsung, 24 Dec 2026).
 */
export function placeTilesFor(b: [number, number, number, number], max = 12): string[] {
  const [w, s, e, n] = b;
  const x0 = Math.floor(w / PLACE_TILE_DEG), x1 = Math.floor(e / PLACE_TILE_DEG);
  const y0 = Math.floor(s / PLACE_TILE_DEG), y1 = Math.floor(n / PLACE_TILE_DEG);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const r = Math.ceil(Math.sqrt(Math.max(1, max))) + 1; // a square of side 2r around the centre holds the nearest `max`
  const keys: { k: string; d: number }[] = [];
  for (let x = Math.max(x0, Math.floor(cx - r)); x <= Math.min(x1, Math.ceil(cx + r)); x++)
    for (let y = Math.max(y0, Math.floor(cy - r)); y <= Math.min(y1, Math.ceil(cy + r)); y++)
      keys.push({ k: `${x}_${y}`, d: (x - cx) ** 2 + (y - cy) ** 2 });
  return keys.sort((a, b2) => a.d - b2.d).slice(0, max).map((k) => k.k);
}

/** Overpass query for one tile: [west, south, east, north]. */
export function placesQuery([w, s, e, n]: [number, number, number, number]): string {
  const bb = `(${s},${w},${n},${e})`;
  return `[out:json][timeout:25];
(
  node["tourism"="viewpoint"]${bb};
  node["waterway"="waterfall"]${bb};
  node["natural"="waterfall"]${bb};
  nwr["natural"="beach"]["name"]${bb};
  nwr["leisure"="beach_resort"]["name"]${bb};
  nwr["place"~"^(suburb|locality|village)$"]["name"~" Beach$"]${bb};
  nwr["man_made"="pier"]["name"~"[Jj]etty"]${bb};
  nwr["leisure"="picnic_site"]${bb};
  node["tourism"="picnic_site"]${bb};
  nwr["leisure"="nature_reserve"]["name"]${bb};
  nwr["tourism"="camp_site"]["name"]${bb};
  nwr["leisure"="garden"]["garden:type"="botanical"]["name"]${bb};
  nwr["leisure"="garden"]["name"~"[Bb]otanic|[Aa]rboretum"]${bb};
  nwr["historic"~"^(ruins|castle|fort|archaeological_site|mine|ship|aircraft|monastery)$"]["name"]${bb};
  nwr["shop"~"^(charity|second_hand|antiques)$"]["name"]${bb};
  nwr["amenity"="cafe"]["name"]${bb};
  nwr["amenity"="marketplace"]["name"]${bb};
  nwr["shop"="farm"]["name"]${bb};
);
out center tags 2500;`;
}

/** Named places of some kinds across a large area, for the Adventure Planner (smaller answer). */
export function namedPlacesQuery([w, s, e, n]: [number, number, number, number], kinds: PlaceKind[], limit = kinds.includes('cafe') ? 2500 : 600): string {
  const bb = `(${s},${w},${n},${e})`;
  const parts: Record<PlaceKind, string[]> = {
    lookout: [`node["tourism"="viewpoint"]["name"]${bb};`],
    waterfall: [`node["waterway"="waterfall"]["name"]${bb};`, `node["natural"="waterfall"]["name"]${bb};`],
    beach: [`nwr["natural"="beach"]["name"]${bb};`, `nwr["leisure"="beach_resort"]["name"]${bb};`,
      // seaside suburbs named for their beach (Henley Beach, Brighton Beach) and town jetties
      `nwr["place"~"^(suburb|locality|village)$"]["name"~" Beach$"]${bb};`, `nwr["man_made"="pier"]["name"~"[Jj]etty"]${bb};`],
    picnic: [`nwr["leisure"="picnic_site"]["name"]${bb};`, `node["tourism"="picnic_site"]["name"]${bb};`],
    reserve: [`nwr["leisure"="nature_reserve"]["name"]${bb};`, `nwr["boundary"="national_park"]["name"]${bb};`],
    camp: [`nwr["tourism"="camp_site"]["name"]${bb};`],
    garden: [`nwr["leisure"="garden"]["garden:type"="botanical"]["name"]${bb};`, `nwr["leisure"="garden"]["name"~"[Bb]otanic|[Aa]rboretum"]${bb};`],
    heritage: [`nwr["historic"~"^(ruins|castle|fort|archaeological_site|mine|ship|aircraft|monastery)$"]["name"]${bb};`],
    scenic: [], // from the reviewed list of scenic drives, not the map
    thrift: [`nwr["shop"~"^(charity|second_hand|antiques)$"]["name"]${bb};`],
    cafe: [`nwr["amenity"="cafe"]["name"]${bb};`],
    market: [`nwr["amenity"="marketplace"]["name"]${bb};`],
    farm: [`nwr["shop"="farm"]["name"]${bb};`],
  };
  return `[out:json][timeout:45];
(
  ${kinds.flatMap((k) => parts[k]).join('\n  ')}
);
out center tags ${limit};`;
}

/** Names of buildings and dated plaques, which sometimes carry a viewpoint tag by mistake. */
export const BUILDING_NAME_RULE = /\b(hall|church|chapel|school|hotel|institute|station|cottage|homestead|house|shop|store)\b|\b1[6-9]\d\d\b/i;

/** A name that only says what sort of place it is ("Cascades", "First Falls", "Lookout"). */
export function genericName(name: string | null): boolean {
  const words = (name ?? '').toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter(Boolean);
  const GENERIC = /^(the|first|second|third|upper|lower|main|old|little|big|falls?|cascades?|waterfall|lookout|viewpoint|view|picnic|area|ground|beach|creek|gorge|rock|pool|spring|reserve|park)$/;
  return words.length > 0 && words.length <= 3 && words.every((w) => GENERIC.test(w));
}

function kindOf(tags: Record<string, string>): PlaceKind | null {
  // a viewpoint tag on what is plainly a building ("Grange Hall, 1898") isn't a lookout
  if (tags.tourism === 'viewpoint') return BUILDING_NAME_RULE.test(tags.name ?? '') ? null : 'lookout';
  if (tags.waterway === 'waterfall' || tags.natural === 'waterfall') return 'waterfall';
  if (tags.natural === 'beach' || tags.leisure === 'beach_resort') return 'beach';
  // a seaside suburb named for its beach, and a town jetty: where people go to the beach
  if (/^(suburb|locality|village)$/.test(tags.place ?? '') && / Beach$/.test(tags.name ?? '')) return 'beach';
  if (tags.man_made === 'pier' && /jetty/i.test(tags.name ?? '')) return 'beach';
  if (tags.leisure === 'picnic_site' || tags.tourism === 'picnic_site') return 'picnic';
  if (tags.leisure === 'nature_reserve' || tags.boundary === 'national_park') return 'reserve';
  if (tags.tourism === 'camp_site') return 'camp';
  if (tags.leisure === 'garden' && (tags['garden:type'] === 'botanical' || /botanic|arboretum/i.test(tags.name ?? ''))) return 'garden';
  if (/^(ruins|castle|fort|archaeological_site|mine|ship|aircraft|monastery)$/.test(tags.historic ?? '') && tags.name) return 'heritage';
  // themed days: named businesses only
  if (!tags.name) return null;
  if (/^(charity|second_hand|antiques)$/.test(tags.shop ?? '')) return 'thrift';
  if (tags.amenity === 'cafe') return 'cafe';
  if (tags.amenity === 'marketplace') return 'market';
  if (tags.shop === 'farm') return 'farm';
  return null;
}

/** Places nobody should be sent to: private, closed or not open to the public. */
function excluded(tags: Record<string, string>): boolean {
  const access = tags.access ?? '';
  if (/^(private|no|customers|military|permit)$/.test(access)) return true;
  if (tags.disused || tags.abandoned || tags['disused:tourism'] || tags['abandoned:tourism']) return true;
  if (tags.tourism === 'camp_site' && tags.backcountry === 'yes' && !tags.name) return true;
  // conservation covenants on private land (South Australia's Heritage Agreements and the like)
  if (tags.ownership === 'private') return true;
  if (tags.historic === 'mine' && /shaft|adit/i.test(`${tags.mine ?? ''} ${tags['mine:type'] ?? ''} ${tags.man_made ?? ''}`)) return true;
  if (tags.leisure === 'garden' && /^(private|residential)$/.test(tags['garden:type'] ?? '')) return true;
  if (/heritage agreement|covenant/i.test(`${tags.protection_title ?? ''} ${tags.name ?? ''}`)) return true;
  // businesses the map says have closed, or that only trade privately
  if (/^(closed|off)$/i.test((tags.opening_hours ?? '').trim())) return true;
  if (tags.end_date && /^\d{4}/.test(tags.end_date) && Date.parse(tags.end_date) < Date.now()) return true;
  if (tags.shop === 'vacant' || tags['disused:shop'] || tags['disused:amenity'] || tags['was:shop'] || tags['was:amenity']) return true;
  if (tags.shop === 'farm' && /^(no|private|wholesale)$/.test(tags.access ?? tags.wholesale ?? '')) return true;
  return false;
}

/**
 * Chains and franchises: kept on the map, but never promoted in café, food or op-shop days. Evidence
 * is the map's own brand tags plus this maintained list of names. No brand tag does NOT make a place
 * independent: "Independent" is only ever shown for places a person checked.
 */
export const CHAIN_NAMES = /\b(starbucks|gloria jean'?s|mc ?caf[eé]|mcdonald'?s|muffin break|michel'?s patisserie|zarraffa'?s|the coffee club|coffee club|hudsons coffee|jamaica blue|esquires|cibo espresso|donut king|bakers delight|banjo'?s|brumby'?s|tim hortons|costa coffee|caff[eè] nero|pret a manger|dunkin'?|krispy kreme|gong cha|chatime|boost juice|max brenner|san churro|hungry jack'?s|kfc|subway|red rooster|oporto|domino'?s|pizza hut|nando'?s|guzman y gomez|zambrero|grill'?d|7-eleven|on the run|foodary|cash converters|cash generator|dôme|dome caf[eé]|degani|di bella|xpresso|coffee hit|j\.? ?co|lindt caf[eé])\b/i;

export function isChain(p: Pick<Place, 'name' | 'kind' | 'info'>): boolean {
  // charity op shops (Salvos, Vinnies, Red Cross) are part of the point of an op-shop day
  if (p.kind === 'thrift' && p.info.shop === 'charity') return false;
  return !!p.info.brand || CHAIN_NAMES.test(p.name ?? '');
}

/**
 * Re-applies today's rules to a place that was parsed (and cached on the phone) by an older
 * version: a lookout named like a building ("Grange Hall, 1898"), a conservation covenant, an
 * unnamed business. Cached tiles, offline packs and memory all go through this before anything
 * is suggested, so an old wrong category can't come back while data refreshes or offline.
 */
export function isSuggestable(p: Place): boolean {
  const n = p.name ?? '';
  if (/heritage agreement|covenant|^unnamed\b/i.test(n)) return false;
  if (p.kind === 'lookout' && BUILDING_NAME_RULE.test(n)) return false;
  if (THEMED_KINDS.includes(p.kind) && !n.trim()) return false;
  if (p.kind === 'heritage' && !n.trim()) return false;
  return true;
}

export function parsePlaces(json: any): Place[] {
  const out: Place[] = [];
  const seen = new Set<string>();
  for (const el of json?.elements ?? []) {
    const tags: Record<string, string> = el.tags ?? {};
    const kind = kindOf(tags);
    if (!kind || excluded(tags)) continue;
    const lon = el.lon ?? el.center?.lon;
    const lat = el.lat ?? el.center?.lat;
    if (typeof lon !== 'number' || typeof lat !== 'number') continue;
    const id = `osm:${String(el.type ?? 'n')[0]}${el.id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const info: Place['info'] = {};
    if (tags.fee) info.fee = tags.fee;
    if (tags.opening_hours) info.hours = tags.opening_hours;
    if (tags.access && tags.access !== 'yes') info.access = tags.access;
    if (tags.description) info.description = tags.description.slice(0, 280);
    if (tags.wheelchair) info.wheelchair = tags.wheelchair;
    const ele = parseFloat(tags.ele ?? '');
    if (Number.isFinite(ele) && ele > -500 && ele < 9000) info.ele = Math.round(ele);
    const diet: NonNullable<Place['info']['diet']> = {};
    for (const [k, tag] of [['vegan', 'diet:vegan'], ['vegetarian', 'diet:vegetarian'], ['gluten_free', 'diet:gluten_free'], ['organic', 'organic']] as const) {
      if (/^(only|yes|no|limited)$/.test(tags[tag] ?? '')) diet[k] = tags[tag];
    }
    if (Object.keys(diet).length) info.diet = diet;
    if (kind === 'thrift') info.shop = tags.shop;
    if (THEMED_KINDS.includes(kind) && (tags.brand || tags['brand:wikidata'])) info.brand = (tags.brand ?? tags['brand:wikidata']).slice(0, 60);
    // fast food mapped as a café, or a chain's café inside a petrol station
    if (kind === 'cafe' && /^(fast_food)$/.test(tags.cuisine ?? '')) continue;
    const site = tags.website ?? tags['contact:website'];
    if (site && /^https:\/\//.test(site)) info.website = site;
    const wd = /^Q\d{1,10}$/.test(tags.wikidata ?? '') ? tags.wikidata : undefined;
    const wp = /^[a-z]{2,3}(-[a-z]+)?:.{1,200}$/.test(tags.wikipedia ?? '') ? tags.wikipedia : undefined;
    out.push({ id, kind, name: (tags.name ?? '').trim() || null, lonlat: [lon, lat], source: 'osm', info, ...(wd ? { wikidata: wd } : {}), ...(wp ? { wikipedia: wp } : {}) });
  }
  return out;
}

/** Plain-language notes for the place card ("Entry fee", "Seasonal access" and so on). */
export function placeNotes(p: Place): string[] {
  const notes: string[] = [];
  const { fee, hours, access, wheelchair } = p.info;
  if (fee === 'yes') notes.push('Entry fee may apply');
  else if (fee === 'no') notes.push('Free entry');
  if (hours) notes.push(hours === '24/7' ? 'Open any time' : `Hours: ${hours}`);
  if (access === 'permissive') notes.push('Access allowed by the owner');
  else if (access === 'destination') notes.push('Local access only');
  else if (access && access !== 'yes') notes.push(`Access: ${access}`);
  if (wheelchair === 'yes') notes.push('Wheelchair accessible');
  const d = p.info.diet ?? {};
  if (d.vegan === 'only') notes.push('Fully vegan (on the map)');
  else if (d.vegan === 'yes') notes.push('Vegan options (on the map)');
  else if (d.vegetarian === 'only') notes.push('Fully vegetarian (on the map)');
  else if (d.vegetarian === 'yes') notes.push('Vegetarian options (on the map)');
  if (d.gluten_free === 'yes' || d.gluten_free === 'only') notes.push('Gluten-free options (ask about cross-contact)');
  if (d.organic === 'yes' || d.organic === 'only') notes.push('Organic (not checked)');
  if (p.info.shop === 'charity') notes.push('Charity op shop');
  if (p.kind === 'farm') notes.push('Buy at the farm shop only');
  return notes;
}

/** A name without the words that only say what sort of place it is: "Fort Glanville Conservation Park" → "fort glanville". */
export function coreName(name: string | null): string {
  return (name ?? '')
    .toLowerCase()
    .replace(/[’'`]/g, '')
    .replace(/\b(conservation|national|recreation|regional|state|linear|botanic)\s+(park|reserve|garden|gardens|heritage area)\b/g, ' ')
    .replace(/\b(nature|conservation|game|flora and fauna)\s+reserve\b/g, ' ')
    .replace(/\b(historic|heritage|state heritage)\s+(site|area|precinct)\b/g, ' ')
    .replace(/\b(reserve|lookout|viewpoint|picnic (area|ground)|camp ?ground|campsite|camping area)\b/g, ' ')
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const RANK: PlaceKind[] = ['waterfall', 'lookout', 'beach', 'heritage', 'garden', 'market', 'farm', 'thrift', 'cafe', 'picnic', 'camp', 'reserve', 'scenic'];

/**
 * One destination mapped more than once becomes one card: the same name within 400 m, the same
 * Wikidata item, or the same core name ("Fort Glanville" and "Fort Glanville Conservation Park")
 * within 1.5 km. The most specific kind leads; the others are listed; a photo link is shared.
 * Different destinations with similar names (Morialta Falls, Morialta Conservation Park) stay apart.
 */
export function mergeSamePlaces<T extends Place>(list: T[], dist: (a: LonLat, b: LonLat) => number): T[] {
  const kept: { p: T; n: string; c: string }[] = [];
  // neighbours only: places are bucketed into squares of about 2 km
  const cell = (ll: LonLat) => `${Math.floor(ll[0] / 0.02)}:${Math.floor(ll[1] / 0.02)}`;
  const grid = new Map<string, number[]>();
  const near = (ll: LonLat) => {
    const [x, y] = [Math.floor(ll[0] / 0.02), Math.floor(ll[1] / 0.02)];
    const out: number[] = [];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) out.push(...(grid.get(`${x + dx}:${y + dy}`) ?? []));
    return out;
  };
  for (const x of list) {
    const n = (x.name ?? '').trim().toLowerCase();
    const c = coreName(x.name);
    const i = near(x.lonlat).find((j) => {
      const k = kept[j];
      if (x.wikidata && k.p.wikidata === x.wikidata) return dist(k.p.lonlat, x.lonlat) < 3000;
      if (!n) return false;
      if (k.n === n) return dist(k.p.lonlat, x.lonlat) < 400;
      return c.length >= 4 && k.c === c && dist(k.p.lonlat, x.lonlat) < 1500;
    });
    if (i === undefined) {
      grid.set(cell(x.lonlat), [...(grid.get(cell(x.lonlat)) ?? []), kept.length]);
      kept.push({ p: x, n, c });
      continue;
    }
    const k = kept[i].p;
    const [lead, other] = RANK.indexOf(x.kind) < RANK.indexOf(k.kind) ? [x, k] : [k, x];
    const kinds = [...new Set([lead.kind, ...(lead.also ?? []), other.kind, ...(other.also ?? [])])].filter((q) => q !== lead.kind);
    // keep the name people would search for: the shorter one when both name the same place
    const name = other.name && lead.name && coreName(other.name) === coreName(lead.name) && other.name.length < lead.name.length ? other.name : lead.name;
    kept[i] = {
      ...kept[i],
      p: {
        ...lead,
        name,
        wikidata: lead.wikidata ?? other.wikidata,
        wikipedia: lead.wikipedia ?? other.wikipedia,
        info: { ...other.info, ...lead.info },
        ...(kinds.length ? { also: kinds } : {}),
      },
    };
  }
  return kept.map((k) => k.p);
}

/**
 * Generic names ("Cascades", "First Falls") get the nearest named reserve as context, so two
 * places with the same name in different parks are never confused (and never share a photo).
 */
export function withContext<T extends Place>(list: T[], dist: (a: LonLat, b: LonLat) => number): T[] {
  const parks = list.filter((p) => p.kind === 'reserve' && p.name && !genericName(p.name));
  return list.map((p) => {
    if (p.context || !genericName(p.name)) return p;
    let best: { n: string; d: number } | null = null;
    for (const r of parks) {
      if (r.id === p.id) continue;
      const d = dist(r.lonlat, p.lonlat);
      if (d < 4000 && (!best || d < best.d)) best = { n: r.name!, d };
    }
    return best ? { ...p, context: `near ${best.n}` } : p;
  });
}

const WHY: Record<PlaceKind, string> = {
  lookout: 'A view worth pulling over for',
  waterfall: 'Running water and a short walk; best after rain',
  beach: 'Sand, sea air and room to stretch your legs',
  picnic: 'Somewhere to stop, unpack lunch and stay a while',
  reserve: 'Trees, birdsong and tracks to wander',
  camp: 'A base for a night under the stars',
  garden: 'A quiet garden for a slow walk',
  heritage: 'A piece of local history to stand in front of',
  scenic: 'The drive itself is the reason to go',
  thrift: 'A rummage for something with a past',
  cafe: 'A local café for a coffee stop',
  market: 'Local stalls and something good to eat',
  farm: 'Fresh produce straight from where it grows',
};

/** One honest line on why a place might be worth the trip: its own description, else what the kind offers. */
export function whyGo(p: Place): string {
  const d = (p.info.description ?? '').replace(/\s+/g, ' ').trim();
  if (d.length >= 20 && /^[A-Z0-9"“‘']/.test(d)) {
    const first = d.split(/(?<=[.!?])\s/)[0];
    return first.length <= 110 ? first : first.slice(0, 107).replace(/\s+\S*$/, '') + '…';
  }
  return WHY[p.kind] ?? 'Somewhere new to explore';
}
