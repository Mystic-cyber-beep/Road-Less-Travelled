/**
 * My Pins are private: what somebody wrote, named, planned or photographed on them is never in anything shared or posted,
 * nor is a spot of their own. And a postcard in the feed never gives Road Less Travelled leave to put it on its own social
 * pages: that is asked for each one by itself, starts off, and can be taken back. All on this phone; nothing is sent.
 */
import * as fs from 'fs';
import * as path from 'path';
import * as C from '../../core/communityPosts';
import type { Pin } from '../../core/pins';
import type { Place } from '../../core/places';

const SRC = path.resolve(__dirname, '../..'), read = (f: string) => fs.readFileSync(path.join(SRC, f), 'utf8');
const g = globalThis as any, realFetch = g.fetch;
beforeEach(() => { g.fetch = jest.fn(async () => { throw new Error('Network request failed'); }); require('expo-sqlite').__resetAll(); });
afterEach(() => { expect(g.fetch).not.toHaveBeenCalled(); }); afterAll(() => { g.fetch = realFetch; });
function app() {
  jest.resetModules();
  return { pins: require('../pins') as typeof import('../pins'), shared: require('../sharedBoards') as typeof import('../sharedBoards'), links: require('../linkImports') as typeof import('../linkImports'), covers: require('../pinCovers') as typeof import('../pinCovers'),
    town: require('../communityTest') as typeof import('../communityTest'), social: require('../socialShare') as typeof import('../socialShare'), S: require('../../core/socialShare') as typeof import('../../core/socialShare'), db: require('../../data/db') as typeof import('../../data/db') };
}
const spot = (id: string, name: string, o: Partial<Place> = {}): Place => ({ id, kind: 'beach', name, lonlat: [138.22, -35.51], source: 'osm', info: {}, ...o });
const SECRET = /Secretboard|secretnote|secretlink|secretphoto|Where we met|Nan’s place|Our own cove|wish:|geo:|mine:/;

test('a shared board gets the public place and nothing else; somebody’s own spot isn’t offered, and is refused if it is asked for', async () => {
  const a = app(); await a.pins.initPins();
  const b = await a.pins.createBoard({ name: 'Secretboard', start: { name: 'Nan’s place', lonlat: [138.6, -34.9] }, startsAt: 5 });
  const p = await a.pins.pinTo([b.id], { kind: 'place', place: spot('curated:second-valley', 'Second Valley', { aliases: ['wish:123', 'osm:w1'] }) });
  await a.pins.updatePin(p.id, { note: 'secretnote', visitedAt: 7 });
  await a.db.kvSet('pins:links', { [p.id]: [{ url: 'https://example.com/secretlink', app: 'web', at: 1 }] }); await a.covers.setPinCover(p.id, 'file:///secretphoto.jpg');
  await a.pins.pinTo([b.id], { kind: 'place', place: spot('mine:1', 'Our own cove', { lonlat: [137, -34] }) });
  await a.pins.pinTo([b.id], { kind: 'place', place: a.links.linkPlace('Nan’s place', [136, -33]) });
  await a.pins.pinTo([b.id], { kind: 'place', place: spot('way55', '12 Nan’s place', { lonlat: [135, -32] }) }); // from a search: it can be a house
  // two they wrote down themselves: one at a place the app knows, one nobody else could name
  const wish = (id: string, name: string, placeId: string, at: [number, number]): Pin => ({ id, origin: 'wish', discoveryId: id, createdAt: 1, note: 'secretnote', place: { id: placeId, name, kind: 'waterfall', lonlat: at, aliases: [`wish:${id}`] } });
  const known = wish('w1', 'Where we met', 'osm:w56255423', [138.70487, -34.93551]), own = wish('w2', 'Where we met', 'wish:w2', [138.9, -34.7]);
  await a.shared.createSharedBoard('Together');
  const id = (await a.db.kvGet<any>('pins:shared:test:v1', null)).boards[0].id;
  expect(await a.shared.shareFromBoard(id, [...(await a.pins.loadPins()).pins, known, own])).toBe(2);
  const out = await a.db.kvGet<any>('pins:shared:test:v1', null);
  expect(out.boards[0].pins.map((x: any) => x.place.name).sort()).toEqual(['Horsnell Gully Conservation Park', 'Second Valley']);
  expect(JSON.stringify(out)).not.toMatch(SECRET); expect(out.boards[0].pins.every((x: any) => Object.keys(x).every((k) => ['id', 'addedBy', 'addedAt', 'place'].includes(k)))).toBe(true);
  expect(() => (require('../../core/sharedBoards') as typeof import('../../core/sharedBoards')).publicPin(own, 'explorer-a', 'x', 1)).toThrow(/own spot/);
});

