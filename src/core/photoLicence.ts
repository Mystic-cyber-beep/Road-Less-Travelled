/**
 * Destination photos: which Wikimedia Commons licences we can show, and how to credit them.
 * Allowed: CC0, public domain, CC BY, and CC BY-SA (shown unmodified with author, licence name
 * and a link to the licence and the original). Never NC, ND, GFDL-only or unknown licences.
 */
export interface PhotoCredit {
  qid: string; // the Wikidata item the place links to
  file: string; // "File:Morialta Falls.jpg"
  thumb: string; // https://upload.wikimedia.org/... thumbnail
  page: string; // the file's Commons page
  author: string;
  licence: string; // "CC BY-SA 4.0"
  licenceUrl: string | null;
  reviewedAt: number; // when the licence was checked
}

const strip = (html: string) =>
  html.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, '’').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

/** Commons' note for old uploads, down to the name it gives: "No machine-readable author provided. Roo72 assumed (…)" → "Roo72" */
export const byline = (artist: string) =>
  artist.replace(/^No machine-readable author provided\.\s*(.+?) assumed\b.*$/i, '$1').replace(/^User:/i, '');

export function licenceAllowed(short: string): boolean {
  const s = short.trim().toLowerCase();
  if (!s) return false;
  if (/\bnc\b|non-?commercial|\bnd\b|no ?deriv|fair use|all rights|copyrighted|unknown/.test(s)) return false;
  if (/^cc0|^cc-zero|public domain|^pd\b|^pd-/.test(s)) return true;
  if (/^cc[ -]by(-sa)?[ -]\d(\.\d)?/.test(s)) return true;
  return false;
}

/** From a Commons imageinfo answer to a credit, or null when it mustn't be shown. */
export function creditFrom(qid: string, file: string, ii: any, now = Date.now()): PhotoCredit | null {
  if (!ii) return null;
  const meta = ii.extmetadata ?? {};
  const v = (k: string) => String(meta[k]?.value ?? '');
  const licence = v('LicenseShortName').trim();
  if (!licenceAllowed(licence)) return null;
  if (v('Restrictions').trim()) return null; // personality rights, trademarks and so on
  if (!/^image\/(jpeg|png|webp)$/.test(ii.mime ?? '')) return null;
  const thumb = ii.thumburl ?? ii.url;
  if (!/^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(thumb ?? '')) return null; // Wikimedia's own image servers only
  const pd = /public domain|^pd|^cc0/i.test(licence);
  const author = byline(strip(v('Artist'))) || (pd ? 'Unknown author' : '');
  if (!author) return null; // attribution licences need an author to credit
  const url = v('LicenseUrl').trim();
  return {
    qid, file, thumb, page: ii.descriptionurl ?? `https://commons.wikimedia.org/wiki/${encodeURIComponent(file)}`,
    author: author.slice(0, 80), licence, licenceUrl: /^https?:\/\//.test(url) ? url.replace(/^http:/, 'https:') : null, reviewedAt: now,
  };
}

/** The Wikidata item's own photo (P18), if the item really is this place (close enough, not a person). */
export function p18From(entity: any, near: [number, number], maxKm = 3): string | null {
  return p18AllFrom(entity, near, maxKm)[0] ?? null;
}

/**
 * All of the item's own photos (P18, preferred first, at most `max`), if the item really is this
 * place. `requireCoord`: items reached indirectly (through the map's Wikipedia link) must have a
 * position, and it must be close, so an article about a whole region can't lend its picture.
 */
export function p18AllFrom(entity: any, near: [number, number], maxKm = 3, requireCoord = false, max = 4): string[] {
  const claims = entity?.claims ?? {};
  if ((claims.P31 ?? []).some((c: any) => c?.mainsnak?.datavalue?.value?.id === 'Q5')) return []; // a person
  const coord = claims.P625?.[0]?.mainsnak?.datavalue?.value;
  if (requireCoord && !(coord && typeof coord.latitude === 'number')) return [];
  if (coord && typeof coord.latitude === 'number') {
    const dLat = ((coord.latitude - near[1]) * Math.PI) / 180;
    const dLon = ((coord.longitude - near[0]) * Math.PI) / 180;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos((near[1] * Math.PI) / 180) * Math.cos((coord.latitude * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
    if (6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) > maxKm) return [];
  }
  const rank = (c: any) => (c?.rank === 'preferred' ? 0 : 1);
  const files = (claims.P18 ?? [])
    .filter((c: any) => c?.rank !== 'deprecated')
    .sort((x: any, y: any) => rank(x) - rank(y))
    .map((c: any) => c?.mainsnak?.datavalue?.value)
    .filter((f: any) => typeof f === 'string' && f)
    .map((f: string) => `File:${f}`);
  return [...new Set<string>(files)].slice(0, max);
}

/** The map's Wikipedia link ("en:Fort Glanville") as a Wikidata site lookup, or null. */
export function wikipediaRef(tag: string | undefined): { site: string; title: string } | null {
  const m = /^([a-z]{2,3}(?:-[a-z]+)?):(.{1,200})$/.exec((tag ?? '').trim());
  if (!m || /^https?$/.test(m[1])) return null;
  return { site: `${m[1].replace('-', '_')}wiki`, title: m[2].trim() };
}

/** Which of several photos leads today: the same all day (no flicker while looking), a different one tomorrow. */
export function heroIndex(n: number, seed: string, now = Date.now()): number {
  if (n <= 1) return 0;
  const day = Math.floor(now / 86_400_000);
  let h = day;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return Math.abs(h) % n;
}

/** "Photo: Jane Doe, CC BY-SA 4.0, via Wikimedia Commons" */
/** Where a photo comes from, by its id: Commons files ("File:…"), or "flickr:123" etc. found through Openverse. */
export function photoSource(file?: string | null): string {
  const m = /^([a-z][a-z0-9_]*):/.exec(file ?? '');
  if (!m || /^file$/i.test(m[1])) return 'Wikimedia Commons';
  const names: Record<string, string> = { flickr: 'Flickr', wikimedia: 'Wikimedia Commons', geographorguk: 'Geograph', nappy: 'Nappy', rawpixel: 'rawpixel', stocksnap: 'StockSnap', inaturalist: 'iNaturalist' };
  return names[m[1]] ?? m[1];
}
export const creditLine = (c: PhotoCredit & { file?: string }) => `Photo: ${c.author}, ${c.licence}, via ${photoSource(c.file)}`;

/**
 * A credit for a line that holds about `chars` letters. Too long: the host's name goes, because the line opens the photo's
 * own page there. The photographer and the licence never do.
 */
export const fitCredit = (credit: string, chars: number) => (credit.length > chars ? credit.replace(/( · resized)?(,? via| ·) Wikimedia Commons$/, '$1') : credit);
