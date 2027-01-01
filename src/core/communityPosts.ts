import { LonLat } from './geo';
import { PlaceKind } from './places';
import type { PostRegion } from './postRegions';

/**
 * The community feed's rules, shared by the on-phone test backend and mirrored exactly by the
 * prepared server migration (supabase/migrations/20261225_community_posts.sql, tested with two
 * accounts in supabase/tests/rls_posts_test.sql).
 *
 * A post is about a real public place: a named public place from the map is required (a beach,
 * park, café, town and so on; never an address or a home), with a photo, a
 * route the author trimmed (starting and ending at named public places), or both, and a short
 * story. Posts wait for a moderator. Readers see an explorer name and the month, never an account,
 * an email, an exact time, a home, live location or a raw journey.
 */
export type AccountId = 'explorer-a' | 'explorer-b';
export type Actor = AccountId | 'moderator';
export const TEST_ACCOUNTS: Record<AccountId, { label: string; defaultName: string }> = {
  'explorer-a': { label: 'Test explorer A', defaultName: 'Maya (test)' },
  'explorer-b': { label: 'Test explorer B', defaultName: 'Tom (test)' },
};

/** What a post can be about: the app's place kinds, plus a named town, suburb or island ('area'). */
export type PostKind = PlaceKind | 'area';
export const POST_KINDS: PostKind[] = ['lookout', 'waterfall', 'beach', 'picnic', 'reserve', 'camp', 'garden', 'heritage', 'scenic', 'thrift', 'cafe', 'market', 'farm', 'area'];

/**
 * The public kind of a map search result (OpenStreetMap key and value), or null when it could be a
 * home, an address or something private. Only these can be tagged in a post.
 */
export function publicKindFor(key: string | undefined, value: string | undefined): PostKind | null {
  const v = (value ?? '').toLowerCase();
  switch ((key ?? '').toLowerCase()) {
    case 'natural':
      if (v === 'beach' || v === 'bay' || v === 'coastline') return 'beach';
      if (['peak', 'cliff', 'cape', 'ridge', 'saddle', 'rock', 'gorge', 'valley'].includes(v)) return 'lookout';
      if (v === 'waterfall') return 'waterfall';
      if (['wood', 'heath', 'wetland', 'scrub', 'water', 'spring', 'cave_entrance'].includes(v)) return 'reserve';
      return null;
    case 'waterway':
      return v === 'waterfall' ? 'waterfall' : null;
    case 'leisure':
      if (v === 'beach_resort') return 'beach';
      if (v === 'nature_reserve') return 'reserve';
      if (v === 'garden') return 'garden';
      if (['park', 'marina', 'common', 'recreation_ground', 'dog_park', 'playground'].includes(v)) return 'picnic';
      if (v === 'picnic_table') return 'picnic';
      return null;
    case 'boundary':
      return v === 'national_park' || v === 'protected_area' ? 'reserve' : null;
    case 'tourism':
      if (v === 'viewpoint') return 'lookout';
      if (v === 'picnic_site') return 'picnic';
      if (v === 'camp_site' || v === 'caravan_site') return 'camp';
      if (['attraction', 'museum', 'gallery', 'artwork', 'zoo', 'aquarium', 'theme_park'].includes(v)) return 'heritage';
      return null;
    case 'historic':
      return 'heritage';
    case 'man_made':
      if (['pier', 'lighthouse', 'jetty', 'breakwater', 'tower', 'observatory'].includes(v)) return v === 'tower' || v === 'observatory' ? 'lookout' : 'heritage';
      return null;
    case 'amenity':
      if (['cafe', 'restaurant', 'ice_cream', 'pub', 'biergarten', 'food_court'].includes(v)) return 'cafe';
      if (v === 'marketplace') return 'market';
      return null;
    case 'shop':
      if (v === 'charity' || v === 'second_hand' || v === 'antiques') return 'thrift';
      if (v === 'farm') return 'farm';
      if (['bakery', 'deli', 'coffee', 'confectionery', 'chocolate'].includes(v)) return 'cafe';
      return null;
    case 'place':
      return ['city', 'town', 'village', 'suburb', 'quarter', 'neighbourhood', 'hamlet', 'locality', 'island', 'islet'].includes(v) ? 'area' : null;
    default:
      return null;
  }
}

