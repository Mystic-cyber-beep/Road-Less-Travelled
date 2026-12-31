import { contributionProblems, contributorLevel } from '../../core/contributions';

const ok = { caption: 'Best after rain', creditName: 'Kara', ownPhoto: true, rightPlace: true, noPeople: true, consentShow: true, photos: 1 };

test('photo contribution rules', () => {
  expect(contributionProblems(ok, { adult: true, pendingHere: 0 })).toEqual([]);
  expect(contributionProblems(ok, { adult: null, pendingHere: 0 })).toEqual([]); // no age gate (founder, 24 Dec)
  expect(contributionProblems({ ...ok, photos: 2 }, { adult: true, pendingHere: 2 }).join()).toMatch(/Up to 3/);
  expect(contributionProblems({ ...ok, caption: 'Call 0412 345 678' }, { adult: true, pendingHere: 0 }).join()).toMatch(/phone numbers/);
  expect(contributionProblems({ ...ok, creditName: 'me@mail.com' }, { adult: true, pendingHere: 0 }).join()).toMatch(/emails/);
  expect(contributionProblems({ ...ok, ownPhoto: false }, { adult: true, pendingHere: 0 }).join()).toMatch(/took yourself/);
  expect(contributionProblems({ ...ok, noPeople: false }, { adult: true, pendingHere: 0 }).join()).toMatch(/recognised/);
  expect(contributionProblems({ ...ok, photos: 0 }, { adult: true, pendingHere: 0 }).join()).toMatch(/Choose a photo/);
});

test('the contributor stamp counts approved photos only', () => {
  expect(contributorLevel(0).next).toBe(1);
  expect(contributorLevel(1).title).toBe('Contributor');
  expect(contributorLevel(3).title).toBe('Place Scout');
  expect(contributorLevel(12).next).toBeNull();
});

test('add a photo to a place: review, gallery, report, withdraw; nothing sent anywhere', async () => {
  require('expo-sqlite').__resetAll();
  jest.resetModules();
  const fetchSpy = jest.fn(async () => { throw new Error('offline'); });
  (globalThis as any).fetch = fetchSpy;
  const c = require('../contributions') as typeof import('../contributions');
  const { placeGallery } = require('../placeGallery') as typeof import('../placeGallery');
  const place = { id: 'osm:n9', kind: 'waterfall' as const, name: 'Second Falls', lonlat: [138.72, -34.895] as [number, number], source: 'osm' as const, info: {} };

  const FS = require('expo-file-system/legacy');
  const picked = `${FS.cacheDirectory}IMG_1.jpg`;
  require('fs').copyFileSync(require('path').join(__dirname, '../../../test/fixtures/photos/says-where.jpg'), (await FS.makeDirectoryAsync(FS.cacheDirectory), picked.replace('file://', '')));
  const [made] = await c.submitPhotos(place, [picked], { caption: ' Worth the climb ', creditName: 'Kara' });
  expect(made).toMatchObject({ status: 'pending', caption: 'Worth the climb', placeId: 'osm:n9' });
  expect(made.local).not.toBe(picked); // the app's own re-saved copy
  expect(await placeGallery(place)).toEqual([]); // not shown until a person approves it
  expect(await c.pendingFor('osm:n9')).toBe(1);

  await c.moderateContribution(made.id, true);
  const g = await placeGallery(place);
  expect(g).toHaveLength(1);
  expect(g[0]).toMatchObject({ caption: 'Worth the climb', contributionId: made.id });
  expect(g[0].credit).toMatch(/Kara/);

  await c.reportContribution(made.id, 'inappropriate');
  expect(await placeGallery(place)).toEqual([]); // hidden straight away
  await c.withdrawContribution(made.id);
  expect(await c.myContributions()).toEqual([]);
  expect(fetchSpy).not.toHaveBeenCalled(); // no Wikidata link: no photo lookups; nothing uploaded
});
