import * as C from '../communityPosts';

const place: C.PostPlace = { id: 'osm:n1', name: 'Second Valley', kind: 'beach', lonlat: [138.22, -35.51], verified: true };
const draft = (x: Partial<C.PostDraft> = {}): C.PostDraft => ({
  place, caption: 'Clear water and rock pools by the jetty.', photo: 'file:///p1.jpg', consentPublic: true, consentRoute: false, ...x,
});

function twoExplorers() {
  let s = C.setProfile(C.EMPTY_COMMUNITY, 'explorer-a', 'Coastal Kara');
  s = C.setProfile(s, 'explorer-b', 'Hills Wanderer');
  return s;
}

test('a post goes from A to the moderator to B’s feed, with no account or exact time', () => {
  let s = twoExplorers();
  const { state, post } = C.submitPost(s, 'explorer-a', draft(), Date.UTC(2026, 11, 24));
  s = state;
  expect(post.status).toBe('pending');
  expect(C.feedFor(s, 'explorer-b')).toEqual([]);
  expect(C.myPosts(s, 'explorer-a')[0].status).toBe('pending');
  expect(() => C.moderate(s, 'explorer-a', post.id, 'approved')).toThrow(/moderator/);
  expect(C.reviewQueue(s, 'moderator').map((p) => p.id)).toEqual([post.id]);
  s = C.moderate(s, 'moderator', post.id, 'approved');
  const seen = C.feedFor(s, 'explorer-b')[0];
  expect(seen.authorName).toBe('Coastal Kara');
  expect(seen.month).toBe('December 2026');
  expect(seen).not.toHaveProperty('account');
  expect(seen).not.toHaveProperty('createdAt');
  expect(seen.mine).toBe(false);
  expect(C.feedFor(s, 'explorer-a')[0].mine).toBe(true);
});

test('B saves and appreciates privately; A can’t see B’s saves', () => {
  let s = twoExplorers();
  const { state, post } = C.submitPost(s, 'explorer-a', draft());
  s = C.moderate(state, 'moderator', post.id, 'approved');
  s = C.toggleSave(s, 'explorer-b', post.id);
  s = C.toggleAppreciate(s, 'explorer-b', post.id);
  expect(C.savedFor(s, 'explorer-b').map((p) => p.id)).toEqual([post.id]);
  expect(C.savedFor(s, 'explorer-a')).toEqual([]);
  expect(C.feedFor(s, 'explorer-a')[0]).toMatchObject({ appreciations: 1, saved: false, appreciated: false });
  s = C.toggleSave(s, 'explorer-b', post.id);
  expect(C.savedFor(s, 'explorer-b')).toEqual([]);
});

test('report hides the post for the reporter and queues it; block hides an explorer; withdraw removes it everywhere', () => {
  let s = twoExplorers();
  const a = C.submitPost(s, 'explorer-a', draft());
  s = C.moderate(a.state, 'moderator', a.post.id, 'approved');
  s = C.toggleSave(s, 'explorer-b', a.post.id);
  s = C.report(s, 'explorer-b', a.post.id, 'not_this_place');
  expect(() => C.report(s, 'explorer-b', a.post.id, 'unsafe')).toThrow(/already/);
  expect(C.feedFor(s, 'explorer-b')).toEqual([]);
  expect(C.reviewQueue(s, 'moderator')[0]).toMatchObject({ id: a.post.id, reports: 1 });
  expect(C.feedFor(s, 'explorer-a')).toHaveLength(1); // still shown to others until reviewed or 3 reports

  const b = C.submitPost(s, 'explorer-a', draft({ caption: 'Sunset over the old jetty pylons.' }));
  s = C.moderate(b.state, 'moderator', b.post.id, 'approved');
  expect(C.feedFor(s, 'explorer-b').map((p) => p.id)).toEqual([b.post.id]);
  s = C.block(s, 'explorer-b', b.post.authorPublicId);
  expect(C.feedFor(s, 'explorer-b')).toEqual([]);
  expect(() => C.block(s, 'explorer-a', b.post.authorPublicId)).toThrow(/yourself/);
  s = C.unblockAll(s, 'explorer-b');
  expect(C.feedFor(s, 'explorer-b')).toHaveLength(1);

  expect(() => C.withdraw(s, 'explorer-b', a.post.id)).toThrow(/author/);
  s = C.withdraw(s, 'explorer-a', a.post.id);
  s = C.withdraw(s, 'explorer-a', b.post.id);
  expect(C.feedFor(s, 'explorer-b')).toEqual([]);
  expect(s.reports).toEqual([]);
  expect(s.saves['explorer-b']).toEqual([]);
});

test('drafts are checked like the server checks them', () => {
  expect(C.draftProblems(draft())).toEqual([]);
  expect(C.draftProblems(draft({ place: { ...place, verified: false } }))).toEqual([]); // a mapped public place is fine
  expect(C.draftProblems(draft({ photo: undefined }))).toContain('Add a photo, a route, or both');
  expect(C.draftProblems(draft({ caption: 'Call me on 0412 345 678 anytime' }))).toContain('Leave out emails, phone numbers and links');
  expect(C.draftProblems(draft({ caption: 'Lovely, see me@example.com for more' }))).toContain('Leave out emails, phone numbers and links');
  const route = { line: [[138.47, -35.23], [138.22, -35.51]] as [number, number][], from: 'Maslin Beach', to: 'Second Valley', km: 40 };
  expect(C.draftProblems(draft({ photo: undefined, route }))).toContain('Confirm the route is trimmed and safe to share');
  expect(C.draftProblems(draft({ photo: undefined, route, consentRoute: true }))).toEqual([]);
  expect(C.draftProblems(draft({ route: { ...route, from: ' ' }, consentRoute: true }))[0]).toMatch(/named public places/);
  expect(() => C.submitPost(C.EMPTY_COMMUNITY, 'explorer-a', draft())).toThrow(/explorer name/);
  expect(() => C.setProfile(C.EMPTY_COMMUNITY, 'explorer-a', 'me@example.com')).toThrow();
});

test('five posts a day at most', () => {
  let s = twoExplorers();
  for (let i = 0; i < 5; i++) s = C.submitPost(s, 'explorer-a', draft(), 1000 + i).state;
  expect(() => C.submitPost(s, 'explorer-a', draft(), 2000)).toThrow(/5 posts/);
  expect(() => C.submitPost(s, 'explorer-a', draft(), 1000 + 86_400_001)).not.toThrow();
});

test('posts can tag any named public place from the map, never an address or a home', () => {
  expect(C.publicKindFor('natural', 'beach')).toBe('beach');
  expect(C.publicKindFor('place', 'suburb')).toBe('area'); // Semaphore
  expect(C.publicKindFor('amenity', 'cafe')).toBe('cafe'); // Shelly's
  expect(C.publicKindFor('man_made', 'pier')).toBe('heritage'); // Semaphore Jetty
  expect(C.publicKindFor('shop', 'charity')).toBe('thrift');
  expect(C.publicKindFor('place', 'house')).toBeNull();
  expect(C.publicKindFor('building', 'house')).toBeNull();
  expect(C.publicKindFor('highway', 'residential')).toBeNull();
  expect(C.publicKindFor(undefined, 'beach')).toBeNull();
});
