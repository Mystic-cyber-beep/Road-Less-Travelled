import { useEffect, useState } from 'react';
import { SharedAdventure } from '../core/adventures';
import { kvGet, kvSet } from '../data/db';
import { SAMPLE_ADVENTURES } from '../data/sampleAdventures';
import { onAccountChange } from '../state/accountChange';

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

export async function draftAdventures(): Promise<SharedAdventure[]> {
  return kvGet<SharedAdventure[]>(DRAFTS, []);
}

export async function saveDraft(a: SharedAdventure): Promise<void> {
  const list = await draftAdventures();
  await kvSet(DRAFTS, [{ ...a, draft: true, sample: false }, ...list.filter((x) => x.id !== a.id)]);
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
