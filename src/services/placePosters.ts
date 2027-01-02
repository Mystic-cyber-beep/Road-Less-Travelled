import * as FileSystem from 'expo-file-system/legacy';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useEffect, useState } from 'react';
import { LonLat } from '../core/geo';
import { idsOf } from '../core/canonical';
import { Place, PlaceKind } from '../core/places';
import { ArtLook, POSTER_VERSION, artLook, hashOf, posterShot } from '../core/placePoster';
import { kvGet, kvSet } from '../data/db';
import { catalogueSameAs } from './catalogue';
import { curatedFor } from './curation';

/**
 * Still pictures of the map around places without a photo, made one at a time by the map itself, kept on this phone and
 * used again without reception. Only places in the app's own bundled list are ever drawn, at the position in that list:
 * a home someone saved, or where they are, is never asked for. The map host sees the same squares as when anybody
 * looks at that place on the map, and nothing else.
 */
const DIR = () => `${FileSystem.cacheDirectory}place-posters/`;
const KEY = 'posters:used';
/** Counting day and night ones. About 100 KB each, so at most 20 MB or so. The ones not looked at for longest go first. */
export const MAX_STILLS = 150;
/** Smaller than this and it's one flat colour: the map hadn't arrived. */
const BLANK = 22_000;
const WAIT = 25_000, REST = 3 * 60_000;

/** The public place behind this card, at the position in the app's own list. Null for anything else. */
export function publicSpot(p: Place): { id: string; kind: PlaceKind; at: LonLat } | null {
  if (p.route || p.id.startsWith('scenic:')) return null;
  const e = catalogueSameAs(p);
  if (e) return { id: e.id, kind: e.kind, at: e.lonlat };
  const c = curatedFor(p);
  return c ? { id: c.id, kind: c.kinds[0] ?? p.kind, at: c.near } : null;
}

type Spot = NonNullable<ReturnType<typeof publicSpot>> & { look: ArtLook };
const fileOf = (s: Pick<Spot, 'id' | 'look'>, version = POSTER_VERSION) => `${hashOf(s.id).toString(36)}${hashOf(`${s.id}#`).toString(36)}-${s.look}-${version}.jpg`;
/** The same picture from just before does until its new one is made, which is when it is looked at. */
const WAS = POSTER_VERSION - 1;
let used: Record<string, number> | null = null;
const usedNow = async (): Promise<Record<string, number>> => (used ??= await kvGet<Record<string, number>>(KEY, {}).catch(() => ({})));
let saving: any = null;
const saveSoon = () => { if (!saving) saving = setTimeout(() => { saving = null; kvSet(KEY, used).catch(() => {}); }, 1500); };

async function kept(s: Spot, version = POSTER_VERSION): Promise<string | null> {
  const f = fileOf(s, version), i = await FileSystem.getInfoAsync(DIR() + f).catch(() => null);
  if (!i?.exists) return null;
  (await usedNow())[f] = Date.now();
  saveSoon();
  return DIR() + f;
}

async function tidy() {
  const u = await usedNow(), files = await FileSystem.readDirectoryAsync(DIR()).catch(() => [] as string[]);
  const old = files.sort((a, b) => (u[b] ?? 0) - (u[a] ?? 0)).filter((f, i) => i >= MAX_STILLS || ![POSTER_VERSION, WAS].some((v) => f.endsWith(`-${v}.jpg`)));
  for (const f of old) { await FileSystem.deleteAsync(DIR() + f, { idempotent: true }).catch(() => {}); delete u[f]; }
  for (const f of Object.keys(u)) if (!files.includes(f)) delete u[f];
  await kvSet(KEY, u).catch(() => {});
}

