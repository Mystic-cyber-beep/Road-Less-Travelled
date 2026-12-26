import { PlaceKind } from '../../src/core/places';
import { Entry, allPhotos, isSouthAustralia, photoCounts } from './photos';

export const KINDS: PlaceKind[] = ['lookout', 'waterfall', 'beach', 'reserve', 'garden', 'heritage', 'thrift', 'cafe', 'market', 'farm'];
interface Region { id: string; name: string }

/** Places the founder named as photo-poor on the Samsung (24 Dec 2026): reported one by one. */
export const PRIORITY = [
  'Semaphore Park Beach', 'West Lakes Shore Beach', 'Tennyson Beach', 'Semaphore Jetty', 'Largs Bay Jetty', 'Grange Jetty', 'Grange Beach',
  'Henley Beach Jetty', 'Henley Beach', 'Brighton Jetty', 'Glenelg Jetty', 'Greenfields Wetlands',
];

/** The entry that is (or holds, as a related point or other name) a named place. */
export const entryNamed = (entries: Entry[], name: string) =>
  entries.find((e) => e.name === name) ?? entries.find((e) => (e.aka ?? []).includes(name) || (e.related ?? []).some((r) => r.name === name));

/** docs/catalogue/COVERAGE.md: exact counts, and photo coverage against the previous build. */
export function coverage(built: string, regions: Region[], entries: Entry[], before?: Entry[]): string {
  const row = (cells: (string | number)[]) => `| ${cells.join(' | ')} |`;
  const hasPhoto = (e: Entry) => allPhotos(e).length > 0;
  const lines = [
    `# Discovery catalogue coverage (built ${built})`,
    '',
    'Exact counts from `src/data/catalogue.json`, produced by `tools/catalogue/ingest.ts` (photos and the merge rules can be refreshed on their own with `tools/catalogue/photos-run.ts`). Candidates are map entries that passed the app\'s rules; corroborated ones are also in Wikidata or Wikipedia; reviewed ones were checked for this app. Pilot regions (outside South Australia) are not claimed as verified.',
    '',
  ];
  if (before) {
    const a = photoCounts(before), b = photoCounts(entries);
    const pct = (x: number, y: number) => (y ? `${Math.round((100 * x) / y)}%` : '–');
    lines.push(
      '## Photo coverage: before and after this build',
      '',
      'A photo here is an openly licensed Wikimedia Commons file (CC0, public domain, CC BY or CC BY-SA, as Commons reports it) tied to the exact place by its Wikidata item\'s own image, by its Commons category with the place named in the file, or by being taken close by with the place named in the file. No stock or generated images. "Reviewed" photos were looked at by a person (tools/catalogue/reviews.json); the rest are matched by those rules only.',
      '',
      row(['', 'Before', 'After']),
      row(['---', '---', '---']),
      row(['Catalogue places (one per destination)', a.places, b.places]),
      row(['Places with at least one photo', `${a.withPhoto} (${pct(a.withPhoto, a.places)})`, `${b.withPhoto} (${pct(b.withPhoto, b.places)})`]),
      row(['Corroborated/reviewed (promoted) places', a.promoted, b.promoted]),
      row(['Promoted places with a photo', `${a.promotedWithPhoto} (${pct(a.promotedWithPhoto, a.promoted)})`, `${b.promotedWithPhoto} (${pct(b.promotedWithPhoto, b.promoted)})`]),
      row(['South Australian places with a photo', `${a.saWithPhoto} of ${a.sa}`, `${b.saWithPhoto} of ${b.sa}`]),
      row(['Nature places (not businesses) with a photo', `${a.natureWithPhoto} of ${a.nature}`, `${b.natureWithPhoto} of ${b.nature}`]),
      row(['Places with more than one photo', a.multi, b.multi]),
      row(['Photos in all', a.photos, b.photos]),
      row(['Photos reviewed by a person', a.reviewedPhotos, b.reviewedPhotos]),
      '',
      '### The places named after the Samsung review',
      '',
      row(['Place', 'Catalogue entry', 'Photos before', 'Photos after', 'How matched']),
      row(['---', '---', '---', '---', '---']),
    );
    const n = (e?: Entry) => (e ? allPhotos(e).length : 0);
    for (const name of PRIORITY) {
      const was = entryNamed(before, name), now = entryNamed(entries, name);
      const how = [...new Set((now ? allPhotos(now) : []).map((p) => `${p.match ?? 'p18'}${p.of ? ` (${p.of})` : ''}`))].join(', ');
      lines.push(row([name, now ? (now.name === name ? now.id : `part of ${now.name}`) : 'not in catalogue', n(was), n(now), how || '–']));
    }
    lines.push('');
  }
  lines.push(
    '## By region and tier',
    '',
    row(['Region', 'Total', 'Reviewed', 'Corroborated', 'Candidate', 'Openly licensed photo', 'Photo reviewed', 'Official site checked']),
    row(['---', '---', '---', '---', '---', '---', '---', '---']),
  );
  const tot = (xs: Entry[]) => [xs.length, xs.filter((e) => e.tier === 'reviewed').length, xs.filter((e) => e.tier === 'corroborated').length, xs.filter((e) => e.tier === 'candidate').length,
    xs.filter(hasPhoto).length, xs.filter((e) => allPhotos(e).some((p) => p.reviewed)).length, xs.filter((e) => e.evidence?.site?.ok).length];
  for (const r of regions) lines.push(row([r.name, ...tot(entries.filter((e) => e.region === r.id))]));
  lines.push(row(['**All**', ...tot(entries)]));
  lines.push('', '## By region and kind', '', row(['Region', ...KINDS]), row(['---', ...KINDS.map(() => '---')]));
  for (const r of regions) lines.push(row([r.name, ...KINDS.map((k) => entries.filter((e) => e.region === r.id && e.kind === k).length)]));
  lines.push(row(['**All**', ...KINDS.map((k) => entries.filter((e) => e.kind === k).length)]));
  const merged = entries.filter((e) => e.aliases?.length).length, related = entries.filter((e) => e.related?.length).length;
  lines.push('', `One entry per destination: ${merged} entries fold in other map records of the same place (their ids are kept as aliases), and ${related} carry related points (a jetty on its beach) with their own positions.`);
  lines.push('', 'Chains and fast food are left out of op-shop, café, market and farm-gate entries (brand tags plus a maintained list). Leaving them out does not make the rest "independent": that label needs a reviewer\'s source.');
  return lines.join('\n') + '\n';
}

