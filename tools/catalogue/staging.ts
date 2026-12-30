import { licenceAllowed } from '../../src/core/photoLicence';

/**
 * Checks the staged places in tools/catalogue/staging/*.json before anyone merges them into the app
 * (docs/catalogue/STAGING.md). Nothing here is used by the app. A staged place may only say "ready"
 * when the rules below hold; "needs-more" and "rejected" must say why.
 */
type LonLat = [number, number];
type Status = 'confirmed' | 'unconfirmed';
export interface StagedSource { publisher: string; url: string; kind: 'official' | 'independent'; read: 'page' | 'search-summary'; date: string }
export interface StagedPlace {
  id: string; name: string; alsoKnownAs?: string[]; kind: string; status: 'ready' | 'needs-more' | 'rejected';
  /** set when this improves a record the app already has ("curated:id", "pending:id", or a catalogue/picks id) */
  existing?: string;
  location: { status: Status; lonlat: LonLat | null; records: { source: string; url: string; licence: string; lonlat: LonLat; note?: string }[] };
  arrival: { status: Status; text: string; sources: StagedSource[]; pin: LonLat | null };
  publicAccess: Status; restriction: string | null; why?: string;
  facts: { topic: string; text: string; status: Status; sources: StagedSource[] }[];
  photo: { file: string; page: string; author: string; licence: string; looked: boolean } | null;
  photoNote?: string; reasons: string[];
}
export interface StagedRegion { region: string; name: string; country: string; bbox: [number, number, number, number]; beforeMerge: string[]; places: StagedPlace[] }
export interface KnownPlace { ref: string; name: string; lonlat: LonLat; country?: string; themed?: boolean }

/** Rough [west, south, east, north] of each country staged so far. A region's own bbox is the tighter check. */
export const COUNTRY_BOX: Record<string, [number, number, number, number]> = {
  AU: [112.9, -43.8, 153.7, -9.1], EG: [24.6, 21.9, 37.0, 31.8], MA: [-13.3, 27.6, -0.9, 36.0], US: [-125.0, 24.4, -66.9, 49.5],
  HR: [13.4, 42.3, 19.5, 46.6], IT: [6.6, 35.4, 18.6, 47.1], NO: [4.4, 57.9, 31.2, 71.2],
  ID: [95.0, -11.1, 141.1, 6.1], NZ: [166.3, -47.4, 178.6, -34.3],
};
export const DUPLICATE_M = 150;
/** Shops and stalls: one can sit beside a lookout or another shop, so only the same name nearby is a duplicate. */
const THEMED = ['cafe', 'thrift', 'market', 'farm'];
export const THEMED_DUPLICATE_M = 2000;
const KINDS = ['lookout', 'waterfall', 'beach', 'reserve', 'garden', 'heritage', 'scenic', ...THEMED];

export const metres = (a: LonLat, b: LonLat) => {
  const r = Math.PI / 180, x = (b[0] - a[0]) * r * Math.cos(((a[1] + b[1]) / 2) * r), y = (b[1] - a[1]) * r;
  return Math.hypot(x, y) * 6_371_000;
};
const inside = ([x, y]: LonLat, [w, s, e, n]: [number, number, number, number]) => x >= w && x <= e && y >= s && y <= n;
export const plainName = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\b(the|lookout|lighthouse|light)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

/** An official page someone opened, or an official source backed by a different publisher. */
export const wellSourced = (s: StagedSource[]) =>
  s.some((x) => x.kind === 'official' && x.read === 'page') ||
  (s.some((x) => x.kind === 'official') && new Set(s.map((x) => x.publisher)).size > 1);