async function make(s: Spot): Promise<string> {
  const { mapPicture } = require('./mapPicture') as typeof import('./mapPicture');
  const { look, ...shot } = posterShot(s.id, s.kind, s.at, s.look);
  let timer: any;
  // on Android a map that can't load never answers at all, so it is only given so long
  const raw = await Promise.race([mapPicture({ ...shot, output: 'file' }), new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('slow')), WAIT); })]).finally(() => clearTimeout(timer));
  const from = raw.startsWith('/') ? `file://${raw}` : raw;
  try {
    const small = await (await ImageManipulator.manipulate(from).resize({ width: 960 }).renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
    const i = await FileSystem.getInfoAsync(small.uri);
    if (!i.exists || (i.size ?? 0) < BLANK) { await FileSystem.deleteAsync(small.uri, { idempotent: true }).catch(() => {}); throw new Error('blank'); }
    await FileSystem.makeDirectoryAsync(DIR(), { intermediates: true }).catch(() => {});
    const to = DIR() + fileOf(s);
    await FileSystem.deleteAsync(to, { idempotent: true }).catch(() => {});
    await FileSystem.moveAsync({ from: small.uri, to });
    await FileSystem.deleteAsync(DIR() + fileOf(s, WAS), { idempotent: true }).catch(() => {});
    (await usedNow())[fileOf(s)] = Date.now();
    await tidy();
    return to;
  } finally { await FileSystem.deleteAsync(from, { idempotent: true }).catch(() => {}); }
}

const online = async () => {
  try { const n = await (require('@react-native-community/netinfo').default ?? require('@react-native-community/netinfo')).fetch(); return n?.isConnected !== false; } catch { return true; }
};

// ——— one at a time, the card looked at last first; a card scrolled away before its turn is dropped
interface Job { spot: Spot; done: Set<(uri: string) => void> }
const jobs = new Map<string, Job>(), missed = new Map<string, number>();
let busy = false, restUntil = 0;
async function work() {
  if (busy) return;
  busy = true;
  try {
    while (jobs.size && Date.now() >= restUntil) {
      if (!(await online())) { restUntil = Date.now() + 30_000; break; }
      const [id, job] = [...jobs].filter(([, j]) => j.done.size).pop() ?? [];
      if (!id || !job) break;
      try {
        const uri = (await kept(job.spot)) ?? (await make(job.spot));
        job.done.forEach((f) => f(uri));
        missed.delete(id);
      } catch {
        missed.set(id, Date.now());
        if ([...missed.values()].filter((t) => t > Date.now() - REST).length >= 3) restUntil = Date.now() + REST; // something is wrong: leave it be for a while
      }
      jobs.delete(id);
    }
  } finally { busy = false; }
  for (const [k, j] of jobs) if (!j.done.size) jobs.delete(k); // nobody is looking at these any more
  if (jobs.size) setTimeout(work, Math.max(1000, restUntil - Date.now()));
}

/** Calls back with the picture once there is one. Returns how to stop waiting. */
export function askStill(p: Place, night: boolean | 'afterdark', got: (uri: string) => void): () => void {
  const at = publicSpot(p), spot: Spot | null = at && { ...at, look: artLook(night) }, key = spot ? `${spot.id}|${spot.look}` : '';
  let live = true;
  const give = (u: string) => { if (live) got(u); };
  if (spot) kept(spot).then(async (u) => {
    if (!live) return;
    if (u) { got(u); return; }
    const was = await kept(spot, WAS);
    if (was) give(was);
    if (!live) return;
    if (Date.now() - (missed.get(key) ?? 0) < REST) return;
    const j = jobs.get(key) ?? { spot, done: new Set() };
    j.done.add(give); jobs.delete(key); jobs.set(key, j);
    work();
  }).catch(() => {});
  return () => { live = false; const j = jobs.get(key); if (j) { j.done.delete(give); if (!j.done.size && !busy) jobs.delete(key); } };
}

export function useStill(p: Place, night: boolean | 'afterdark', want = true): string | null {
  const [got, setGot] = useState<{ id: string; uri: string } | null>(null), key = `${idsOf(p).join()}|${night}`;
  // a little wait, so a list flung past asks for nothing
  useEffect(() => {
    if (!want) return;
    let stop = () => {};
    const t = setTimeout(() => { stop = askStill(p, night, (uri) => setGot({ id: `${p.id}|${night}`, uri })); }, 250);
    return () => { clearTimeout(t); stop(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, want]);
  return got?.id === `${p.id}|${night}` ? got.uri : null;
}
