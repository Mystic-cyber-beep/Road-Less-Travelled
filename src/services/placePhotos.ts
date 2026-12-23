import * as FileSystem from 'expo-file-system/legacy';
import { useEffect, useState } from 'react';
import { PhotoCredit, creditFrom, heroIndex, p18AllFrom, wikipediaRef } from '../core/photoLicence';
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
type Cached = { at: number; credit: PhotoCredit | null; local?: string; more?: { credit: PhotoCredit; local?: string }[] };
export type PlacePhoto = { credit: PhotoCredit; uri: string };
const mem = new Map<string, Cached>();
const failedAt = new Map<string, number>();
const key = (qid: string) => `photo:v2:${qid}`;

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

/** The Wikidata item for a place: its own link, or (checked more strictly) the one behind its Wikipedia link. */
async function itemFor(p: Place): Promise<{ qid: string; strict: boolean } | null> {
  if (p.wikidata) return { qid: p.wikidata, strict: false };
  const ref = wikipediaRef(p.wikipedia);
  if (!ref) return null;
  const k = `wpqid:${ref.site}:${ref.title}`;
  const known = await kvGet<{ qid: string | null; at: number } | null>(k, null).catch(() => null);
  if (known && Date.now() - known.at < OK_TTL) return known.qid ? { qid: known.qid, strict: true } : null;
  const j = await getJson(`https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=info&sites=${encodeURIComponent(ref.site)}&titles=${encodeURIComponent(ref.title)}`);
  const id = Object.keys(j?.entities ?? {}).find((x) => /^Q\d{1,10}$/.test(x)) ?? null;
  await kvSet(k, { qid: id, at: Date.now() }).catch(() => {});
  return id ? { qid: id, strict: true } : null;
}

async function keepCopy(c: PhotoCredit, name: string): Promise<string | undefined> {
  try {
    const dir = `${FileSystem.cacheDirectory}place-photos/`;
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
    const dest = `${dir}${name}.jpg`;
    const r = await FileSystem.downloadAsync(c.thumb, dest, { headers: UA });
    return r.status === 200 ? dest : undefined;
  } catch { return undefined; }
}

async function lookup(p: Place, qid: string, strict: boolean): Promise<Cached> {
  const ent = await getJson(`https://www.wikidata.org/wiki/Special:EntityData/${qid}.json`);
  const files = p18AllFrom(ent?.entities?.[qid], p.lonlat, 3, strict);
  if (!files.length) return { at: Date.now(), credit: null };
  const q = `https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url%7Cmime%7Cextmetadata&iiurlwidth=800&titles=${encodeURIComponent(files.join('|'))}`;
  const res = (await getJson(q))?.query ?? {};
  const pages: any[] = Object.values(res.pages ?? {});
  const norm = new Map<string, string>((res.normalized ?? []).map((n: any) => [n.from, n.to]));
  const same = (a?: string, b?: string) => !!a && !!b && a.replace(/_/g, ' ') === b.replace(/_/g, ' ');
  const credits: PhotoCredit[] = [];
  for (const f of files) {
    const title = norm.get(f) ?? f;
    const page = pages.find((x) => same(x?.title, title)) ?? (files.length === 1 && pages.length === 1 ? pages[0] : null);
    const c = creditFrom(qid, f, page?.imageinfo?.[0]);
    if (c) credits.push(c);
  }
  if (!credits.length) return { at: Date.now(), credit: null };
  // copies for offline use (small: 800 px thumbnails, at most four)
  const all = await Promise.all(credits.map(async (c, i) => ({ credit: c, local: await keepCopy(c, i ? `${qid}-${i}` : qid) })));
  return { at: Date.now(), credit: all[0].credit, local: all[0].local, more: all.slice(1) };
}

const refOf = (p: Place) => p.wikidata ?? (p.wikipedia ? `wp:${p.wikipedia}` : null);

/** Every verified photo of the place (the item's own photos that pass the licence check). */
export async function placePhotos(p: Place): Promise<PlacePhoto[]> {
  const ref = refOf(p);
  if (!ref) return [];
  let c = mem.get(ref) ?? (await kvGet<Cached | null>(key(ref), null).catch(() => null)) ?? undefined;
  const fresh = c && Date.now() - c.at < (c.credit ? OK_TTL : NONE_TTL);
  if (!fresh && Date.now() - (failedAt.get(ref) ?? 0) > 10 * 60_000) {
    try {
      const next = await slot(async () => {
        const item = await itemFor(p);
        return item ? lookup(p, item.qid, item.strict) : { at: Date.now(), credit: null };
      });
      c = next;
      kvSet(key(ref), next).catch(() => {});
    } catch {
      // offline or the service is busy (it asks apps to slow down): use what we had, retry later
      failedAt.set(ref, Date.now());
    }
  }
  if (!c) return [];
  mem.set(ref, c);
  if (!c.credit) return [];
  const exists = async (u?: string) => !!u && !!(await FileSystem.getInfoAsync(u).catch(() => null))?.exists;
  const list = [{ credit: c.credit, local: c.local }, ...(c.more ?? [])];
  return Promise.all(list.map(async (x) => ({ credit: x.credit, uri: (await exists(x.local)) ? x.local! : x.credit.thumb })));
}

/** Today's lead photo: when a place has several, a different one each day (steady while you look). */
export async function placePhoto(p: Place): Promise<PlacePhoto | null> {
  const all = await placePhotos(p);
  return all.length ? all[heroIndex(all.length, p.id)] : null;
}

export function usePlacePhoto(p: Place | null | undefined) {
  const [r, setR] = useState<PlacePhoto | null>(null);
  useEffect(() => {
    setR(null);
    if (!p || !refOf(p)) return;
    let live = true;
    placePhoto(p).then((x) => live && setR(x)).catch(() => {});
    return () => { live = false; };
  }, [p?.id, p?.wikidata, p?.wikipedia]);
  return r;
}

/** Saved places remember which built-in place they came from, so they can show its photo too. */
export type PlaceRef = { id: string; kind: Place['kind']; wikidata?: string; wikipedia?: string };
export async function rememberPlaceRef(discoveryId: string, refJson: string) {
  try {
    const r = JSON.parse(refJson) as PlaceRef;
    if (/^Q\d{1,10}$/.test(r.wikidata ?? '') || wikipediaRef(r.wikipedia)) await kvSet(`placeref:${discoveryId}`, r);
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
      if (live && r) setP({ id: r.id, kind: r.kind, wikidata: r.wikidata, wikipedia: r.wikipedia, name: null, lonlat, source: 'osm', info: {} });
    })().catch(() => {});
    return () => { live = false; };
  }, [discoveryId, refJson, lonlat[0], lonlat[1]]);
  return p;
}

export function usePlacePhotos(p: Place | null | undefined) {
  const [r, setR] = useState<PlacePhoto[]>([]);
  useEffect(() => {
    setR([]);
    if (!p || !refOf(p)) return;
    let live = true;
    placePhotos(p).then((x) => live && setR(x)).catch(() => {});
    return () => { live = false; };
  }, [p?.id, p?.wikidata, p?.wikipedia]);
  return r;
}
