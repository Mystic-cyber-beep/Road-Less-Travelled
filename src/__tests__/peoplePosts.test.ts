const mockRows = { mine: [] as any[], fam: [] as any[] };
jest.mock('../services/discoveries', () => ({ listDiscoveries: async () => mockRows.mine, categoryOf: () => ({ label: 'Beach' }) }));
jest.mock('../services/sync', () => ({ familyDiscoveries: async () => mockRows.fam, photoUrl: async (p: string) => `https://signed.example/${p}` }));
jest.mock('../services/placeActions', () => ({ directionsTo: jest.fn() }));
import { askFamily, explorerPosts, familyPosts, yourPosts } from '../services/peoplePosts';
import { store } from '../state/store';

const row = (o: object) => ({ id: 'a', user_id: 'me', title: 'Our cove', note: 'The water was warm. Bring a towel.', category: 'beach', lat: -35.2, lon: 138.4, visited_at: Date.UTC(2026, 10, 20), photos: [{ local: 'file:///p.jpg' }], shared: true, wish: false, mine: true, ...o });

describe('real people in the Feed, only as they may be seen today', () => {
  it('shows your own places that have a photo, says who sees them, and never a wish', async () => {
    mockRows.mine = [row({}), row({ id: 'b', wish: true }), row({ id: 'c', photos: [] }), row({ id: 'd', photos: [{ remote: 'x' }] })];
    const l = await yourPosts([138.4, -35.2]);
    expect(l.map((x) => x.key)).toEqual(['mine:a']);
    expect(l[0]).toMatchObject({ why: 'The water was warm.', who: { kind: 'you', seenBy: 'Only you see this' } });
    expect(l[0].who!.when).toMatch(/2026/); expect(l[0].who!.when).not.toMatch(/20 |20th/);
  });
  it('shows family only what the server gave, by name, and drops it when they stop sharing', async () => {
    store.set({ members: [{ userId: 'r', name: 'Robin', color: '#123456', emoji: null, sharing: true }] });
    mockRows.fam = [row({ id: 'f', user_id: 'r', visited_at: '2026-11-20T00:00:00Z', photos: ['r/f/1.jpg'] }), row({ id: 'g', user_id: 'stranger', visited_at: '2026-11-20T00:00:00Z', photos: ['s/g/1.jpg'] })];
    expect(await askFamily()).toBe(true);
    expect(familyPosts(null).map((x) => [x.key, x.who!.name, x.who!.seenBy])).toEqual([['family:f', 'Robin', 'Shared with your family']]);
    mockRows.fam = []; expect(await askFamily()).toBe(true); expect(familyPosts(null)).toEqual([]);
  });
  it('never lets a made-up sample in', () => {
    const p = (o: object) => ({ id: '1', photo: 'x', caption: 'Hello there', place: { id: 'curated:x', name: 'Rapid Bay' }, authorName: 'Maya', month: 'November 2026', mine: false, ...o }) as any, s = () => ({ photos: [{}] }) as any;
    expect(explorerPosts([p({ test: true }), p({ id: 'test-seed-1', test: true, mine: true })], s)).toEqual([]);
    expect(explorerPosts([p({})], s)[0].who).toMatchObject({ kind: 'explorer', name: 'Maya', when: 'November 2026' });
  });
});
