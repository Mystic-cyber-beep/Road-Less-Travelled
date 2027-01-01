import { useEffect, useState } from 'react';
import * as C from '../core/communityPosts';
import { addTestPosts } from '../core/communitySeed';
import * as T from '../core/postComments';
import { kvGet, kvSet } from '../data/db';
import { onAccountChange } from '../state/accountChange';
import { asShared } from './photoSafety';

/**
 * The community feed's TEST backend: everything is stored on this phone, under two throwaway test
 * accounts and a test moderator, so the whole flow (post, review, see it in the other account's
 * feed, save, report, block, withdraw) can be used without a live server. Nothing is uploaded or
 * published. The live version needs the prepared migration (20261225_community_posts.sql) applied
 * with the owner's approval; its rules are the same and are tested with two real database accounts.
 */
const KEY = 'community:test:v1';
const AS_KEY = 'community:test:as';
/** bumped when the regional test posts change; the posts are added once per version (never duplicated) */
const SEED_KEY = 'community:test:seeded';
const SEED_VERSION = 6; // 6: Monkey Forest without its photo of visitors' faces; 5: an ordinary street; 4: a few words-only posts; 3: five drives with their real roads; 2: Victor Harbor, Italy (Florence, Siena) and Japan (Kyoto)

let state: C.CommunityState | null = null;
let actor: C.Actor = 'explorer-a';
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());

let loading: Promise<C.CommunityState> | null = null;
onAccountChange(async () => { await loading?.catch(() => {}); state = null; waiting = new Map(); actor = 'explorer-a'; await load(); emit(); });
/** Read once, however many screens ask at the same moment, so a late reader never puts back what was there before a change. */
const load = (): Promise<C.CommunityState> => (state ? Promise.resolve(state) : (loading ??= read().finally(() => { loading = null; })));
async function read(): Promise<C.CommunityState> {
  if (!state) {
    // older saved states lack the comment fields: the defaults fill them in, nothing is dropped
    let s: C.CommunityState = { ...C.EMPTY_COMMUNITY, ...(await kvGet<C.CommunityState | null>(KEY, null)) };
    actor = await kvGet<C.Actor>(AS_KEY, 'explorer-a');
    if ((await kvGet<number>(SEED_KEY, 0)) < SEED_VERSION) {
      try {
        s = { ...s, posts: s.posts.map((p) => { if (p.id !== 'test-seed-monkey-forest' || !p.photo) return p; const { photo, photoCredit, ...rest } = p; return rest; }) };
        s = addTestPosts(s, (require('./communitySeed') as typeof import('./communitySeed')).testSeeds());
        await kvSet(KEY, s);
      } catch {}
      await kvSet(SEED_KEY, SEED_VERSION);
    }
    // older posts without a region: from their own tagged public place (offline, from the catalogue)
    try {
      const { regionForTaggedPlace } = require('./postRegion') as typeof import('./postRegion');
      const b = C.backfillRegions(s, (place) => regionForTaggedPlace(place, null));
      if (b.filled) { s = b.state; await kvSet(KEY, s); }
    } catch {}
    // a road cut the old way isn't shown to anybody: it is left off until it has been cut again, one post at a time, with the Feed open meanwhile
    waiting = roads().oldRoads(s);
    state = waiting.size ? { ...s, posts: s.posts.map((p) => (waiting.has(p.id) ? roads().withoutRoad(p) : p)) } : s;
    if (waiting.size) mending = mend(waiting).catch(() => {});
  }
  return state;
}

/**
 * The rest (places outside the catalogue's regions): the public place's own address from the map,
 * a few at a time and slowly, never blocking start-up. Offline, they stay unknown and are retried
 * next time.
 */
let backfilling = false, planned = false;
/** Once, a little after a screen first shows the community: only reading the posts never starts a timer or goes online. */
function planBackfill() {
  if (planned) return;
  planned = true;
  setTimeout(() => { backfillOnline().catch(() => {}); }, 4000);
}
async function backfillOnline() {
  if (backfilling || !state) return;
  const todo = state.posts.filter((p) => !p.region).slice(0, 5);
  if (!todo.length) return;
  backfilling = true;
  try {
    const { reverseAddress } = require('./geocode') as typeof import('./geocode');
    const { regionFromAddress } = require('../core/postRegions') as typeof import('../core/postRegions');
    const found = new Map<string, NonNullable<ReturnType<typeof regionFromAddress>>>();
    for (const p of todo) {
      const a = await reverseAddress(p.place.lonlat).catch(() => null);
      const r = a ? regionFromAddress(a) : null;
      if (r) found.set(p.id, r);
    }
    if (found.size && state) await commit(C.backfillRegions(state, (place) => { const p = state!.posts.find((x) => x.place === place); return p ? found.get(p.id) : null; }).state);
  } finally { backfilling = false; }
}

