import * as C from '../communityPosts';
import { addTestPosts, SeedPost } from '../communitySeed';
import * as R from '../postRegions';

const sa = R.regionFromCatalogue({ name: 'Fleurieu Peninsula', state: 'SA', country: 'AU' }, 'Second Valley');
const hills = R.regionFromCatalogue({ name: 'Adelaide Hills', state: 'SA', country: 'AU' });
const bali = R.regionFromCatalogue({ name: 'Bali: Ubud & the north (pilot)', state: 'Bali', country: 'ID' }, 'Ubud');
const hr = R.regionFromAddress({ countryCode: 'hr', country: 'Croatia', state: 'Lika-Senj County', town: 'Plitvička Jezera' })!;
const vicRichmond = R.regionFromAddress({ countryCode: 'AU', state: 'Victoria', city: 'Richmond' })!;
const tasRichmond = R.regionFromAddress({ countryCode: 'AU', state: 'Tasmania', town: 'Richmond' })!;

test('regions come from catalogue or map address with stable codes', () => {
  expect(sa).toMatchObject({ country: 'AU', countryName: 'Australia', admin: { code: 'AU-SA', name: 'South Australia' }, destination: 'Fleurieu Peninsula', locality: 'Second Valley' });
  expect(bali).toMatchObject({ country: 'ID', admin: { code: 'ID-BA', name: 'Bali' }, destination: 'Ubud & the north' });
  expect(hr).toMatchObject({ country: 'HR', admin: { code: 'HR-09', name: 'Lika-Senj County' }, destination: 'Plitvička Jezera' });
  expect(R.regionFromAddress({ countryCode: 'nowhere' })).toBeNull();
  // a place without a state still has a country and destination
  const noState = R.regionFromAddress({ countryCode: 'SG', city: 'Singapore' })!;
  expect(R.regionKeys(noState)).toEqual(['SG', 'SG/-/singapore']);
});

test('the region line reads from the spot outwards, or says unknown', () => {
  expect(R.regionLine(sa)).toBe('Second Valley · Fleurieu Peninsula · South Australia');
  expect(R.regionLine(bali)).toBe('Ubud · Ubud & the north · Bali · Indonesia');
  expect(R.regionLine(undefined)).toBe('Region unknown');
});

test('same-name destinations in different states stay apart', () => {
  expect(R.regionKeys(vicRichmond)[2]).not.toBe(R.regionKeys(tasRichmond)[2]);
});

const post = (id: string, region: R.PostRegion | undefined, lonlat: [number, number]) => ({ id, region, place: { lonlat } });

test('the index answers country, region and destination filters by lookup; unknown only under All', () => {
  const posts = [
    post('sv', sa, [138.22, -35.51]), post('mf', hills, [138.72, -34.9]), post('ubud', bali, [115.26, -8.52]),
    post('plit', hr, [15.61, 44.88]), post('old', undefined, [138.5, -34.9]),
  ];
  const idx = R.buildRegionIndex(posts);
  expect(idx.unknown).toBe(1);
  expect(idx.countries).toEqual(['AU', 'HR', 'ID']);
  const ids = (s: R.FeedScope, here?: [number, number]) => R.postsIn(posts, idx, s, here).map((p) => p.id);
  expect(ids(R.ALL)).toEqual(['sv', 'mf', 'ubud', 'plit', 'old']);
  expect(ids(R.scopeFromKey('AU'))).toEqual(['sv', 'mf']);
  expect(ids(R.scopeFromKey('AU/au-sa/fleurieu-peninsula'))).toEqual(['sv']);
  expect(ids(R.scopeFromKey('ID'))).toEqual(['ubud']);
  expect(ids(R.scopeFromKey('ID/id-ba'))).toEqual(['ubud']);
  expect(ids(R.scopeFromKey('NZ'))).toEqual([]);
  // Nearby is distinct from All and from a region: only what's close to the phone (Adelaide here)
  expect(ids({ kind: 'nearby', km: 50 }, [138.6, -34.93])).toEqual(['mf', 'old']);
  expect(ids({ kind: 'nearby', km: 100 }, [138.6, -34.93])).toEqual(['sv', 'mf', 'old']);
  expect(ids({ kind: 'nearby', km: 10 }, [138.6, -34.93])).toEqual(['old']);
  expect(ids({ kind: 'nearby', km: 5 }, [138.75, -34.7])).toEqual([]);
  expect(ids({ kind: 'nearby', km: 50 })).toEqual([]);
  expect(R.scopeCrumbs(R.scopeFromKey('AU/au-sa/fleurieu-peninsula'), idx.nodes)).toEqual(['Australia', 'South Australia', 'Fleurieu Peninsula']);
  expect(R.scopeCrumbs(R.scopeFromKey('NZ'), idx.nodes)).toEqual(['New Zealand']);
  expect(R.scopeCrumbs(R.ALL, idx.nodes)).toEqual(['Everywhere']);
});

