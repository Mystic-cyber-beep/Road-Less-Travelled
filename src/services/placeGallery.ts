import { useEffect, useState } from 'react';
import { heroIndex, creditLine } from '../core/photoLicence';
import { Place } from '../core/places';
import { CuratedPlace, curatedEntryFor } from '../core/curated';
import { useApp } from '../state/store';
import { idsOf } from '../core/canonical';
import { approvedFor } from './contributions';
import { CataloguePhoto, catalogueSameAs, cataloguePhotos, commonsPage, isLead, onlyHeldPhotos, photoLook, photoTaste } from './catalogue';
import { placePhotos } from './placePhotos';

/** One picture of a place, from Wikimedia Commons (verified, licensed) or a person's approved contribution. */
export interface GalleryPhoto {
  key: string;
  uri: string;
  credit: string; // shown on the photo
  short: string; // for small photos
  link?: string; // the photo's own page (Commons)
  caption?: string;
  first?: boolean; // chosen to lead every day, not in turn
  unseen?: boolean; // nobody has looked at it for number plates and faces: it leads only when nothing else can
  contributionId?: string; // community photos can be reported
  ratio?: number; // width over height, when known before it loads
  asset?: number; // a reviewed photo bundled with the app (shown even offline, first time)
}

/**
 * The reviewed real photo for this exact place, if there is one: bundled with the app (CI), or
 * else Commons' own thumbnail of the same reviewed file (curated destinations carry its record).
 */
export function curatedPhoto(p: Place): GalleryPhoto | null {
  const { CURATED_ASSETS } = require('../data/curatedAssets.generated') as typeof import('../data/curatedAssets.generated');
  const list = require('../data/curatedPlaces.json').places as CuratedPlace[];
  const e = curatedEntryFor(p, list.filter((x) => x.reviewed && x.file && (CURATED_ASSETS[x.id] || x.photo) && photoLook(CURATED_ASSETS[x.id]?.file ?? x.file) !== 'held'));
  if (!e) return null;
  const a = CURATED_ASSETS[e.id];
  const m = a ? { author: a.author, licence: a.licence, page: a.page, licenceUrl: a.licenceUrl } : { author: e.photo!.author, licence: e.photo!.licence, page: e.photo!.page, licenceUrl: e.photo!.licenceUrl ?? null };
  const size = a ?? e.photo!;
  return {
    ...(size.width && size.height ? { ratio: size.width / size.height } : {}),
    key: `curated:${(a?.file ?? e.file)!}`, uri: a ? '' : e.photo!.thumb, ...(a ? { asset: a.image } : {}), link: m.page,
    credit: creditLine({ author: m.author, licence: m.licence, file: a?.file ?? e.file, page: m.page, licenceUrl: m.licenceUrl } as any),
    short: `© ${m.author} · ${m.licence}`,
    ...(e.note && /\b(autumn|winter|spring|summer)\b/i.test(e.note) ? { caption: `Photographed in ${e.note.match(/\b(autumn|winter|spring|summer)\b/i)![1].toLowerCase()}` } : {}),
  };
}

/** A Commons file name compared the same way everywhere ("File:A_b.jpg" and "File:A b.jpg" are one). */
export const fileKey = (k: string) => k.replace(/^curated:/, '').replace(/_/g, ' ');

/**
 * The bundled catalogue's licensed photos of this place (they work offline once the thumbnail is
 * cached): the canonical entry's whole gallery, wherever the place came from (catalogueSameAs).
 */
export function catalogueGallery(p: Place): GalleryPhoto[] {
  const e = catalogueSameAs(p);
  return cataloguePhotos(e).map((c: CataloguePhoto) => ({
    key: c.file, uri: c.thumb, link: c.page ?? commonsPage(c.file),
    credit: creditLine({ author: c.author, licence: c.licence, file: c.file } as any),
    short: `© ${c.author} · ${c.licence}`,
    ...(c.of ? { caption: c.of } : {}), ...(photoLook(c.file) === 'fine' ? {} : { unseen: true }), ...(isLead(e, c.file) ? { first: true } : {}),
  }));
}

/** The picture a card would lead with, known without the network (for keeping lists free of repeats). */
export function leadPhotoKey(p: Place): string | null {
  const c = curatedPhoto(p);
  if (c) return fileKey(c.key);
  const cat = catalogueGallery(p)[0];
  return cat ? fileKey(cat.key) : null;
}

/** Has a real licensed photo we know of (bundled or in the catalogue). */
export const hasKnownPhoto = (p: Place) => !!leadPhotoKey(p);

/** A scenic drive's own photos, hero first (src/data/drivePhotos.json, bundled with the app). */
export function drivePhotos(routeId: string): GalleryPhoto[] {
  const { DRIVE_PHOTOS } = require('../data/drivePhotos.generated') as typeof import('../data/drivePhotos.generated');
  return bundled(DRIVE_PHOTOS.filter((d) => d.route === routeId).sort((a, b) => Number(b.hero) - Number(a.hero)));
}
const bundled = (xs: import('../data/drivePhotos.generated').DrivePhoto[]): GalleryPhoto[] => xs.map((d) => ({
    key: `drive:${d.file}`, uri: '', asset: d.image, ratio: d.width / d.height, caption: d.caption, link: d.page,
    credit: `Photo: ${d.author} · ${d.licence}${d.resized ? ' · resized' : ''} · Wikimedia Commons`, short: `© ${d.author} · ${d.licence}`,
}));

/** The photo a place leads with, from the app's own reviewed, credited ones: known at once, and shipped in the app where it can be. */
export function leadPhoto(p: Place): GalleryPhoto | null {
  if (p.id.startsWith('scenic:')) return drivePhotos(p.id)[0] ?? null;
  const { FEED_PHOTOS } = require('../data/feedPhotos.generated') as typeof import('../data/feedPhotos.generated');
  return bundled(FEED_PHOTOS.filter((d) => d.route === p.id))[0] ?? curatedPhoto(p) ?? catalogueGallery(p)[0] ?? null;
}

