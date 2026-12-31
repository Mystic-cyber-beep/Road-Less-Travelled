/**
 * Every post by a person can be reported, its author blocked, or, when it is your own, taken down, from the road Feed's
 * first page too. What was reported or blocked goes at once: from the page being looked at, and from My Pins.
 */
import { readFileSync } from 'fs';
import { postActions } from '../../core/postActions';
import * as C from '../../core/communityPosts';

jest.mock('expo-router', () => ({ router: {} }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } }));

const state = { name: 'Rapid Bay', liked: false, pinned: false, tips: 0, send: true };
test('a post has one more button, last, with the same name as on one place’s page; a place of our own has none', () => {
  const xs = postActions({ ...state, more: true });
  expect(xs.map((a) => a.id)).toEqual(['love', 'comment', 'keep', 'send', 'more']);
  expect(xs[4]).toMatchObject({ on: false, label: 'More about Rapid Bay' });
  expect(postActions(state).map((a) => a.id)).not.toContain('more');
});

test('the first page: what is no longer in this person’s feed is gone from what they are looking at, and nothing else moves', () => {
  const { stillThere } = require('../leads') as typeof import('../leads');
  const post = (key: string) => ({ key, post: { id: key } }), place = { key: 'beach', post: null };
  const order = [post('a1'), place, post('b1'), post('a2')] as any[];
  expect(stillThere(order, [post('b1')] as any[]).map((x) => x.key)).toEqual(['beach', 'b1']);
  const all = [post('a1'), post('b1'), post('a2')] as any[];
  expect(stillThere(order, all)).toBe(order); // the same list: nothing is drawn again
});

const person = (id: string, account: C.AccountId, publicId: string, extra: object = {}) => ({ id, account, authorPublicId: publicId, authorName: publicId, caption: 'Go early.', status: 'approved', createdAt: 1, photo: `file:///${id}.jpg`,
  place: { id: `p:${id}`, name: `Place ${id}`, kind: 'waterfall', lonlat: [115.1, -8.2 + id.length / 100], verified: true }, ...extra });
/** A phone with two people's posts, one of each saved to a board. The one looking is explorer A. */
async function phone() {
  jest.resetModules(); require('expo-sqlite').__resetAll();
  const db = require('../../data/db') as typeof import('../../data/db');
  await db.kvSet('community:test:seeded', 99);
  await db.kvSet('community:test:v1', { ...C.EMPTY_COMMUNITY, posts: [person('post-tom', 'explorer-b', 'tom'), person('post-tommy', 'explorer-b', 'tom'), person('post-someone', 'moderator' as any, 'someone'), person('post-mine-own', 'explorer-a', 'me')] });
  const pins = require('../pins') as typeof import('../pins'), town = require('../communityTest') as typeof import('../communityTest');
  await pins.initPins(); const b = await pins.createBoard({ name: 'Bali' });
  for (const p of (await town.communityState()).posts) await pins.pinTo([b.id], { kind: 'post', postId: p.id, place: p.place as any, photo: p.photo!, credit: p.authorName });
  return { town, pins, save: (id: string, photo: string) => pins.pinTo([b.id], { kind: 'post', postId: id, place: { id: 'p:post-tom', name: 'Place post-tom', kind: 'waterfall', lonlat: [115.1, -8.12] } as any, photo, credit: null }), actOnPost: (require('../postGone') as typeof import('../postGone')).actOnPost, photos: async () => Object.fromEntries((await pins.loadPins()).pins.map((p) => [p.place.name!.slice(6), p.photo])) };
}

test('blocking somebody: their photos leave My Pins at once too; the place stays, and so does everybody else’s', async () => {
  const a = await phone();
  expect(Object.values(await a.photos()).every(Boolean)).toBe(true);
  await a.actOnPost((s) => C.block(s, 'explorer-a', 'tom'));
  expect(await a.photos()).toEqual({ 'post-tom': null, 'post-tommy': null, 'post-someone': 'file:///post-someone.jpg', 'post-mine-own': 'file:///post-mine-own.jpg' });
  expect(C.feedFor(await a.town.communityState(), 'explorer-a').map((p) => p.id).sort()).toEqual(['post-mine-own', 'post-someone']);
});

test('reporting one post hides that one for whoever reported it, not that person’s others', async () => {
  const a = await phone();
  await a.actOnPost((s) => C.report(s, 'explorer-a', 'post-tom', 'unsafe'));
  expect(await a.photos()).toMatchObject({ 'post-tom': null, 'post-tommy': 'file:///post-tommy.jpg' });
  expect(C.feedFor(await a.town.communityState(), 'explorer-b').map((p) => p.id)).toContain('post-tom');
});

