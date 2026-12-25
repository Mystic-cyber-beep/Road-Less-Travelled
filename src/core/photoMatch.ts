import { baseName, coreName, normName } from './canonical';
import { LonLat, haversine } from './geo';
import { licenceAllowed } from './photoLicence';
import type { PlaceKind } from './places';

/**
 * Is this Commons file a photo of this exact place? Used by the catalogue build
 * (tools/catalogue/photos.ts), which runs it over every candidate file. The rules are strict on
 * purpose: a missing photo is shown honestly as an illustration, a wrong one misleads.
 *
 *  - licence: CC0, public domain, CC BY or CC BY-SA, as Commons itself reports it; no NC/ND, no
 *    personality-rights or trademark restrictions, an author to credit for attribution licences;
 *  - a real photograph: JPEG/PNG/WebP, at least 640 px, not a map, diagram, logo or document;
 *  - identity, by how the file was found:
 *      p18       the place's own Wikidata item's image (the item is linked from the map);
 *      item      the image of a Wikidata item the map doesn't link, but which has the place's exact
 *                full name and stands where it is (itemNamed); held to the category rules below,
 *                because the link is ours, not the map's;
 *      category  in the Commons category of that item, AND the file's own title or description
 *                names the place (a suburb's category is full of streets and churches);
 *      nearby    taken within a short distance (by the file's own coordinates), AND its title,
 *                description or categories name the place;
 *    and wherever the file says where it was taken, that must be close to the place;
 *  - what you'd see today: street scenes, buildings, people, shops and old (pre-1970) archive
 *    pictures are left out unless found as the item's own image.
 * The same picture is never given to two places (see assignFiles).
 */
export type PhotoMatch = 'p18' | 'item' | 'category' | 'nearby' | 'search';

export interface CommonsFile {
  file: string; // "File:Henley Beach Jetty.jpg"
  mime: string;
  width: number;
  height: number;
  thumb: string;
  page: string;
  licence: string;
  licenceUrl?: string;
  author: string; // plain text
  restrictions: string;
  title: string; // the file name without "File:" and extension
  description: string; // plain text
  categories: string; // plain text, "|" separated
  where?: LonLat; // where the photo was taken, when the file says
}

export interface PhotoPlace {
  id: string; name: string | null; kind: PlaceKind; lonlat: LonLat; aka?: string[]; related?: { name: string; lonlat: LonLat }[];
  /** the state or island it's in ("south australia"): a file found by name with no position must say so */
  area?: string;
}

/**
 * How far the place's own Wikidata item (and its own image) may be from the map's point: a
 * national park's map centre and its item's coordinate can be tens of kilometres apart.
 */
export function itemReachM(kind: PlaceKind): number {
  return kind === 'reserve' ? 60_000 : kind === 'beach' || kind === 'camp' ? 10_000 : 5000;
}

/** Big places (a beach, a park) are photographed from further away than a lookout or a café. */
export function reachM(kind: PlaceKind): number {
  return kind === 'beach' || kind === 'reserve' || kind === 'camp' ? 2500 : kind === 'garden' || kind === 'heritage' ? 1200 : 800;
}

const NOT_A_VIEW = /\b(map|maps|locator|location map|plan|diagram|logo|coat of arms|flag|seal|emblem|chart|graph|document|letter|newspaper|poster|advert|advertisement|stamp|postcard|screenshot|panel|information board|interpretive|noticeboard|drawing|painting|sketch|illustration|engraving|lithograph|svg)\b/;
const OFF_SUBJECT = /\b(road|rd|street|st|avenue|ave|parade|terrace|lane|highway|hwy|intersection|roundabout|house|houses|home|homes|residence|villa|church|chapel|cathedral|school|college|hotel|motel|pub|tavern|station|railway|bus|buses|tram|trams|train|trains|sign|signs|signage|council|chambers|town hall|portrait|grave|graves|cemetery|headstone|plaque|interior|inside|menu|car|cars|vehicle|ute|truck|motorbike|shop|shops|shopfront|store|restaurant|cafe|kiosk|toilet|toilets|carpark|car park|parking|bin|letterbox|mural|graffiti|library|playground|equipment|bench|bbq|barbecue|shelter|people|person|man|woman|girl|boy|children|selfie|wedding|family|protest|rally|crowd|team|band|concert|festival|election|campaign|mayor|police|ambulance|fire truck|construction|demolition|roadworks|storm damage|flood damage|bushfire|burnt|burned|aftermath|visitor centre|visitors centre|visitor center|orchid|orchids|flower|flowers|wildflower|wildflowers|fungus|fungi|lichen|moss|moth|butterfly|beetle|insect|spider|lizard|skink|snake|frog|specimen|fossil|fossils|formation|seed|seeds|leaf|leaves|female|male|juvenile|pup|chick|nest)\b/;

