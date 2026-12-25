import { useEffect, useState } from 'react';
import { LonLat } from '../core/geo';
import { SharedLink, SourceApp } from '../core/linkImport';
import { Place, PlaceKind } from '../core/places';
import { kvGet, kvSet, uuid } from '../data/db';
import { Place as Found } from './geocode';
import { pinTo, updatePin } from './pins';

/**
 * Places saved from other apps (Save to Road Less Travelled). Private to this phone, like every
 * pin. The original link is kept beside the pin so it can be opened in its own app; nothing is
 * fetched from it, and the creator's photo or words are never copied.
 */
export interface PinLink { url: string | null; app: SourceApp; at: number }
/** A shared post with no location yet: kept until the person confirms the place. */
export interface PendingImport { id: string; link: SharedLink; note?: string; boardId?: string; at: number }

const LINKS = 'pins:links';
const PENDING = 'pins:pending';
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());

export const pinLinks = () => kvGet<Record<string, PinLink>>(LINKS, {});
export const pendingImports = () => kvGet<PendingImport[]>(PENDING, []);

const KIND_BY_OSM: Record<string, PlaceKind> = {
  waterfall: 'waterfall', viewpoint: 'lookout', beach: 'beach', bay: 'beach', picnic_site: 'picnic', camp_site: 'camp', caravan_site: 'camp',
  park: 'reserve', nature_reserve: 'reserve', national_park: 'reserve', protected_area: 'reserve', wood: 'reserve', forest: 'reserve', peak: 'lookout', cave_entrance: 'reserve',
  garden: 'garden', museum: 'heritage', castle: 'heritage', ruins: 'heritage', monument: 'heritage', memorial: 'heritage', lighthouse: 'heritage', archaeological_site: 'heritage', attraction: 'heritage',
  cafe: 'cafe', marketplace: 'market', farm: 'farm', second_hand: 'thrift', charity: 'thrift',
};

/** A search result as a pin-able place (its own OSM id where it has one). Unknown kinds stay a plain "area". */
export function foundAsPlace(r: Found): Place {
  const kind = (KIND_BY_OSM[r.kind] ?? 'area') as PlaceKind;
  return { id: r.osm ? `osm:${r.osm.type[0].toLowerCase()}${r.osm.id}` : `geo:${r.lonlat[0].toFixed(5)},${r.lonlat[1].toFixed(5)}`, kind, name: r.name, lonlat: r.lonlat, source: 'osm', info: {} };
}

/** A position the link itself gave, confirmed by the person. */
export function linkPlace(name: string, at: LonLat): Place {
  return { id: `geo:${at[0].toFixed(5)},${at[1].toFixed(5)}`, kind: 'area' as PlaceKind, name, lonlat: at, source: 'osm', info: {} };
}

export async function saveImported(place: Place, boardIds: string[], link: SharedLink, note?: string, pendingId?: string): Promise<string> {
  const pin = await pinTo(boardIds, { kind: 'place', place });
  if (note?.trim()) await updatePin(pin.id, { note: note.trim().slice(0, 500) });
  if (link.url || link.app !== 'text') {
    const all = await pinLinks();
    all[pin.id] = { url: link.url, app: link.app, at: Date.now() };
    await kvSet(LINKS, all);
  }
  if (pendingId) await removePending(pendingId);
  emit();
  return pin.id;
}

export async function savePending(link: SharedLink, note?: string, boardId?: string): Promise<PendingImport> {
  const list = await pendingImports();
  // the same link shared twice is one entry
  const same = link.url ? list.find((p) => p.link.url === link.url) : undefined;
  const item: PendingImport = { id: same?.id ?? `imp:${uuid()}`, link, ...(note?.trim() ? { note: note.trim().slice(0, 500) } : {}), ...(boardId ? { boardId } : {}), at: Date.now() };
  await kvSet(PENDING, [item, ...list.filter((p) => p.id !== item.id)].slice(0, 200));
  emit();
  return item;
}
export async function removePending(id: string) { await kvSet(PENDING, (await pendingImports()).filter((p) => p.id !== id)); emit(); }

export function usePendingImports(): PendingImport[] {
  const [list, setList] = useState<PendingImport[]>([]);
  useEffect(() => { const f = () => { pendingImports().then(setList).catch(() => {}); }; f(); listeners.add(f); return () => { listeners.delete(f); }; }, []);
  return list;
}
export function usePinLink(pinId: string): PinLink | null {
  const [l, setL] = useState<PinLink | null>(null);
  useEffect(() => { const f = () => { pinLinks().then((m) => setL(m[pinId] ?? null)).catch(() => {}); }; f(); listeners.add(f); return () => { listeners.delete(f); }; }, [pinId]);
  return l;
}
