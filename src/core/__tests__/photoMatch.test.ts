import { CommonsFile, PhotoPlace, assignFiles, itemNamed, namesToFind, ownCategoryName, photoOf, rejectReason, usableFile } from '../photoMatch';

const henley: PhotoPlace = {
  id: 'osm:n250734877', name: 'Henley Beach', kind: 'beach', lonlat: [138.4921, -34.9172], aka: ['Henley Beach Jetty'],
  related: [{ name: 'Henley Beach Jetty', lonlat: [138.49213, -34.91975] }], area: 'South Australia',
};
const F = (title: string, extra: Partial<CommonsFile> = {}): CommonsFile => ({
  file: `File:${title}.jpg`, mime: 'image/jpeg', width: 2000, height: 1300,
  thumb: `https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/x.jpg/960px-x.jpg`, page: `https://commons.wikimedia.org/wiki/File:x.jpg`,
  licence: 'CC BY-SA 2.0', author: 'A Photographer', restrictions: '', title, description: '', categories: 'Henley Beach, South Australia',
  where: [138.4925, -34.9185], ...extra,
});

test('a view of the place, taken there and named, is accepted', () => {
  expect(rejectReason(F('Stormy weather at Henley Beach'), henley, 'nearby')).toBeNull();
  expect(rejectReason(F('Spring morning at the beach', { description: 'Henley Beach, South Australia.' }), henley, 'nearby')).toBeNull();
  expect(rejectReason(F('HENLEY BEACH JETTY - panoramio'), henley, 'nearby')).toBeNull();
});

test('licence: NC, ND, unknown, restricted or authorless attribution files are never used', () => {
  for (const licence of ['CC BY-NC-SA 2.0', 'CC BY-ND 4.0', 'All rights reserved', '']) expect(usableFile(F('Henley Beach', { licence }))).toBe(false);
  expect(usableFile(F('Henley Beach', { restrictions: 'personality' }))).toBe(false);
  expect(usableFile(F('Henley Beach', { author: '' }))).toBe(false);
  expect(usableFile(F('Henley Beach', { author: '', licence: 'CC0' }))).toBe(true);
  expect(usableFile(F('Henley Beach', { licence: 'Public domain', author: '' }))).toBe(true);
  expect(usableFile(F('Henley Beach', { categories: 'Images from Unsplash (review needed)' }))).toBe(false);
  expect(usableFile(F('Henley Beach', { mime: 'image/svg+xml' }))).toBe(false);
  expect(usableFile(F('Henley Beach', { width: 400, height: 300 }))).toBe(false);
});

test('photos of something else nearby, or of somewhere else, are not photos of the place', () => {
  expect(rejectReason(F('A Bag of Seed, Nikes, and a Leg Tattoo', { description: 'Henley Beach, South Australia, Australia' }), henley, 'nearby')).not.toBeNull();
  expect(rejectReason(F('Henley Beach Road traffic'), henley, 'nearby')).not.toBeNull();
  // what was there, not what you'd see: the State Government Photographer's archive
  expect(rejectReason(F('Henley Beach showing jetty(GN10076)', { licence: 'CC0', author: 'State Government Photographer' }), henley, 'category')).toBe('an old archive picture');
  expect(rejectReason(F('Beach little library, Henley Beach foreshore'), henley, 'nearby')).not.toBeNull();
  expect(rejectReason(F('St Michaels church, Henley Beach'), henley, 'nearby')).not.toBeNull();
  expect(rejectReason(F('Henley Beach locator map'), henley, 'p18')).not.toBeNull();
  expect(rejectReason(F('Henley Beach jetty 1925', { description: 'State Library of South Australia B 1234' }), henley, 'nearby')).not.toBeNull();
  // named, but taken in another state's Brighton (or 20 km away)
  expect(rejectReason(F('Stormy weather at Henley Beach', { where: [138.6, -35.1] }), henley, 'nearby')).toBe('taken somewhere else');
  // the beach nearby is another beach
  expect(rejectReason(F('Grange Beach - panoramio'), henley, 'nearby')).toBe('the title names another place');
  // geosearch needs the file's own position
  expect(rejectReason(F('Stormy weather at Henley Beach', { where: undefined }), henley, 'nearby')).toBe('no location');
});

