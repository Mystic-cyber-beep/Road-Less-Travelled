/**
 * Real, openly licensed photos for catalogue places, from Wikimedia Commons and Wikidata, with the
 * identity rules in src/core/photoMatch.ts. Used by ingest.ts (CI) and by photos-run.ts (to refresh
 * photos and re-apply the merge rules on the committed catalogue without a map download).
 *
 * Sources, per place, most certain first:
 *   1. its Wikidata item's own images (P18);
 *   2. files in its Wikidata item's Commons category (P373) whose own title/description names it;
 *   3. files taken close by (Commons geosearch, by the file's own coordinates) whose title,
 *      description or categories name it. Not for businesses (shopfronts, brands, people).
 * Licence, author and links come from Commons' own record of each file, never typed by hand.
 * Every photo starts unreviewed; tools/catalogue/reviews.json records a person's decisions
 * ("photos": { "File:…": "ok" | "reject" }) and is applied on every run.
 *
 * Polite to Wikimedia: one request at a time with a pause, batches of 50, Retry-After honoured,
 * a descriptive User-Agent, and answers cached on disk (build/photo-cache) so a re-run asks again
 * only for what it doesn't have.
 */
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { byline } from '../../src/core/photoLicence';
import { mergeSamePlaces, idsOf } from '../../src/core/canonical';
import { LonLat, haversine } from '../../src/core/geo';
import { CommonsFile, PhotoMatch, PhotoPlace, assignFiles, itemNamed, ownCategoryName, itemReachM, photoOf, plain, reachM, rejectReason } from '../../src/core/photoMatch';
import { Place, PlaceKind, THEMED_KINDS } from '../../src/core/places';

export const UA = 'RoadLessTravelledCatalogue/1.0 (open-data catalogue build)';
const COMMONS = 'https://commons.wikimedia.org/w/api.php';
const WIKIDATA = 'https://www.wikidata.org/w/api.php';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface Photo { file: string; licence: string; author: string; thumb: string; page: string; reviewed: boolean; licenceUrl?: string; match?: PhotoMatch | 'curated'; of?: string }
export interface Entry {
  id: string; kind: PlaceKind; name: string | null; lonlat: LonLat; region: string; tier: string; info: any; evidence: any;
  wikidata?: string; wikipedia?: string; also?: PlaceKind[]; aliases?: string[]; aka?: string[]; related?: Place['related']; feature?: Place['feature'];
  /** the lead photo, and any more of the same place (kept apart so the lead isn't stored twice) */
  photo?: Photo; more?: Photo[];
}
/** Every photo of an entry, the lead first. */
export const allPhotos = (e: Pick<Entry, 'photo' | 'more'> & { photos?: Photo[] }): Photo[] => [...(e.photo ? [e.photo] : []), ...(e.more ?? []), ...(e.photos ?? [])]
  .filter((p, i, all) => all.findIndex((q) => q.file === p.file) === i);
export function setPhotos(e: Entry & { photos?: Photo[] }, list: Photo[]) {
  delete e.photo; delete e.more; delete e.photos;
  if (list.length) e.photo = list[0];
  if (list.length > 1) e.more = list.slice(1);
}
export type Review = { place?: 'ok' | 'reject'; photo?: 'ok' | 'reject'; photos?: Record<string, 'ok' | 'reject'>; note?: string; by: string; at: string; independent?: { source: string; at: string } };

let cacheDir: string | null = null;
let deadline = Infinity;
let calls = 0;
let offline = false;
export function configure(o: { cache?: string; minutes?: number; offline?: boolean }) {
  if (o.cache) { cacheDir = o.cache; fs.mkdirSync(cacheDir, { recursive: true }); }
  if (o.minutes) deadline = Date.now() + o.minutes * 60_000;
  if (o.offline) offline = true;
}
export const outOfTime = () => Date.now() > deadline;

/**
 * One API call: cached on disk, Retry-After honoured, a pause between calls. Null when it can't be
 * had (and then counted, so a place whose search was cut short keeps the photos it had).
 * Being told to slow down (429) also slows every later call (the pause grows, then eases back).
 */
