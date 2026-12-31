import { useEffect, useState } from 'react';
import type { AccountId } from '../core/communityPosts';
import { idsOf } from '../core/canonical';
import { Pin, PinSource, isPublicPin } from '../core/pins';
import * as S from '../core/sharedBoards';
import { kvGet, kvSet, uuid } from '../data/db';
import { loadPins, pinTo } from './pins';
import { onAccountChange } from '../state/accountChange';

/**
 * Shared boards, TEST MODE (see core/sharedBoards.ts): stored on this phone, used by the two
 * throwaway test accounts. Nothing is uploaded; there is no other device. The live version needs a
 * server with per-board permissions, approved by the owner before it's switched on.
 */
const KEY = 'pins:shared:test:v1';
const AS_KEY = 'pins:shared:as';

let state: S.SharedState | null = null;
let actor: AccountId = 'explorer-a';
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());

onAccountChange(async () => { state = null; actor = 'explorer-a'; await load(); emit(); });

async function load() {
  if (!state) {
    state = { ...S.EMPTY_SHARED, ...(await kvGet<S.SharedState | null>(KEY, null)) };
    actor = await kvGet<AccountId>(AS_KEY, 'explorer-a');
  }
  return state;
}
async function commit(next: S.SharedState) { state = next; await kvSet(KEY, next); emit(); }

/** Run a rule from core/sharedBoards as the current test account and save the result. */
export async function act(fn: (s: S.SharedState, who: AccountId) => S.SharedState) { const s = await load(); await commit(fn(s, actor)); }
export async function setActor(a: AccountId) { await load(); actor = a; await kvSet(AS_KEY, a); emit(); }
export async function createSharedBoard(name: string) { await act((s, who) => S.createShared(s, who, name, `sb-${uuid()}`, Date.now())); }

/** The pin as others may see it, or null for somebody's own spot. */
export function toShare(p: Pin): Pin | null {
  // where the app knows the place, its own name and position go: theirs can be their words ("Where we met") and their spot
  const e = (require('./catalogue') as typeof import('./catalogue')).catalogueEntryFor(p.place);
  if (e?.name) return { ...p, origin: p.origin === 'wish' ? 'place' : p.origin, place: { id: e.id, name: e.name, kind: e.kind, lonlat: [e.lonlat[0], e.lonlat[1]], aliases: idsOf(p.place).filter((id) => id !== e.id), ...(e.wikidata ? { wikidata: e.wikidata } : {}) } };
  return isPublicPin(p) ? p : null;
}

/** Share chosen pins from one of your private boards: only their public place (or route) goes. */
export async function shareFromBoard(sharedId: string, pins: Pin[]): Promise<number> {
  let added = 0;
  await act((s, who) => { const r = S.addPins(s, who, sharedId, pins.flatMap((p) => toShare(p) ?? []).map((p) => S.publicPin(p, who, `sp-${uuid()}`, Date.now()))); added = r.added; return r.state; });
  return added;
}

export async function mergeShared(fromId: string, toId: string, pinIds: string[]): Promise<number> {
  let added = 0;
  await act((s, who) => { const r = S.mergeSelected(s, who, fromId, toId, pinIds); added = r.added; return r.state; });
  return added;
}

/** Copy chosen shared pins into one of your private boards (the same place is never pinned twice). */
export async function copyToMyBoard(sharedId: string, pinIds: string[], boardId: string): Promise<number> {
  const s = await load();
  const b = s.boards.find((x) => x.id === sharedId);
  if (!b || !S.roleOf(b, actor)) throw new S.ShareError('You can’t see that board');
  await loadPins();
  let n = 0;
  for (const p of b.pins.filter((x) => pinIds.includes(x.id))) {
    const place = { id: p.place.id, kind: p.place.kind === 'area' ? 'heritage' : p.place.kind, name: p.place.name, lonlat: p.place.lonlat, source: 'osm', info: {}, ...(p.place.aliases ? { aliases: p.place.aliases } : {}), ...(p.place.wikidata ? { wikidata: p.place.wikidata } : {}) } as any;
    const src: PinSource = p.routeId ? { kind: 'route', routeId: p.routeId, title: p.title ?? p.place.name, place } : { kind: 'place', place };
    await pinTo([boardId], src);
    n++;
  }
  return n;
}

export async function resetShared() { await commit(S.EMPTY_SHARED); }

export function useShared(): { s: S.SharedState; actor: AccountId; ready: boolean } {
  const [, setV] = useState(0);
  useEffect(() => {
    const f = () => setV((v) => v + 1);
    listeners.add(f);
    load().then(f).catch(() => {});
    return () => { listeners.delete(f); };
  }, []);
  return { s: state ?? S.EMPTY_SHARED, actor, ready: !!state };
}
