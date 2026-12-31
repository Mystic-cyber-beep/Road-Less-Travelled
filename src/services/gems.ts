import { useEffect, useState } from 'react';
import { GEM_CATEGORIES, GemDraft, ReportReason, privateSpots } from '../core/gems';
import { LonLat, decodePolyline, haversine } from '../core/geo';
import { Place } from '../core/places';
import { effectivePurpose } from '../core/purpose';
import { getDb, kvGet, kvSet, uuid } from '../data/db';
import { bumpData, store, useApp } from '../state/store';
import { asShared } from './photoSafety';

/**
 * Hidden Gems in TEST MODE: the whole flow (suggest, check, review, publish, report, withdraw)
 * runs on this phone only. Nothing is sent to any server. The server side is prepared in
 * supabase/migrations/20261224_hidden_gems.sql and is switched on only after launch approval.
 */
export const GEMS_MODE: 'test' = 'test';

export type GemStatus = 'pending' | 'approved' | 'rejected' | 'hidden';
export interface Gem {
  id: string; discoveryId: string; title: string; description: string; category: string; lonlat: LonLat;
  photos: string[]; status: GemStatus; note?: string; submittedAt: number; decidedAt?: number;
  reports: { reason: ReportReason; at: number }[];
}

const KEY = 'gems:test';
const all = () => kvGet<Gem[]>(KEY, []);
const save = async (g: Gem[]) => { await kvSet(KEY, g); bumpData(); };

export const getAge = () => kvGet<'adult' | 'minor' | null>('gems:age', null);
export async function setAge(a: 'adult' | 'minor') { await kvSet('gems:age', a); bumpData(); }

/** Home-like places and work stops, from your own journeys (computed on the phone). */
export async function myPrivateSpots(): Promise<LonLat[]> {
  const db = await getDb();
  const js = await db.getAllAsync<{ route: string | null; purpose: string | null; distance_m: number; new_m: number; started_at: number }>(
    "SELECT route, purpose, distance_m, new_m, started_at FROM journeys WHERE user_id = ? AND status = 'complete'", store.get().me.id);
  const ends: { lonlat: LonLat; work: boolean }[] = [];
  for (const j of js) {
    let segs: LonLat[][] = [];
    try { segs = (JSON.parse(j.route || '[]') as string[]).map((e) => decodePolyline(e)); } catch {}
    const pts = segs.flat();
    if (!pts.length) continue;
    const work = effectivePurpose(j).purpose === 'work';
    ends.push({ lonlat: pts[0], work }, { lonlat: pts[pts.length - 1], work });
  }
  return privateSpots(ends);
}

export async function submitGem(discoveryId: string, d: GemDraft, photos: string[]): Promise<Gem> {
  const fine: string[] = []; for (const p of photos.slice(0, 3)) fine.push(await asShared(p)); // a copy, if the place's own photo says where it was
  const g: Gem = { id: uuid(), discoveryId, title: d.title.trim(), description: d.description.trim(), category: d.category, lonlat: d.lonlat,
    photos: fine, status: 'pending', submittedAt: Date.now(), reports: [] };
  await save([...(await all()), g]);
  return g;
}

export const myGems = all;
export async function withdrawGem(id: string) { await save((await all()).filter((g) => g.id !== id)); }

/** Test moderation: approve or reject with a note the submitter sees. */
export async function moderateGem(id: string, approve: boolean, note?: string) {
  await save((await all()).map((g) => (g.id === id ? { ...g, status: approve ? 'approved' : 'rejected', note, decidedAt: Date.now() } : g)));
}

/** A report hides the gem for you straight away and sends it back for review. */
export async function reportGem(id: string, reason: ReportReason) {
  await save((await all()).map((g) => (g.id === id ? { ...g, status: 'hidden', reports: [...g.reports, { reason, at: Date.now() }] } : g)));
}

/** Approved gems near a point, shaped like built-in places so Nearby and the map can show them. */
export async function gemsNear(p: LonLat, km: number): Promise<(Place & { distance: number; gem: Gem })[]> {
  return (await all())
    .filter((g) => g.status === 'approved')
    .map((g) => ({ id: `gem:${g.id}`, kind: GEM_CATEGORIES[g.category], name: g.title, lonlat: g.lonlat, source: 'community' as const,
      info: { description: g.description }, distance: haversine(p, g.lonlat), gem: g }))
    .filter((x) => x.kind && x.distance <= km * 1000);
}

export function useGems() {
  const version = useApp((s) => s.dataVersion);
  const [g, setG] = useState<Gem[] | null>(null);
  useEffect(() => { all().then(setG).catch(() => setG([])); }, [version]);
  return g;
}
