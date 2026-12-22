import * as FileSystem from 'expo-file-system/legacy';
import { useEffect, useState } from 'react';
import { PhotoCredit, creditFrom, p18From } from '../core/photoLicence';
import { Place } from '../core/places';
import { kvGet, kvSet } from '../data/db';

/**
 * Real destination photos, only through the place's own Wikidata link (never by name or position):
 * Wikidata item → its photo (P18) → Wikimedia Commons licence check → thumbnail with a credit.
 * The requests carry just the item id and file name: no location, no account, nothing about you.
 * Results (including "no photo") are cached, and the thumbnail is kept for offline use.
 */
const UA = { 'User-Agent': 'RoadLessTravelled/1.0 (destination photos; contact via app store listing)', 'Api-User-Agent': 'RoadLessTravelled/1.0 (destination photos)' };
const OK_TTL = 30 * 86_400_000;
const NONE_TTL = 7 * 86_400_000;
type Cached = { at: number; credit: PhotoCredit | null; local?: string };
const mem = new Map<string, Cached>();
const failedAt = new Map<string, number>();
const key = (qid: string) => `photo:v1:${qid}`;

let running = 0;
const queue: (() => void)[] = [];
async function slot<T>(f: () => Promise<T>): Promise<T> {
  if (running >= 2) await new Promise<void>((r) => queue.push(r));
  running++;
  try { return await f(); } finally { running--; queue.shift()?.(); }
}

async function getJson(url: string): Promise<any> {
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => ctl?.abort(), 15_000);
  try {
    const r = await fetch(url, { headers: UA, signal: ctl?.signal as any });
    if (!r.ok) throw new Error(`HTTP ${r.status}`); // 429 = too many requests: backed off by the caller
    return await r.json();
  } finally { clearTimeout(timer); }
}

async function lookup(p: Place): Promise<Cached> {
  const qid = p.wikidata!;
  const ent = await getJson(`https://www.wikidata.org/wiki/Special:EntityData/${qid}.json`);
  const file = p18From(ent?.entities?.[qid], p.lonlat);
  if (!file) return { at: Date.now(), credit: null };
  const q = `https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url%7Cmime%7Cextmetadata&iiurlwidth=800&titles=${encodeURIComponent(file)}`;
  const page: any = Object.values((await getJson(q))?.query?.pages ?? {})[0];
  const credit = creditFrom(qid, file, page?.imageinfo?.[0]);
  if (!credit) return { at: Date.now(), credit: null };
  // keep a copy for offline use (small: an 800 px thumbnail)
  let local: string | undefined;
  try {
    const dir = `${FileSystem.cacheDirectory}place-photos/`;
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
    const dest = `${dir}${qid}.jpg`;
    const r = await FileSystem.downloadAsync(credit.thumb, dest, { headers: UA });
    if (r.status === 200) local = dest;
  } catch {}
  return { at: Date.now(), credit, local };
}

export async function placePhoto(p: Place): Promise<{ credit: PhotoCredit; uri: string } | null> {
  if (!p.wikidata) return null;
  let c = mem.get(p.wikidata) ?? (await kvGet<Cached | null>(key(p.wikidata), null).catch(() => null)) ?? undefined;
  const fresh = c && Date.now() - c.at < (c.credit ? OK_TTL : NONE_TTL);
  if (!fresh && Date.now() - (failedAt.get(p.wikidata) ?? 0) > 10 * 60_000) {
    try {
      const next = await slot(() => lookup(p));
      c = next;
      kvSet(key(p.wikidata), next).catch(() => {});
    } catch {
      // offline or the service is busy (it asks apps to slow down): use what we had, retry later
      failedAt.set(p.wikidata, Date.now());
    }
  }
  if (!c) return null;
  mem.set(p.wikidata, c);
  if (!c.credit) return null;
  const local = c.local && (await FileSystem.getInfoAsync(c.local).catch(() => null))?.exists ? c.local : null;
  return { credit: c.credit, uri: local ?? c.credit.thumb };
}

export function usePlacePhoto(p: Place | null | undefined) {
  const [r, setR] = useState<{ credit: PhotoCredit; uri: string } | null>(null);
  useEffect(() => {
    setR(null);
    if (!p?.wikidata) return;
    let live = true;
    placePhoto(p).then((x) => live && setR(x)).catch(() => {});
    return () => { live = false; };
  }, [p?.id, p?.wikidata]);
  return r;
}

/** Saved places remember which built-in place they came from, so they can show its photo too. */
export type PlaceRef = { id: string; kind: Place['kind']; wikidata: string };
export async function rememberPlaceRef(discoveryId: string, refJson: string) {
  try {
    const r = JSON.parse(refJson) as PlaceRef;
    if (/^Q\d{1,10}$/.test(r.wikidata)) await kvSet(`placeref:${discoveryId}`, r);
  } catch {}
}
export const placeRefFor = (discoveryId: string) => kvGet<PlaceRef | null>(`placeref:${discoveryId}`, null);

export function useSavedPlace(discoveryId: string | null, lonlat: [number, number], refJson?: string): Place | null {
  const [p, setP] = useState<Place | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      let r: PlaceRef | null = null;
      if (refJson) try { r = JSON.parse(refJson); } catch {}
      if (!r && discoveryId) r = await placeRefFor(discoveryId);
      if (live && r) setP({ id: r.id, kind: r.kind, wikidata: r.wikidata, name: null, lonlat, source: 'osm', info: {} });
    })().catch(() => {});
    return () => { live = false; };
  }, [discoveryId, refJson, lonlat[0], lonlat[1]]);
  return p;
}