/** The order photos are searched in: named places, then promoted ones, then the rest of SA, then pilots. */
export function photoOrder(entries: Entry[]): Entry[] {
  const pri = new Set(PRIORITY.map((n) => entryNamed(entries, n)).filter(Boolean));
  const themed = (e: Entry) => ['thrift', 'cafe', 'market', 'farm'].includes(e.kind);
  const pilot = (e: Entry) => !isSouthAustralia(e.region);
  const score = (e: Entry) => (pri.has(e) ? 0 : 10) + (e.tier === 'candidate' ? 2 : 0) + (pilot(e) ? 3 : 0) + (themed(e) ? 4 : 0);
  return [...entries].sort((a, b) => score(a) - score(b));
}

/** A curated (featured, editorial) destination, as far as the photo report needs it. */
export interface CuratedForReport { id: string; title: string; reviewed?: boolean; file?: string; curation?: { placeId?: string } }

const pctOf = (x: number, y: number) => (y ? `${Math.round((100 * x) / y)}%` : '–');
const promotedOf = (e: Entry) => e.tier === 'reviewed' || e.tier === 'corroborated';
const nPhotos = (e: Entry) => allPhotos(e).length;

/** Coverage numbers for one set of entries (a region, a kind, the whole catalogue). */
export function photoStats(xs: Entry[]) {
  const promoted = xs.filter(promotedOf);
  return {
    places: xs.length, withPhoto: xs.filter((e) => nPhotos(e) > 0).length, multi: xs.filter((e) => nPhotos(e) > 1).length,
    photos: xs.reduce((s, e) => s + nPhotos(e), 0),
    promoted: promoted.length, promotedWithPhoto: promoted.filter((e) => nPhotos(e) > 0).length,
  };
}

/**
 * Featured (curated, editorial) destinations: each has a reviewed photo when it is reviewed and
 * names its file; its catalogue entry (curation.placeId) can add more views of the same place.
 */
