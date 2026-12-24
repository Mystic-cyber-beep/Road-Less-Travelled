import * as C from '../communityPosts';
import * as T from '../postComments';

const place: C.PostPlace = { id: 'osm:n1', name: 'Second Valley', kind: 'beach', lonlat: [138.22, -35.51], verified: true };
const NOW = Date.UTC(2026, 11, 24, 3);

function setup() {
  let s = C.setProfile(C.EMPTY_COMMUNITY, 'explorer-a', 'Coastal Kara');
  s = C.setProfile(s, 'explorer-b', 'Hills Wanderer');
  const { state, post } = C.submitPost(s, 'explorer-a', { place, caption: 'Clear water and rock pools by the jetty.', photo: 'file:///p.jpg', consentPublic: true, consentRoute: false }, NOW);
  return { s: state, postId: post.id };
}

test('tips only on approved posts in your feed', () => {
  const { s, postId } = setup();
  expect(() => T.addComment(s, 'explorer-b', postId, 'Park up the hill.', undefined, NOW)).toThrow(/approved posts/);
  const ok = C.moderate(s, 'moderator', postId, 'approved');
  expect(() => T.addComment(ok, 'explorer-b', postId, 'Park up the hill.', undefined, NOW)).not.toThrow();
});

test('a thread with one level of replies, persisted in state and shown in order', () => {
  let { s, postId } = setup();
  s = C.moderate(s, 'moderator', postId, 'approved');
  const a = T.addComment(s, 'explorer-b', postId, 'The car park fills early on weekends.', undefined, NOW);
  s = a.state;
  const r1 = T.addComment(s, 'explorer-a', postId, 'Thanks, good to know.', a.comment.id, NOW + 1000);
  s = r1.state;
  // a reply to a reply joins the same thread (one level only)
  const r2 = T.addComment(s, 'explorer-b', postId, 'And bring reef shoes.', r1.comment.id, NOW + 2000);
  s = r2.state;
  expect(r2.comment.parentId).toBe(a.comment.id);
  const th = T.threadsFor(s, 'explorer-a', postId);
  expect(th).toHaveLength(1);
  expect(th[0].authorName).toBe('Hills Wanderer');
  expect(th[0].replies.map((x) => x.text)).toEqual(['Thanks, good to know.', 'And bring reef shoes.']);
  expect(th[0]).not.toHaveProperty('account');
  expect(th[0]).not.toHaveProperty('createdAt');
  expect(C.feedFor(s, 'explorer-a')[0].tips).toBe(3);
  // JSON round trip (the test backend stores state as JSON)
  expect(T.threadsFor(JSON.parse(JSON.stringify(s)), 'explorer-a', postId)).toEqual(th);
});

test('length, contact details and rate limits', () => {
  let { s, postId } = setup();
  s = C.moderate(s, 'moderator', postId, 'approved');
  expect(() => T.addComment(s, 'explorer-b', postId, 'x', undefined, NOW)).toThrow(/few words/);
  expect(() => T.addComment(s, 'explorer-b', postId, 'a'.repeat(501), undefined, NOW)).toThrow(/500/);
  expect(() => T.addComment(s, 'explorer-b', postId, 'message me on me@example.com', undefined, NOW)).toThrow(/emails/);
  expect(() => T.addComment(s, 'explorer-b', postId, 'see https://example.com', undefined, NOW)).toThrow(/links/);
  for (let i = 0; i < 5; i++) s = T.addComment(s, 'explorer-b', postId, `Tip number ${i}`, undefined, NOW + i * 1000).state;
  expect(() => T.addComment(s, 'explorer-b', postId, 'One more tip', undefined, NOW + 6000)).toThrow(/5 tips in a minute/);
  // a different account isn't limited by B's tips, and B can carry on a minute later
  expect(() => T.addComment(s, 'explorer-a', postId, 'My first tip', undefined, NOW + 6000)).not.toThrow();
  expect(() => T.addComment(s, 'explorer-b', postId, 'One more tip', undefined, NOW + 61_000)).not.toThrow();
  // deleting doesn't reset the limit
  const last = s.comments[s.comments.length - 1];
  const del = T.deleteComment(s, 'explorer-b', last.id);
  expect(() => T.addComment(del, 'explorer-b', postId, 'Sneaky extra', undefined, NOW + 7000)).toThrow(/5 tips in a minute/);
});

