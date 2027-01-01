import { useEffect, useState } from 'react';
import { SharedAdventure, draftSteps } from '../core/adventures';
import { OWN, getDb, kvGet, kvSet } from '../data/db';
import { SAMPLE_ADVENTURES } from '../data/sampleAdventures';
import { onAccountChange } from '../state/accountChange';
import { store } from '../state/store';
import { hideSecret } from './hideSecret';
import { inSteps } from './pauses';
import { endsAndPauses } from './tripEnds';

/**
 * Shared adventures on this phone: the saved list, private drafts made from journeys, and which
 * Google Maps leg someone has reached. Drafts are NEVER uploaded in this build.
 */
const SAVED = 'adventures:saved';
const DRAFTS = 'adventures:drafts';
const progressKey = (id: string) => `adventures:leg:${id}`;

type Listener = () => void;
const listeners = new Set<Listener>();
const changed = () => listeners.forEach((l) => l());
onAccountChange(changed);

export async function savedAdventureIds(): Promise<string[]> {
  return kvGet<string[]>(SAVED, []);
}

export async function toggleSavedAdventure(id: string): Promise<boolean> {
  const list = await savedAdventureIds();
  const on = !list.includes(id);
  await kvSet(SAVED, on ? [id, ...list] : list.filter((x) => x !== id));
  changed();
  return on;
}

/** How the ends of a draft's line are hidden now (core/adventures.ts). One without it was made with circles round the ends themselves. */
const CUT = 3;
type Kept = SharedAdventure & { cut?: number };
const isOld = (d: Kept) => !!d.line?.length && d.cut !== CUT;
let mending: Promise<void> | null = null;
export async function draftAdventures(): Promise<SharedAdventure[]> {
  if ((await kvGet<Kept[]>(DRAFTS, [])).some(isOld)) await (mending ??= mendDrafts().finally(() => { mending = null; }));
  // one that couldn't be made again just now is there without its line
  return (await kvGet<Kept[]>(DRAFTS, [])).map((d) => (isOld(d) ? noLine(d) : d));
}
/** Where it began is as private as the line: the middle of a square some 50 km across, enough to say which region. */
const noLine = (d: Kept): Kept => ({ ...d, line: [], start: { ...d.start, lonlat: d.start.lonlat.map((x) => Math.round(x * 2) / 2) as [number, number] } });
/** The line again from its own trip, a kilometre off both ends. The trip gone, or too short for that: the draft stays, without a line. */
async function mendDrafts(): Promise<void> {
  const done = new Map<string, Kept>(), secret = await hideSecret().catch(() => null);
  if (!secret) return;
  for (const d of (await kvGet<Kept[]>(DRAFTS, [])).filter(isOld)) {
    const line = await againFrom(d.id.replace(/^draft:/, ''), secret);
    done.set(d.id, line ? { ...d, cut: CUT, line, start: { ...d.start, lonlat: line[0] } } : { ...noLine(d), cut: CUT });
  }
  await kvSet(DRAFTS, (await kvGet<Kept[]>(DRAFTS, [])).map((d) => (isOld(d) ? done.get(d.id) ?? d : d)));
}
async function againFrom(id: string, secret: string) {
  const db = await getDb(), j = await db.getFirstAsync<{ purpose: string | null }>('SELECT purpose FROM journeys WHERE id = ? AND user_id = ?', id, store.get().me.id);
  if (!j || j.purpose === 'work') return null;
  const pts = await db.getAllAsync<{ lat: number; lon: number }>(`SELECT lat, lon FROM points WHERE journey_id = ? AND t <= COALESCE((SELECT ended_at FROM journeys WHERE id = journey_id), t) AND ${OWN} ORDER BY t`, id);
  return inSteps('measuring a trip', draftSteps({ track: pts.map((p) => [p.lon, p.lat]), trimStartM: 1000, trimEndM: 1000, secret, pauses: (await endsAndPauses(id)).stood }));
}

export async function saveDraft(a: SharedAdventure): Promise<void> {
  const list = await draftAdventures();
  await kvSet(DRAFTS, [{ ...a, draft: true, sample: false, cut: CUT } as Kept, ...list.filter((x) => x.id !== a.id)]);
  changed();
}

export async function deleteDraft(id: string): Promise<void> {
  await kvSet(DRAFTS, (await draftAdventures()).filter((x) => x.id !== id));
  await kvSet(SAVED, (await savedAdventureIds()).filter((x) => x !== id));
  changed();
}

export async function getAdventure(id: string): Promise<SharedAdventure | null> {
  return SAMPLE_ADVENTURES.find((a) => a.id === id) ?? (await draftAdventures()).find((a) => a.id === id) ?? null;
}

export async function legReached(id: string): Promise<number> {
  return kvGet<number>(progressKey(id), 0);
}

export async function setLegReached(id: string, leg: number): Promise<void> {
  await kvSet(progressKey(id), leg);
  changed();
}

/** Samples and this phone's drafts, plus which are saved; refreshes when either changes. */
export function useAdventures(): { all: SharedAdventure[]; drafts: SharedAdventure[]; saved: Set<string>; version: number } {
  const [state, setState] = useState<{ drafts: SharedAdventure[]; saved: Set<string>; version: number }>({ drafts: [], saved: new Set(), version: 0 });
  useEffect(() => {
    let live = true;
    const load = async () => {
      const [drafts, saved] = await Promise.all([draftAdventures(), savedAdventureIds()]);
      if (live) setState((s) => ({ drafts, saved: new Set(saved), version: s.version + 1 }));
    };
    load();
    listeners.add(load);
    return () => { live = false; listeners.delete(load); };
  }, []);
  return { all: [...state.drafts, ...SAMPLE_ADVENTURES], ...state };
}
