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
import { mergeSamePlaces, idsOf } from '../../src/core/canonical';
import { LonLat, haversine } from '../../src/core/geo';
import { CommonsFile, PhotoMatch, PhotoPlace, assignFiles, itemReachM, photoOf, plain, reachM, rejectReason } from '../../src/core/photoMatch';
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
export function configure(o: { cache?: string; minutes?: number }) {
  if (o.cache) { cacheDir = o.cache; fs.mkdirSync(cacheDir, { recursive: true }); }
  if (o.minutes) deadline = Date.now() + o.minutes * 60_000;
}
export const outOfTime = () => Date.now() > deadline;

/** One API call: cached on disk, Retry-After honoured, a pause between calls. Null when it can't be had. */
async function api(base: string, params: Record<string, string>): Promise<any> {
  const q = new URLSearchParams({ format: 'json', formatversion: '2', maxlag: '5', ...params });
  const url = `${base}?${q}`;
  const file = cacheDir ? path.join(cacheDir, crypto.createHash('sha1').update(url).digest('hex') + '.json') : null;
  if (file && fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  for (let i = 0; i < 8 && !outOfTime(); i++) {
    try {
      calls++;
      const r = await fetch(url, { headers: { 'User-Agent': UA, 'Api-User-Agent': UA }, signal: AbortSignal.timeout(60_000) });
      if (r.status === 429 || r.status >= 500) {
        const wait = Math.min(120, Number(r.headers.get('retry-after')) || 20 * (i + 1));
        await sleep(wait * 1000 + 500);
        continue;
      }
      if (!r.ok) return null;
      const j = await r.json();
      if (j?.error?.code === 'maxlag') { await sleep(6000); continue; }
      if (file && !j?.error) fs.writeFileSync(file, JSON.stringify(j));
      await sleep(1200);
      return j;
    } catch {
      await sleep(5000 * (i + 1));
    }
  }
  return null;
}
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
    author: plain(v('Artist')).replace(/^User:/i, '').slice(0, 80), restrictions: plain(v('Restrictions')),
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
export const searchFiles = (name: string) =>
  generated({ generator: 'search', gsrsearch: `"${name.replace(/"/g, '')}" filetype:bitmap`, gsrnamespace: '6', gsrlimit: '20' });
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

const asPhoto = (f: CommonsFile, how: PhotoMatch, reviewed: boolean, of?: string): Photo => ({
  file: f.file, licence: f.licence, author: f.author || 'Unknown author', thumb: f.thumb, page: f.page, reviewed,
  ...(f.licenceUrl ? { licenceUrl: f.licenceUrl } : {}), match: how, ...(of ? { of } : {}),
});

/**
 * Photos for every entry, in the order given (put the most important places first: with a time
 * budget, the rest keep the photos they had). Mutates and returns the entries.
 */
export async function enrichPhotos(entries: Entry[], reviews: Record<string, Review>, log = console.log, areas: Record<string, string> = {}): Promise<Entry[]> {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const qids = [...new Set(entries.map((e) => e.wikidata).filter(Boolean) as string[])];
  const wd = await items(qids);
  log(`photos: ${wd.size} of ${qids.length} Wikidata items read`);
  const found: { placeId: string; file: CommonsFile; how: PhotoMatch; d: number }[] = [];
  const done = new Set<string>();
  // the items' own images, all at once
  const p18 = new Map<string, string[]>();
  for (const e of entries) {
    const it = e.wikidata ? wd.get(e.wikidata) : undefined;
    if (it && !it.person && (!it.coord || haversine(it.coord, e.lonlat) < itemReachM(e.kind))) p18.set(e.id, it.p18);
  }
  const p18Info = await fileInfo([...p18.values()].flat());
  const place = (e: Entry): PhotoPlace => ({ id: e.id, name: e.name, kind: e.kind, lonlat: e.lonlat, aka: e.aka, related: (e.related ?? []).map((r) => ({ name: r.name, lonlat: r.lonlat })), area: areas[e.region] });
  const consider = (e: Entry, f: CommonsFile, how: PhotoMatch) => {
    if (rejectReason(f, place(e), how)) return;
    found.push({ placeId: e.id, file: f, how, d: f.where ? haversine(f.where, e.lonlat) : 0 });
  };
  for (const e of entries) for (const t of p18.get(e.id) ?? []) { const f = p18Info.get(t.replace(/_/g, ' ')); if (f) consider(e, f, 'p18'); }

  let n = 0;
  for (const e of entries) {
    if (outOfTime()) break;
    if (!e.name) continue;
    const it = e.wikidata ? wd.get(e.wikidata) : undefined;
    if (it?.category && !it.person) for (const f of await categoryFiles(it.category)) consider(e, f, 'category');
    if (!THEMED_KINDS.includes(e.kind)) {
      for (const f of await nearbyFiles(e.lonlat, Math.min(1500, reachM(e.kind)))) consider(e, f, 'nearby');
      for (const r of e.related ?? []) for (const f of await nearbyFiles(r.lonlat, 500)) consider(e, f, 'nearby');
      // nothing tagged close by: look the name up (strict: the title names it, and it's there)
      if (!found.some((x) => x.placeId === e.id) && e.name && e.name.length >= 8) for (const f of await searchFiles(e.name)) consider(e, f, 'search');
    }
    done.add(e.id);
    if (++n % 25 === 0) log(`photos: ${n} places searched, ${apiCalls()} requests`);
  }

  const chosen = assignFiles(found, 4);
  for (const e of entries) {
    const rv = reviews[e.id] ?? (e.aliases ?? []).map((a) => reviews[a]).find(Boolean);
    const decided = rv?.photos ?? {};
    const norm = (f: string) => f.replace(/_/g, ' ');
    const verdict = (f: string) => Object.entries(decided).find(([k]) => norm(k) === norm(f))?.[1];
    // places not searched this time (time budget) keep what they had
    const fresh = done.has(e.id) || p18.has(e.id) ? (chosen.get(e.id) ?? []).map(({ file, how }) => asPhoto(file, how, verdict(file.file) === 'ok', photoOf(file, place(e)))) : null;
    const had = allPhotos(e);
    let list = fresh ?? had;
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
    sa: entries.filter((e) => !/^(vic-|bali)/.test(e.region)).length, saWithPhoto: entries.filter((e) => !/^(vic-|bali)/.test(e.region) && has(e)).length,
    nature: entries.filter((e) => !THEMED_KINDS.includes(e.kind)).length, natureWithPhoto: entries.filter((e) => !THEMED_KINDS.includes(e.kind) && has(e)).length,
  };
}