test('a one-word name or a name without its kind must also be a view: not a fossil, an animal or a flower', () => {
  const eum: PhotoPlace = { id: 'x', name: 'Eumeralla', kind: 'beach', lonlat: [142.0, -38.3], area: 'Victoria' };
  expect(rejectReason(F('Eumeralla Formation ornithopod pedes', { where: undefined, categories: 'Fossils of Victoria' }), eum, 'search')).not.toBeNull();
  const seal: PhotoPlace = { id: 'y', name: 'Fur Seal Lookout', kind: 'lookout', lonlat: [137.6, -36.0] };
  expect(rejectReason(F('New Zealand fur seal (Arctocephalus forsteri) female with suckling pup Kangaroo Island', { where: [137.6005, -36.0005] }), seal, 'nearby')).not.toBeNull();
  const park: PhotoPlace = { id: 'z', name: 'Little Desert National Park', kind: 'reserve', lonlat: [141.7, -36.5] };
  expect(rejectReason(F('Purple orchid Little Desert National Park', { where: undefined }), park, 'category')).not.toBeNull();
  expect(rejectReason(F('Sunset over Little Desert National Park', { where: undefined }), park, 'category')).toBeNull();
});

test('found by name alone: needs the name in the title and the right state (three states have a Brighton Jetty)', () => {
  const brighton: PhotoPlace = { id: 'osm:w29222096', name: 'Brighton Jetty', kind: 'beach', lonlat: [138.51318, -35.01746], area: 'South Australia' };
  expect(rejectReason(F('Brighton Jetty at dusk', { where: undefined, categories: 'Brighton, South Australia' }), brighton, 'search')).toBeNull();
  expect(rejectReason(F('Brighton Jetty at dusk', { where: undefined, categories: 'Brighton, Victoria' }), brighton, 'search')).toBe('no position and no state');
  expect(rejectReason(F('Brighton Jetty at dusk', { where: [144.98, -37.91], categories: 'Brighton, South Australia' }), brighton, 'search')).toBe('taken somewhere else');
});

test('names: the place, its other names and the usual ways a beach and its jetty are written', () => {
  const largs: PhotoPlace = { id: 'osm:w29222198', name: 'Largs Bay Jetty', kind: 'beach', lonlat: [138.48435, -34.82451] };
  expect(namesToFind(largs)).toEqual(expect.arrayContaining(['largs bay jetty', 'largs jetty', 'largs bay beach']));
  expect(rejectReason(F('Largs Jetty SA - panoramio', { categories: 'Largs Bay, South Australia', where: [138.485, -34.825] }), largs, 'nearby')).toBeNull();
  const semPark: PhotoPlace = { id: 'osm:w75687584', name: 'Semaphore Park Beach', kind: 'beach', lonlat: [138.47561, -34.85725] };
  expect(namesToFind(semPark)).not.toContain('semaphore beach'); // a different beach
  expect(rejectReason(F('Semaphore Jetty at sunset', { where: [138.477, -34.838], categories: 'Semaphore, South Australia' }), semPark, 'nearby')).not.toBeNull();
});

test('a photo of the related jetty says so; one file goes to one place only', () => {
  expect(photoOf(F('HENLEY BEACH JETTY - panoramio'), henley)).toBe('Henley Beach Jetty');
  expect(photoOf(F('Stormy weather at Henley Beach'), henley)).toBeUndefined();
  const f = F('Coast near Grange and Henley');
  const out = assignFiles([
    { placeId: 'a', file: f, how: 'nearby', d: 900 },
    { placeId: 'b', file: f, how: 'nearby', d: 200 },
    { placeId: 'c', file: F('Other'), how: 'nearby', d: 10 },
    { placeId: 'a', file: F('Item image'), how: 'p18', d: 50 },
  ]);
  expect(out.get('b')?.map((x) => x.file.title)).toEqual(['Coast near Grange and Henley']);
  expect(out.get('a')?.map((x) => x.file.title)).toEqual(['Item image']);
});

