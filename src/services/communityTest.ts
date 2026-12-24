import { useEffect, useState } from 'react';
import * as C from '../core/communityPosts';
import { addTestPosts } from '../core/communitySeed';
import * as T from '../core/postComments';
import { kvGet, kvSet } from '../data/db';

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
const SEED_VERSION = 1;

let state: C.CommunityState | null = null;
let actor: C.Actor = 'explorer-a';
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());

async function load(): Promise<C.CommunityState> {
  if (!state) {
    // older saved states lack the comment fields: the defaults fill them in, nothing is dropped
    let s: C.CommunityState = { ...C.EMPTY_COMMUNITY, ...(await kvGet<C.CommunityState | null>(KEY, null)) };
    actor = await kvGet<C.Actor>(AS_KEY, 'explorer-a');
    if ((await kvGet<number>(SEED_KEY, 0)) < SEED_VERSION) {
      try {
        s = addTestPosts(s, (require('./communitySeed') as typeof import('./communitySeed')).testSeeds());
        await kvSet(KEY, s);
      } catch {}
      await kvSet(SEED_KEY, SEED_VERSION);
    }
    state = s;
  }
  return state;
}

async function commit(next: C.CommunityState) {
  state = next;
  await kvSet(KEY, next);
  emit();
}

/** Run a rule from core/communityPosts on the stored state and save the result. */
export async function act(fn: (s: C.CommunityState) => C.CommunityState): Promise<void> {
  await commit(fn(await load()));
}

export async function submit(draft: C.PostDraft): Promise<C.StoredPost> {
  const s = await load();
  if (actor === 'moderator') throw new C.PostError('Switch to a test explorer to post');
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
  await commit(C.EMPTY_COMMUNITY);
}

export function useCommunity(): { s: C.CommunityState; actor: C.Actor; ready: boolean } {
  const [, setV] = useState(0);
  useEffect(() => {
    const f = () => setV((v) => v + 1);
    listeners.add(f);
    load().then(f).catch(() => {});
    return () => { listeners.delete(f); };
  }, []);
  return { s: state ?? C.EMPTY_COMMUNITY, actor, ready: !!state };
}
