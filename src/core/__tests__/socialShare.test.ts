import { createHash } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import * as C from '../communityPosts';
import * as S from '../socialShare';

const draft = (o: Partial<C.PostDraft> = {}): C.PostDraft => ({ place: { id: 'osm:sv', name: 'Second Valley', kind: 'beach', lonlat: [138.22, -35.51], verified: true }, caption: 'Clear water and rock pools by the jetty.', photo: 'file:///a.jpg', consentPublic: true, consentRoute: false, ...o });
function posted() { const s = C.setProfile(C.EMPTY_COMMUNITY, 'explorer-a', 'Maya'), r = C.submitPost(s, 'explorer-a', draft()); return { c: C.moderate(r.state, 'moderator', r.post.id, 'approved'), id: r.post.id }; }
const none = { name: { kind: 'none' } as S.ShownName, adult: true };
const read = (f: string) => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');

test('posting is not a yes, and a no changes nothing', () => {
  expect(S.toShare(S.NO_SOCIAL, posted().c, 'moderator')).toEqual({ down: [], ready: [], up: [] });
  const maker = read('components/PostcardMaker.tsx');
  expect(maker).toContain('useState<SocialChoice>(NO_CHOICE)');
  expect(maker).toContain('ok = !!place && promise;'); // whether it can be posted doesn't ask about this
  expect(maker.match(/await submit\(\{[\s\S]*?\n\s+\}\);/)![0]).not.toMatch(/social/i);
});
test('a yes keeps the words’ version, when, and for which postcard', () => {
  const { c, id } = posted(), s = S.sayYes(S.NO_SOCIAL, c, 'explorer-a', id, none, 500);
  expect(s.yes[0]).toMatchObject({ version: S.SOCIAL_VERSION, at: 500, picture: S.cardKey(c.posts[0]), adult: true });
  expect(S.toShare(s, c, 'moderator').ready).toHaveLength(1);
  const traced = { ...c, posts: c.posts.map((p) => ({ ...p, trip: 'a-trip-of-mine', cut: 3 })) }, list = JSON.stringify(S.toShare(s, traced, 'moderator')); expect(list).toContain(id); expect(list).not.toMatch(/a-trip-of-mine|"cut"/);
  expect(S.toShare(s, c, 'explorer-a').ready).toEqual([]); // nobody else sees the list
});
test('only the author, and only adults', () => {
  const { c, id } = posted();
  expect(() => S.sayYes(S.NO_SOCIAL, c, 'explorer-b', id, none)).toThrow(); expect(() => S.sayYes(S.NO_SOCIAL, c, 'moderator', id, none)).toThrow();
  expect(() => S.sayYes(S.NO_SOCIAL, c, 'explorer-a', id, { ...none, adult: false })).toThrow(/18/);
});
test('a changed photo, word, place or map needs asking again, and one we already posted has to come down', () => {
  const { c, id } = posted(), s = S.mark(S.sayYes(S.NO_SOCIAL, c, 'explorer-a', id, none, 1), c, 'moderator', `${id}:1`, 'up', 2);
  for (const o of [{ photo: 'file:///b.jpg' }, { caption: 'Something else entirely.' }, { place: { ...c.posts[0].place, name: 'Rapid Bay' } }, { card: { figure: null, tail: null, line: 'x', way: [], fresh: [], at: [1, 2] as [number, number] } }]) {
    const c2 = { ...c, posts: [{ ...c.posts[0], ...o }] };
    expect(S.yesFor(s, c2.posts[0])).toBeNull(); expect(S.needsAsking(s, c2.posts[0])).toBe(true);
    expect(S.toShare(s, c2, 'moderator')).toMatchObject({ ready: [], up: [], down: [{ why: expect.stringMatching(/changed/) }] });
    const l = S.toShare(S.sayYes(s, c2, 'explorer-a', id, none, 9), c2, 'moderator');
    expect(l.down).toHaveLength(1); expect(l.ready).toHaveLength(1);
  }
});
test('taken back: gone if we never used it, first on the list to take down if we did', () => {
  const { c, id } = posted(), s = S.sayYes(S.NO_SOCIAL, c, 'explorer-a', id, none, 1);
  expect(S.takeBack(s, 'explorer-a', id).yes).toEqual([]); expect(S.takeBack(s, 'explorer-b', id)).toEqual(s);
  const up = S.mark(s, c, 'moderator', `${id}:1`, 'up'), back = S.takeBack(up, 'explorer-a', id);
  expect(S.toShare(back, c, 'moderator').down[0].why).toBe('They changed their mind');
  expect(() => S.mark(S.takeBack(s, 'explorer-a', id), c, 'moderator', `${id}:1`, 'up')).toThrow();
  expect(S.toShare(S.mark(back, c, 'moderator', `${id}:1`, 'down'), c, 'moderator').down).toEqual([]);
  // the postcard itself taken down, turned down, or reported
  for (const c2 of [C.withdraw(c, 'explorer-a', id), C.moderate(c, 'moderator', id, 'rejected'), C.report(c, 'explorer-b', id, 'private')]) expect(S.toShare(S.tidy(up, c2), c2, 'moderator')).toMatchObject({ up: [], ready: [], down: [{}] });
  expect(S.tidy(s, C.withdraw(c, 'explorer-a', id)).yes).toEqual([]);
});
test('their name only if they chose one, and nothing that isn’t a name', () => {
  expect(S.creditFor({ kind: 'none' })).toBeNull();
  expect(S.readName('instagram', 'maya.goes')).toEqual({ name: { kind: 'instagram', text: '@maya.goes' } });
  for (const [k, x] of [['instagram', 'https://instagram.com/x'], ['instagram', 'a b'], ['instagram', ''], ['first', 'Maya Jones'], ['first', 'm@x.com'], ['first', '0400 000 000'], ['first', '']] as const) expect(S.readName(k, x)).toHaveProperty('wrong');
  const { c, id } = posted(), l = S.toShare(S.sayYes(S.NO_SOCIAL, c, 'explorer-a', id, none), c, 'moderator').ready[0];
  expect(S.wordsWith(l)).not.toMatch(/Maya|20\d\d|https?:/);
});
test('the words people agree to can’t change without a new version', () => {
  expect([S.SOCIAL_VERSION, createHash('sha1').update(JSON.stringify(S.SOCIAL_WORDS)).digest('hex').slice(0, 10)]).toEqual(['2026-12-31', '9a312cb02c']);
  for (const w of [/take our own post down/, /can’t pull back copies/]) expect(S.SOCIAL_WORDS.back).toMatch(w);
});
test('the app posts nothing: no address, no sign-in, no request, and no day on the picture', () => {
  for (const f of ['core/socialShare.ts', 'services/socialShare.ts', 'components/SocialConsent.tsx', 'app/social-admin.tsx']) expect(read(f)).not.toMatch(/fetch\(|https?:\/\/|password|oauth|supabase\(|Linking/i);
  expect(read('app/social-admin.tsx')).toContain('day: null'); expect(read('app/_layout.tsx')).toMatch(/guard=\{SHOW\.testTools\}>(?:(?!<\/Stack\.Protected>)[\s\S])*social-admin/);
});