test('the picker search finds regions with posts first, and any listed country', () => {
  const idx = R.buildRegionIndex([post('sv', sa, [138.22, -35.51]), post('ubud', bali, [115.26, -8.52])]);
  expect(R.placeOptions(idx.nodes, 'bali').map((o) => o.name)).toEqual(['Bali', 'Ubud & the north']);
  const nz = R.placeOptions(idx.nodes, 'zealand');
  expect(nz).toEqual([{ key: 'NZ', name: 'New Zealand', sub: 'Country · no posts yet', count: 0, level: 'country' }]);
  expect(R.placeOptions(idx.nodes, '').map((o) => o.key)).toEqual(['AU', 'ID', 'ID/id-ba', 'AU/au-sa', 'AU/au-sa/fleurieu-peninsula', 'ID/id-ba/ubud-and-the-north']);
});

test('the index scales: 20,000 posts index and filter quickly', () => {
  const many = Array.from({ length: 20000 }, (_, i) => post(`p${i}`, i % 2 ? sa : bali, [138 + (i % 50) / 100, -35]));
  const t0 = Date.now();
  const idx = R.buildRegionIndex(many);
  const sa1 = R.postsIn(many, idx, R.scopeFromKey('AU/au-sa'));
  expect(sa1.length).toBe(10000);
  expect(Date.now() - t0).toBeLessThan(1500);
});

test('a submitted post keeps the tagged place’s region; old posts without one still appear', () => {
  let s = C.setProfile(C.setProfile(C.EMPTY_COMMUNITY, 'explorer-a', 'Coastal Kara'), 'explorer-b', 'Hills Wanderer');
  const place: C.PostPlace = { id: 'curated:second-valley', name: 'Second Valley', kind: 'beach', lonlat: [138.22, -35.51], verified: true };
  const { state, post: p } = C.submitPost(s, 'explorer-a', { place, caption: 'Clear water and rock pools by the jetty.', photo: 'file:///x.jpg', consentPublic: true, consentRoute: false, region: sa });
  s = C.moderate(state, 'moderator', p.id, 'approved');
  // a post saved by an older build, with no region
  s = { ...s, posts: [...s.posts, { ...s.posts[0], id: 'post-old', region: undefined }] };
  const feed = C.feedFor(s, 'explorer-b');
  expect(feed.find((x) => x.id === p.id)!.region).toEqual(sa);
  expect(feed.find((x) => x.id === 'post-old')!.region).toBeUndefined();
  const idx = R.buildRegionIndex(feed);
  expect(R.postsIn(feed, idx, R.ALL).length).toBe(2);
  expect(R.postsIn(feed, idx, R.scopeFromKey('AU')).map((x) => x.id)).toEqual([p.id]);
});

test('seeded test posts are approved, labelled, idempotent and carry their tips', () => {
  const seeds: SeedPost[] = [
    { key: 'sv', account: 'explorer-b', daysAgo: 3, region: sa, photo: 'place-photo', photoCredit: '© someone · CC BY-SA 4.0',
      place: { id: 'curated:second-valley', name: 'Second Valley', kind: 'beach', lonlat: [138.22, -35.51], verified: true }, caption: 'Test post: the cove.',
      tips: [{ key: 't1', account: 'explorer-a', minutesAfter: 5, text: 'Test tip: go early.' }, { key: 't2', account: 'explorer-b', minutesAfter: 9, replyTo: 't1', text: 'Test reply.' }] },
    { key: 'plit', account: 'explorer-a', daysAgo: 60, region: hr, place: { id: 'test:plitvice', name: 'Plitvice Lakes National Park', kind: 'reserve', lonlat: [15.61, 44.88], verified: false }, caption: 'Test post (map only).' },
  ];
  const s = addTestPosts(C.EMPTY_COMMUNITY, seeds, Date.UTC(2026, 11, 24));
  expect(addTestPosts(s, seeds)).toBe(s);
  const feed = C.feedFor(s, 'explorer-a');
  expect(feed.map((p) => [p.place.name, p.test, p.status])).toEqual([['Second Valley', true, 'approved'], ['Plitvice Lakes National Park', true, 'approved']]);
  expect(feed[0].tips).toBe(2);
  expect(feed[0].authorName).toBe('Explorer B (test)');
});

test('region shortcuts: regions people posted from, biggest first, states rather than whole countries; none invented', () => {
  const sg = R.regionFromAddress({ countryCode: 'SG', city: 'Singapore' })!;
  const posts = [
    post('sv', sa, [138.22, -35.51]), post('mf', hills, [138.72, -34.9]), post('ubud', bali, [115.26, -8.52]),
    post('plit', hr, [15.61, 44.88]), post('sg', sg, [103.85, 1.29]), post('old', undefined, [138.5, -34.9]),
  ];
  const idx = R.buildRegionIndex(posts);
  const chips = R.regionShortcuts(idx.nodes);
  expect(chips.map((n) => `${n.name} · ${n.count}`)).toEqual(['South Australia · 2', 'Bali · 1', 'Lika-Senj County · 1', 'Singapore · 1']);
  // each chip opens exactly its own posts
  expect(chips.map((n) => R.postsIn(posts, idx, R.scopeFromKey(n.key)).map((p) => p.id).join(','))).toEqual(['sv,mf', 'ubud', 'plit', 'sg']);
  expect(R.regionShortcuts(idx.nodes, 2)).toHaveLength(2);
  expect(R.regionShortcuts(R.buildRegionIndex([]).nodes)).toEqual([]);
});