test('a spot of their own beside a public place: the place’s own name and position go, never theirs, and never without one we know', async () => {
  const a = app(), P = require('../../core/pins') as typeof import('../../core/pins'), b = await a.pins.createBoard({ name: 'Secretboard' });
  const e = (require('../catalogue') as typeof import('../catalogue')).catalogueEntryFor({ id: 'osm:w56255423' })!, near: [number, number] = [e.lonlat[0] + 0.002, e.lonlat[1]];
  // it learned the public place's Wikidata item and id when that was saved too
  const learned = await a.pins.pinTo([b.id], { kind: 'place', place: spot('mine:1', 'Where we met', { lonlat: near, wikidata: 'Q1', aliases: [e.id] }) });
  const alone = await a.pins.pinTo([b.id], { kind: 'place', place: spot('mine:2', 'Our own cove', { lonlat: [137, -34], wikidata: 'Q2' }) });
  expect([P.isPublicPin(learned), P.isPublicPin(alone), a.shared.toShare(alone)]).toEqual([false, false, null]);
  await a.shared.createSharedBoard('Together'); const id = (await a.db.kvGet<any>('pins:shared:test:v1', null)).boards[0].id;
  expect(await a.shared.shareFromBoard(id, [learned, alone])).toBe(1);
  const out = await a.db.kvGet<any>('pins:shared:test:v1', null); expect(out.boards[0].pins[0].place).toMatchObject({ id: e.id, name: e.name, lonlat: e.lonlat });
  expect(JSON.stringify(out)).not.toMatch(SECRET); expect(JSON.stringify(out)).not.toContain(String(near[0]));
});

test('a place found among their own pins is given by its real name and position: it can be a meeting place or on a postcard', () => {
  const { searchSaved } = require('../placeSearch') as typeof import('../placeSearch'), e = (require('../catalogue') as typeof import('../catalogue')).catalogueEntryFor({ id: 'osm:w56255423' })!;
  const pin = { id: 'p', origin: 'wish', createdAt: 1, place: { id: e.id, name: 'Where we met', kind: 'waterfall', lonlat: [e.lonlat[0] + 0.002, e.lonlat[1]] } } as Pin;
  expect(searchSaved('Where we met', [pin])[0].place).toMatchObject({ saved: true, id: e.id, name: e.name, lonlat: e.lonlat });
});

test('another photo on the same card: every yes is asked for again', () => {
  const maker = read('components/PostcardMaker.tsx'), again = /const askAgain = .*/.exec(maker)![0];
  for (const x of ['setPromise(false)', 'setFeature({ feature: false, rights: false })', 'setSocial(NO_CHOICE)']) expect(again).toContain(x);
  expect(maker).toMatch(/setPhotos\(got\.photos\);.*askAgain\(\)/);
});

test('posting about a place you have pinned: nothing of the pin is in the post, the feed, the social pages’ list or their words', async () => {
  const a = app(); const b = await a.pins.createBoard({ name: 'Secretboard' });
  const p = await a.pins.pinTo([b.id], { kind: 'place', place: spot('curated:second-valley', 'Second Valley') }); await a.pins.updatePin(p.id, { note: 'secretnote' });
  await a.covers.setPinCover(p.id, 'file:///secretphoto.jpg');
  const made = await post(a, 'Clear water and rock pools.');
  await a.social.sayYes(made.id, { name: { kind: 'none' }, adult: true });
  const c = await a.town.communityState(), l = a.S.toShare(await yeses(a), c, 'moderator');
  expect(l.ready).toHaveLength(1);
  expect(JSON.stringify([made, C.feedFor(c, 'explorer-b'), l, a.S.wordsWith(l.ready[0])])).not.toMatch(SECRET);
});

