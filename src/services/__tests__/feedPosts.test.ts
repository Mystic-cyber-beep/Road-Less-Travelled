import fs from 'fs';
import { goWords, sideBySide } from '../feedShape';
import * as C from '../../core/communityPosts';
import { closureFor } from '../closures';
import path from 'path';
import { FEED_PHOTOS } from '../../data/feedPhotos.generated';
import { haversine } from '../../core/geo';
import { ON_PHOTO, PALETTES, themeFor } from '../../theme';
import { testSeeds } from '../communitySeed';
import { feedRoad } from '../feedRoads';
import { feedPlaces } from '../feedMix';
import { fitCredit } from '../../core/photoLicence';
import { fileKey, leadPhoto } from '../placeGallery';


const seeds = testSeeds();
describe('the Feed’s built-in posts', () => {
  test('every photo ships in the app, with a photographer, a licence and its page', () => {
    for (const s of seeds.filter((x) => x.photo)) {
      const g = leadPhoto(s.place as any)!;
      expect([s.key, !!g?.asset]).toEqual([s.key, true]);
      expect(g.short).toMatch(/^© \S.* · (CC|Public)/);
      expect(g.link).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
    }
    for (const d of FEED_PHOTOS) expect(d.licence).toMatch(/^(CC0|Public domain|CC BY(-SA)? \d\.\d)$/);
    const files = fs.readdirSync(path.join(__dirname, '../../../assets/feed'));
    expect(files.length).toBe(FEED_PHOTOS.length);
    for (const f of files) expect(fs.statSync(path.join(__dirname, '../../../assets/feed', f)).size).toBeLessThan(400_000);
  });
  test('the first posts all have a photo and a real road, and one of them is a small outing', () => {
    const first = [...seeds].sort((a, b) => a.daysAgo - b.daysAgo).slice(0, 6);
    for (const s of first.filter((x) => x.photo)) expect([s.key, !!feedRoad(s as any)]).toEqual([s.key, true]);
    expect(first.filter((s) => s.photo).length).toBeGreaterThan(3);
    expect(first.some((s) => (feedRoad(s as any)?.km ?? 99) < 3)).toBe(true);
  });
  test('each road is real points close together that pass near its place', () => {
    for (const s of seeds) {
      const r = feedRoad(s as any);
      if (!r) continue;
      expect(r.line.length).toBeGreaterThan(5);
      expect([s.key, Math.min(...r.line.map((p) => haversine(p, r.pin))) < 2500]).toEqual([s.key, true]);
      expect(r.km).toBeGreaterThan(1); expect(r.km).toBeLessThan(30);
    }
  });
  test('everyone is marked as made up and nobody is given likes', () => {
    for (const s of seeds) { expect(s.caption).toMatch(/^Test post/); expect(JSON.stringify(s)).not.toMatch(/apprec|likes/i); }
  });
});
test('“Take me there” and a loved heart are easy to see in every palette', () => {
  const lum = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const p of PALETTES) for (const dark of [false, true]) {
    const t = themeFor(p.id, dark);
    expect([p.id, dark, ratio(t.primary, t.bg) > 4.5]).toEqual([p.id, dark, true]);
    expect([p.id, dark, ratio(t.dark ? '#FF4D5E' : '#D92D3A', t.bg) > 3]).toEqual([p.id, dark, true]);
  }
});
describe('places of their own in the Feed', () => {
  const here: [number, number] = [138.6007, -34.9285];
  test('real, named, with a credited photo, never the same photo twice', () => {
    const ps = feedPlaces(here, 5);
    expect(ps.length).toBeGreaterThan(40);
    for (const p of ps) { expect(p.name).toBeTruthy(); expect(p.why.length).toBeGreaterThan(5); expect(p.photos[0].short).toMatch(/^© \S/); expect(p.photos[0].link).toMatch(/^https/); }
    expect(new Set(ps.map((p) => p.photos[0].key)).size).toBe(ps.length);
    expect(ps.some((p) => p.near)).toBe(true); expect(ps.some((p) => !p.near)).toBe(true);
  });
  test('a flat photo is left out, lovely ones come first', () => {
    const LOOKS = require('../../data/feedLooks.json'), ps = feedPlaces(here, 5);
    for (const p of ps) expect([p.name, LOOKS.dull.includes(fileKey(p.photos[0].key))]).toEqual([p.name, false]);
    const open = ps.filter((p) => !p.shut); expect(open.findIndex((p) => !p.good)).toBeGreaterThan(open.filter((p) => p.good).length - 1);
    expect(LOOKS.good.filter((x: string) => LOOKS.dull.includes(x))).toEqual([]);
  });
  test('without a location nothing claims to be near', () => {
    for (const p of feedPlaces(null, 5)) { expect(p.m).toBeNull(); expect(p.near).toBe(false); }
  });
});
test('a long credit loses the host’s name, never the photographer or the licence', () => {
  expect(fitCredit('Photo: A Person, CC BY 2.0, via Wikimedia Commons', 80)).toBe('Photo: A Person, CC BY 2.0, via Wikimedia Commons');
  expect(fitCredit('Photo: A Person, CC BY 2.0, via Wikimedia Commons', 40)).toBe('Photo: A Person, CC BY 2.0');
  expect(fitCredit('Photo: B · CC BY 4.0 · resized · Wikimedia Commons', 40)).toBe('Photo: B · CC BY 4.0 · resized');
});

describe('photos keep their own shape', () => {
  test('posting keeps it, and leaves out one that makes no sense', () => {
    const s0 = C.setProfile(C.EMPTY_COMMUNITY, 'explorer-a', 'Maya');
    const d = { place: { id: 'osm:n1', name: 'X', kind: 'beach', lonlat: [138, -35], verified: true }, caption: 'A good long walk by the sea.', photo: 'file:///a.jpg', photoCredit: 'Photo: me', consentPublic: true, consentRoute: false } as any;
    expect(C.submitPost(s0, 'explorer-a', { ...d, photoRatio: 4 / 3 }).post.photoRatio).toBe(1.333);
    for (const r of [0, -1, NaN, Infinity, undefined]) expect(C.submitPost(s0, 'explorer-a', { ...d, photoRatio: r }).post).not.toHaveProperty('photoRatio');
  });
  test('two side by side share one height and fit the width', () => {
    const [a, b] = sideBySide({ photos: [{ key: 'a', ratio: 0.75 }] } as any, { photos: [{ key: 'b', ratio: 1.5 }] } as any, 412);
    expect(a.h).toBe(b.h); expect(a.w + b.w).toBeLessThanOrEqual(412); expect(Math.abs(a.w / a.h - 0.75)).toBeLessThan(0.02);
  });
  test('the time is always said as a guess; far away it is a distance', () => {
    expect(goWords(null)).toBe('');
    for (const m of [2_000, 13_000, 76_000, 400_000]) expect(goWords(m)).toMatch(/^about/);
    expect(goWords(9_000_000)).toMatch(/away$/);
  });
});
test('a place that is shut says so, is never near or in today’s post, and comes at most once', () => {
  for (const seed of [1, 2, 3]) {
    const ps = feedPlaces([138.6, -34.93], seed), shut = ps.filter((p) => closureFor(p.place));
    expect(shut.length).toBeLessThanOrEqual(1);
    for (const p of shut) expect([p.name, !!p.shut, p.near, p.good]).toEqual([p.name, true, false, false]);
  }
});
