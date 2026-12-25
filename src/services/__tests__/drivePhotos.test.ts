import fs from 'fs';
import path from 'path';
import { SCENIC_DRIVES } from '../../data/scenicDrives';
import { DRIVE_PHOTOS } from '../../data/drivePhotos.generated';
import { drivePhotos } from '../placeGallery';

const NEW_ROUTES = ['scenic:route-31-coastal', 'scenic:route-52-hills-seascapes', 'scenic:nz-catlins', 'scenic:nz-southern-scenic-west', 'scenic:no-atlantic-road'];

describe('scenic drive photos', () => {
  test('every one of the five new routes has at least one real, bundled, credited photo', () => {
    for (const id of NEW_ROUTES) {
      const g = drivePhotos(id);
      expect(g.length).toBeGreaterThan(0);
      expect(g[0].asset).toBeTruthy();
      expect(g[0].credit).toMatch(/Photo: .+ · (CC|Public)/);
      expect(g[0].link).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
    }
  });
  test('each photo file is in the app, is a JPEG, and is counted once', () => {
    const src = fs.readFileSync(path.join(__dirname, '../../data/drivePhotos.generated.ts'), 'utf8');
    const assets = [...src.matchAll(/assets\/drives\/([^']+)'/g)].map((m) => m[1]);
    expect(new Set(assets).size).toBe(assets.length);
    expect(new Set(DRIVE_PHOTOS.map((d) => d.file)).size).toBe(DRIVE_PHOTOS.length);
    for (const a of assets) {
      const b = fs.readFileSync(path.join(__dirname, '../../../assets/drives', a));
      expect(b.subarray(0, 3).toString('hex')).toBe('ffd8ff');
      expect(b.length).toBeLessThan(400_000);
    }
  });
  test('only reusable licences; photos belong to a real route; the reviewed-out files are not used', () => {
    const ids = new Set(SCENIC_DRIVES.map((d) => d.id));
    for (const d of DRIVE_PHOTOS) {
      expect(d.licence).toMatch(/^(CC0|Public domain|CC BY(-SA)? \d\.\d)$/);
      expect(ids.has(d.route)).toBe(true);
    }
    const manifest = require('../../data/drivePhotos.json').photos as { file: string; use: boolean }[];
    for (const m of manifest.filter((x) => !x.use)) expect(DRIVE_PHOTOS.some((d) => d.file === m.file)).toBe(false);
  });
  test('the hero comes first', () => {
    expect(drivePhotos('scenic:route-31-coastal')[0].key).toBe('drive:Sellick Beach looking north.jpg');
  });
});