export function checkRegion(r: StagedRegion, known: KnownPlace[]): string[] {
  const out: string[] = [];
  const box = COUNTRY_BOX[r.country];
  if (!box) out.push(`${r.region}: no country box for ${r.country}`);
  if (!r.beforeMerge?.length) out.push(`${r.region}: says nothing about what to check before merging`);
  r.places.forEach((p, i) => {
    const bad = (why: string) => out.push(`${r.region}/${p.id || i}: ${why}`);
    if (!p.id || !p.name?.trim()) bad('needs an id and a name');
    if (!KINDS.includes(p.kind)) bad(`unknown kind ${p.kind}`);
    if (!['ready', 'needs-more', 'rejected'].includes(p.status)) bad(`unknown status ${p.status}`);
    if (!p.reasons?.length) bad('gives no reason for its status');
    if (!p.facts?.length) bad('has no access facts');
    for (const s of [...p.facts.flatMap((f) => f.sources), ...p.arrival.sources]) {
      if (!s.publisher || !/^https:\/\//.test(s.url) || !/^\d{4}-\d\d-\d\d$/.test(s.date) || !['page', 'search-summary'].includes(s.read)) bad(`incomplete source ${s.url}`);
    }
    for (const f of p.facts) {
      if (!f.sources.length) bad(`fact without a source: ${f.text}`);
      if (f.status === 'confirmed' && !f.sources.some((s) => s.kind === 'official') && new Set(f.sources.map((s) => s.publisher)).size < 2 && p.status === 'ready') bad(`"${f.text}" is called confirmed on one unofficial source`);
    }

    const at = p.location.lonlat;
    for (const c of [...(at ? [at] : []), ...p.location.records.map((x) => x.lonlat), ...(p.arrival.pin ? [p.arrival.pin] : [])]) {
      if (box && !inside(c, box)) bad(`${c} is outside ${r.country}`);
      else if (!inside(c, r.bbox)) bad(`${c} is outside the region`);
    }
    if (at) {
      const names = [p.name, ...(p.alsoKnownAs ?? [])].map(plainName);
      const themed = THEMED.includes(p.kind);
      const others: KnownPlace[] = [...known, ...r.places.slice(0, i).filter((q) => q.location.lonlat).map((q) => ({ ref: q.id, name: q.name, lonlat: q.location.lonlat!, themed: THEMED.includes(q.kind) }))];
      const clash = others.filter((k) => {
        const away = metres(at, k.lonlat), sameName = names.includes(plainName(k.name)) && (!k.country || k.country === r.country);
        return themed || k.themed ? sameName && away < THEMED_DUPLICATE_M : away < DUPLICATE_M || (sameName && away < 50_000);
      });
      if (clash.length && !p.existing) bad(`duplicate of ${clash.map((k) => k.ref).join(', ')}`);
    }
    if (p.existing && !known.some((k) => k.ref === p.existing)) bad(`${p.existing} is not in the app`);

    if (p.photo) {
      if (!licenceAllowed(p.photo.licence)) bad(`photo licence not allowed: ${p.photo.licence}`);
      if (!p.photo.author?.trim()) bad('photo has no author');
      if (!/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/.test(p.photo.page)) bad('photo has no source page');
      if (typeof p.photo.looked !== 'boolean') bad('photo must say whether anyone looked at it');
    }

    if (p.status === 'ready') {
      if (!at || p.location.status !== 'confirmed') bad('ready without a confirmed location');
      // the second record may be the car park of the same place, so the agreement is a little looser than the duplicate rule
      else if (!p.location.records.slice(1).some((c) => metres(at, c.lonlat) <= 160)) bad('ready but no second map record agrees');
      const lead = p.location.records[0];
      if (lead && /not open data/.test(lead.licence)) bad('coordinates come from a source we may not use');
      if (p.publicAccess !== 'confirmed') bad('ready without confirmed public access');
      if (p.arrival.status !== 'confirmed' || !p.arrival.text) bad('ready without a confirmed way in');
      if (!wellSourced([...p.arrival.sources, ...p.facts.filter((f) => f.status === 'confirmed').flatMap((f) => f.sources)])) bad('ready without an official source backed by another');
      if (p.restriction) bad(`ready but restricted: ${p.restriction}`);
      if (THEMED.includes(p.kind) && !p.facts.some((f) => f.topic === 'hours')) bad('ready without saying what is known about its opening days');
      if (!p.why) bad('ready without saying why it is worth going');
    }
  });
  return out;
}