/** Plants and animals named in a file's title: a picture of them, not of the place ("Kangaroo Island" is a place, so no kangaroos). */
const WILDLIFE = /\b(gum|gums|eucalyptus|banksia|acacia|melaleuca|grevillea|hakea|callistemon|leptospermum|xanthorrhoea|allocasuarina|casuarina|correa|hibbertia|pultenaea|calytrix|goodenia|dianella|lomandra|olearia|westringia|myoporum|atriplex|rhagodia|eremophila|kunzea|bursaria|pittosporum|exocarpos|santalum|dodonaea|pimelea|thomasia|epacris|brachyloma|xanthosia|goodia|caladenia|pterostylis|diuris|thelymitra|bird|birds|galah|cockatoo|parrot|rosella|honeyeater|kookaburra|magpie|pigeon|dove|duck|ducks|swan|swans|heron|egret|ibis|gull|gulls|pelican|cormorant|wren|robin|finch|ferry|ferries|crake|emu|emus|dolphin|dolphins|monkey|monkeys|macaque|macaques|wallaby|koala|echidna|possum)\b/;

/** A species' Latin name in a file's title ("Columba livia", "Eucalyptus leucoxylon"): a picture of the plant or animal. */
const SPECIES = /\b[A-Z][a-z]{3,} [a-z]{3,}(us|um|is|ii|ae|ea|ia|ensis|oides|atus|ata|ana|anus|ica|icus|ella|ellus)\b/;

/** What a view of a place is called in a file's title ("Stormy weather at the beach", "Sailing past the jetty"). */
const SCENE = /\b(beach|beaches|jetty|pier|sea|ocean|sand|sands|dune|dunes|coast|coastline|shore|foreshore|sunset|sunrise|dusk|dawn|morning|evening|view|views|vista|panorama|panoramic|landscape|seascape|wave|waves|surf|bay|cove|cliff|cliffs|headland|wetland|wetlands|lake|lagoon|creek|river|estuary|falls|waterfall|cascade|gorge|lookout|summit|trail|walk|track|boardwalk|path|park|reserve|garden|gardens|forest|bush|bushland|scrub|hills|hill|valley|range|ranges|aerial|from the air|ruins|fort|castle|mine|island|tide|reef|rocks|mangroves|marsh|swamp|pond|ponds)\b/;
/** A title that names a place ("Grange Beach", "Fort Glanville") which isn't ours: some other place. */
const LEAD_IN = /^(the|a|an|at|on|by|of|from|near|to|and|with|in|over|under|across|sandy|long|quiet|empty|busy|stormy|windy|calm|old|new|main|local|public|dog|north|south|east|west|morning|evening|winter|summer|autumn|spring)$/;
function namesOther(title: string): boolean {
  const t = normName(title).split(' ');
  for (let i = 1; i < t.length; i++) {
    if (/^(beach|jetty|pier|bay|wetlands?|reserve|lookout|falls|fort|cove|island|creek|gorge)$/.test(t[i]) && t[i - 1] && !LEAD_IN.test(t[i - 1]) && !/^\d+$/.test(t[i - 1])) return true;
  }
  return false;
}

/** Files Commons itself still has doubts about (licence review pending, nominated for deletion). */
const DOUBTFUL = /review needed|license review|licence review|copyright violation|deletion|possibly unfree|no permission|unknown copyright/i;

