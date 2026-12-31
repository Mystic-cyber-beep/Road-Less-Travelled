import { called, foldName } from '../core/placeMatch';
import { useEffect, useState } from 'react';
import { LonLat, haversine } from '../core/geo';
import { Linking } from 'react-native';
import { SharedLink, SourceApp, safeUrl } from '../core/linkImport';
import { Place, PlaceKind } from '../core/places';
import { kvGet, kvSet, uuid } from '../data/db';
import { Place as Found } from './geocode';
import { FIRST_BOARD, pinTo, pinToOne, updatePin } from './pins';
import { onAccountChange } from '../state/accountChange';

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
/** Tell open screens the saved links changed (after a restore). */
export const notifyPinLinks = emit;
onAccountChange(emit);

/**
 * pinId → the links it was saved from, newest first. Several posts can inspire the same place:
 * each is kept (one pin on the board, a short list of sources). Older saves stored one link.
 */
export async function pinLinks(): Promise<Record<string, PinLink[]>> {
  const raw = await kvGet<Record<string, PinLink | PinLink[]>>(LINKS, {});
  const out: Record<string, PinLink[]> = {};
  for (const [k, v] of Object.entries(raw)) out[k] = Array.isArray(v) ? v : v ? [v] : [];
  return out;
}
export const pendingImports = () => kvGet<PendingImport[]>(PENDING, []);

const KIND_BY_OSM: Record<string, PlaceKind> = {
  waterfall: 'waterfall', viewpoint: 'lookout', beach: 'beach', bay: 'beach', picnic_site: 'picnic', camp_site: 'camp', caravan_site: 'camp',
  park: 'reserve', nature_reserve: 'reserve', national_park: 'reserve', protected_area: 'reserve', wood: 'reserve', forest: 'reserve', peak: 'lookout', cave_entrance: 'reserve',
  garden: 'garden', museum: 'heritage', castle: 'heritage', ruins: 'heritage', monument: 'heritage', memorial: 'heritage', lighthouse: 'heritage', archaeological_site: 'heritage',
  cafe: 'cafe', marketplace: 'market', farm: 'farm', second_hand: 'thrift', charity: 'thrift',
};

/** A search result as a pin-able place (its own OSM id where it has one). Unknown kinds stay a plain "area". */
export function foundAsPlace(r: Found): Place {
  const kind = (KIND_BY_OSM[r.kind] ?? 'area') as PlaceKind;
  return { id: r.osm ? `osm:${r.osm.type[0].toLowerCase()}${r.osm.id}` : `geo:${r.lonlat[0].toFixed(5)},${r.lonlat[1].toFixed(5)}`, kind, name: r.name, lonlat: r.lonlat, source: 'osm', info: {} };
}

/**
 * Places the app already knows, for the Save screen's search: reviewed destinations and the
 * catalogue, exact public landmarks before any street address the search service returns.
 * Mount Barker Summit (the lookout on the mountain) comes before a house on Mount Barker Road.
 */
export interface KnownMatch { place: Place; detail: string }
/** The same place listed twice: within 300 m, or the same name within 5 km (a park's centre and its entrance). */
function sameSpot(p: Place, name: string, at: LonLat): boolean {
  const d = haversine(p.lonlat, at);
  return d < 300 || (d < 5000 && (p.name ?? '').trim().toLowerCase() === name.trim().toLowerCase());
}

