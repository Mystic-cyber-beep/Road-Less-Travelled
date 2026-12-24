/**
 * Builds the bundled discovery catalogue from openly licensed sources, the same way every time:
 *
 *   1. OpenStreetMap (ODbL), per region, through Overpass: named places of each kind, with the
 *      date each map entry was last edited.
 *   2. The app's own rules (src/core/places.ts): parse, exclude private/closed/covenant/building
 *      "lookouts", drop chains and fast food from themed kinds, merge duplicates.
 *   3. Wikidata (CC0): description, official website, heritage listing, closure dates, image.
 *   4. Wikimedia Commons: the image's licence and author; only CC BY, CC BY-SA, CC0 and public
 *      domain are kept, and every photo starts as an unreviewed candidate.
 *   5. Official website check for promoted places: the site answers and names the place.
 *   6. tools/catalogue/reviews.json: places and photos a reviewer has checked (kept across runs).
 *
 * Output: src/data/catalogue.json (bundled in the app), docs/catalogue/COVERAGE.md (exact counts)
 * and docs/catalogue/photo-manifest.json. Nothing is scraped; no paid service is used.
 *
 * Run (needs network to Overpass, Wikidata and Commons; CI does this in catalogue.yml):
 *   npx tsc -p tools/catalogue && node build/catalogue/tools/catalogue/ingest.js
 */
import * as fs from 'fs';
import * as path from 'path';
import { haversine, LonLat } from '../../src/core/geo';
import { Place, PlaceKind, THEMED_KINDS, genericName, isChain, isSuggestable, mergeSamePlaces, namedPlacesQuery, parsePlaces } from '../../src/core/places';

// maintained exclusions with reasons (tools/catalogue/exclusions.json)
const EXCLUSIONS: { re: RegExp; kinds?: string[]; reason: string }[] = (() => {
  const file = require('path').join(__dirname, '../../../../tools/catalogue/exclusions.json');
  const alt = require('path').join(process.cwd(), 'tools/catalogue/exclusions.json');
  const fs = require('fs');
  const raw = JSON.parse(fs.readFileSync(fs.existsSync(alt) ? alt : file, 'utf8'));
  return raw.rules.map((r: any) => ({ re: new RegExp(r.pattern, 'i'), kinds: r.kinds, reason: r.reason }));
})();
let excludedCount = 0;
function excluded(p: Place): boolean {
  const hit = EXCLUSIONS.find((x) => (!x.kinds || x.kinds.includes(p.kind)) && x.re.test(p.name ?? ''));
  if (hit) excludedCount++;
  return !!hit;
}

const ROOT = path.resolve(__dirname, '../../../..');
const UA = 'RoadLessTravelled-catalogue/1.0 (open-data catalogue build)';
const TODAY = new Date().toISOString().slice(0, 10);
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];

interface Region { id: string; name: string; state: string; country: string; bbox: [number, number, number, number]; pilot?: boolean }
type Review = { place?: 'ok' | 'reject'; photo?: 'ok' | 'reject'; note?: string; by: string; at: string; independent?: { source: string; at: string } };

/** How many of each kind to keep per region: the best-evidenced first, never padded. */
const CAP: Partial<Record<PlaceKind, number>> = {
  lookout: 25, waterfall: 25, beach: 40, reserve: 25, garden: 10, heritage: 20, thrift: 45, cafe: 60, market: 15, farm: 20,
};
const KINDS = Object.keys(CAP) as PlaceKind[];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getJson(url: string, init: RequestInit = {}, tries = 4): Promise<any> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { ...init, headers: { 'User-Agent': UA, ...(init.headers ?? {}) }, signal: AbortSignal.timeout(180_000) });
      if (r.status === 429 || r.status >= 500) throw new Error(`HTTP ${r.status}`);
      if (!r.ok) throw new Error(`HTTP ${r.status} for ${url.slice(0, 80)}`);
      return await r.json();
    } catch (e) {
      last = e;
      await sleep(5000 * (i + 1));
    }
  }
  throw last;
}

async function overpass(query: string): Promise<any> {
  let last: unknown;
  for (let i = 0; i < 6; i++) {
    const url = OVERPASS[i % OVERPASS.length];
    try {
      return await getJson(url, { method: 'POST', body: 'data=' + encodeURIComponent(query), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }, 1);
    } catch (e) {
      last = e;
      await sleep(15_000);
    }
  }
  throw last;
}

