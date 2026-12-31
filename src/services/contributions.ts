import * as FileSystem from 'expo-file-system/legacy';
import { useEffect, useState } from 'react';
import { ContributionDraft } from '../core/contributions';
import { ReportReason } from '../core/gems';
import { LonLat } from '../core/geo';
import { Place, PlaceKind } from '../core/places';
import { kvGet, kvSet, uuid } from '../data/db';
import { bumpData, useApp } from '../state/store';
import { keepPhoto } from './discoveries';
import { PhotoSaysWhere, copyToShare } from './photoSafety';

/**
 * Photos for places already on the map, in TEST MODE: choosing, checking, review, showing,
 * reporting and withdrawing all happen on this phone. Nothing is uploaded. Photos are re-saved
 * by the app before they're kept, which drops their hidden details (GPS position, camera, time).
 */
export const CONTRIB_MODE: 'test' = 'test';

export type ContributionStatus = 'pending' | 'approved' | 'rejected' | 'hidden';
export interface Contribution {
  id: string; placeId: string; placeName: string; kind: PlaceKind; lonlat: LonLat;
  local: string; caption: string; creditName: string; status: ContributionStatus; note?: string;
  submittedAt: number; decidedAt?: number; reports: { reason: ReportReason; at: number }[];
}

const KEY = 'contrib:test';
const all = () => kvGet<Contribution[]>(KEY, []);
const save = async (c: Contribution[]) => { await kvSet(KEY, c); bumpData(); };
export const myContributions = all;
export const lastCreditName = () => kvGet<string>('contrib:name', '');

export async function submitPhotos(place: Place, uris: string[], d: Pick<ContributionDraft, 'caption' | 'creditName'>): Promise<Contribution[]> {
  const now = Date.now();
  const made: Contribution[] = [];
  const copies: string[] = [];
  for (const u of uris) copies.push((await copyToShare(u)).uri); // no location or camera details inside, or none of them is taken
  for (const u of copies) {
    const kept = await keepPhoto(u);
    if (!kept.local) continue;
    if (kept.held) { await FileSystem.deleteAsync(kept.local, { idempotent: true }); throw new PhotoSaysWhere(); }
    made.push({ id: uuid(), placeId: place.id, placeName: place.name ?? 'Unnamed place', kind: place.kind, lonlat: place.lonlat, local: kept.local,
      caption: d.caption.trim(), creditName: d.creditName.trim(), status: 'pending', submittedAt: now, reports: [] });
  }
  await kvSet('contrib:name', d.creditName.trim());
  await save([...(await all()), ...made]);
  return made;
}

export async function withdrawContribution(id: string) {
  const list = await all();
  const c = list.find((x) => x.id === id);
  if (c) await FileSystem.deleteAsync(c.local, { idempotent: true }).catch(() => {});
  await save(list.filter((x) => x.id !== id));
}

export async function moderateContribution(id: string, approve: boolean, note?: string) {
  await save((await all()).map((c) => (c.id === id ? { ...c, status: approve ? 'approved' : 'rejected', note, decidedAt: Date.now() } : c)));
}

/** A report hides the photo straight away and sends it back for a person to look at. */
export async function reportContribution(id: string, reason: ReportReason) {
  await save((await all()).map((c) => (c.id === id ? { ...c, status: 'hidden', reports: [...c.reports, { reason, at: Date.now() }] } : c)));
}

/** By the place's id, or every id it answers to (a card that folded older records keeps their photos). */
const forIds = (ids: string | string[]) => { const xs = Array.isArray(ids) ? ids : [ids]; return (c: Contribution) => xs.includes(c.placeId); };
export const approvedFor = async (placeId: string | string[]) => (await all()).filter((c) => forIds(placeId)(c) && c.status === 'approved');
/** Somebody's own photo of a place, on their own phone: it needn't wait for a review to be seen by the person who took it. */
export const ownPhotos = async () => (await all()).filter((c) => c.status === 'approved' || c.status === 'pending');
export const ownPhotoFor = async (placeId: string | string[]) => (await ownPhotos()).find(forIds(placeId)) ?? null;
export const pendingFor = async (placeId: string | string[]) => (await all()).filter((c) => forIds(placeId)(c) && c.status === 'pending').length;

export function useContributions() {
  const v = useApp((s) => s.dataVersion);
  const [list, setList] = useState<Contribution[]>([]);
  useEffect(() => { all().then(setList).catch(() => {}); }, [v]);
  return list;
}