/**
 * The photos that could make somebody want to go, best first, from the ones held with their licence and author: none that
 * are dull. Empty when there's nothing worth showing: the place's own piece of map is better than a car park.
 */
export function goodPhotos(p: Place): GalleryPhoto[] {
  const own = p.id.startsWith('scenic:') ? drivePhotos(p.id) : [curatedPhoto(p), ...catalogueGallery(p)].filter((x): x is GalleryPhoto => !!x), seen = new Set<string>();
  const rank = (g: GalleryPhoto) => (photoTaste(photoName(g)) === 'best' ? 0 : g.unseen ? 2 : 1);
  return own.filter((g) => photoTaste(photoName(g)) !== 'dull' && !seen.has(fileKey(g.key)) && seen.add(fileKey(g.key))).sort((a, b) => rank(a) - rank(b));
}
export const photoName = (g: GalleryPhoto) => g.key.replace(/^(curated|drive):/, '');

export async function placeGallery(p: Place): Promise<GalleryPhoto[]> {
  // a contribution saved against any record folded into this card still belongs to it
  const [commons, community] = await Promise.all([onlyHeldPhotos(catalogueSameAs(p)) ? [] : placePhotos(p).catch(() => []), approvedFor(idsOf(p)).catch(() => [])]);
  // a scenic drive: its reviewed, bundled photos (the road, its stops and its end), credited
  if (p.id.startsWith('scenic:')) return drivePhotos(p.id);
  const curated = curatedPhoto(p);
  const seen = new Set<string>(curated ? [fileKey(curated.key)] : []);
  const fresh = (g: GalleryPhoto) => (seen.has(fileKey(g.key)) ? false : (seen.add(fileKey(g.key)), true));
  return [
    ...(curated ? [curated] : []),
    ...catalogueGallery(p).filter(fresh),
    ...commons.filter((c) => photoLook(c.credit.file) !== 'held').map((c) => ({ unseen: true, key: c.credit.file, uri: c.uri, credit: creditLine(c.credit), short: `© ${c.credit.author} · ${c.credit.licence}`, link: c.credit.page })).filter(fresh),
    ...community.map((c) => ({ key: c.id, uri: c.local, credit: `Photo: ${c.creditName} · shared by an explorer (test)`, short: `© ${c.creditName}`, caption: c.caption || undefined, contributionId: c.id })),
  ];
}

/**
 * Today's lead photo is one of these: steady all day, a different one tomorrow. `avoid`: a picture
 * an earlier card in the same list already leads with (never the same photo on two cards).
 */
export const heroOf = (p: Place, list: GalleryPhoto[], avoid?: string | null) => {
  const all = avoid ? list.filter((g) => fileKey(g.key) !== fileKey(avoid)) : list, seen = all.filter((g) => !g.unseen), xs = seen.length ? seen : all;
  return xs.length ? (xs[0].asset || xs[0].first ? xs[0] : xs[heroIndex(xs.length, p.id)]) : null;
};

export function usePlaceGallery(p: Place | null | undefined) {
  const v = useApp((s) => s.dataVersion);
  const [list, setList] = useState<GalleryPhoto[]>([]);
  useEffect(() => {
    if (!p) { setList([]); return; }
    let live = true;
    placeGallery(p).then((x) => live && setList(x)).catch(() => {});
    return () => { live = false; };
  }, [p?.id, p?.wikidata, p?.wikipedia, v]);
  return list;
}

/** A place as a route parameter (only what's needed to find its photos again). */
export const placeParam = (p: Place) => JSON.stringify({ id: p.id, kind: p.kind, name: p.name, lonlat: p.lonlat, wikidata: p.wikidata, wikipedia: p.wikipedia, also: p.also, aliases: p.aliases, related: p.related });
export function placeFromParam(s: string | undefined): Place | null {
  try {
    const o = JSON.parse(s ?? '');
    if (typeof o?.id !== 'string' || !Array.isArray(o.lonlat)) return null;
    return { id: o.id, kind: o.kind, name: o.name ?? null, lonlat: o.lonlat, source: 'osm', info: {}, wikidata: o.wikidata, wikipedia: o.wikipedia, also: o.also,
      ...(Array.isArray(o.aliases) ? { aliases: o.aliases.filter((x: unknown) => typeof x === 'string') } : {}),
      ...(Array.isArray(o.related) ? { related: o.related } : {}) };
  } catch { return null; }
}

/**
 * Photo loading on this phone, counted (no places or photos recorded): shown in Profile › About
 * this build, so a test can tell how often real photos load, and from where.
 */
export type PhotoStat = { shown: number; failed: number };
const STATS_KEY = 'photos:loads';
let pending: Record<'bundled' | 'online', PhotoStat> | null = null;
let timer: any = null;
export function notePhoto(kind: 'bundled' | 'online', ok: boolean) {
  const { kvGet, kvSet } = require('../data/db');
  const run = async () => {
    const s = pending ?? (await kvGet(STATS_KEY, { bundled: { shown: 0, failed: 0 }, online: { shown: 0, failed: 0 } }));
    pending = s;
    s[kind][ok ? 'shown' : 'failed']++;
    clearTimeout(timer);
    timer = setTimeout(() => { kvSet(STATS_KEY, s).catch(() => {}); }, 2000);
  };
  run().catch(() => {});
}
export const photoStats = () => require('../data/db').kvGet(STATS_KEY, null) as Promise<Record<'bundled' | 'online', PhotoStat> | null>;