const POST_KIND_INFO: Record<'area', { label: string; color: string; icon: string }> = {
  area: { label: 'Town or area', color: '#6B7F5C', icon: 'business' },
};
/** Label, colour and icon for a post's place kind. */
export function postKindInfo(kind: PostKind): { label: string; color: string; icon: string } {
  if (kind === 'area') return POST_KIND_INFO.area;
  const k = (require('./places') as typeof import('./places')).PLACE_KINDS[kind];
  return { label: k.label, color: k.color, icon: k.icon };
}
export type ReportReason = 'private' | 'unsafe' | 'closed' | 'inappropriate' | 'not_this_place' | 'other';
export const REPORT_REASONS: Record<ReportReason, string> = {
  private: 'Shows private property or someone’s home',
  unsafe: 'Unsafe or illegal access',
  closed: 'Closed or no longer there',
  inappropriate: 'Inappropriate photo or words',
  not_this_place: 'Not this place',
  other: 'Something else',
};

/**
 * verified: independently confirmed (reviewed, on Wikidata or an official site). Places straight
 * from the map can be tagged too: the moderator sees which is which, and readers see "Mapped".
 */
export interface PostPlace { id: string; name: string; kind: PostKind; lonlat: LonLat; verified: boolean; detail?: string }
/** What a trip's postcard adds to its photo. No day, no time: the month is on the post already. */
export interface PostCard {
  /** "16 km" and "I'd never driven before"; null when the road was left off */
  figure: string | null; tail: string | null;
  /** the line they wrote, or empty */
  line: string;
  way: LonLat[][]; fresh: LonLat[][];
  /** how they went; older posts don't say */
  by?: 'car' | 'walk';
  /** the tagged public place */
  at: LonLat;
  /** up to three more */
  photos?: { uri: string; ratio: number }[];
}
export interface PostDraft {
  place: PostPlace;
  caption: string;
  /** the photo's file on the phone, already re-encoded without location data */
  photo?: string;
  photoCredit?: string;
  /** the photo's own shape, width over height, so it is never cropped. Older posts have none and are measured when shown */
  photoRatio?: number;
  /** the postcard this photo came on, when it came from a trip. The lines have home, the start and the end cut out already */
  card?: PostCard;
  /** a route the author trimmed: from and to are named public places */
  route?: { line: LonLat[]; from: string; to: string; km: number };
  /** the trip its road is from: stays with the author's own copy, so the road can be cut again. No reader or moderator is ever given it */
  trip?: string;
  consentPublic: boolean;
  consentRoute: boolean;
  /**
   * The tagged place's region (country → admin region → destination), worked out from the place
   * itself when it was tagged: never from where the author lives or posted from. Older posts have none.
   */
  region?: PostRegion;
  /** optional: the author asks for the photo to be considered for the Home "Photo of the week" */
  featureConsent?: boolean;
  /** optional: the author confirms the photo is theirs (or they have the rights) to be featured and credited */
  rightsConfirmed?: boolean;
}

/** The way a road is cut now: circles only this phone could undo, whole squares of the ground left out, a road begun at a turn, no gap drawn as a road, long stops hidden (core/hidden.ts). */
export const CUT = 3;
export interface Profile { publicId: string; name: string; bio?: string }
export interface StoredPost extends Omit<PostDraft, 'consentPublic' | 'consentRoute'> {
  id: string;
  account: AccountId;
  authorPublicId: string;
  authorName: string;
  status: 'pending' | 'approved' | 'rejected' | 'hidden';
  decisionNote?: string;
  createdAt: number;
  /** how what is hidden was cut out of its road (services/postRoads.ts). None: an older way that gave too much away, to be cut again before anybody sees it */
  cut?: number;
  /** a clearly labelled TEST post seeded by the app (never a real member's post) */
  test?: boolean;
}

/**
 * A tip on a public post: one level of replies (a reply to a reply joins the same thread), no
 * direct messages. Readers see an explorer name and the month, never the account or exact time.
 * 'deleted': the author took it back but it has replies, so a placeholder keeps the thread readable.
 * 'removed': a moderator took it down. 'hidden': three reports, until a moderator looks.
 */
