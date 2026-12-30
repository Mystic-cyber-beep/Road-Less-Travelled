import { AccountId, CommunityState, PostComment, PostPlace, StoredPost, TEST_ACCOUNTS, setProfile } from './communityPosts';
import type { PostRegion } from './postRegions';

/**
 * Clearly labelled TEST posts for trying the regional feed: real public places, captions written
 * for the test, photos only from the app's own licensed sources (the place's reviewed or Commons
 * photo, credited), or none. They carry `test: true`, are shown with a "Test post" tag, are
 * authored by the two throwaway test explorers, and never pretend to be members' posts.
 */
export interface SeedPost {
  key: string;
  account: AccountId;
  place: PostPlace;
  caption: string;
  photo?: 'place-photo';
  photoCredit?: string;
  region?: PostRegion | null;
  /** a drive: the real public road (never a person's own trip) */
  route?: StoredPost['route'];
  /** how many days ago (so the months shown are plausible and the order is stable) */
  daysAgo: number;
  tips?: { key: string; account: AccountId; text: string; replyTo?: string; minutesAfter: number }[];
}

export const seedId = (key: string) => `test-seed-${key}`;

/** Adds the seed posts (approved) and their tips; posts already there are left alone, so it is safe to run twice. */
export function addTestPosts(s: CommunityState, seeds: SeedPost[], now = Date.now()): CommunityState {
  let st = s;
  for (const a of Object.keys(TEST_ACCOUNTS) as AccountId[]) if (!st.profiles[a]) st = setProfile(st, a, TEST_ACCOUNTS[a].defaultName);
  const have = new Set(st.posts.map((p) => p.id));
  const posts: StoredPost[] = [];
  const comments: PostComment[] = [];
  for (const x of seeds) {
    const id = seedId(x.key);
    if (have.has(id)) continue;
    const prof = st.profiles[x.account]!;
    const at = now - x.daysAgo * 86_400_000;
    posts.push({
      id, account: x.account, authorPublicId: prof.publicId, authorName: prof.name, place: x.place, caption: x.caption,
      ...(x.photo ? { photo: x.photo, photoCredit: x.photoCredit } : {}), ...(x.region ? { region: x.region } : {}), ...(x.route ? { route: x.route } : {}),
      status: 'approved', createdAt: at, test: true,
    });
    for (const c of x.tips ?? []) {
      const p = st.profiles[c.account]!;
      comments.push({
        id: `${id}-${c.key}`, postId: id, ...(c.replyTo ? { parentId: `${id}-${c.replyTo}` } : {}), account: c.account, authorPublicId: p.publicId,
        authorName: p.name, text: c.text, status: 'visible', createdAt: at + c.minutesAfter * 60_000, test: true,
      });
    }
  }
  if (!posts.length) return st;
  return { ...st, posts: [...st.posts, ...posts].sort((a, b) => b.createdAt - a.createdAt), comments: [...(st.comments ?? []), ...comments] };
}
