import { useEffect, useState } from 'react';
import { heroIndex, creditLine } from '../core/photoLicence';
import { Place } from '../core/places';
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
}

export async function placeGallery(p: Place): Promise<GalleryPhoto[]> {
  const [commons, community] = await Promise.all([placePhotos(p).catch(() => []), approvedFor(p.id).catch(() => [])]);
  return [
    ...commons.map((c) => ({ key: c.credit.file, uri: c.uri, credit: creditLine(c.credit), short: `© ${c.credit.author} · ${c.credit.licence}`, link: c.credit.page })),
    ...community.map((c) => ({ key: c.id, uri: c.local, credit: `Photo: ${c.creditName} · shared by an explorer (test)`, short: `© ${c.creditName}`, caption: c.caption || undefined, contributionId: c.id })),
  ];
}

/** Today's lead photo is one of these: steady all day, a different one tomorrow. */
export const heroOf = (p: Place, list: GalleryPhoto[]) => (list.length ? list[heroIndex(list.length, p.id)] : null);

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
