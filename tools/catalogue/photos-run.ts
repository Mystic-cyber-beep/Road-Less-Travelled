/**
 * Refreshes the committed catalogue's photos and merge rules without a new map download:
 *
 *   npx tsc -p tools/catalogue && node build/catalogue/tools/catalogue/photos-run.js
 *
 * Reads src/data/catalogue.json, folds duplicate records into one entry per destination (the same
 * rules as the app), finds photos (tools/catalogue/photos.ts), applies tools/catalogue/reviews.json,
 * and writes catalogue.json (compact), docs/catalogue/photo-manifest.json and COVERAGE.md with
 * before/after counts. ingest.ts runs the same steps after its map download, so CI reproduces it.
 * PHOTO_MINUTES (default 90) bounds the time spent; answers are cached in build/photo-cache.
 */
import * as fs from 'fs';
import * as path from 'path';
import { Entry, Photo, Review, allPhotos, canonicaliseEntries, configure, enrichPhotos, apiCalls } from './photos';
import { coverage, photoOrder } from './report';

const ROOT = path.resolve(__dirname, '../../../..');

const STATES: Record<string, string> = { SA: 'South Australia', VIC: 'Victoria', NSW: 'New South Wales', QLD: 'Queensland', WA: 'Western Australia', TAS: 'Tasmania', NT: 'Northern Territory', ACT: 'Australian Capital Territory' };
/** Region id → the state or island a file found by name must mention. */
export const areasOf = (regions: { id: string; state: string }[]) => Object.fromEntries(regions.map((r) => [r.id, STATES[r.state] ?? r.state]));

/**
 * Names a reviewer gave catalogue places (src/data/curatedPlaces.json: a curated destination's
 * title, for the map record it was checked against): catalogue id → names.
 */
export function reviewedNamesOf(curated: { title: string; reviewed?: boolean; curation?: { placeId?: string } }[], entries: Entry[]): Record<string, string[]> {
  const byId = new Map<string, Entry>();
  for (const e of entries) for (const id of [e.id, ...(e.aliases ?? [])]) if (!byId.has(id)) byId.set(id, e);
  const out: Record<string, string[]> = {};
  for (const c of curated) {
    const e = c.reviewed && c.curation?.placeId ? byId.get(c.curation.placeId) : undefined;
    const t = c.title.split(',')[0].trim(); // "Ochre Point, Moana" → "Ochre Point"
    if (e && t && t !== e.name) (out[e.id] ??= []).push(t);
  }
  return out;
}

/** Wikimedia's own image server, without tracking parameters (smaller catalogue, same picture). */
export const cleanThumb = (u: string) => u.replace(/^https:\/\/thumb\.wikimedia\.org\//, 'https://upload.wikimedia.org/').replace(/\?.*$/, '');

export const commonsPage = (file: string) => `https://commons.wikimedia.org/wiki/${encodeURI(file.replace(/ /g, '_'))}`;
const leanPhoto = (p: Photo) => {
  if (!p.page || decodeURI(p.page) !== decodeURI(commonsPage(p.file))) return p;
  const { page: _page, ...rest } = p;
  return rest;
};

export function writeCatalogue(root: string, raw: any, entries: Entry[], before: Entry[]) {
  for (const e of entries) for (const p of allPhotos(e)) p.thumb = cleanThumb(p.thumb);
  // the bundled catalogue leaves out each photo's page link when it is just the file's Commons page
  // (the app rebuilds it: services/catalogue.ts commonsPage); the manifest keeps it
  const lean = entries.map((e) => (e.photo ? { ...e, photo: leanPhoto(e.photo), ...(e.more ? { more: e.more.map(leanPhoto) } : {}) } : e));
  const catalogue = { ...raw, places: lean };
  fs.writeFileSync(path.join(root, 'src/data/catalogue.json'), JSON.stringify(catalogue));
  fs.mkdirSync(path.join(root, 'docs/catalogue'), { recursive: true });
  fs.writeFileSync(path.join(root, 'docs/catalogue/photo-manifest.json'), JSON.stringify(
    entries.filter((e) => e.photo).flatMap((e) => allPhotos(e).map((p) => ({ id: e.id, name: e.name, region: e.region, ...p }))), null, 1));
  fs.writeFileSync(path.join(root, 'docs/catalogue/COVERAGE.md'), coverage(raw.built, raw.regions, entries, before));
}

async function main() {
  const file = path.join(ROOT, 'src/data/catalogue.json');
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const before: Entry[] = JSON.parse(JSON.stringify(raw.places));
  const reviewsPath = path.join(ROOT, 'tools/catalogue/reviews.json');
  const reviews: Record<string, Review> = fs.existsSync(reviewsPath) ? JSON.parse(fs.readFileSync(reviewsPath, 'utf8')).reviews : {};
  configure({ cache: path.join(ROOT, 'build/photo-cache'), minutes: Number(process.env.PHOTO_MINUTES ?? 90), offline: process.env.PHOTO_OFFLINE === '1' });
  const merged = canonicaliseEntries(raw.places);
  console.log(`merge: ${raw.places.length} records → ${merged.length} destinations`);
  const order = photoOrder(merged);
  const curated = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/curatedPlaces.json'), 'utf8')).places;
  await enrichPhotos(order, reviews, console.log, areasOf(raw.regions), reviewedNamesOf(curated, merged));
  // catalogue order as before (by region, then kind), so diffs stay readable
  writeCatalogue(ROOT, raw, merged, before);
  const n = merged.filter((e) => e.photo).length;
  console.log(`catalogue: ${merged.length} places, ${n} with an openly licensed photo (${apiCalls()} requests)`);
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