export function featuredStats(curated: CuratedForReport[], entries: Entry[]) {
  const featured = curated.filter((c) => c.curation);
  const byId = new Map<string, Entry>();
  for (const e of entries) for (const id of [e.id, ...(e.aliases ?? [])]) if (!byId.has(id)) byId.set(id, e);
  const views = (c: CuratedForReport) => {
    const e = c.curation?.placeId ? byId.get(c.curation.placeId) : undefined;
    const files = new Set((e ? allPhotos(e) : []).map((p) => p.file.replace(/_/g, ' ')));
    if (c.reviewed && c.file) files.add(c.file.replace(/_/g, ' '));
    return files.size;
  };
  return {
    featured: featured.length, withReviewedPhoto: featured.filter((c) => c.reviewed && c.file).length,
    withTwoViews: featured.filter((c) => views(c) >= 2).length, views: Object.fromEntries(featured.map((c) => [c.id, views(c)])),
  };
}

/**
 * docs/catalogue/PHOTO_COVERAGE.md: photo coverage before and after, overall, by region and by
 * category, for promoted and featured places, how each photo was matched and its licence, and
 * the honest gaps (what still has no photo, and why).
 */
export function photoCoverage(o: { built: string; regions: (Region & { state?: string })[]; before: Entry[]; after: Entry[]; curated: CuratedForReport[]; note?: string }): string {
  const row = (cells: (string | number)[]) => `| ${cells.join(' | ')} |`;
  const cell = (s: ReturnType<typeof photoStats>) => `${s.withPhoto} of ${s.places} (${pctOf(s.withPhoto, s.places)})`;
  const pcell = (s: ReturnType<typeof photoStats>) => `${s.promotedWithPhoto} of ${s.promoted} (${pctOf(s.promotedWithPhoto, s.promoted)})`;
  const A = photoStats(o.before), B = photoStats(o.after);
  const fa = featuredStats(o.curated, o.before), fb = featuredStats(o.curated, o.after);
  const lines = [
    `# Photo coverage of the discovery catalogue (built ${o.built})`,
    '',
    'Exact counts from `src/data/catalogue.json` (one entry per destination), made by `tools/catalogue/report.ts` (`photoCoverage`). Every photo is an openly licensed Wikimedia Commons file that Commons itself reports as CC0, public domain, CC BY or CC BY-SA, credited to its author with a link to its page and licence. The app stores the reference and the credit, not the image: the phone loads Commons\' own thumbnail and keeps it in its disk cache. No stock, generated, scraped or business photos.',
    '',
    'A photo is tied to its exact place in one of these ways (`src/core/photoMatch.ts`):',
    '',
    '- **p18**: the image of the place\'s own Wikidata item, linked from the map record.',
    '- **item**: the image of a Wikidata item the map doesn\'t link, but which has the place\'s exact full name (two words or more) and stands within reach of it. Held to the strict rules below as well, because the link is ours, not the map\'s.',
    '- **category**: a file in the Commons category of the place\'s Wikidata item whose own title or description names the place.',
    '- **nearby**: a file taken close by (its own coordinates) whose title, description or categories name the place.',
    '- **search**: a file whose title names the place and that was taken there (or says which state it is in).',
    '',
    'Street scenes, buildings, people, plants and animals, signs, old archive pictures, maps and drawings are left out, and one picture is never given to two places. Featured destinations also carry a photo a person reviewed (`src/data/curatedPlaces.json`).',
    '',
  ];
  if (o.note) lines.push(o.note, '');
  lines.push(
    '## Summary',
    '',
    row(['', 'Before', 'After']),
    row(['---', '---', '---']),
    row(['Places with at least one photo', cell(A), cell(B)]),
    row(['Promoted places (corroborated or reviewed) with a photo', pcell(A), pcell(B)]),
    row(['Featured (curated, editorial) destinations with a reviewed photo', `${fa.withReviewedPhoto} of ${fa.featured} (${pctOf(fa.withReviewedPhoto, fa.featured)})`, `${fb.withReviewedPhoto} of ${fb.featured} (${pctOf(fb.withReviewedPhoto, fb.featured)})`]),
    row(['Featured destinations with two or more different views', `${fa.withTwoViews} of ${fa.featured}`, `${fb.withTwoViews} of ${fb.featured}`]),
    row(['Places with two or more different photos', A.multi, B.multi]),
    row(['Photos in all (distinct files)', A.photos, B.photos]),
    '',
    '## By region',
    '',
    row(['Region', 'Places', 'With a photo, before', 'With a photo, after', 'Promoted with a photo, before', 'Promoted with a photo, after', '2+ photos, after']),
    row(['---', '---', '---', '---', '---', '---', '---']),
  );
  for (const r of o.regions) {
    const a = photoStats(o.before.filter((e) => e.region === r.id)), b = photoStats(o.after.filter((e) => e.region === r.id));
    lines.push(row([r.name, b.places, cell(a), cell(b), pcell(a), pcell(b), b.multi]));
  }
  lines.push(row(['**All**', B.places, cell(A), cell(B), pcell(A), pcell(B), B.multi]));
  lines.push('', '## By category', '', row(['Category', 'Places', 'With a photo, before', 'With a photo, after', 'Promoted with a photo, after', '2+ photos, after']), row(['---', '---', '---', '---', '---', '---']));
  const kinds = [...new Set([...KINDS, ...o.after.map((e) => e.kind)])];
  for (const k of kinds) {
    const a = photoStats(o.before.filter((e) => e.kind === k)), b = photoStats(o.after.filter((e) => e.kind === k));
    if (!b.places && !a.places) continue;
    lines.push(row([k, b.places, cell(a), cell(b), pcell(b), b.multi]));
  }
  const all = o.after.flatMap((e) => allPhotos(e));
  const count = (f: (p: ReturnType<typeof allPhotos>[number]) => string) => Object.entries(all.reduce<Record<string, number>>((m, p) => ((m[f(p)] = (m[f(p)] ?? 0) + 1), m), {})).sort((x, y) => y[1] - x[1]);
  lines.push('', '## How the photos were matched (after)', '', row(['Match', 'Photos']), row(['---', '---']));
  for (const [k, n] of count((p) => String(p.match ?? 'p18'))) lines.push(row([k, n]));
  lines.push('', '## Licences (after)', '', row(['Licence, as Commons reports it', 'Photos']), row(['---', '---']));
  for (const [k, n] of count((p) => p.licence || 'unknown')) lines.push(row([k, n]));
  lines.push('', '## Featured destinations: views of each', '', row(['Destination', 'Different views, before', 'After']), row(['---', '---', '---']));
  for (const c of o.curated.filter((x) => x.curation)) lines.push(row([c.title, fa.views[c.id], fb.views[c.id]]));
  const gaps = o.after.filter((e) => promotedOf(e) && nPhotos(e) === 0);
  lines.push(
    '',
    '## Honest gaps',
    '',
    `- ${B.places - B.withPhoto} places still have no photo and show a labelled illustration instead. Most are cafés and op shops (${o.after.filter((e) => (e.kind === 'cafe' || e.kind === 'thrift') && !nPhotos(e)).length}): Commons rarely holds an openly licensed photo of a small business, and its identity and permission need a person's review, so none is matched automatically.`,
    `- ${gaps.length} promoted places have no photo yet: Commons has no file of them that passes the rules (nothing near enough, or only plants, animals, signs and street scenes), or the lookup was rate-limited this run and a later run will try again.`,
    '- "Reviewed" means a person looked at the photo. Photos matched by the rules above are not marked reviewed until someone does (`tools/catalogue/reviews.json`).',
    '',
    '### Promoted places still without a photo, by region',
    '',
  );
  for (const r of o.regions) {
    const xs = gaps.filter((e) => e.region === r.id);
    if (xs.length) lines.push(`- **${r.name}** (${xs.length}): ${xs.map((e) => e.name ?? e.id).sort().join(', ')}`);
  }
  return lines.join('\n') + '\n';
}

/** `node build/catalogue/tools/catalogue/report.js <catalogue before.json>`: writes PHOTO_COVERAGE.md. */
if (require.main === module) {
  const fs = require('fs') as typeof import('fs');
  const path = require('path') as typeof import('path');
  const root = path.resolve(__dirname, '../../../..');
  const after = JSON.parse(fs.readFileSync(path.join(root, 'src/data/catalogue.json'), 'utf8'));
  const before = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) : after;
  const curated = JSON.parse(fs.readFileSync(path.join(root, 'src/data/curatedPlaces.json'), 'utf8')).places;
  fs.writeFileSync(path.join(root, 'docs/catalogue/PHOTO_COVERAGE.md'), photoCoverage({ built: after.built, regions: after.regions, before: before.places, after: after.places, curated, note: process.env.PHOTO_REPORT_NOTE }));
  console.log('wrote docs/catalogue/PHOTO_COVERAGE.md');
}