test('nothing that posts, shares or backs up ever reads My Pins', () => {
  const files = ['core/communityPosts', 'core/postComments', 'core/socialShare', 'core/spotlight', 'core/tripCard', 'services/communityTest', 'services/socialShare', 'services/spotlight', 'services/tripCard', 'services/contributions', 'services/sync', 'services/cloud', 'services/live', 'services/comeGetMe', 'services/photoSafety'];
  for (const f of files) expect([f, /pin_boards|board_pins|pins:links|\/pins'|pinCovers|linkImports/.test(read(`${f}.ts`))]).toEqual([f, false]);
  for (const f of ['components/PostcardMaker.tsx', 'components/SocialConsent.tsx', 'app/social-admin.tsx', 'app/post-new.tsx', 'app/postcard.tsx']) expect([f, /services\/pins'|usePins|pinCovers|pinLinks/.test(read(f))]).toEqual([f, false]);
  expect(read('app/lets-go.tsx')).toContain('pins.pins.filter(isPublicPin)'); // a card opens on a public place, never on somebody's own spot
});

// ——— leave to share a postcard on Road Less Travelled's own social pages ———
async function post(a: ReturnType<typeof app>, caption: string) {
  if (!(await a.town.communityState()).profiles['explorer-a']) await a.town.act((s) => C.setProfile(s, 'explorer-a', 'Maya'));
  const made = await a.town.submit({ place: { id: 'curated:second-valley', name: 'Second Valley', kind: 'beach', lonlat: [138.22, -35.51], verified: true }, caption, photo: 'file:///shared/a.jpg', photoCredit: 'Photo: Maya', consentPublic: true, consentRoute: false } as C.PostDraft);
  await a.town.act((s) => C.moderate(s, 'moderator', made.id, 'approved'));
  return made;
}
const yeses = async (a: ReturnType<typeof app>) => ({ ...a.S.NO_SOCIAL, ...(await a.db.kvGet<any>('social:test:v1', null)) }) as import('../../core/socialShare').SocialState;
const ready = async (a: ReturnType<typeof app>) => a.S.toShare(await yeses(a), await a.town.communityState(), 'moderator').ready.map((x) => x.yes.postId);
const none = { name: { kind: 'none' as const }, adult: true };

test('being in the feed gives no leave: no sample, no approved, loved or Photo of the week post may be shared without its own yes', async () => {
  const a = app(), mine = await post(a, 'Clear water and rock pools.');
  await (require('../spotlight') as typeof import('../spotlight')).setFeatureConsent(mine.id, true, true);
  const c = await a.town.communityState(); expect(c.posts.length).toBeGreaterThan(10); expect(c.posts.every((p) => a.S.yesFor(a.S.NO_SOCIAL, p) === null)).toBe(true);
  expect(await ready(a)).toEqual([]);
  for (const p of c.posts) expect(() => a.S.mark(a.S.NO_SOCIAL, c, 'moderator', `${p.id}:1`, 'up')).toThrow(/can’t be shared/);
});

test('a yes is for one postcard: the next one, even the same place and picture, is asked again', async () => {
  const a = app(), one = await post(a, 'Clear water and rock pools.');
  await a.social.sayYes(one.id, none); expect(await ready(a)).toEqual([one.id]);
  const two = await post(a, 'Clear water and rock pools.'); expect(await ready(a)).toEqual([one.id]);
  const c = await a.town.communityState(); expect(a.S.yesFor(await yeses(a), c.posts.find((p) => p.id === two.id)!)).toBeNull();
  // on the screen too: off when the page opens, off again for another trip or photo, and never carried from one post of yours to the next
  const maker = read('components/PostcardMaker.tsx'); expect(maker).toContain('useState<SocialChoice>(NO_CHOICE)');
  const back = /const back = .*/.exec(maker)![0]; expect(back.split("setStep('start')")[1].split('router')[0]).toContain('askAgain()');
  expect(read('app/(tabs)/feed.tsx')).toContain('<SocialForPost key={p.id} post={p} />');
  expect(read('components/SocialConsent.tsx')).toContain("NO_CHOICE: SocialChoice = { on: false, adult: false, kind: 'none', typed: '' }");
});

test('taken back later, after the app was closed: gone at once, for good, and only for that one', async () => {
  const a = app(), one = await post(a, 'Clear water and rock pools.'), two = await post(a, 'Rock pools at low tide.');
  await a.social.sayYes(one.id, none); await a.social.sayYes(two.id, none);
  const b = app(); expect((await ready(b)).sort()).toEqual([one.id, two.id].sort());
  await b.social.takeBack(one.id); expect(await ready(b)).toEqual([two.id]);
  expect(await ready(app())).toEqual([two.id]); expect(JSON.stringify(await b.db.kvGet('social:test:v1', null))).not.toContain(one.id);
  // already put up by hand: it stays on the list to take down, first of all
  const c = app(); await c.town.setActor('moderator'); await c.social.mark(c.S.toShare(await yeses(c), await c.town.communityState(), 'moderator').ready[0].key, 'up'); await c.town.setActor('explorer-a');
  await c.social.takeBack(two.id);
  expect(c.S.toShare(await yeses(c), await c.town.communityState(), 'moderator')).toMatchObject({ ready: [], up: [], down: [{ why: 'They changed their mind' }] });
});
