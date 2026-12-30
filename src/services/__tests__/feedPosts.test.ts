import fs from 'fs';
import path from 'path';
import { FEED_PHOTOS } from '../../data/feedPhotos.generated';
import { haversine } from '../../core/geo';
import { ON_PHOTO, PALETTES, themeFor } from '../../theme';
import { testSeeds } from '../communitySeed';
import { feedRoad } from '../feedRoads';
import { fitCredit } from '../../core/photoLicence';
import { leadPhoto } from '../placeGallery';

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
    for (const s of first) expect([s.key, !!s.photo, !!feedRoad(s as any)]).toEqual([s.key, true, true]);
    expect(first.some((s) => feedRoad(s as any)!.km < 3)).toBe(true);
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
test('words and buttons on a photo are readable in every palette', () => {
  const lum = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const p of PALETTES) for (const dark of [false, true]) {
    const t = themeFor(p.id, dark);
    expect(ratio(dark ? ON_PHOTO.ink : t.header, ON_PHOTO.paper)).toBeGreaterThan(4.5); // Take me there
    expect(ratio(t.ctaText, t.cta)).toBeGreaterThan(3); // a pinned bookmark
  }
  expect(ratio('#FFFFFF', '#D92D3A')).toBeGreaterThan(4.5); // a liked heart
});
test('a long credit loses the host’s name, never the photographer or the licence', () => {
  expect(fitCredit('Photo: A Person, CC BY 2.0, via Wikimedia Commons', 80)).toBe('Photo: A Person, CC BY 2.0, via Wikimedia Commons');
  expect(fitCredit('Photo: A Person, CC BY 2.0, via Wikimedia Commons', 40)).toBe('Photo: A Person, CC BY 2.0');
  expect(fitCredit('Photo: B · CC BY 4.0 · resized · Wikimedia Commons', 40)).toBe('Photo: B · CC BY 4.0 · resized');
});
