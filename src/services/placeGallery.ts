import { useEffect, useState } from 'react';
import { heroIndex, creditLine } from '../core/photoLicence';
import { Place } from '../core/places';
import { CuratedPlace, curatedEntryFor } from '../core/curated';
import { useApp } from '../state/store';
import { approvedFor } from './contributions';
import { placePhotos } from './placePhotos';

/** One picture of a place, from Wikimedia Commons (verified, licensed) or a person's approved contribution. */
export interface GalleryPhoto {
  key: string;
  uri: string;
  credit: string; // shown on the photo
  short: string; // for small photos
  link?: string; // the photo's own page (Commons)
  caption?: string;
  contributionId?: string; // community photos can be reported
  asset?: number; // a reviewed photo bundled with the app (shown even offline, first time)
}

/** The bundled, reviewed real photo for this exact place, if there is one. */
export function curatedPhoto(p: Place): GalleryPhoto | null {
  const { CURATED_ASSETS } = require('../data/curatedAssets.generated') as typeof import('../data/curatedAssets.generated');
  const list = require('../data/curatedPlaces.json').places as CuratedPlace[];
  const e = curatedEntryFor(p, list.filter((x) => x.reviewed && CURATED_ASSETS[x.id]));
  const a = e ? CURATED_ASSETS[e.id] : null;
  if (!e || !a) return null;
  return {
    key: `curated:${a.file}`, uri: '', asset: a.image, link: a.page,
    credit: creditLine({ author: a.author, licence: a.licence, file: a.file, page: a.page, licenceUrl: a.licenceUrl } as any),
    short: `© ${a.author} · ${a.licence}`,
    ...(e.note && /\b(autumn|winter|spring|summer)\b/i.test(e.note) ? { caption: `Photographed in ${e.note.match(/\b(autumn|winter|spring|summer)\b/i)![1].toLowerCase()}` } : {}),
  };
}

export async function placeGallery(p: Place): Promise<GalleryPhoto[]> {
  const [commons, community] = await Promise.all([placePhotos(p).catch(() => []), approvedFor(p.id).catch(() => [])]);
  const curated = curatedPhoto(p);
  return [
    ...(curated ? [curated] : []),
    ...commons.filter((c) => !curated || `curated:${c.credit.file}` !== curated.key).map((c) => ({ key: c.credit.file, uri: c.uri, credit: creditLine(c.credit), short: `© ${c.credit.author} · ${c.credit.licence}`, link: c.credit.page })),
    ...community.map((c) => ({ key: c.id, uri: c.local, credit: `Photo: ${c.creditName} · shared by an explorer (test)`, short: `© ${c.creditName}`, caption: c.caption || undefined, contributionId: c.id })),
  ];
}

/** Today's lead photo is one of these: steady all day, a different one tomorrow. */
export const heroOf = (p: Place, list: GalleryPhoto[]) => (list.length ? (list[0].asset ? list[0] : list[heroIndex(list.length, p.id)]) : null);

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
export const placeParam = (p: Place) => JSON.stringify({ id: p.id, kind: p.kind, name: p.name, lonlat: p.lonlat, wikidata: p.wikidata, wikipedia: p.wikipedia, also: p.also });
export function placeFromParam(s: string | undefined): Place | null {
  try {
    const o = JSON.parse(s ?? '');
    if (typeof o?.id !== 'string' || !Array.isArray(o.lonlat)) return null;
    return { id: o.id, kind: o.kind, name: o.name ?? null, lonlat: o.lonlat, source: 'osm', info: {}, wikidata: o.wikidata, wikipedia: o.wikipedia, also: o.also };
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