let pace = 1200;
let failures = 0;
async function api(base: string, params: Record<string, string>): Promise<any> {
  const q = new URLSearchParams({ format: 'json', formatversion: '2', maxlag: '5', ...params });
  const url = `${base}?${q}`;
  const file = cacheDir ? path.join(cacheDir, crypto.createHash('sha1').update(url).digest('hex') + '.json') : null;
  if (file && fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  // cache only (PHOTO_OFFLINE=1): re-apply the rules to answers already had, ask Wikimedia nothing
  if (offline) { failures++; return null; }
  for (let i = 0; i < 10 && !outOfTime(); i++) {
    try {
      calls++;
      const r = await fetch(url, { headers: { 'User-Agent': UA, 'Api-User-Agent': UA }, signal: AbortSignal.timeout(60_000) });
      if (r.status === 429 || r.status >= 500) {
        pace = Math.min(15_000, pace * 2);
        const wait = Math.min(300, Math.max(Number(r.headers.get('retry-after')) || 0, 15 * 2 ** i));
        await sleep(wait * 1000 + 500);
        continue;
      }
      if (!r.ok) { failures++; return null; }
      const j = await r.json();
      if (j?.error?.code === 'maxlag') { await sleep(6000); continue; }
      if (file && !j?.error) fs.writeFileSync(file, JSON.stringify(j));
      await sleep(pace);
      pace = Math.max(1200, pace * 0.9);
      return j;
    } catch {
      await sleep(5000 * (i + 1));
    }
  }
  failures++;
  return null;
}
export const apiFailures = () => failures;
export const apiCalls = () => calls;

const IIPROPS = { iiprop: 'url|mime|size|extmetadata', iiurlwidth: '960', iiextmetadatafilter: 'LicenseShortName|LicenseUrl|Artist|Restrictions|ImageDescription|Categories|GPSLatitude|GPSLongitude|ObjectName' };

function toFile(pg: any): CommonsFile | null {
  const ii = pg?.imageinfo?.[0];
  if (!ii) return null;
  const m = ii.extmetadata ?? {};
  const v = (k: string) => String(m[k]?.value ?? '');
  const lat = Number(v('GPSLatitude')), lon = Number(v('GPSLongitude'));
  const c = pg.coordinates?.[0];
  const where: LonLat | undefined = Number.isFinite(lat) && Number.isFinite(lon) && (lat || lon) ? [lon, lat] : c ? [c.lon, c.lat] : undefined;
  const title = String(pg.title ?? '').replace(/^File:/, '').replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ');
  return {
    file: String(pg.title), mime: ii.mime ?? '', width: ii.width ?? 0, height: ii.height ?? 0,
    thumb: ii.thumburl ?? ii.url ?? '', page: ii.descriptionurl ?? `https://commons.wikimedia.org/wiki/${encodeURIComponent(pg.title)}`,
    licence: plain(v('LicenseShortName')), licenceUrl: /^https?:\/\//.test(v('LicenseUrl')) ? v('LicenseUrl').replace(/^http:/, 'https:') : undefined,
    author: byline(plain(v('Artist'))).slice(0, 80), restrictions: plain(v('Restrictions')),
    title, description: plain(v('ImageDescription') || v('ObjectName')).slice(0, 600), categories: plain(v('Categories')).replace(/\|/g, ' | '), where,
  };
}

/** Commons' record of some files (licence, author, size, where taken). */
export async function fileInfo(titles: string[]): Promise<Map<string, CommonsFile>> {
  const out = new Map<string, CommonsFile>();
  const uniq = [...new Set(titles.map((t) => t.replace(/_/g, ' ')))];
  for (let i = 0; i < uniq.length && !outOfTime(); i += 50) {
    const j = await api(COMMONS, { action: 'query', titles: uniq.slice(i, i + 50).join('|'), prop: 'imageinfo|coordinates', ...IIPROPS });
    for (const pg of j?.query?.pages ?? []) { const f = toFile(pg); if (f) out.set(f.file, f); }
  }
  return out;
}

/** Files from a generator (geosearch, a category), with their records, in one or two calls. */
async function generated(params: Record<string, string>): Promise<CommonsFile[]> {
  const out: CommonsFile[] = [];
  let cont: Record<string, string> = {};
  for (let k = 0; k < 3; k++) {
    const j = await api(COMMONS, { action: 'query', prop: 'imageinfo|coordinates', ...IIPROPS, ...params, ...cont });
    for (const pg of j?.query?.pages ?? []) { const f = toFile(pg); if (f && !out.some((o) => o.file === f.file)) out.push(f); }
    if (!j?.continue?.iicontinue) break;
    cont = { iicontinue: j.continue.iicontinue, continue: j.continue.continue };
  }
  // pages the answer cut short (big metadata) get their own call
  return out;
}

export const nearbyFiles = (at: LonLat, radiusM: number) =>
  generated({ generator: 'geosearch', ggscoord: `${at[1]}|${at[0]}`, ggsradius: String(Math.min(10000, Math.round(radiusM))), ggsnamespace: '6', ggslimit: '50' });
/** Files whose text matches the name (Commons search), for places with nothing tagged nearby. */
export const searchFiles = (name: string, area?: string) =>
  generated({ generator: 'search', gsrsearch: `"${name.replace(/"/g, '')}"${area ? ` "${area.replace(/"/g, '')}"` : ''} filetype:bitmap`, gsrnamespace: '6', gsrlimit: '20' });
export const categoryFiles = (category: string) =>
  generated({ generator: 'categorymembers', gcmtitle: `Category:${category.replace(/^Category:/, '')}`, gcmtype: 'file', gcmlimit: '50' });

/** The Wikidata facts photos need: own images, Commons category, position. */
export async function items(qids: string[]): Promise<Map<string, { p18: string[]; category?: string; coord?: LonLat; person: boolean }>> {
  const out = new Map();
  for (let i = 0; i < qids.length && !outOfTime(); i += 50) {
    const j = await api(WIKIDATA, { action: 'wbgetentities', ids: qids.slice(i, i + 50).join('|'), props: 'claims', formatversion: '1' });
    for (const [id, e] of Object.entries<any>(j?.entities ?? {})) {
      const c = e.claims ?? {};
      const vals = (p: string) => (c[p] ?? []).filter((x: any) => x?.rank !== 'deprecated').sort((a: any, b: any) => (a.rank === 'preferred' ? -1 : 0) - (b.rank === 'preferred' ? -1 : 0)).map((x: any) => x?.mainsnak?.datavalue?.value).filter(Boolean);
      const co = vals('P625')[0];
      out.set(id, {
        p18: vals('P18').filter((f: any) => typeof f === 'string').map((f: string) => `File:${f}`).slice(0, 4),
        category: typeof vals('P373')[0] === 'string' ? vals('P373')[0] : undefined,
        coord: co && typeof co.latitude === 'number' ? [co.longitude, co.latitude] : undefined,
        person: vals('P31').some((v: any) => v?.id === 'Q5'),
      });
    }
  }
  return out;
}

type Item = { p18: string[]; category?: string; coord?: LonLat; person: boolean; labels?: string[] };
const claimsOf = (e: any) => {
  const c = e.claims ?? {};
  const vals = (p: string) => (c[p] ?? []).filter((x: any) => x?.rank !== 'deprecated').sort((a: any, b: any) => (a.rank === 'preferred' ? -1 : 0) - (b.rank === 'preferred' ? -1 : 0)).map((x: any) => x?.mainsnak?.datavalue?.value).filter(Boolean);
  const co = vals('P625')[0];
  return {
    p18: vals('P18').filter((f: any) => typeof f === 'string').map((f: string) => `File:${f}`).slice(0, 4),
    category: typeof vals('P373')[0] === 'string' ? vals('P373')[0] : undefined,
    coord: co && typeof co.latitude === 'number' ? [co.longitude, co.latitude] as LonLat : undefined,
    person: vals('P31').some((v: any) => v?.id === 'Q5'),
  };
};

/** Wikidata items standing near a point (Wikidata's own geosearch): their ids. */
export async function itemsNear(at: LonLat, radiusM: number): Promise<string[] | null> {
  const j = await api(WIKIDATA, { action: 'query', list: 'geosearch', gscoord: `${at[1]}|${at[0]}`, gsradius: String(Math.max(10, Math.min(10000, Math.round(radiusM)))), gslimit: '50' });
  if (!j) return null;
  return (j?.query?.geosearch ?? []).map((g: any) => String(g.title)).filter((t: string) => /^Q\d+$/.test(t));
}

/** Items with their names (English and Indonesian labels and other names) as well as the photo facts. */
export async function namedItems(qids: string[]): Promise<Map<string, Item>> {
  const out = new Map<string, Item>();
  for (let i = 0; i < qids.length && !outOfTime(); i += 50) {
    const j = await api(WIKIDATA, { action: 'wbgetentities', ids: qids.slice(i, i + 50).join('|'), props: 'claims|labels|aliases', languages: 'en|id', formatversion: '1' });
    for (const [id, e] of Object.entries<any>(j?.entities ?? {})) {
      const labels = [...Object.values<any>(e.labels ?? {}).map((l) => l?.value), ...Object.values<any>(e.aliases ?? {}).flat().map((l: any) => l?.value)].filter((x): x is string => typeof x === 'string');
      out.set(id, { ...claimsOf(e), labels });
    }
  }
  return out;
}

/**
 * Places the map doesn't link to Wikidata, linked here when an item with the place's exact full
 * name stands within reach (photoMatch.itemNamed): place id → item id. Cafés and op shops are
 * left out (a business's identity needs a person's review). Places whose lookup failed are left
 * out too, so a later run tries again.
 */
export async function linkItems(entries: Entry[], log = console.log): Promise<Map<string, string>> {
  const near = new Map<string, string[]>();
  let n = 0;
  for (const e of entries) {
    if (outOfTime()) break;
    if (e.wikidata || !e.name || e.kind === 'cafe' || e.kind === 'thrift') continue;
    const ids = await itemsNear(e.lonlat, Math.min(10_000, itemReachM(e.kind)));
    if (ids) near.set(e.id, ids);
    if (++n % 50 === 0) log(`items: ${n} places looked up, ${apiCalls()} requests`);
  }
  const info = await namedItems([...new Set([...near.values()].flat())]);
  const out = new Map<string, string>();
  for (const e of entries) {
    const best = (near.get(e.id) ?? []).map((q) => ({ q, it: info.get(q) }))
      .filter(({ it }) => it && !it.person && it.coord && haversine(it.coord, e.lonlat) < itemReachM(e.kind) && itemNamed(e, it.labels ?? []))
      .sort((a, b) => haversine(a.it!.coord!, e.lonlat) - haversine(b.it!.coord!, e.lonlat))[0];
    if (best) out.set(e.id, best.q);
  }
  return out;
}

const asPhoto = (f: CommonsFile, how: PhotoMatch, reviewed: boolean, of?: string): Photo => ({
  file: f.file, licence: f.licence, author: f.author || 'Unknown author', thumb: f.thumb, page: f.page, reviewed,
  ...(f.licenceUrl ? { licenceUrl: f.licenceUrl } : {}), match: how, ...(of ? { of } : {}),
});

/**
 * Photos for every entry, in the order given (put the most important places first: with a time
 * budget, the rest keep the photos they had). Mutates and returns the entries.
 */
export async function enrichPhotos(entries: Entry[], reviews: Record<string, Review>, log = console.log, areas: Record<string, string> = {}, reviewedNames: Record<string, string[]> = {}): Promise<Entry[]> {
  const byId = new Map(entries.map((e) => [e.id, e]));
  // places the map doesn't link to Wikidata: an item with their exact name, standing there
  // (remembered in evidence.item, so a later run needn't look again)
  const linked = await linkItems(entries.filter((e) => !e.wikidata && !e.evidence?.item), log);
  for (const [id, q] of linked) { const e = byId.get(id)!; e.evidence = { ...(e.evidence ?? {}), item: { id: q, how: 'exact name, within reach' } }; }
  const itemOf = (e: Entry): { q: string; how: PhotoMatch } | null => e.wikidata ? { q: e.wikidata, how: 'p18' } : e.evidence?.item?.id ? { q: e.evidence.item.id, how: 'item' } : null;
  log(`items: ${linked.size} more places linked to Wikidata by exact name and position`);
  const startFailures = apiFailures();
  const qids = [...new Set(entries.map((e) => itemOf(e)?.q).filter(Boolean) as string[])];
  const wd = await items(qids);
  log(`photos: ${wd.size} of ${qids.length} Wikidata items read`);
  const found: { placeId: string; file: CommonsFile; how: PhotoMatch; d: number }[] = [];
  const done = new Set<string>();
  const partial = new Set<string>();
  // the items' own images, all at once
  const p18 = new Map<string, string[]>();
  for (const e of entries) {
    const ref = itemOf(e);
    const it = ref ? wd.get(ref.q) : undefined;
    if (it && !it.person && (!it.coord || haversine(it.coord, e.lonlat) < itemReachM(e.kind))) p18.set(e.id, it.p18);
  }
  const p18Info = await fileInfo([...p18.values()].flat());
  log(`photos: ${[...p18.values()].flat().length} item images, ${p18Info.size} read from Commons`);
  // a lookup that failed (rate limits, time): every place keeps what it had as well
  const wholeRunPartial = apiFailures() > startFailures;
  // other names a reviewer gave the place (a curated destination's title: "Ochre Point" for Moana
  // Sands Conservation Park), so files named that way are found too; only for matching
  const place = (e: Entry): PhotoPlace => ({ id: e.id, name: e.name, kind: e.kind, lonlat: e.lonlat, aka: [...(e.aka ?? []), ...(reviewedNames[e.id] ?? [])], related: (e.related ?? []).map((r) => ({ name: r.name, lonlat: r.lonlat })), area: areas[e.region] });
  const consider = (e: Entry, f: CommonsFile, how: PhotoMatch) => {
    if (rejectReason(f, place(e), how)) return;
    found.push({ placeId: e.id, file: f, how, d: f.where ? haversine(f.where, e.lonlat) : 0 });
  };
  for (const e of entries) for (const t of p18.get(e.id) ?? []) { const f = p18Info.get(t.replace(/_/g, ' ')); if (f) consider(e, f, itemOf(e)!.how); }

  let n = 0;
  for (const e of entries) {
    if (outOfTime()) break;
    if (!e.name) continue;
    const before = apiFailures();
    const ref = itemOf(e);
    const it = ref ? wd.get(ref.q) : undefined;
    if (it?.category && !it.person) for (const f of await categoryFiles(it.category)) consider(e, f, 'category');
    // no item: a Commons category under the place's own full name, if there is one; its files must
    // also say where they were taken, and that must be at the place (as well as naming it)
    const own = !ref && !THEMED_KINDS.includes(e.kind) && process.env.PHOTO_OWN_CATEGORY !== '0' ? ownCategoryName(e) : null;
    if (own) for (const f of await categoryFiles(own)) if (f.where) consider(e, f, 'category');
    if (!THEMED_KINDS.includes(e.kind)) {
      for (const f of await nearbyFiles(e.lonlat, Math.min(1500, reachM(e.kind)))) consider(e, f, 'nearby');
      for (const r of e.related ?? []) for (const f of await nearbyFiles(r.lonlat, 500)) consider(e, f, 'nearby');
      // nothing tagged close by: look the name up (strict: the title names it, and it's there)
      if (!found.some((x) => x.placeId === e.id) && e.name && e.name.length >= 8) for (const f of await searchFiles(e.name)) consider(e, f, 'search');
      // a common name ("Shell Beach") finds other states' files first: ask again with the state or island
      if (!found.some((x) => x.placeId === e.id) && e.name && e.name.length >= 8 && areas[e.region] && process.env.PHOTO_AREA_SEARCH !== '0') for (const f of await searchFiles(e.name, areas[e.region])) if (f.where) consider(e, f, 'search'); // and it must have been taken there: "Victoria" is in many a file about elsewhere
    }
    // a featured place with fewer than two views: look up the names a reviewer gave it as well
    if (found.filter((x) => x.placeId === e.id).length < 2) for (const n of reviewedNames[e.id] ?? []) if (n.length >= 8) for (const f of await searchFiles(n)) consider(e, f, 'search');
    done.add(e.id);
    if (wholeRunPartial || apiFailures() > before) partial.add(e.id);
    if (++n % 25 === 0) log(`photos: ${n} places searched, ${apiCalls()} requests`);
  }

  const chosen = assignFiles(found, 4);
  log(`photos: ${found.length} files matched, for ${new Set(found.map((x) => x.placeId)).size} places; ${partial.size} places' lookups were cut short (${apiFailures()} failed requests)`);
  for (const e of entries) {
    const rv = reviews[e.id] ?? (e.aliases ?? []).map((a) => reviews[a]).find(Boolean);
    const decided = rv?.photos ?? {};
    const norm = (f: string) => f.replace(/_/g, ' ');
    const verdict = (f: string) => Object.entries(decided).find(([k]) => norm(k) === norm(f))?.[1];
    // places not searched this time (time budget) keep what they had
    const fresh = done.has(e.id) || p18.has(e.id) ? (chosen.get(e.id) ?? []).map(({ file, how }) => asPhoto(file, how, verdict(file.file) === 'ok', photoOf(file, place(e)))) : null;
    const had = allPhotos(e);
    // a search cut short adds what it found to what the place had, never takes any away
    // (a place whose own item was read but the time ran out before its search counts as cut short)
    const cut = partial.has(e.id) || (fresh !== null && !done.has(e.id));
    let list = fresh && cut ? [...fresh, ...had].filter((x, i, all) => all.findIndex((y) => norm(y.file) === norm(x.file)) === i).slice(0, Math.max(4, had.length)) : fresh ?? had;
    // a photo a reviewer approved stays even if a later search doesn't return it
    for (const h of had) if (verdict(h.file) === 'ok' && !list.some((x) => norm(x.file) === norm(h.file))) list.push({ ...h, reviewed: true });
    list = list.filter((x, i) => verdict(x.file) !== 'reject' && rv?.photo !== 'reject' && list.findIndex((y) => norm(y.file) === norm(x.file)) === i);
    list.sort((a, b) => Number(b.reviewed) - Number(a.reviewed));
    setPhotos(e, list);
  }
  // a file found for two places stays with one (assignFiles); a kept older photo might repeat
  const owner = new Map<string, string>();
  for (const e of entries) for (const p of allPhotos(e)) {
    const k = p.file.replace(/_/g, ' ');
    if (owner.has(k) && owner.get(k) !== e.id) setPhotos(e, allPhotos(e).filter((x) => x.file.replace(/_/g, ' ') !== k));
    else owner.set(k, e.id);
  }
  void byId;
  return entries;
}

const TIER_RANK: Record<string, number> = { reviewed: 0, corroborated: 1, candidate: 2 };

/**
 * The catalogue's entries through the same merge as the app (src/core/canonical.ts): one entry per
 * destination, the best tier and evidence of its records, their photos, aliases and related points.
 */
export function canonicaliseEntries(entries: Entry[]): Entry[] {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const merged = mergeSamePlaces(entries.map((e) => ({ ...e, source: 'osm' as const })), haversine) as unknown as (Entry & { source?: string })[];
  return merged.map((m) => {
    const members = idsOf(m).map((id) => byId.get(id)).filter(Boolean) as Entry[];
    const best = [...members].sort((a, b) => (TIER_RANK[a.tier] ?? 3) - (TIER_RANK[b.tier] ?? 3))[0];
    const photos = members.flatMap((x) => allPhotos(x)).filter((p, i, all) => all.findIndex((q) => q.file === p.file) === i);
    const { source: _s, ...rest } = m;
    const out: Entry = { ...rest, tier: best?.tier ?? m.tier, evidence: Object.assign({}, ...members.map((x) => x.evidence).reverse(), m.evidence) };
    setPhotos(out, photos);
    return out;
  });
}

/** Place-correct photos, before and after, for COVERAGE.md. */
export function photoCounts(entries: Entry[]) {
  const has = (e: Entry) => allPhotos(e).length > 0;
  const n = (e: Entry) => allPhotos(e).length;
  const promoted = entries.filter((e) => e.tier === 'reviewed' || e.tier === 'corroborated');
  return {
    places: entries.length, withPhoto: entries.filter(has).length, photos: entries.reduce((s, e) => s + n(e), 0),
    reviewedPhotos: entries.reduce((s, e) => s + allPhotos(e).filter((p) => p.reviewed).length, 0),
    multi: entries.filter((e) => n(e) > 1).length,
    promoted: promoted.length, promotedWithPhoto: promoted.filter(has).length,
    sa: entries.filter((e) => isSouthAustralia(e.region)).length, saWithPhoto: entries.filter((e) => isSouthAustralia(e.region) && has(e)).length,
    nature: entries.filter((e) => !THEMED_KINDS.includes(e.kind)).length, natureWithPhoto: entries.filter((e) => !THEMED_KINDS.includes(e.kind) && has(e)).length,
  };
}

/** South Australian regions are the ones regions.json doesn't mark as a pilot (every pilot is elsewhere). */
const PILOTS = new Set<string>(((): string[] => { try { const r = require('./regions.json'); return (r.regions ?? r).filter((x: { pilot?: boolean }) => x.pilot).map((x: { id: string }) => x.id); } catch { return []; } })());
export const isSouthAustralia = (region: string) => !PILOTS.has(region) && !/^(vic|nsw|tas|qld|wa|nz|it|hr|no)-|^bali$/.test(region);

/**
 * A rebuild must never lose a photo (the photo step is time-limited and Commons can refuse
 * requests): every photo of the previous build comes back to the same destination (by id or
 * alias), after the new build's own, never twice, and never one a person turned down.
 * The same rule as tools/catalogue/keep-photos.mjs, which applies it to a downloaded build.
 */
export function keepPhotos(before: Entry[], after: Entry[], reviews: Record<string, Review>): { places: number; photos: number } {
  const ids = (e: Entry) => [e.id, ...((e as { aliases?: string[] }).aliases ?? [])];
  const norm = (f: string) => f.replace(/_/g, ' ').toLowerCase();
  const old = new Map<string, Entry>();
  for (const e of before) if (allPhotos(e).length) for (const id of ids(e)) if (!old.has(id)) old.set(id, e);
  const rejected = (e: Entry, file: string) => ids(e).some((id) => {
    const r = reviews[id];
    return !!r && (r.photo === 'reject' || r.place === 'reject' || Object.entries(r.photos ?? {}).some(([f, v]) => v === 'reject' && norm(f) === norm(file)));
  });
  let places = 0, photos = 0;
  for (const e of after) {
    const was = ids(e).map((id) => old.get(id)).find(Boolean);
    if (!was) continue;
    const now = allPhotos(e);
    const seen = new Set(now.map((p) => p.file));
    const add = allPhotos(was).filter((p) => !seen.has(p.file) && !rejected(e, p.file));
    if (!add.length) continue;
    const list = [...now, ...add];
    e.photo = list[0];
    if (list.length > 1) e.more = list.slice(1); else delete e.more;
    places++; photos += add.length;
  }
  onePlacePerFile(after, before);
  return { places, photos };
}

/**
 * A photo file belongs to one destination. When a rebuild lists it on two (a jetty's photo
 * found again as a "nearby" photo of the bay), it stays where the previous build had it,
 * otherwise where the new build matched it best (its own item before a nearby find).
 */
export function onePlacePerFile(after: Entry[], before: Entry[] = []): number {
  const norm = (f: string) => f.replace(/_/g, ' ').toLowerCase();
  const owner = new Map<string, string>();
  for (const e of before) for (const p of allPhotos(e)) if (!owner.has(norm(p.file))) owner.set(norm(p.file), e.id);
  const holders = new Map<string, Entry[]>();
  for (const e of after) for (const p of allPhotos(e)) holders.set(norm(p.file), [...(holders.get(norm(p.file)) ?? []), e]);
  const rank = (e: Entry, f: string) => {
    const i = allPhotos(e).findIndex((p) => norm(p.file) === f);
    const p = allPhotos(e)[i] as Photo & { match?: string };
    return (p.match === 'item' ? 0 : 2) + (i === 0 ? 0 : 1);
  };
  let dropped = 0;
  for (const [f, hs] of holders) {
    const uniq = [...new Set(hs)];
    if (uniq.length < 2) continue;
    const prev = owner.get(f);
    const keep = uniq.find((e) => e.id === prev || ((e as { aliases?: string[] }).aliases ?? []).includes(prev ?? '')) ?? [...uniq].sort((a, b) => rank(a, f) - rank(b, f))[0];
    for (const e of uniq) {
      if (e === keep) continue;
      const list = allPhotos(e).filter((p) => norm(p.file) !== f);
      delete e.photo; delete e.more;
      if (list[0]) e.photo = list[0];
      if (list.length > 1) e.more = list.slice(1);
      dropped++;
    }
  }
  return dropped;
}
