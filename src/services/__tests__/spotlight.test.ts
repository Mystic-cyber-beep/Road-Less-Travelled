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
  expect(hero.credit).toBe('Photo: Maya (test) · member photo');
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
  expect(await sp.photoOfTheWeek()).toMatchObject({ kind: 'member', sharedBy: 'Maya (test)' });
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

describe('from start to finish on one phone', () => {
  async function picked() {
    const m = fresh();
    await m.community.setActor('explorer-a');
    const post = await m.community.submit({ place, caption: 'Running well after the rain this week.', photo: 'file:///kept/a1.jpg', consentPublic: true, consentRoute: false });
    await m.sp.setFeatureConsent(post.id, true, true);
    await m.community.setActor('moderator');
    await m.community.act((s) => m.C.moderate(s, 'moderator', post.id, 'approved'));
    await m.sp.selectForWeek(post.id, 'global');
    await m.community.setActor('explorer-b');
    expect(await m.sp.photoOfTheWeek()).toMatchObject({ kind: 'member', postId: post.id, pretend: true });
    return { ...m, post };
  }
  type M = Awaited<ReturnType<typeof picked>>;
  const ways: [string, (m: M) => Promise<unknown>][] = [
    ['its owner changes their mind', async (m) => { await m.community.setActor('explorer-a'); await m.sp.setFeatureConsent(m.post.id, false, false); }],
    ['its owner takes the post down', async (m) => { await m.community.setActor('explorer-a'); await m.community.act((s) => m.C.withdraw(s, 'explorer-a', m.post.id)); }],
    ['we take the post down', (m) => m.community.act((s) => m.C.moderate(s, 'moderator', m.post.id, 'rejected'))],
    ['we take only the pick down', async (m) => { await m.community.setActor('moderator'); await m.sp.removeSelection((require('../../core/spotlight') as typeof import('../../core/spotlight')).weekKey(), 'global'); }],
    ['somebody reports it', (m) => m.community.act((s) => m.C.report(s, 'explorer-b', m.post.id, 'private'))],
    ['you block them', (m) => m.community.act((s) => m.C.block(s, 'explorer-b', m.post.authorPublicId))],
    ['the test Feed is cleared', (m) => m.community.resetTestCommunity()],
  ];
  test.each(ways)('off Home, and not even shown from memory, when %s', async (_, go) => {
    const m = await picked();
    await go(m);
    expect(await m.sp.cachedSpotlight()).toBeNull(); // what Home shows first, before anything is worked out
    expect((await m.sp.photoOfTheWeek())!.kind).toBe('editorial');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  test('blocked only for the one who blocked: another person still sees it', async () => {
    const m = await picked();
    await m.community.act((s) => m.C.block(s, 'explorer-b', m.post.authorPublicId));
    await m.community.setActor('explorer-a');
    expect((await m.sp.photoOfTheWeek())!.kind).toBe('member');
  });

  test('every sample photo that can be picked really shows on Home, as the photo in its post, with who took it', async () => {
    const { community, sp } = fresh();
    const posts = (await community.communityState()).posts.filter((p) => p.photo === 'place-photo' && p.account === 'explorer-a');
    expect(posts.length).toBeGreaterThan(3);
    const S = require('../../core/spotlight') as typeof import('../../core/spotlight');
    let shown = 0;
    for (const p of posts) {
      await community.setActor('explorer-a');
      await sp.setFeatureConsent(p.id, true, true);
      await community.setActor('moderator');
      const other = (await sp.moderatorView()).others.find((x) => x.post.id === p.id);
      if (other) { await expect(sp.selectForWeek(p.id, 'global')).rejects.toThrow(/closed for now/); continue; }
      await sp.selectForWeek(p.id, 'global');
      const home = (await sp.photoOfTheWeek())!;
      expect(home).toMatchObject({ kind: 'member', postId: p.id, pretend: true });
      expect(p.photoCredit).toContain(home.author); // the photographer, never the made-up person
      expect(home.author).not.toBe(home.sharedBy);
      expect(home.licence).toMatch(/^(CC|Public domain)/);
      await sp.removeSelection(S.weekKey(), 'global');
      shown++;
    }
    expect(shown).toBeGreaterThan(3);
  });

  test('reading the posts starts no timer and goes nowhere', async () => {
    const { community } = fresh();
    await (require('../../data/db') as typeof import('../../data/db')).getDb(); // opening the storage has its own time limit, and isn't what is looked at here
    const t = jest.spyOn(globalThis, 'setTimeout');
    await community.communityState();
    expect(t).not.toHaveBeenCalled();
    t.mockRestore();
  });
});

test('Home and another screen opening at once never undo a choice made meanwhile', async () => {
  const { community, sp } = fresh();
  await community.setActor('explorer-a');
  const id = (await community.communityState()).posts.find((p) => p.photo && p.account === 'explorer-a')!.id;
  await Promise.all([sp.photoOfTheWeek(), sp.setFeatureConsent(id, true, true), sp.photoOfTheWeek()]);
  await sp.photoOfTheWeek();
  sp._resetSpotlightCache(); // what was really kept
  expect((await sp.consentOf(id))?.feature).toBe(true);
});

test('a picked photo that won’t load: one of ours instead of an empty Home', async () => {
  const { C, community, sp } = fresh();
  await community.setActor('explorer-a');
  const post = await community.submit({ place, caption: 'Running well after the rain this week.', photo: 'file:///gone.jpg', consentPublic: true, consentRoute: false });
  await sp.setFeatureConsent(post.id, true, true);
  await community.setActor('moderator');
  await community.act((s) => C.moderate(s, 'moderator', post.id, 'approved'));
  await sp.selectForWeek(post.id, 'global');
  expect((await sp.photoOfTheWeek())!.kind).toBe('member');
  sp.photoFailed(post.id);
  expect((await sp.photoOfTheWeek())!.kind).toBe('editorial');
});

test('Kara’s week: Second Valley on Home with its own credit, and Mount Lofty’s photo never, though the place keeps it', async () => {
  const { sp } = fresh(), now = new Date(2027, 0, 2, 16).getTime(), { MOUNT, all } = { MOUNT: 'mount-lofty-summit', all: require('../../data/curatedPlaces.json').places as { id: string; reviewed: boolean; file?: string }[] };
  expect(await sp.photoOfTheWeek(now)).toMatchObject({ key: 'editorial:second-valley', place: { name: 'Second Valley' }, author: expect.stringContaining('Luke Anderson'), licence: 'CC BY 2.0', link: expect.stringMatching(/Second_Valley_Beach/) });
  expect(await sp.cachedSpotlight(null, now)).toMatchObject({ key: 'editorial:second-valley' });
  expect(sp.editorialPool().some((c) => c.key.includes(MOUNT))).toBe(false);
  expect(all.find((p) => p.id === MOUNT)).toMatchObject({ reviewed: true, file: 'File:ADH_Mount_Lofty_flinders_column.jpg' });
  const keys = []; for (let i = 0; i < 30; i++) keys.push((await sp.photoOfTheWeek(now + i * 7 * 86_400_000))!.key);
  expect(keys.slice(0, 2)).toEqual(['editorial:second-valley', 'editorial:second-valley']); for (let i = 2; i < 30; i++) expect(keys[i]).not.toBe(keys[i - 1]);
});