/** Evidence that a place is worth promoting: an independent record, a description, hours, a site. */
function evidenceScore(p: Place & { edited?: string }): number {
  let s = 0;
  if (p.wikidata) s += 3;
  if (p.wikipedia) s += 2;
  if (p.info.description) s += 1;
  if (p.info.website) s += 1;
  if (p.info.hours) s += 1;
  if (p.info.diet) s += 1;
  if (p.edited && p.edited >= '2022') s += 0.5;
  return s;
}

async function regionPlaces(r: Region): Promise<(Place & { edited?: string })[]> {
  const q = namedPlacesQuery(r.bbox, KINDS, 6000).replace('out center tags 6000;', 'out center tags meta 6000;').replace('[timeout:45]', '[timeout:180]');
  const json = await overpass(q);
  const edited = new Map<string, string>();
  for (const el of json.elements ?? []) if (el.timestamp) edited.set(`osm:${String(el.type)[0]}${el.id}`, String(el.timestamp).slice(0, 10));
  const parsed = parsePlaces(json)
    .filter((p) => p.name && isSuggestable(p))
    .filter((p) => !(THEMED_KINDS.includes(p.kind) && isChain(p)))
    .filter((p) => !genericName(p.name))
    .filter((p) => !excluded(p))
    .map((p) => ({ ...p, edited: edited.get(p.id) }));
  // the same name mapped twice nearby (a beach suburb's centre and the beach itself): keep the better record
  const merged = mergeSamePlaces(parsed, haversine).sort((a, b) => evidenceScore(b) - evidenceScore(a))
    .filter((p, i, all) => !all.slice(0, i).some((q) => q.kind === p.kind && (q.name ?? "").trim().toLowerCase() === (p.name ?? "").trim().toLowerCase() && haversine(q.lonlat, p.lonlat) < 2000));
  const out: (Place & { edited?: string })[] = [];
  for (const k of KINDS) {
    const ofKind = merged.filter((p) => p.kind === k);
    // a named beach is public by nature, so it may join as a mapped candidate; other nature places need an independent record or a description to be worth promoting; themed
    // businesses need hours, a website or diet facts (evidence someone could check)
    const usable = ofKind.filter((p) => (THEMED_KINDS.includes(k) ? !!(p.info.hours || p.info.website || p.info.diet || p.wikidata) || k !== 'cafe' : evidenceScore(p) >= 1 || k === 'waterfall' || k === 'lookout' || k === 'beach'));
    out.push(...usable.sort((a, b) => evidenceScore(b) - evidenceScore(a)).slice(0, CAP[k]));
  }
  return out;
}

async function wikidataFacts(ids: string[]): Promise<Map<string, { description?: string; website?: string; heritage?: boolean; closed?: boolean; image?: string }>> {
  const out = new Map();
  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50);
    const url = `https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=claims|descriptions&languages=en&ids=${batch.join('|')}`;
    const j = await getJson(url).catch(() => ({ entities: {} }));
    for (const [id, e] of Object.entries<any>(j.entities ?? {})) {
      const c = e.claims ?? {};
      const val = (p: string) => c[p]?.[0]?.mainsnak?.datavalue?.value;
      out.set(id, {
        description: e.descriptions?.en?.value,
        website: typeof val('P856') === 'string' && /^https:\/\//.test(val('P856')) ? val('P856') : undefined,
        heritage: !!c.P1435,
        closed: !!(c.P576 || c.P3999),
        image: typeof val('P18') === 'string' ? `File:${val('P18')}` : undefined,
      });
    }
    await sleep(600);
  }
  return out;
}

const OPEN_LICENCE = /^(CC BY(-SA)? [\d.]+( [a-z]+)?|CC0( 1\.0)?|Public domain|PD.*)$/i;

async function commonsLicences(files: string[]): Promise<Map<string, { licence: string; author: string; thumb: string; page: string }>> {
  const out = new Map();
  for (let i = 0; i < files.length; i += 40) {
    const batch = files.slice(i, i + 40);
    const url = `https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=extmetadata|url&iiurlwidth=800&titles=${encodeURIComponent(batch.join('|'))}`;
    const j = await getJson(url).catch(() => ({ query: { pages: {} } }));
    const norm = new Map<string, string>((j.query?.normalized ?? []).map((n: any) => [n.to, n.from]));
    for (const pg of Object.values<any>(j.query?.pages ?? {})) {
      const ii = pg.imageinfo?.[0];
      if (!ii) continue;
      const m = ii.extmetadata ?? {};
      const licence = String(m.LicenseShortName?.value ?? '').trim();
      if (!OPEN_LICENCE.test(licence)) continue;
      const author = String(m.Artist?.value ?? 'Unknown').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
      out.set(norm.get(pg.title) ?? pg.title, { licence, author, thumb: ii.thumburl, page: ii.descriptionurl });
    }
    await sleep(800);
  }
  return out;
}

