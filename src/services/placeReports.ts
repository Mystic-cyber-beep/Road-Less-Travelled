import { useEffect, useState } from 'react';
import { idsOf } from '../core/canonical';
import { haversine } from '../core/geo';
import { Place } from '../core/places';
import { kvGet, kvSet } from '../data/db';
import { bumpData } from '../state/store';
import { onAccountChange } from '../state/accountChange';

/**
 * "Report wrong place": a place reported as not what it says (not a lookout, wrong location, closed
 * or no public access, a duplicate, a wrong photo) is hidden from THIS person's suggestions at once,
 * everywhere (even a cached result), and goes into a review queue. Test mode: the queue is kept on
 * this phone until a live backend is approved. Only the PLACE is recorded (its ids, name and map
 * point) and an optional note: never the person's location or journeys. Saved pins and visit
 * history are left exactly as they are.
 */
export type ReportReason = 'not-this-kind' | 'wrong-location' | 'no-access' | 'duplicate' | 'wrong-photo' | 'other';
export const REPORT_REASONS: Record<ReportReason, string> = {
  'not-this-kind': 'Not what it says (e.g. not a lookout)',
  'wrong-location': 'Wrong location',
  'no-access': 'Closed, private or no public access',
  duplicate: 'Duplicate of another place',
  'wrong-photo': 'Wrong photo',
  other: 'Something else',
};

export interface PlaceReport {
  id: string;
  placeIds: string[];
  name: string;
  kind: Place['kind'];
  lonlat: [number, number];
  wikidata?: string;
  source: string;
  reason: ReportReason;
  note?: string;
  at: number;
  status: 'pending' | 'confirmed' | 'dismissed';
}

const KEY = 'places:reports:v1';
let cache: PlaceReport[] = [];
let loaded = false;
const listeners = new Set<() => void>();

onAccountChange(async () => { loaded = false; await loadReports(); listeners.forEach((f) => f()); });

export async function loadReports(): Promise<PlaceReport[]> {
  if (!loaded) { cache = await kvGet<PlaceReport[]>(KEY, []).catch(() => []); loaded = true; }
  return cache;
}
async function save(list: PlaceReport[]) { cache = list; loaded = true; await kvSet(KEY, list); listeners.forEach((f) => f()); bumpData(); }

/** Is this place (by any of its ids, or the same name very close by) reported and not dismissed? Synchronous: uses what's loaded. */
export function isReported(p: Pick<Place, 'id' | 'name' | 'lonlat'> & { aliases?: string[] }): boolean {
  if (!cache.length) return false;
  const ids = new Set(idsOf(p as any));
  const name = (p.name ?? '').trim().toLowerCase();
  return cache.some((r) => r.status !== 'dismissed' && (r.placeIds.some((i) => ids.has(i)) || (!!name && r.name.trim().toLowerCase() === name && haversine(r.lonlat, p.lonlat) < 300)));
}

export async function reportPlace(p: Place, reason: ReportReason, note?: string): Promise<void> {
  const list = await loadReports();
  const r: PlaceReport = {
    id: `rep:${Date.now().toString(36)}`, placeIds: idsOf(p), name: p.name ?? '', kind: p.kind, lonlat: p.lonlat,
    ...(p.wikidata ? { wikidata: p.wikidata } : {}), source: p.source, reason,
    ...(note?.trim() ? { note: note.trim().slice(0, 500) } : {}), at: Date.now(), status: 'pending',
  };
  await save([r, ...list]);
}

/** The reviewer's decision (test mode): confirmed keeps it hidden for everyone on this phone; dismissed shows it again. */
export async function reviewReport(id: string, status: 'confirmed' | 'dismissed') {
  await save((await loadReports()).map((r) => (r.id === id ? { ...r, status } : r)));
}

export function useReports(): PlaceReport[] {
  const [, setV] = useState(0);
  useEffect(() => { const f = () => setV((v) => v + 1); listeners.add(f); loadReports().then(f).catch(() => {}); return () => { listeners.delete(f); }; }, []);
  return cache;
}
