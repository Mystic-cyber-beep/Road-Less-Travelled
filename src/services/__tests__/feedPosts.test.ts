import fs from 'fs';
import path from 'path';
import { FEED_PHOTOS } from '../../data/feedPhotos.generated';
import { haversine } from '../../core/geo';
import { ON_PHOTO, PALETTES, themeFor } from '../../theme';
import { testSeeds } from '../communitySeed';
import { feedRoad } from '../feedRoads';
import { feedPlaces } from '../feedMix';
import { fitCredit } from '../../core/photoLicence';
import { leadPhoto } from '../placeGallery';

const MAPS = require('../../data/feedMaps.json');
const hasPoster = (id: string) => !!MAPS[id];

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
    for (const s of first.filter((x) => x.photo)) expect([s.key, !!feedRoad(s as any), hasPoster(s.place.id)]).toEqual([s.key, true, true]);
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
test('words on the Feed’s coloured posts and its main button are readable in every palette', () => {
  const lum = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const bg of ['#0F3B47', '#BF4128', '#5B2A4E']) { expect(ratio('#FFF6E6', bg)).toBeGreaterThan(4.5); expect(ratio('#F1E3D0', bg)).toBeGreaterThan(4); }
  for (const p of PALETTES) for (const dark of [false, true]) {
    const t = themeFor(p.id, dark);
    expect([p.id, dark, ratio(t.ctaText, t.cta) > 4.5]).toEqual([p.id, dark, true]);
    expect([p.id, dark, ratio(dark ? '#FF4D5E' : '#D92D3A', t.bg) > 3]).toEqual([p.id, dark, true]); // a liked heart
  }
  expect(ratio(ON_PHOTO.ink, ON_PHOTO.paper)).toBeGreaterThan(4.5);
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
  test('without a location nothing claims to be near', () => {
    for (const p of feedPlaces(null, 5)) { expect(p.m).toBeNull(); expect(p.near).toBe(false); }
  });
});
test('a long credit loses the host’s name, never the photographer or the licence', () => {
  expect(fitCredit('Photo: A Person, CC BY 2.0, via Wikimedia Commons', 80)).toBe('Photo: A Person, CC BY 2.0, via Wikimedia Commons');
  expect(fitCredit('Photo: A Person, CC BY 2.0, via Wikimedia Commons', 40)).toBe('Photo: A Person, CC BY 2.0');
  expect(fitCredit('Photo: B · CC BY 4.0 · resized · Wikimedia Commons', 40)).toBe('Photo: B · CC BY 4.0 · resized');
});
