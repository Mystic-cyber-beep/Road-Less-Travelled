/**
 * Photo of the week on the phone (test mode): two test explorers and the test moderator, stored
 * like the rest of the test community. Nothing is sent anywhere.
 */
const fetchSpy = jest.fn(async () => { throw new Error('offline'); });

function fresh() {
  require('expo-sqlite').__resetAll();
  jest.resetModules();
  (globalThis as any).fetch = fetchSpy;
  const C = require('../../core/communityPosts') as typeof import('../../core/communityPosts');
  const community = require('../communityTest') as typeof import('../communityTest');
  const sp = require('../spotlight') as typeof import('../spotlight');
  return { C, community, sp };
}
const place = { id: 'osm:n383963968', name: 'Ingalalla Falls', kind: 'waterfall' as const, lonlat: [138.34283, -35.53108] as [number, number], verified: true };

test('the editorial pool is reviewed, licensed photos of exact scenic places, landscape first', () => {
  const { sp } = fresh();
  const pool = sp.editorialPool();
  expect(pool.length).toBeGreaterThanOrEqual(10);
  for (const c of pool) {
    expect(c.kind).toBe('editorial');
    expect(c.asset != null || /^https:\/\/upload\.wikimedia\.org\//.test(c.uri ?? '')).toBe(true);
    expect(c.author.length).toBeGreaterThan(1);
    expect(['waterfall', 'beach', 'lookout', 'reserve', 'scenic', 'garden']).toContain(c.place.kind);
  }
  expect(pool.filter((c) => c.landscape).length).toBeGreaterThanOrEqual(8);
});

test('post with consent → moderator approves and picks → hero for the region; withdrawn → editorial; cached for offline', async () => {
  const { C, community, sp } = fresh();
  const now = Date.now();
  // explorer A posts a photo and asks for it to be featured
  await community.setActor('explorer-a');
  const post = await community.submit({ place, caption: 'Running well after the rain this week.', photo: 'file:///kept/a1.jpg', consentPublic: true, consentRoute: false });
  await sp.setFeatureConsent(post.id, true, true);
  // explorer B posts one without asking
  await community.setActor('explorer-b');
  const other = await community.submit({ place, caption: 'Quiet morning at the falls, no one else here.', photo: 'file:///kept/b1.jpg', consentPublic: true, consentRoute: false });
  // B can't speak for A's post
  await expect(sp.setFeatureConsent(post.id, false, false)).rejects.toThrow(/author/);

  await community.setActor('moderator');
  await expect(sp.selectForWeek(post.id)).rejects.toThrow(/not approved yet/);
  await community.act((s) => C.moderate(s, 'moderator', post.id, 'approved'));
  await community.act((s) => C.moderate(s, 'moderator', other.id, 'approved'));
  await expect(sp.selectForWeek(other.id)).rejects.toThrow(/didn’t ask/);
  const view = await sp.moderatorView();
  expect(view.eligible.map((p) => p.id)).toEqual([post.id]);
  await sp.selectForWeek(post.id); // its own region: the Fleurieu

  const hero = (await sp.currentSpotlight('fleurieu', now))!;
  expect(hero.kind).toBe('member');
  expect(hero.place).toEqual({ id: place.id, name: place.name, lonlat: place.lonlat, kind: 'waterfall' });
  expect(hero.uri).toBe('file:///kept/a1.jpg');
  expect(hero.regionLabel).toBe('Featured: Fleurieu Peninsula');
  expect(hero.credit).toBe('Photo: Explorer A (test) · member photo');
  // the global photo is still the editorial one
  expect((await sp.currentSpotlight(null, now))!.kind).toBe('editorial');
  // offline: the cached choice comes back at once
  expect((await sp.cachedSpotlight('fleurieu', now))!.key).toBe(hero.key);

  // the author withdraws: gone from the hero straight away
  await community.setActor('explorer-a');
  await community.act((s) => C.withdraw(s, 'explorer-a', post.id));
  const after = (await sp.currentSpotlight('fleurieu', now))!;
  expect(after.kind).toBe('editorial');
  expect(after.key).not.toBe(hero.key);
  expect(fetchSpy).not.toHaveBeenCalled();
});

test('the moderator removes a pick and the editorial photo shows; a cached photo expires with its week', async () => {
  const { C, community, sp } = fresh();
  const S = require('../../core/spotlight') as typeof import('../../core/spotlight');
  await community.setActor('explorer-a');
  const post = await community.submit({ place, caption: 'Running well after the rain this week.', photo: 'file:///kept/a1.jpg', consentPublic: true, consentRoute: false });
  await sp.setFeatureConsent(post.id, true, true);
  await community.setActor('moderator');
  await community.act((s) => C.moderate(s, 'moderator', post.id, 'approved'));
  await sp.selectForWeek(post.id, 'global');
  expect((await sp.currentSpotlight())!.kind).toBe('member');
  await sp.removeSelection(S.weekKey(), 'global', 'Better photo coming');
  expect((await sp.currentSpotlight())!.kind).toBe('editorial');
  const nextWeek = S.weekEnds() + 3 * 86_400_000;
  expect(await sp.cachedSpotlight(null, nextWeek)).toBeNull();
});

test('Home: one photo for everyone, the same from Monday to Sunday, a new one on Monday, truly credited, with no reception', async () => {
  const { sp } = fresh();
  const monday = new Date(2027, 1, 1, 0, 5).getTime(), day = 86_400_000;
  const week = [];
  for (let i = 0; i < 7; i++) { const s = fresh().sp; week.push(await s.photoOfTheWeek(monday + i * day)); } // seven people, a day apart
  expect(new Set(week.map((x) => x!.key)).size).toBe(1);
  await sp.photoOfTheWeek(monday);
  expect((await sp.photoOfTheWeek(monday + 7 * day))!.key).not.toBe(week[0]!.key);
  expect(week[0]).toMatchObject({ kind: 'editorial' });
  expect(week[0]!.sharedBy).toBeUndefined(); // a Wikimedia photographer is never made out to be somebody in the app
  expect(week[0]!.credit).toMatch(/via Wikimedia Commons$/);
  expect(fetchSpy).not.toHaveBeenCalled();
});

test('Home: a member’s photo only once picked for everyone, and gone as soon as they change their mind', async () => {
  const { C, community, sp } = fresh();
  await community.setActor('explorer-a');
  const post = await community.submit({ place, caption: 'Running well after the rain this week.', photo: 'file:///kept/a1.jpg', consentPublic: true, consentRoute: false });
  await sp.setFeatureConsent(post.id, true, true);
  await community.setActor('moderator');
  await community.act((s) => C.moderate(s, 'moderator', post.id, 'approved'));
  expect((await sp.photoOfTheWeek())!.kind).toBe('editorial');
  await sp.selectForWeek(post.id, 'global');
  expect(await sp.photoOfTheWeek()).toMatchObject({ kind: 'member', sharedBy: 'Explorer A (test)' });
  await community.setActor('explorer-a');
  await sp.setFeatureConsent(post.id, false, true);
  expect((await sp.photoOfTheWeek())!.kind).toBe('editorial');
});

test('the Photo of the week mark: only once picked, still there in later weeks, gone when the owner changes their mind', async () => {
  const { C, community, sp } = fresh();
  const S = require('../../core/spotlight') as typeof import('../../core/spotlight');
  const kv = require('../../data/db') as typeof import('../../data/db');
  const marks = async (at?: number) => [...S.featuredPosts(await kv.kvGet('spotlight:test:v1', S.EMPTY_SPOTLIGHT), await community.communityState(), at)];
  await community.setActor('explorer-a');
  const post = await community.submit({ place, caption: 'Running well after the rain this week.', photo: 'file:///kept/a1.jpg', consentPublic: true, consentRoute: false });
  await sp.setFeatureConsent(post.id, true, true);
  await community.setActor('moderator');
  await community.act((s) => C.moderate(s, 'moderator', post.id, 'approved'));
  expect(await marks()).toEqual([]); // being happy to be picked is not being picked
  await sp.selectForWeek(post.id, 'global');
  expect(await marks()).toEqual([post.id]);
  expect(await marks(Date.now() + 21 * 86_400_000)).toEqual([post.id]);
  expect(await marks(Date.now() - 14 * 86_400_000)).toEqual([]);
  await community.setActor('explorer-a');
  await sp.setFeatureConsent(post.id, false, false);
  expect(await marks()).toEqual([]);
  expect((await sp.currentSpotlight())!.kind).toBe('editorial');
});
