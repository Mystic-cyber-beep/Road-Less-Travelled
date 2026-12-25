import * as C from '../communityPosts';
import * as R from '../postRegions';

const fleurieu = R.regionFromCatalogue({ name: 'Fleurieu Peninsula', state: 'SA', country: 'AU' }, 'Victor Harbor');
const florence = R.regionFromAddress({ countryCode: 'IT', country: 'Italy', state: 'Tuscany', city: 'Florence' })!;
const siena = R.regionFromAddress({ countryCode: 'IT', country: 'Italy', state: 'Tuscany', city: 'Siena' })!;
const ubud = R.regionFromCatalogue({ name: 'Bali: Ubud & the north (pilot)', state: 'Bali', country: 'ID' }, 'Ubud');
const post = (id: string, region: R.PostRegion | undefined, lonlat: [number, number], name = id) => ({ id, region, place: { lonlat, name } });
const posts = [
  post('granite', fleurieu, [138.6268, -35.5644], 'Granite Island'),
  post('piazzale', florence, [11.265, 43.7629]),
  post('campo', siena, [11.3317, 43.3184]),
  post('monkey', ubud, [115.258, -8.5188]),
  post('old-unknown', undefined, [138.62, -35.55]), // an older post with no region, at Victor Harbor
];
const at = (p: Omit<R.FeedPlace, 'kind'>): R.FeedPlace => ({ kind: 'place', ...p });
const victor = at({ name: 'Victor Harbor', sub: 'South Australia, Australia', lonlat: [138.617, -35.552], bbox: [138.58, -35.59, 138.66, -35.52], country: 'AU', admin: 'South Australia', level: 'place', radiusKm: 8 });
const idx = R.buildRegionIndex(posts);
const ids = (s: R.FeedScope) => R.postsIn(posts, idx, s).map((p) => p.id);

test('every ISO country and territory can be chosen, with everyday names', () => {
  expect(Object.keys(R.COUNTRIES).length).toBeGreaterThanOrEqual(249);
  expect(R.COUNTRIES.IT).toBe('Italy');
  expect(R.COUNTRIES.US).toBe('United States');
  const all = R.allCountries(idx.nodes);
  expect(all.find((c) => c.code === 'IT')!.count).toBe(2);
  expect(all.find((c) => c.code === 'PE')!.count).toBe(0); // Peru: no posts, still listed
  // other names find a country
  expect(R.placeOptions(idx.nodes, 'USA').map((o) => o.key)).toContain('US');
  expect(R.placeOptions(idx.nodes, 'Holland').map((o) => o.key)).toContain('NL');
});

test('Victor Harbor and Victor Harbour are the same place; posts there are found by where they are', () => {
  expect(R.nameKey('Victor Harbour')).toBe(R.nameKey('Victor Harbor'));
  expect(ids(victor).sort()).toEqual(['granite', 'old-unknown']);
  // typed with the other spelling and no bounds, it still matches by name in the post's region
  const harbour = at({ ...victor, name: 'Victor Harbour', bbox: undefined, lonlat: [138.0, -35.0], radiusKm: 6 });
  expect(ids(harbour)).toEqual(['granite']);
});

test('Italy → Tuscany → Florence and Siena, without anyone’s location', () => {
  expect(ids(at({ name: 'Italy', sub: 'Country', lonlat: [12.5, 42.5], country: 'IT', level: 'country', radiusKm: 60 })).sort()).toEqual(['campo', 'piazzale']);
  expect(ids(at({ name: 'Tuscany', sub: 'Italy', lonlat: [11.1, 43.4], bbox: [9.7, 42.2, 12.4, 44.5], country: 'IT', admin: 'Tuscany', level: 'admin', radiusKm: 60 })).sort()).toEqual(['campo', 'piazzale']);
  expect(ids(at({ name: 'Florence', sub: 'Tuscany, Italy', lonlat: [11.2558, 43.7696], country: 'IT', level: 'place', radiusKm: 10 }))).toEqual(['piazzale']);
  expect(ids(at({ name: 'Siena', sub: 'Tuscany, Italy', lonlat: [11.33, 43.318], country: 'IT', level: 'place', radiusKm: 8 }))).toEqual(['campo']);
});

test('same-name towns in different countries stay apart', () => {
  // a Florence in Alabama is nowhere near the Italian post, and not in Italy
  expect(ids(at({ name: 'Florence', sub: 'Alabama, United States', lonlat: [-87.677, 34.7998], country: 'US', level: 'place', radiusKm: 10 }))).toEqual([]);
});

test('a country or place with no posts is a real, empty choice', () => {
  expect(ids({ kind: 'region', country: 'PE' })).toEqual([]);
  expect(ids(at({ name: 'Kyoto', sub: 'Japan', lonlat: [135.768, 35.0116], country: 'JP', level: 'place', radiusKm: 12 }))).toEqual([]);
  expect(R.scopeCrumbs(victor, idx.nodes)).toEqual(['Victor Harbor, South Australia, Australia']);
});

test('older posts get the region of their own tagged place, everything else kept', () => {
  const s: C.CommunityState = { ...C.EMPTY_COMMUNITY, posts: [
    { id: 'p1', account: 'explorer-a', authorPublicId: 'x', authorName: 'A', place: { id: 'q', name: 'Granite Island', kind: 'reserve', lonlat: [138.6268, -35.5644], verified: false }, caption: 'c', status: 'approved', createdAt: 1, test: true } as any,
    { id: 'p2', account: 'explorer-a', authorPublicId: 'x', authorName: 'A', place: { id: 'r', name: 'Somewhere', kind: 'reserve', lonlat: [0, 0], verified: false }, caption: 'c', status: 'approved', createdAt: 2, test: true } as any,
  ], appreciations: { p1: ['explorer-b'] } };
  const b = C.backfillRegions(s, (place) => (place.name === 'Granite Island' ? fleurieu : null));
  expect(b.filled).toBe(1);
  expect(b.state.posts[0]).toMatchObject({ id: 'p1', region: fleurieu, createdAt: 1 });
  expect(b.state.posts[1].region).toBeUndefined(); // unknown stays unknown, tried again later
  expect(b.state.appreciations).toEqual({ p1: ['explorer-b'] });
});
