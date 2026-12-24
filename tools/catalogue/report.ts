import { PlaceKind } from '../../src/core/places';
import { Entry, allPhotos, photoCounts } from './photos';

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
  const pilot = (e: Entry) => /^(vic-|bali)/.test(e.region);
  const score = (e: Entry) => (pri.has(e) ? 0 : 10) + (e.tier === 'candidate' ? 2 : 0) + (pilot(e) ? 3 : 0) + (themed(e) ? 4 : 0);
  return [...entries].sort((a, b) => score(a) - score(b));
}