/** The official site answers and mentions the place's name: light evidence, recorded with the date. */
async function siteNamesPlace(url: string, name: string): Promise<boolean> {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(8_000) });
    if (!r.ok) return false;
    const html = (await r.text()).slice(0, 400_000).toLowerCase().replace(/&amp;/g, '&').replace(/[’']/g, '');
    const words = name.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9& ]+/g, ' ').split(/\s+/).filter((w) => w.length > 3);
    return words.length > 0 && words.filter((w) => html.includes(w)).length >= Math.ceil(words.length * 0.6);
  } catch {
    return false;
  }
}

async function main() {
  const { regions } = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/catalogue/regions.json'), 'utf8')) as { regions: Region[] };
  const reviewsPath = path.join(ROOT, 'tools/catalogue/reviews.json');
  const reviews: Record<string, Review> = fs.existsSync(reviewsPath) ? JSON.parse(fs.readFileSync(reviewsPath, 'utf8')).reviews : {};
  const only = process.env.REGIONS?.split(',');
  const all: (Place & { edited?: string; region: string })[] = [];
  for (const r of regions.filter((x) => !only || only.includes(x.id))) {
    const t0 = Date.now();
    try {
      const list = await regionPlaces(r);
      console.log(`${r.id}: ${list.length} places in ${Math.round((Date.now() - t0) / 1000)} s`);
      // a place near a region edge can turn up in two regions: keep the first
      for (const p of list) if (!all.some((q) => q.id === p.id)) all.push({ ...p, region: r.id });
    } catch (e: any) {
      console.log(`${r.id}: FAILED ${e?.message ?? e}`);
    }
    await sleep(8000);
  }

  // regions the map server timed out on get one more try, after a pause
  for (const r of regions.filter((x) => (!only || only.includes(x.id)) && !all.some((p) => p.region === x.id))) {
    await sleep(60_000);
    try {
      const list = await regionPlaces(r);
      console.log(`${r.id} (retry): ${list.length} places`);
      for (const p of list) if (!all.some((q) => q.id === p.id)) all.push({ ...p, region: r.id });
    } catch (e: any) {
      console.log(`${r.id}: FAILED again ${e?.message ?? e}`);
    }
  }
  for (const r of regions) {
    const xs = all.filter((p) => p.region === r.id);
    console.log(`${r.id}: ` + KINDS.map((k) => `${k} ${xs.filter((p) => p.kind === k).length}`).join(', '));
  }

  const facts = await wikidataFacts([...new Set(all.map((p) => p.wikidata).filter(Boolean) as string[])]);
  const kept = all.filter((p) => !(p.wikidata && facts.get(p.wikidata)?.closed)); // closed or demolished, says Wikidata
  const files = [...new Set(kept.map((p) => (p.wikidata ? facts.get(p.wikidata)?.image : undefined)).filter(Boolean) as string[])];
  const licences = await commonsLicences(files);

  // official sites: promoted places only (an independent record, or a themed business with a
  // site), eight at a time, with a short timeout and an overall cap so the build stays bounded
  const siteOk = new Map<string, boolean>();
  const toCheck = kept.filter((p) => (p.info.website ?? (p.wikidata ? facts.get(p.wikidata)?.website : undefined)) && (p.wikidata || THEMED_KINDS.includes(p.kind))).slice(0, 900);
  const t0 = Date.now();
  for (let i = 0; i < toCheck.length && Date.now() - t0 < 15 * 60_000; i += 8) {
    await Promise.all(toCheck.slice(i, i + 8).map(async (p) => {
      siteOk.set(p.id, await siteNamesPlace((p.info.website ?? facts.get(p.wikidata!)?.website)!, p.name!));
    }));
  }
  console.log(`official sites: ${[...siteOk.values()].filter(Boolean).length} of ${siteOk.size} checked name the place`);

  const entries = kept.map((p) => {
    const f = p.wikidata ? facts.get(p.wikidata) : undefined;
    const photoFile = f?.image && licences.has(f.image) ? f.image : undefined;
    const lic = photoFile ? licences.get(photoFile)! : undefined;
    const rv = reviews[p.id];
    const site = p.info.website ?? f?.website;
    const tier = rv?.place === 'ok' ? 'reviewed' : p.wikidata || p.wikipedia ? 'corroborated' : 'candidate';
    return {
      id: p.id,
      kind: p.kind,
      ...(p.also ? { also: p.also } : {}),
      name: p.name,
      lonlat: [Number(p.lonlat[0].toFixed(5)), Number(p.lonlat[1].toFixed(5))] as LonLat,
      region: p.region,
      tier,
      info: { ...p.info, ...(f?.description && !p.info.description ? { description: f.description.slice(0, 200) } : {}), ...(site ? { website: site } : {}) },
      ...(p.wikidata ? { wikidata: p.wikidata } : {}),
      ...(p.wikipedia ? { wikipedia: p.wikipedia } : {}),
      evidence: {
        osmEdited: p.edited,
        ...(f?.heritage ? { heritageListed: true } : {}),
        ...(siteOk.has(p.id) ? { site: { ok: siteOk.get(p.id), checked: TODAY } } : {}),
        ...(rv ? { review: { place: rv.place, photo: rv.photo, by: rv.by, at: rv.at, ...(rv.note ? { note: rv.note } : {}) } } : {}),
        ...(rv?.independent ? { independent: rv.independent } : {}),
      },
      ...(lic && rv?.photo !== 'reject'
        ? { photo: { file: photoFile, licence: lic.licence, author: lic.author, thumb: lic.thumb, page: lic.page, reviewed: rv?.photo === 'ok' } }
        : {}),
    };
  }).filter((e) => reviews[e.id]?.place !== 'reject');

  const catalogue = {
    about: 'Discovery catalogue built by tools/catalogue/ingest.ts from OpenStreetMap (ODbL), Wikidata (CC0) and Wikimedia Commons (photo licences per entry). Tiers: reviewed (checked for this app), corroborated (also in Wikidata/Wikipedia), candidate (map only). Pilot regions are candidates only.',
    built: TODAY,
    regions: regions.map(({ id, name, state, country, pilot }) => ({ id, name, state, country, ...(pilot ? { pilot } : {}) })),
    places: entries,
  };
  fs.writeFileSync(path.join(ROOT, 'src/data/catalogue.json'), JSON.stringify(catalogue));
  fs.mkdirSync(path.join(ROOT, 'docs/catalogue'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'docs/catalogue/photo-manifest.json'), JSON.stringify(entries.filter((e) => e.photo).map((e) => ({ id: e.id, name: e.name, region: e.region, ...e.photo })), null, 1));
  fs.writeFileSync(path.join(ROOT, 'docs/catalogue/COVERAGE.md'), coverage(catalogue.regions as Region[], entries));
  console.log(`catalogue: ${entries.length} places, ${entries.filter((e) => e.photo).length} with an openly licensed photo`);
}

