import { AccountId, Actor, CONTACT, CommunityState, PostComment, PostError, ReportReason, ids, monthOf, visible } from './communityPosts';

/**
 * Tips on community posts: short, useful notes about a public place ("park at the top car park",
 * "the track floods after rain"), one level of replies, never direct messages. The same rules are
 * enforced by the prepared server migration (post_comments in 20261225_community_posts.sql).
 *
 *  - only on approved posts the person can see (never on pending, hidden or blocked authors' posts)
 *  - 2–500 characters, no emails, phone numbers or links
 *  - at most 5 a minute and 50 a day per account
 *  - the author can delete their own; others can report (hidden for them at once, sent to the
 *    moderator; three reports hide it for everyone until a moderator looks); a moderator can remove
 *  - comments by explorers you blocked are hidden from you
 */
export const COMMENT_MAX = 500;
export const COMMENTS_PER_MINUTE = 5;
export const COMMENTS_PER_DAY = 50;

export interface CommentView {
  id: string;
  postId: string;
  parentId?: string;
  authorPublicId: string;
  authorName: string;
  /** empty for a deleted placeholder */
  text: string;
  month: string;
  mine: boolean;
  deleted: boolean;
  test?: boolean;
}
export interface Thread extends CommentView { replies: CommentView[] }

export function commentProblems(text: string): string[] {
  const c = text.trim();
  const out: string[] = [];
  if (c.length < 2) out.push('Write a tip of a few words');
  if (c.length > COMMENT_MAX) out.push(`Keep tips under ${COMMENT_MAX} characters`);
  if (CONTACT.test(c)) out.push('Leave out emails, phone numbers and links (no private messages here)');
  return out;
}

export function addComment(s: CommunityState, who: AccountId, postId: string, text: string, parentId?: string, now = Date.now()): { state: CommunityState; comment: PostComment } {
  const prof = s.profiles[who];
  if (!prof) throw new PostError('Choose an explorer name before adding a tip');
  if (!visible(s, who, postId)) throw new PostError('Tips can only be added to approved posts in your feed');
  const problems = commentProblems(text);
  if (problems.length) throw new PostError(problems[0]);
  const times = (s.commentTimes?.[who] ?? []).filter((t) => now - t < 86_400_000);
  if (times.filter((t) => now - t < 60_000).length >= COMMENTS_PER_MINUTE) throw new PostError('That’s 5 tips in a minute: take a breather and try again shortly');
  if (times.length >= COMMENTS_PER_DAY) throw new PostError('That’s the most tips for today: try again tomorrow');
  let parent: PostComment | undefined;
  if (parentId) {
    parent = (s.comments ?? []).find((c) => c.id === parentId);
    if (!parent || parent.postId !== postId || parent.status === 'removed') throw new PostError('That tip isn’t there any more');
  }
  const comment: PostComment = {
    id: `tip-${ids()}`, postId, ...(parent ? { parentId: parent.parentId ?? parent.id } : {}), account: who,
    authorPublicId: prof.publicId, authorName: prof.name, text: text.trim(), status: 'visible', createdAt: now,
  };
  return {
    state: { ...s, comments: [...(s.comments ?? []), comment], commentTimes: { ...(s.commentTimes ?? {}), [who]: [...times, now] } },
    comment,
  };
}

/** The author takes a tip back. With replies, a "deleted" placeholder keeps the thread readable. */
export function deleteComment(s: CommunityState, who: AccountId, id: string): CommunityState {
  const c = (s.comments ?? []).find((x) => x.id === id);
  if (!c || c.account !== who) throw new PostError('Only the author can delete a tip');
  const hasReplies = (s.comments ?? []).some((x) => x.parentId === id && x.status !== 'removed');
  const comments = hasReplies
    ? s.comments.map((x) => (x.id === id ? { ...x, status: 'deleted' as const, text: '' } : x))
    : s.comments.filter((x) => x.id !== id);
  return { ...s, comments, commentReports: (s.commentReports ?? []).filter((r) => hasReplies || r.comment !== id) };
}