export interface PostComment {
  id: string;
  postId: string;
  parentId?: string;
  account: AccountId;
  authorPublicId: string;
  authorName: string;
  text: string;
  status: 'visible' | 'hidden' | 'deleted' | 'removed';
  /** a moderator looked at its reports and kept it */
  reviewed?: boolean;
  createdAt: number;
  test?: boolean;
}
export interface CommunityState {
  profiles: Partial<Record<AccountId, Profile>>;
  posts: StoredPost[];
  saves: Partial<Record<AccountId, string[]>>;
  appreciations: Record<string, AccountId[]>;
  reports: { post: string; by: AccountId; reason: ReportReason }[];
  blocks: Partial<Record<AccountId, string[]>>;
  comments: PostComment[];
  commentReports: { comment: string; by: AccountId; reason: ReportReason }[];
  /** when each account last commented (for the rate limit; kept when a comment is deleted) */
  commentTimes: Partial<Record<AccountId, number[]>>;
}
export const EMPTY_COMMUNITY: CommunityState = { profiles: {}, posts: [], saves: {}, appreciations: {}, reports: [], blocks: {}, comments: [], commentReports: [], commentTimes: {} };

/** For a list somebody else looks through: without which trip it came from. */
export function forShowing<P extends StoredPost | null>(p: P): P { if (!p) return p; const { trip, cut, ...rest } = p; return rest as P; }
/** What a reader sees: no account, no exact time. */
export interface FeedPost extends Omit<StoredPost, 'account' | 'createdAt' | 'trip' | 'cut'> { month: string; appreciations: number; appreciated: boolean; saved: boolean; mine: boolean; reportedByMe: boolean; tips: number }

export class PostError extends Error {}

export const CONTACT = /[\w.+-]+@[\w-]+\.[\w.]+|https?:\/\/|www\.|(\+?\d[\d ()-]{7,}\d)/i;

/** Everything wrong with a draft, in plain words (empty when it can be submitted). */
export function draftProblems(d: PostDraft): string[] {
  const out: string[] = [];
  if (!d.place?.id) out.push('Tag the public place this is about');
  else if (!POST_KINDS.includes(d.place.kind)) out.push('Only public places can be tagged');
  const c = d.caption.trim();
  if (c.length < 10) out.push('Write a few words about where you went and what you found (10 characters or more)');
  if (c.length > 500) out.push('Keep the story under 500 characters');
  if (CONTACT.test(c)) out.push('Leave out emails, phone numbers and links');
  if (!d.photo && !d.route) out.push('Add a photo, a route, or both');
  if (d.route) {
    if (d.route.line.length < 2 || d.route.line.length > 400) out.push('The route needs between 2 and 400 points');
    if (!d.route.from?.trim() || !d.route.to?.trim()) out.push('A route must start and finish at named public places');
    if (!d.consentRoute) out.push('Confirm the route is trimmed and safe to share');
  }
  if (!d.consentPublic) out.push('Confirm you’re happy for this to be shown to other members');
  return out;
}

export const monthOf = (t: number) => new Date(t).toLocaleDateString('en-AU', { month: 'long', year: 'numeric' });
export const ids = (n = 16) => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('');