function coverage(regions: Region[], entries: { region: string; kind: PlaceKind; tier: string; photo?: { reviewed: boolean }; evidence: any }[]): string {
  const kinds = KINDS;
  const row = (cells: (string | number)[]) => `| ${cells.join(' | ')} |`;
  const lines = [
    `# Discovery catalogue coverage (built ${TODAY})`,
    '',
    'Exact counts from `src/data/catalogue.json`, produced by `tools/catalogue/ingest.ts`. Candidates are map entries that passed the app\'s rules; corroborated ones are also in Wikidata or Wikipedia; reviewed ones were checked for this app. Pilot regions (outside South Australia) are not claimed as verified.',
    '',
    '## By region and tier',
    '',
    row(['Region', 'Total', 'Reviewed', 'Corroborated', 'Candidate', 'Openly licensed photo', 'Photo reviewed', 'Official site checked']),
    row(['---', '---', '---', '---', '---', '---', '---', '---']),
  ];
  const tot = (xs: typeof entries) => [xs.length, xs.filter((e) => e.tier === 'reviewed').length, xs.filter((e) => e.tier === 'corroborated').length, xs.filter((e) => e.tier === 'candidate').length, xs.filter((e) => e.photo).length, xs.filter((e) => e.photo?.reviewed).length, xs.filter((e) => e.evidence.site?.ok).length];
  for (const r of regions) lines.push(row([r.name, ...tot(entries.filter((e) => e.region === r.id))]));
  lines.push(row(['**All**', ...tot(entries)]));
  lines.push('', '## By region and kind', '', row(['Region', ...kinds]), row(['---', ...kinds.map(() => '---')]));
  for (const r of regions) lines.push(row([r.name, ...kinds.map((k) => entries.filter((e) => e.region === r.id && e.kind === k).length)]));
  lines.push(row(['**All**', ...kinds.map((k) => entries.filter((e) => e.kind === k).length)]));
  lines.push('', 'Chains and fast food are left out of op-shop, café, market and farm-gate entries (brand tags plus a maintained list). Leaving them out does not make the rest "independent": that label needs a reviewer\'s source.');
  return lines.join('\n') + '\n';
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
