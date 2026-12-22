import { GemDraft, gemProblems, privateSpots } from '../gems';
import { m } from './helpers';

const ok: GemDraft = { title: 'Fern Gully Falls', description: 'A short shady walk to a seasonal waterfall. Best after rain.', category: 'waterfall',
  lonlat: m(5000, 5000), consentPublic: true, consentAccess: true, consentPhotos: true, photos: 1 };

test('a careful suggestion passes', () => {
  expect(gemProblems(ok, { adult: true, spots: [] })).toEqual([]);
});

test('under-18s and unconfirmed ages cannot publish', () => {
  expect(gemProblems(ok, { adult: false, spots: [] })[0]).toMatch(/18 or over/);
  expect(gemProblems(ok, { adult: null, spots: [] })[0]).toMatch(/18 or over/);
});

test('contact details, addresses and private categories are refused', () => {
  for (const description of ['Call me on 0412 345 678 for directions', 'Park outside 12 Smith Street and walk in', 'Email me at a@b.com', 'More at www.example.com', 'Follow @wanderer for more'])
    expect(gemProblems({ ...ok, description }, { adult: true, spots: [] }).join()).toMatch(/Leave out/);
  expect(gemProblems({ ...ok, category: 'revisit' }, { adult: true, spots: [] }).join()).toMatch(/outdoor public places/);
});

test('places near home-like spots or any work stop cannot be shared', () => {
  const home = m(0, 0), client = m(3000, 0);
  const ends = [
    { lonlat: m(10, 5), work: false }, { lonlat: m(-20, 0), work: false }, { lonlat: m(0, 30), work: false }, // home: often
    { lonlat: client, work: true }, // a client stop: once is enough
    { lonlat: m(9000, 9000), work: false }, // a one-off beach trip: not private
  ];
  const spots = privateSpots(ends);
  expect(spots.length).toBe(2);
  expect(gemProblems({ ...ok, lonlat: m(150, 150) }, { adult: true, spots }).join()).toMatch(/can’t be shared/);
  expect(gemProblems({ ...ok, lonlat: m(3100, 100) }, { adult: true, spots }).join()).toMatch(/can’t be shared/);
  expect(gemProblems({ ...ok, lonlat: m(9000, 9000) }, { adult: true, spots })).toEqual([]);
  void home;
});

test('consent is required, including for photos', () => {
  expect(gemProblems({ ...ok, consentPublic: false }, { adult: true, spots: [] }).join()).toMatch(/public \(without your name\)/);
  expect(gemProblems({ ...ok, consentPhotos: false }, { adult: true, spots: [] }).join()).toMatch(/no people/);
  expect(gemProblems({ ...ok, consentPhotos: false, photos: 0 }, { adult: true, spots: [] })).toEqual([]);
});