export function knownMatches(query: string, limit = 4): KnownMatch[] {
  const q = foldName(query);
  const words = q.split(/\s+/).filter((w) => w.length > 1);
  if (!words.length) return [];
  const { catalogue, searchCatalogue } = require('./catalogue') as typeof import('./catalogue');
  const regionName = new Map(catalogue().regions.map((r) => [r.id, `${r.name.replace(/ \(pilot\)$/, '')}, ${r.country === 'AU' ? r.state : r.country}`]));
  const out: (KnownMatch & { score: number })[] = [];
  const score = (name: string) => (foldName(name) === q ? 3 : foldName(name).startsWith(q) ? 2 : 1);
  for (const e of require('../data/curatedPlaces.json').places as import('../core/curated').CuratedPlace[]) {
    const names = [e.title, ...e.names].map(foldName);
    if (!words.every((w) => names.some((n) => n.includes(w))) && !called(query, names)) continue;
    const at = (e.curation?.lonlat ?? e.near) as LonLat;
    if (out.some((o) => sameSpot(o.place, e.title, at))) continue;
    out.push({ place: { id: e.curation?.placeId ?? `curated:${e.id}`, kind: e.kinds[0], name: e.title, lonlat: at, source: 'osm', info: {}, ...(e.wikidata ?? e.curation?.wikidata ? { wikidata: e.wikidata ?? e.curation?.wikidata } : {}) } as Place,
      detail: e.curation ? `Reviewed place · ${e.curation.region}` : 'A place in Road Less Travelled', score: score(e.title) + (e.curation ? 1 : 0) });
  }
  for (const e of searchCatalogue({ text: query }, 6)) {
    if (out.some((o) => sameSpot(o.place, e.name ?? '', e.lonlat))) continue;
    const { asPlace } = require('./catalogue') as typeof import('./catalogue');
    out.push({ place: asPlace(e), detail: `${regionName.get(e.region) ?? 'Catalogue'} · from our catalogue`, score: score(e.name ?? '') + (e.tier === 'reviewed' ? 0.5 : 0) });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit).map(({ place, detail }) => ({ place, detail }));
}

/** A position the link itself gave, confirmed by the person. */
export function linkPlace(name: string, at: LonLat): Place {
  return { id: `geo:${at[0].toFixed(5)},${at[1].toFixed(5)}`, kind: 'area' as PlaceKind, name, lonlat: at, source: 'osm', info: {} };
}

export async function saveImported(place: Place, boardIds: string[], link: SharedLink, note?: string, pendingId?: string): Promise<string> {
  // no board yet, or none chosen: the first one is made, so it is never saved where nobody can see it
  const pin = boardIds.length ? await pinTo(boardIds, { kind: 'place', place }) : (await pinToOne({ kind: 'place', place }, (s) => s.boards.find((b) => b.name === FIRST_BOARD) ?? { name: FIRST_BOARD })).pin;
  if (note?.trim()) await updatePin(pin.id, { note: note.trim().slice(0, 500) });
  if (link.url || link.app !== 'text') {
    const all = await pinLinks();
    const had = all[pin.id] ?? [];
    all[pin.id] = [{ url: link.url, app: link.app, at: Date.now() }, ...had.filter((l) => !link.url || l.url !== link.url)].slice(0, 12);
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
export function usePinLinks(pinId: string): PinLink[] {
  const [l, setL] = useState<PinLink[]>([]);
  useEffect(() => { const f = () => { pinLinks().then((m) => setL(m[pinId] ?? [])).catch(() => {}); }; f(); listeners.add(f); return () => { listeners.delete(f); }; }, [pinId]);
  return l;
}
/** Every pin's links at once (for a board's cards). */
export function useAllPinLinks(): Record<string, PinLink[]> {
  const [m, setM] = useState<Record<string, PinLink[]>>({});
  useEffect(() => { const f = () => { pinLinks().then(setM).catch(() => {}); }; f(); listeners.add(f); return () => { listeners.delete(f); }; }, []);
  return m;
}

/** "Open Instagram post", "Open Google Maps link", "Open original". */
export function openLabel(l: Pick<PinLink, 'app'>): string {
  switch (l.app) {
    case 'instagram': return 'Open Instagram post';
    case 'tiktok': return 'Open TikTok video';
    case 'youtube': return 'Open YouTube video';
    case 'facebook': return 'Open Facebook post';
    case 'pinterest': return 'Open Pinterest pin';
    case 'google-maps': return 'Open Google Maps link';
    case 'apple-maps': return 'Open Apple Maps link';
    default: return 'Open original';
  }
}

/**
 * Open a saved source in its own app (Android/iOS hand Instagram links to Instagram when it's
 * installed) or the browser. The link is checked again before opening; nothing is fetched.
 * Returns false, so the screen can say so, when it can't be opened.
 */
export async function openPinLink(l: PinLink): Promise<boolean> {
  const safe = l.url ? safeUrl(l.url) : null;
  if (!safe?.ok) return false;
  try { await Linking.openURL(safe.url.toString()); return true; } catch { return false; }
}