test('author deletes; with replies a placeholder keeps the thread', () => {
  let { s, postId } = setup();
  s = C.moderate(s, 'moderator', postId, 'approved');
  const a = T.addComment(s, 'explorer-b', postId, 'Watch for the tide.', undefined, NOW);
  const solo = T.addComment(a.state, 'explorer-b', postId, 'Kiosk opens at 9.', undefined, NOW + 1);
  s = T.addComment(solo.state, 'explorer-a', postId, 'Thanks!', a.comment.id, NOW + 2).state;
  expect(() => T.deleteComment(s, 'explorer-a', a.comment.id)).toThrow(/author/);
  s = T.deleteComment(s, 'explorer-b', solo.comment.id);
  s = T.deleteComment(s, 'explorer-b', a.comment.id);
  const th = T.threadsFor(s, 'explorer-a', postId);
  expect(th).toHaveLength(1);
  expect(th[0]).toMatchObject({ deleted: true, text: '', authorName: '' });
  expect(th[0].replies.map((r) => r.text)).toEqual(['Thanks!']);
});

test('report hides for the reporter and queues for the moderator, who can remove or keep', () => {
  let { s, postId } = setup();
  s = C.moderate(s, 'moderator', postId, 'approved');
  const a = T.addComment(s, 'explorer-b', postId, 'Climb the fence for a better view.', undefined, NOW);
  s = a.state;
  expect(() => T.reportComment(s, 'explorer-b', a.comment.id, 'unsafe')).toThrow(/delete your own/);
  s = T.reportComment(s, 'explorer-a', a.comment.id, 'unsafe');
  expect(() => T.reportComment(s, 'explorer-a', a.comment.id, 'unsafe')).toThrow(/already/);
  expect(T.threadsFor(s, 'explorer-a', postId)).toEqual([]);
  expect(T.threadsFor(s, 'explorer-b', postId)).toHaveLength(1);
  expect(T.commentQueue(s, 'explorer-a')).toEqual([]);
  const q = T.commentQueue(s, 'moderator');
  expect(q.map((c) => [c.id, c.reports, c.placeName])).toEqual([[a.comment.id, 1, 'Second Valley']]);
  expect(() => T.moderateComment(s, 'explorer-a', a.comment.id, 'removed')).toThrow(/moderator/);
  const kept = T.moderateComment(s, 'moderator', a.comment.id, 'kept');
  expect(T.commentQueue(kept, 'moderator')).toEqual([]);
  s = T.moderateComment(s, 'moderator', a.comment.id, 'removed');
  expect(T.threadsFor(s, 'explorer-b', postId)).toEqual([]);
  expect(T.commentQueue(s, 'moderator')).toEqual([]);
  expect(C.feedFor(s, 'explorer-b')[0].tips).toBe(0);
});

test('blocked explorers’ tips are hidden; withdrawing a post removes its tips', () => {
  let { s, postId } = setup();
  s = C.moderate(s, 'moderator', postId, 'approved');
  s = T.addComment(s, 'explorer-b', postId, 'Low tide is best for the pools.', undefined, NOW).state;
  const bId = s.profiles['explorer-b']!.publicId;
  s = C.block(s, 'explorer-a', bId);
  expect(T.threadsFor(s, 'explorer-a', postId)).toEqual([]);
  expect(C.feedFor(s, 'explorer-a')[0].tips).toBe(0);
  s = C.withdraw(s, 'explorer-a', postId);
  expect(s.comments).toEqual([]);
  expect(T.threadsFor(s, 'explorer-b', postId)).toEqual([]);
});

test('state saved by an older build (no comment fields) still works', () => {
  const { s, postId } = setup();
  const { comments, commentReports, commentTimes, ...old } = C.moderate(s, 'moderator', postId, 'approved');
  const loaded = { ...C.EMPTY_COMMUNITY, ...old } as C.CommunityState;
  expect(C.feedFor(loaded, 'explorer-b')[0].tips).toBe(0);
  expect(T.addComment(loaded, 'explorer-b', postId, 'Still works.', undefined, NOW).state.comments).toHaveLength(1);
  // even without the defaults merged in
  expect(C.feedFor(old as unknown as C.CommunityState, 'explorer-b')[0].tips).toBe(0);
});
