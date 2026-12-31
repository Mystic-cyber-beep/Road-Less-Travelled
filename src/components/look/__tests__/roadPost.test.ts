/** Whose photo it is, under every post in the Feed: the page's own piece is run and what comes out is read. */
jest.mock('react-native', () => ({ ...jest.requireActual('../../../../test/shims/react-native'), View: 'View', Pressable: 'Pressable', ScrollView: 'ScrollView' }));
jest.mock('../../ui', () => ({ T: 'T' })); jest.mock('../../FeedCard', () => ({ placeOf: () => null, usePage: () => ({}) })); jest.mock('../../FeedPhoto', () => ({ FeedPhoto: 'FeedPhoto' }));
jest.mock('../../PostcardPost', () => ({ PostcardMap: 'PostcardMap', postcardWords: (c: any) => ({ line: c.said ?? null }) })); jest.mock('../parts', () => ({ BigMap: 'BigMap', By: 'By' })); jest.mock('../../../theme', () => ({ CREDIT: { photo: {}, map: {} }, radius: { photo: 18 }, useTheme: () => ({}) }));
jest.mock('../../../services/peoplePosts', () => ({ borrowed: (p: any, g: any) => (g.short && g.short !== `Photo: ${p.authorName}` ? g.credit : null) }));
import { MAP_BY } from '../../../core/bigFeed';
import { Credit, roadWords } from '../RoadPost';

const flat = (n: any): any[] => (Array.isArray(n) ? n.flatMap(flat) : n?.type ? [n, ...flat(n.props.children)] : []);
const theirs = { key: 'g', short: '© Ann Example · CC BY 4.0', credit: 'full' }, own = { key: 'g', short: 'Photo: Tom', credit: 'Photo: Tom' };
const maya = { kind: 'explorer', name: 'Maya (made-up)', when: 'December 2026', seenBy: null };
const run = (s: object, v: object = {}) => { const xs = flat(Credit({ s: { name: 'Example Jetty', post: null, ...s } as any, v: { photos: [theirs], at: 0, art: null, map: false, ...v } as any })); return { words: xs.filter((x) => x.type === 'T').map((x) => x.props.children), by: xs.filter((x) => x.type === 'By') }; };

test('a place: whoever took the photo', () => expect(run({})).toMatchObject({ words: [], by: [{ props: { g: theirs } }] }));
test('a sample post on a borrowed photo: the made-up person posted it and is never said to have taken it', () => {
  const x = run({ who: { ...maya, seenBy: 'full' }, post: { authorName: 'Explorer A (test)' } });
  expect(x.words).toEqual(['Posted by Maya (made-up), December 2026']); expect(x.by).toHaveLength(1); expect(x.by[0].props.s.who).toBeUndefined();
});
test('somebody’s own photo is theirs, and your private one says who sees it', () => {
  expect(run({ who: { ...maya, name: 'Tom' }, post: { authorName: 'Tom' } }, { photos: [own] })).toEqual({ words: ['Photo: Tom, December 2026'], by: [] });
  expect(run({ who: { kind: 'you', name: 'You', when: 'May 2026', seenBy: 'Only you see this' } }, { photos: [{ key: 'm', short: 'Your photo', credit: 'Your photo' }] }).words).toEqual(['Your photo, May 2026. Only you see this']);
});
test('no photo, or one that wouldn’t load: nobody is thanked for it; on the map, whose map it is', () => {
  expect(run({}, { photos: [], art: 'A drawing, not a photo' })).toEqual({ words: ['A drawing, not a photo'], by: [] });
  expect(run({}, { art: 'A drawing, not a photo' }).by).toEqual([]);
  expect(run({}, { map: true, at: 1 }).words).toEqual([MAP_BY]);
});
test('the road there, on the opened place: known, new, or nothing said until it is known', () => {
  const s = { post: null, road: { what: 'road', line: [[138.6, -34.9], [138.61, -34.9]], pin: [138.61, -34.9] } } as any;
  expect(roadWords(s, true)).toBe('You’ve been down this road'); expect(roadWords(s, false)).toBe('A road you haven’t been down yet'); expect(roadWords(s, null)).toBeNull();
  expect(roadWords({ ...s, road: null }, true)).toBeNull();
});