/** One report per person; it leaves the reporter's view at once; three hide it until a moderator looks. */
export function reportComment(s: CommunityState, who: AccountId, id: string, reason: ReportReason): CommunityState {
  const c = (s.comments ?? []).find((x) => x.id === id);
  if (!c || c.status !== 'visible' || !visible(s, who, c.postId)) throw new PostError('That tip isn’t there any more');
  if (c.account === who) throw new PostError('You can delete your own tip instead');
  if ((s.commentReports ?? []).some((r) => r.comment === id && r.by === who)) throw new PostError('You’ve already reported this tip');
  const commentReports = [...(s.commentReports ?? []), { comment: id, by: who, reason }];
  const n = commentReports.filter((r) => r.comment === id).length;
  return { ...s, commentReports, comments: n >= 3 ? s.comments.map((x) => (x.id === id ? { ...x, status: 'hidden' as const } : x)) : s.comments };
}

/** A moderator removes a tip (gone for everyone) or keeps it (back for everyone, out of the queue). */
export function moderateComment(s: CommunityState, who: Actor, id: string, decision: 'removed' | 'kept'): CommunityState {
  if (who !== 'moderator') throw new PostError('Only a moderator can remove tips');
  return {
    ...s,
    comments: (s.comments ?? []).map((x) => (x.id !== id ? x : decision === 'removed' ? { ...x, status: 'removed' as const } : { ...x, status: x.status === 'hidden' ? 'visible' as const : x.status, reviewed: true })),
  };
}

/** The moderator's queue of tips: reported ones not yet looked at, most reported first. */
export function commentQueue(s: CommunityState, who: Actor): (PostComment & { reports: number; reasons: ReportReason[]; placeName: string })[] {
  if (who !== 'moderator') return [];
  const by = new Map<string, ReportReason[]>();
  for (const r of s.commentReports ?? []) by.set(r.comment, [...(by.get(r.comment) ?? []), r.reason]);
  return (s.comments ?? [])
    .filter((c) => by.has(c.id) && !c.reviewed && (c.status === 'visible' || c.status === 'hidden'))
    .map((c) => ({ ...c, reports: by.get(c.id)!.length, reasons: by.get(c.id)!, placeName: s.posts.find((p) => p.id === c.postId)?.place.name ?? 'a post' }))
    .sort((a, b) => b.reports - a.reports || b.createdAt - a.createdAt);
}

/**
 * The tips on a post as this reader sees them: threads oldest first, replies under each. Tips by
 * blocked explorers, tips this reader reported, hidden and removed tips are left out; a deleted tip
 * with replies shows as a placeholder. Nothing when the post isn't in the reader's feed.
 */
export function threadsFor(s: CommunityState, who: AccountId, postId: string): Thread[] {
  if (!visible(s, who, postId)) return [];
  const blocked = new Set(s.blocks[who] ?? []);
  const reported = new Set((s.commentReports ?? []).filter((r) => r.by === who).map((r) => r.comment));
  const shown = (c: PostComment) => (c.status === 'visible' || c.status === 'deleted') && !blocked.has(c.authorPublicId) && !reported.has(c.id);
  const v = (c: PostComment): CommentView => ({
    id: c.id, postId: c.postId, ...(c.parentId ? { parentId: c.parentId } : {}), authorPublicId: c.authorPublicId, authorName: c.status === 'deleted' ? '' : c.authorName,
    text: c.status === 'deleted' ? '' : c.text, month: monthOf(c.createdAt), mine: c.account === who && c.status !== 'deleted', deleted: c.status === 'deleted', ...(c.test ? { test: true } : {}),
  });
  const mine = (s.comments ?? []).filter((c) => c.postId === postId).sort((a, b) => a.createdAt - b.createdAt);
  return mine.filter((c) => !c.parentId && shown(c))
    .map((c) => ({ ...v(c), replies: mine.filter((r) => r.parentId === c.id && r.status === 'visible' && shown(r)).map(v) }))
    // a deleted tip whose replies are all gone (or hidden from this reader) has nothing left to show
    .filter((t) => !t.deleted || t.replies.length > 0);
}