export function setProfile(s: CommunityState, who: AccountId, name: string, bio?: string): CommunityState {
  const n = name.trim();
  if (n.length < 2 || n.length > 30 || /@|https?:\/\//i.test(n)) throw new PostError('Choose an explorer name of 2–30 characters (not an email or link)');
  const prev = s.profiles[who];
  return { ...s, profiles: { ...s.profiles, [who]: { publicId: prev?.publicId ?? `p-${ids()}`, name: n, ...(bio?.trim() ? { bio: bio.trim().slice(0, 160) } : {}) } } };
}

export function submitPost(s: CommunityState, who: AccountId, d: PostDraft, now = Date.now()): { state: CommunityState; post: StoredPost } {
  const prof = s.profiles[who];
  if (!prof) throw new PostError('Choose an explorer name before posting');
  const problems = draftProblems(d);
  if (problems.length) throw new PostError(problems[0]);
  if (s.posts.filter((p) => p.account === who && now - p.createdAt < 86_400_000).length >= 5) throw new PostError('That’s 5 posts today: try again tomorrow');
  const post: StoredPost = {
    id: `post-${ids()}`, account: who, authorPublicId: prof.publicId, authorName: prof.name,
    place: d.place, caption: d.caption.trim(), ...(d.photo ? { photo: d.photo, photoCredit: d.photoCredit, ...(d.photoRatio && Number.isFinite(d.photoRatio) && d.photoRatio > 0 ? { photoRatio: +d.photoRatio.toFixed(3) } : {}) } : {}),
    ...(d.card ? { card: { ...d.card, photos: d.card.photos?.slice(0, 3) } } : {}),
    ...(d.route ? { route: { ...d.route, from: d.route.from.trim(), to: d.route.to.trim() } } : {}),
    ...(d.region ? { region: d.region } : {}),
    ...(d.trip ? { trip: d.trip } : {}), cut: CUT,
    status: 'pending', createdAt: now,
  };
  return { state: { ...s, posts: [post, ...s.posts] }, post };
}

export function moderate(s: CommunityState, who: Actor, postId: string, decision: 'approved' | 'rejected', note?: string): CommunityState {
  if (who !== 'moderator') throw new PostError('Only a moderator can approve or reject posts');
  return { ...s, posts: s.posts.map((p) => (p.id === postId ? { ...p, status: decision, ...(note ? { decisionNote: note.slice(0, 300) } : {}) } : p)) };
}

/** The moderator's queue: waiting posts first, then reported ones. */
export function reviewQueue(s: CommunityState, who: Actor): (StoredPost & { reports: number })[] {
  if (who !== 'moderator') return [];
  const reports = (id: string) => s.reports.filter((r) => r.post === id).length;
  return s.posts.filter((p) => p.status === 'pending' || p.status === 'hidden' || (p.status === 'approved' && reports(p.id) > 0))
    .map(({ trip, ...p }) => ({ ...p, reports: reports(p.id) }))
    .sort((a, b) => (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1) || b.createdAt - a.createdAt);
}

/** How many tips each post shows this reader (blocked authors, reports and removals left out). */
function tipCounts(s: CommunityState, who: AccountId): Map<string, number> {
  const blocked = new Set(s.blocks[who] ?? []);
  const reported = new Set((s.commentReports ?? []).filter((r) => r.by === who).map((r) => r.comment));
  const n = new Map<string, number>();
  for (const c of s.comments ?? []) {
    if (c.status !== 'visible' || blocked.has(c.authorPublicId) || reported.has(c.id)) continue;
    n.set(c.postId, (n.get(c.postId) ?? 0) + 1);
  }
  return n;
}

function view(s: CommunityState, who: AccountId, p: StoredPost, tips?: Map<string, number>, reported?: Set<string>): FeedPost {
  const { account, createdAt, trip, cut, ...rest } = p;
  const ap = s.appreciations[p.id] ?? [];
  return {
    ...rest, month: monthOf(createdAt), appreciations: ap.length, appreciated: ap.includes(who),
    saved: (s.saves[who] ?? []).includes(p.id), mine: account === who,
    reportedByMe: reported ? reported.has(p.id) : s.reports.some((r) => r.post === p.id && r.by === who),
    tips: (tips ?? tipCounts(s, who)).get(p.id) ?? 0,
  };
}

/** Approved posts from everyone except explorers you blocked or posts you reported; newest first. */
export function feedFor(s: CommunityState, who: AccountId): FeedPost[] {
  const blocked = new Set(s.blocks[who] ?? []);
  const reported = new Set(s.reports.filter((r) => r.by === who).map((r) => r.post));
  const tips = tipCounts(s, who);
  return s.posts
    .filter((p) => p.status === 'approved' && !blocked.has(p.authorPublicId) && !reported.has(p.id))
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((p) => view(s, who, p, tips, reported));
}
/** Has this person reported it, or blocked whoever wrote it? */
export const hiddenFrom = (s: Pick<CommunityState, 'reports' | 'blocks'>, who: AccountId, p: { id: string; authorPublicId?: string }) =>
  !!s.reports?.some((r) => r.by === who && r.post === p.id) || !!(p.authorPublicId && s.blocks?.[who]?.includes(p.authorPublicId));
export const savedFor = (s: CommunityState, who: AccountId) => feedFor(s, who).filter((p) => p.saved);
/** Your own posts in every state, so you can see what's waiting, approved, hidden or turned down. */
export const myPosts = (s: CommunityState, who: AccountId) => {
  const tips = tipCounts(s, who);
  return s.posts.filter((p) => p.account === who).map((p) => view(s, who, p, tips));
};

export const visible = (s: CommunityState, who: AccountId, postId: string) => feedFor(s, who).some((p) => p.id === postId);

export function toggleSave(s: CommunityState, who: AccountId, postId: string): CommunityState {
  const cur = s.saves[who] ?? [];
  if (cur.includes(postId)) return { ...s, saves: { ...s.saves, [who]: cur.filter((x) => x !== postId) } };
  if (!visible(s, who, postId)) throw new PostError('Only posts in your feed can be saved');
  return { ...s, saves: { ...s.saves, [who]: [...cur, postId] } };
}

export function toggleAppreciate(s: CommunityState, who: AccountId, postId: string): CommunityState {
  const cur = s.appreciations[postId] ?? [];
  if (cur.includes(who)) return { ...s, appreciations: { ...s.appreciations, [postId]: cur.filter((x) => x !== who) } };
  if (!visible(s, who, postId)) throw new PostError('Only posts in your feed can be appreciated');
  return { ...s, appreciations: { ...s.appreciations, [postId]: [...cur, who] } };
}

/** One report per person; three hide the post until a moderator looks. It leaves the reporter's feed at once. */
export function report(s: CommunityState, who: AccountId, postId: string, reason: ReportReason): CommunityState {
  if (s.reports.some((r) => r.post === postId && r.by === who)) throw new PostError('You’ve already reported this post');
  if (!visible(s, who, postId)) throw new PostError('Only posts in your feed can be reported');
  const reports = [...s.reports, { post: postId, by: who, reason }];
  const n = reports.filter((r) => r.post === postId).length;
  return { ...s, reports, posts: n >= 3 ? s.posts.map((p) => (p.id === postId && p.status === 'approved' ? { ...p, status: 'hidden' } : p)) : s.posts };
}

export function block(s: CommunityState, who: AccountId, authorPublicId: string): CommunityState {
  if (s.profiles[who]?.publicId === authorPublicId) throw new PostError('You can’t block yourself');
  const cur = s.blocks[who] ?? [];
  return cur.includes(authorPublicId) ? s : { ...s, blocks: { ...s.blocks, [who]: [...cur, authorPublicId] } };
}
export function unblockAll(s: CommunityState, who: AccountId): CommunityState {
  return { ...s, blocks: { ...s.blocks, [who]: [] } };
}

/** The author removes a post: gone from every feed, with its saves, appreciations and reports. */
export function withdraw(s: CommunityState, who: AccountId, postId: string): CommunityState {
  const p = s.posts.find((x) => x.id === postId);
  if (!p || p.account !== who) throw new PostError('Only the author can withdraw a post');
  const saves = Object.fromEntries(Object.entries(s.saves).map(([k, v]) => [k, (v ?? []).filter((x) => x !== postId)]));
  const { [postId]: _, ...appreciations } = s.appreciations;
  const gone = new Set((s.comments ?? []).filter((c) => c.postId === postId).map((c) => c.id));
  return {
    ...s, posts: s.posts.filter((x) => x.id !== postId), saves, appreciations, reports: s.reports.filter((r) => r.post !== postId),
    comments: (s.comments ?? []).filter((c) => !gone.has(c.id)), commentReports: (s.commentReports ?? []).filter((r) => !gone.has(r.comment)),
  };
}

/**
 * Older posts saved before regions existed: give them the region of their own TAGGED PUBLIC PLACE
 * (never the poster's location). Everything else about each post (id, likes, saves, pins) is kept;
 * a post whose place can't be placed stays unknown and is tried again later.
 */
export function backfillRegions(s: CommunityState, regionFor: (place: PostPlace) => PostRegion | null | undefined): { state: CommunityState; filled: number } {
  let filled = 0;
  const posts = s.posts.map((p) => {
    if (p.region) return p;
    const r = regionFor(p.place);
    if (!r) return p;
    filled++;
    return { ...p, region: r };
  });
  return filled ? { state: { ...s, posts }, filled } : { state: s, filled: 0 };
}