test('one bad post doesn’t spoil the place for good: a later post by somebody else gives its pin a photo; the reported one never does', async () => {
  const a = await phone(), pin = async () => (await a.pins.loadPins()).pins.filter((p) => p.place.name === 'Place post-tom');
  await a.actOnPost((s) => C.report(s, 'explorer-a', 'post-tom', 'unsafe'));
  await a.save('post-tom', 'file:///post-tom.jpg'); expect(await pin()).toMatchObject([{ photo: null, postId: null, withdrawn: true }]); // pressed from a page that was still open
  await a.town.act((s) => ({ ...s, posts: [...s.posts, person('post-good', 'moderator' as any, 'someone') as any] }));
  await a.save('post-good', 'file:///post-good.jpg'); expect(await pin()).toMatchObject([{ photo: 'file:///post-good.jpg', postId: 'post-good', withdrawn: false }]);
});

test('saved from a page still open on a post whose author was just blocked: the place is kept and the photo never is, new or already saved', async () => {
  const a = await phone(), at = (id: string, lon: number) => ({ id, name: id, kind: 'waterfall', lonlat: [lon, -8.5] }) as any, b = await a.pins.createBoard({ name: 'New' });
  await a.pins.pinTo([b.id], { kind: 'place', place: at('p:plain', 115.4) }); await a.actOnPost((s) => C.block(s, 'explorer-a', 'tom'));
  for (const place of [at('p:new', 115.9), at('p:plain', 115.4)]) {
    const said = await a.pins.pinTo([b.id], { kind: 'post', postId: 'post-tom', place, photo: 'file:///post-tom.jpg', credit: 'tom' }), kept = (await a.pins.loadPins()).pins.filter((p) => p.place.id === place.id);
    for (const p of [said, ...kept]) expect(p).toMatchObject({ photo: null, credit: null, postId: null, withdrawn: true }); expect(kept).toHaveLength(1);
  }
});

test('the pages: the first one opens the one sheet there is, and an opened post closes when it has gone', () => {
  const feed = readFileSync('src/app/(tabs)/feed.tsx', 'utf8'), road = feed.slice(feed.indexOf('return <><RoadFeed'), feed.indexOf('if (exploring)'));
  expect(road).toMatch(/\{menu\}/);
  expect(feed.match(/<PostSheet /g)).toHaveLength(1);
  const cards = readFileSync('src/components/look/RoadFeed.tsx', 'utf8'); expect(cards).toMatch(/<MoreAbout s=\{s\}/); expect(readFileSync('src/components/FeedCard.tsx', 'utf8')).toMatch(/MoreAbout = [^\n]*s\.post[^\n]*on\.more\(s\)/);
  expect(readFileSync('src/components/look/parts.tsx', 'utf8')).toMatch(/<Actions [^>]*\bmore\b/);
  for (const f of ['src/components/FeedPost.tsx', 'src/app/post-tips.tsx', 'src/app/(tabs)/feed.tsx']) expect(readFileSync(f, 'utf8')).toMatch(/actOnPost\(/);
  expect(feed).not.toMatch(/\bact\(\(\w+\) => C\.withdraw/); // My posts too
});

test('the practice build has one made-up post by somebody else and one of its own on the first page; no other build does', async () => {
  const start = async (on: string) => {
    jest.resetModules(); require('expo-sqlite').__resetAll(); process.env.EXPO_PUBLIC_SAMPLE_DATA = on;
    const { seedSamplePosts } = require('../sampleData') as typeof import('../sampleData'), town = require('../communityTest') as typeof import('../communityTest');
    await seedSamplePosts(); await seedSamplePosts();
    const { explorerPosts } = require('../peoplePosts') as typeof import('../peoplePosts');
    const seen = async () => explorerPosts(C.feedFor(await town.communityState(), 'explorer-a'), (id) => ({ key: id, photos: [{}] }) as any).map((x) => [x.key, x.who!.kind, x.who!.name]);
    return { town, seen };
  };
  const was = process.env.EXPO_PUBLIC_SAMPLE_DATA;
  try {
    expect(await (await start('')).seen()).toEqual([]);
    const a = await start('1'); expect(await a.seen()).toEqual([['post-sample-theirs', 'explorer', 'Tom (test)'], ['post-sample-mine', 'you', 'You']]);
    await a.town.act((s) => C.withdraw(C.report(s, 'explorer-a', 'post-sample-theirs', 'not_this_place'), 'explorer-a', 'post-sample-mine')); expect(await a.seen()).toEqual([]);
  } finally { if (was === undefined) delete process.env.EXPO_PUBLIC_SAMPLE_DATA; else process.env.EXPO_PUBLIC_SAMPLE_DATA = was; }
});