async function commit(next: C.CommunityState) {
  state = next;
  await keep();
  emit();
}
const roads = () => require('./postRoads') as typeof import('./postRoads');
/** Posts whose road is still as it was: kept that way on the phone, and shown nowhere, until each has its new one. */
let waiting = new Map<string, C.StoredPost>(), mending: Promise<void> | null = null;
const keep = () => kvSet(KEY, waiting.size && state ? { ...state, posts: state.posts.map((p) => { const was = waiting.get(p.id); return was ? roads().withRoadOf(p, was) : p; }) } : state);
async function mend(these: Map<string, C.StoredPost>) {
  await roads().cutAgain([...these.values()], async (p) => {
    if (waiting !== these || !state) return false; // another account, or all of them gone
    these.delete(p.id);
    if (state.posts.some((x) => x.id === p.id)) await commit({ ...state, posts: state.posts.map((x) => (x.id === p.id ? roads().withRoadOf(x, p) : x)) });
    return true;
  });
}
/** When every old road has been cut again, or left as it is. */
export const roadsMended = async () => { await load(); await mending; };

/** Run a rule from core/communityPosts on the stored state and save the result. */
export async function act(fn: (s: C.CommunityState) => C.CommunityState): Promise<void> {
  await commit(fn(await load()));
}

export async function submit(draft: C.PostDraft): Promise<C.StoredPost> {
  const s = await load();
  if (actor === 'moderator') throw new C.PostError('Switch to a test explorer to post');
  const more = []; for (const p of draft.card?.photos ?? []) more.push({ ...p, uri: await asShared(p.uri) });
  draft = { ...draft, ...(draft.photo ? { photo: await asShared(draft.photo) } : {}), ...(draft.card ? { card: { ...draft.card, ...(more.length ? { photos: more } : {}) } } : {}) };
  let cur = s;
  if (!cur.profiles[actor]) cur = C.setProfile(cur, actor, C.TEST_ACCOUNTS[actor].defaultName);
  const { state: next, post } = C.submitPost(cur, actor, draft);
  await commit(next);
  return post;
}

/** Add a tip (or a reply) as the current test explorer. */
export async function addTip(postId: string, text: string, parentId?: string): Promise<void> {
  const s = await load();
  if (actor === 'moderator') throw new C.PostError('Switch to a test explorer to add a tip');
  let cur = s;
  if (!cur.profiles[actor]) cur = C.setProfile(cur, actor, C.TEST_ACCOUNTS[actor].defaultName);
  await commit(T.addComment(cur, actor, postId, text, parentId).state);
}

/** Put the regional test posts (South Australia, Bali, Croatia) back, e.g. after a reset. */
export async function addRegionalTestPosts(): Promise<void> {
  const seeds = (require('./communitySeed') as typeof import('./communitySeed')).testSeeds();
  await commit(addTestPosts(await load(), seeds));
}

export async function setActor(a: C.Actor): Promise<void> {
  await load();
  actor = a;
  await kvSet(AS_KEY, a);
  emit();
}
export const currentActor = () => actor;
/** The stored test community (for features built on it, such as the photo of the week). */
export const communityState = () => load();

/** Delete every test post, save, report and block (the test accounts start again). */
export async function resetTestCommunity(): Promise<void> {
  waiting = new Map();
  await commit(C.EMPTY_COMMUNITY);
}

export function useCommunity(): { s: C.CommunityState; actor: C.Actor; ready: boolean } {
  const [, setV] = useState(0);
  useEffect(() => {
    const f = () => setV((v) => v + 1);
    listeners.add(f);
    load().then(() => { f(); planBackfill(); }).catch(() => {});
    return () => { listeners.delete(f); };
  }, []);
  return { s: state ?? C.EMPTY_COMMUNITY, actor, ready: !!state };
}