/** Plain text from Commons' HTML fields. */
export const plain = (html: string | undefined) =>
  String(html ?? '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

/** The names a file must mention: the place's own and its other names, never a bare generic word. */
export function namesToFind(p: PhotoPlace): string[] {
  const names = [p.name, ...(p.aka ?? []), ...(p.related ?? []).map((r) => r.name)].filter((n): n is string => !!n);
  const out = new Set<string>();
  for (const n of names) {
    const full = normName(n);
    if (full.length >= 5) out.add(full);
    // "Fort Glanville Conservation Park" is also found as "Fort Glanville"; a one-word core
    // ("Morialta") must be long enough not to be a common word
    const core = normName(coreName(n));
    if (core && core !== full && (core.includes(' ') ? core.length >= 6 : core.length >= 7)) out.add(core);
    // a beach, its jetty and its foreshore are named every which way ("Largs Jetty", "Semaphore Foreshore")
    if (p.kind === 'beach') {
      const base = baseName(n);
      const short = base.replace(/\s+bay$/, '');
      for (const b of new Set([base, short])) if (b.length >= 4) for (const w of ['beach', 'jetty', 'foreshore']) out.add(`${b} ${w}`);
    }
  }
  return [...out];
}

const words = (s: string) => ` ${normName(s)} `;
const KANGAROO = / kangaroos? (?!island )/;
/** Does the text mention one of these names as whole words? */
export function mentions(text: string, names: string[]): string | null {
  const t = words(text);
  return names.find((n) => t.includes(` ${n} `)) ?? null;
}

/** An old archive picture (dated before 1970 in its title or description): what was there, not what you'd see. */
export const archival = (f: Pick<CommonsFile, 'title' | 'description'> & { categories?: string; author?: string }) =>
  /\b1[6-8]\d\d\b|\b19[0-6]\d\b|\bcirca\b|\bca\.\s?\d{4}|\bstate library of\b|\bslsa\b|\((gn|b|prg|sro)\s?\d+|\bstate government photographer\b|\bhistorical images\b|\bblack and white photographs\b/i
    .test(`${f.title} ${f.description} ${f.categories ?? ''} ${f.author ?? ''}`);

/** Licence, format and size: could this file be shown at all, with a proper credit? */
export function usableFile(f: CommonsFile): boolean {
  if (!licenceAllowed(f.licence)) return false;
  if (f.restrictions.trim()) return false; // personality rights, trademarks and the like
  if (!/^image\/(jpeg|png|webp)$/.test(f.mime)) return false;
  if (Math.max(f.width, f.height) < 640) return false;
  if (!/^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(f.thumb)) return false;
  if (DOUBTFUL.test(f.categories)) return false;
  const pd = /public domain|^pd|^cc0/i.test(f.licence);
  if (!pd && (!f.author || /^unknown/i.test(f.author))) return false; // attribution needs a name
  return true;
}

/** Why a file is not a photo of the place (null when it is). */
export function rejectReason(f: CommonsFile, p: PhotoPlace, how: PhotoMatch): string | null {
  if (!usableFile(f)) return 'licence or format';
  const own = words([p.name, ...(p.aka ?? [])].join(' '));
  const label = `${f.title} ${f.description}`;
  const hit = (re: RegExp) => { const m = words(label).match(new RegExp(re.source, 'g')); return m?.find((w) => !own.includes(` ${w.trim()} `)) ?? null; };
  if (hit(NOT_A_VIEW)) return 'not a photograph of the view';
  if (f.where) {
    const nearest = Math.min(haversine(f.where, p.lonlat), ...(p.related ?? []).map((r) => haversine(f.where!, r.lonlat)));
    if (nearest > (how === 'p18' ? itemReachM(p.kind) : reachM(p.kind))) return 'taken somewhere else';
  }
  if (how === 'p18') return null;
  if (hit(OFF_SUBJECT)) return 'something else in the picture';
  if (KANGAROO.test(words(f.title)) && !/kangaroo/.test(own.replace(/kangaroo island/g, ''))) return 'a plant or animal';
  if (words(f.title).match(new RegExp(WILDLIFE.source, 'g'))?.some((w) => !own.includes(` ${w.trim()} `))) return 'a plant or animal';
  if (SPECIES.test(`${f.title} ${f.description}`) && !SPECIES.test([p.name, ...(p.aka ?? [])].join(' '))) return 'a plant or animal (a species name)';
  if (archival(f)) return 'an old archive picture';
  const names = namesToFind(p);
  if (how === 'nearby' && !f.where) return 'no location';
  if (how === 'search') {
    // found by name alone: the title must name it, and where it was taken must be close, or (no
    // position) the file must say which state it's in (there are Brighton Jetties in three states)
    const hit = mentions(f.title, names);
    if (!hit) return 'does not name the place';
    if (!(hit === normName(p.name) && hit.includes(' ')) && !SCENE.test(words(f.title))) return 'the title may be about something else';
    if (!f.where && !(p.area && words(`${f.description} ${f.categories}`).includes(` ${normName(p.area)} `))) return 'no position and no state';
    return null;
  }
  // the title names the place; or the title says it's a view ("Spring morning at the beach") and
  // the description (or, for a file taken right there, a category) names the place. A one-word
  // name, or the name without its kind ("Fur Seal" for Fur Seal Lookout), is often something else
  // (a town, an animal, a rock formation): then the title must also say it's a view.
  const inTitle = mentions(f.title, names);
  if (inTitle && (inTitle === normName(p.name) && inTitle.includes(' ') || SCENE.test(words(f.title)))) return null;
  if (inTitle) return 'the title may be about something else';
  if (!SCENE.test(words(f.title))) return 'the title is about something else';
  if (namesOther(f.title)) return 'the title names another place';
  if (mentions(f.description, names)) return null;
  // in the place's own Commons category, titled as a view of it ("Waterfall in winter", "View
  // from the summit") and taken right there (its position was checked above): the category is the
  // name. A file with no position needs the place named in its text.
  if (how === 'category' && f.where) return null;
  if (how === 'nearby' && mentions(f.categories, names)) return null;
  return 'does not name the place';
}

/**
 * Is a Wikidata item (its labels and other names, in any language) the place itself? Only by the
 * place's exact full name, of at least two words ("Ingalalla Falls", never "Ingalalla" or "Falls"),
 * and the caller checks the item stands within itemReachM of the place. A town or suburb that
 * shares a one-word name never qualifies.
 */
export function itemNamed(p: Pick<PhotoPlace, 'name' | 'aka'>, labels: string[]): boolean {
  const ours = new Set([p.name, ...(p.aka ?? [])].filter((n): n is string => !!n).map(normName).filter((n) => n.includes(' ') && n.length >= 6));
  return labels.some((l) => ours.has(normName(l)));
}

/**
 * The Commons category a place without a Wikidata item may have under its own name: only a name of
 * two words or more that ends in what the place is ("Ingalalla Falls", "Hindmarsh Valley Falls"),
 * so a town's or suburb's category is never taken for the place. Null when there's no such name.
 */
export function ownCategoryName(p: Pick<PhotoPlace, 'name'>): string | null {
  const n = (p.name ?? '').trim();
  if (!/\s/.test(n) || n.length < 8) return null;
  return /\b(falls|waterfall|cascades?|beach|jetty|pier|lookout|gorge|gardens?|conservation park|national park|recreation park|reserve|wetlands?|lagoon|lake|summit|cove|caves?|blowhole|bay|point|headland|island|dunes|creek|forest|trail)$/i.test(n) ? n : null;
}

/** When the picture is of a related point (the jetty on its beach), say which. */
export function photoOf(f: CommonsFile, p: PhotoPlace): string | undefined {
  const label = `${f.title} ${f.description} ${f.categories}`;
  const own = mentions(label, namesToFind({ ...p, related: [] }));
  for (const r of p.related ?? []) {
    const rn = normName(r.name);
    if (mentions(label, [rn]) && (!own || own.length < rn.length)) return r.name;
  }
  return undefined;
}

const MATCH_ORDER: Record<PhotoMatch, number> = { p18: 0, item: 1, category: 2, nearby: 3, search: 4 };

/**
 * Every file goes to one place only: its own Wikidata image first, then its category, then the
 * nearest place it names. Returns place id → files, best first, at most `max` each.
 */
export function assignFiles(found: { placeId: string; file: CommonsFile; how: PhotoMatch; d: number }[], max = 4): Map<string, { file: CommonsFile; how: PhotoMatch }[]> {
  const best = new Map<string, (typeof found)[number]>();
  for (const x of found) {
    const k = x.file.file.replace(/_/g, ' ');
    const b = best.get(k);
    if (!b || MATCH_ORDER[x.how] < MATCH_ORDER[b.how] || (MATCH_ORDER[x.how] === MATCH_ORDER[b.how] && x.d < b.d)) best.set(k, x);
  }
  const out = new Map<string, { file: CommonsFile; how: PhotoMatch; d: number }[]>();
  for (const x of best.values()) out.set(x.placeId, [...(out.get(x.placeId) ?? []), x]);
  const res = new Map<string, { file: CommonsFile; how: PhotoMatch }[]>();
  for (const [id, xs] of out) {
    // the item's own image leads; then larger, then nearer
    xs.sort((a, b) => MATCH_ORDER[a.how] - MATCH_ORDER[b.how] || Math.min(b.file.width, 2400) - Math.min(a.file.width, 2400) || a.d - b.d);
    res.set(id, xs.slice(0, max).map(({ file, how }) => ({ file, how })));
  }
  return res;
}