describe('a Wikidata item the map does not link (item)', () => {
  const falls: PhotoPlace = { id: 'osm:n1', name: 'Ingalalla Falls', kind: 'waterfall', lonlat: [138.2525, -35.5452], area: 'South Australia' };
  test('only an item with the exact full name counts as the place', () => {
    expect(itemNamed(falls, ['Ingalalla Falls'])).toBe(true);
    expect(itemNamed(falls, ['ingalalla  falls'])).toBe(true);
    expect(itemNamed(falls, ['Ingalalla'])).toBe(false); // the town or the creek, not the falls
    expect(itemNamed(falls, ['Ingalalla Falls Road'])).toBe(false);
    expect(itemNamed({ name: 'Brighton' }, ['Brighton'])).toBe(false); // a one-word name is never enough
    expect(itemNamed({ name: 'Pantai Pandawa', aka: ['Pandawa Beach'] }, ['Pandawa Beach'])).toBe(true);
  });
  test("its image is held to the strict rules, not taken on the item's word", () => {
    const at: [number, number] = [138.2526, -35.5455];
    expect(rejectReason(F('Ingalalla Falls in winter', { where: at, categories: '' }), falls, 'item')).toBeNull();
    // the p18 route would take this; an item we linked ourselves must name the place
    expect(rejectReason(F('IMG 2041', { where: at, categories: '' }), falls, 'p18')).toBeNull();
    expect(rejectReason(F('IMG 2041', { where: at, categories: '' }), falls, 'item')).not.toBeNull();
    expect(rejectReason(F('Ingalalla Falls road sign', { where: at, categories: '' }), falls, 'item')).not.toBeNull();
    expect(rejectReason(F('Ingalalla Falls', { where: [138.40, -35.60], categories: '' }), falls, 'item')).toBe('taken somewhere else');
  });
  test('a map-linked item image outranks one we linked, which outranks category and nearby files', () => {
    const f = F('Ingalalla Falls');
    const out = assignFiles([{ placeId: 'b', file: f, how: 'nearby', d: 10 }, { placeId: 'a', file: f, how: 'item', d: 50 }]);
    expect(out.get('a')?.[0].how).toBe('item');
    expect(out.has('b')).toBe(false);
  });
});

test("a place's own Commons category is looked up only under a full name that says what it is", () => {
  expect(ownCategoryName({ name: 'Ingalalla Falls' })).toBe('Ingalalla Falls');
  expect(ownCategoryName({ name: 'Deep Creek Conservation Park' })).toBe('Deep Creek Conservation Park');
  expect(ownCategoryName({ name: 'Hallett Cove' })).toBe('Hallett Cove'); // a cove: its files must still name it and be there
  expect(ownCategoryName({ name: 'Semaphore' })).toBeNull(); // a suburb's category is not the beach
  expect(ownCategoryName({ name: 'Victor Harbor' })).toBeNull();
  expect(ownCategoryName({ name: 'The Wheatsheaf Hotel' })).toBeNull();
  expect(ownCategoryName({ name: null })).toBeNull();
});

test('a plant or animal photographed at the place is not a photo of the place', () => {
  const creek: PhotoPlace = { id: 'osm:w2', name: 'Cobbler Creek Recreation Park', kind: 'reserve', lonlat: [138.66, -34.80], area: 'South Australia' };
  const at: [number, number] = [138.661, -34.801];
  expect(rejectReason(F('Columba livia (rock pigeon) in Cobbler creek', { where: at }), creek, 'category')).not.toBeNull();
  expect(rejectReason(F('Red gum, Cobbler Creek', { where: at, description: 'Eucalyptus camaldulensis' }), creek, 'nearby')).not.toBeNull();
  expect(rejectReason(F('Australian Spotted Crake Porzana fluminea Cobbler Creek', { where: at }), creek, 'category')).not.toBeNull();
  expect(rejectReason(F('Emu, Cobbler Creek Recreation Park', { where: at }), creek, 'category')).not.toBeNull();
  // the view itself still counts
  expect(rejectReason(F('Cobbler Creek Recreation Park walking trail', { where: at }), creek, 'category')).toBeNull();
});
