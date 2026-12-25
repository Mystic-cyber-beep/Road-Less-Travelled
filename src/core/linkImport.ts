import { LonLat } from './geo';

/**
 * "Save to Road Less Travelled" from another app: a Google Maps place, an Apple Maps link, a
 * travel blog, an Instagram or TikTok post. We read only what the person shared (the text and the
 * link): no fetching of the page, no account access, no copying of anyone's photos or reviews.
 * A map link usually carries the place's position and name; a social post usually doesn't, so it
 * is kept privately as "Find location" until the person confirms the exact place on our map.
 */
export type SourceApp = 'google-maps' | 'apple-maps' | 'geo' | 'instagram' | 'tiktok' | 'youtube' | 'facebook' | 'pinterest' | 'web' | 'text';

export interface SharedLink {
  /** the first safe http(s) link, as shared (trimmed), or null for plain text */
  url: string | null;
  app: SourceApp;
  /** a place name the link or the shared text gives, if any */
  name: string | null;
  /** a position the link itself states (never guessed) */
  lonlat: LonLat | null;
  /** other short lines of the shared text that may help a search (e.g. an address) */
  hints: string[];
  /** why a link was refused, if one was */
  refused?: string;
}

export const APP_LABEL: Record<SourceApp, string> = {
  'google-maps': 'Google Maps', 'apple-maps': 'Apple Maps', geo: 'a map app', instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube',
  facebook: 'Facebook', pinterest: 'Pinterest', web: 'a website', text: 'text you shared',
};

const MAX_TEXT = 2000;
const URL_RE = /\b(?:https?:\/\/|geo:)[^\s<>"']+/gi;

/** Private, local or odd hosts are refused (we never fetch them, but we don't keep them either). */
export function safeUrl(raw: string): { ok: true; url: URL } | { ok: false; why: string } {
  if (raw.length > 1000) return { ok: false, why: 'The link is too long.' };
  let u: URL;
  try { u = new URL(raw); } catch { return { ok: false, why: 'That isn’t a link we can read.' }; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return { ok: false, why: 'Only web links can be saved.' };
  if (u.username || u.password) return { ok: false, why: 'Links with a login in them aren’t saved.' };
  const h = u.hostname.toLowerCase();
  if (!h.includes('.') || /^(localhost|.*\.local|.*\.internal|.*\.lan)$/.test(h)) return { ok: false, why: 'That link points at a private address.' };
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h) || h.startsWith('[')) return { ok: false, why: 'Links to an IP address aren’t saved.' };
  return { ok: true, url: u };
}

function appOf(h: string, path: string): SourceApp {
  h = h.replace(/^www\./, '').replace(/^m\./, '');
  if (h === 'maps.app.goo.gl' || (h === 'goo.gl' && path.startsWith('/maps')) || h.startsWith('maps.google.') || (/^google\.[a-z.]+$/.test(h) && path.startsWith('/maps'))) return 'google-maps';
  if (h === 'maps.apple.com' || h === 'maps.apple') return 'apple-maps';
  if (h === 'instagram.com' || h === 'instagr.am') return 'instagram';
  if (h === 'tiktok.com' || h.endsWith('.tiktok.com')) return 'tiktok';
  if (h === 'youtube.com' || h === 'youtu.be') return 'youtube';
  if (h === 'facebook.com' || h === 'fb.watch') return 'facebook';
  if (h === 'pinterest.com' || h === 'pin.it' || /^pinterest\.[a-z.]+$/.test(h)) return 'pinterest';
  return 'web';
}

const num = (s: string | null | undefined) => (s != null && s.trim() !== '' && Number.isFinite(Number(s)) ? Number(s) : null);
function pair(lat: number | null, lon: number | null): LonLat | null {
  if (lat == null || lon == null || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) return null;
  return [lon, lat];
}
function latLon(s: string | null | undefined): LonLat | null {
  const m = s?.match(/^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/);
  return m ? pair(num(m[1]), num(m[2])) : null;
}
const clean = (s: string) => s.replace(/\+/g, ' ').replace(/\s+/g, ' ').trim();
const decode = (s: string) => { try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch { return s; } };

/** Position and name from a map link, when the link states them. */
function fromMapLink(u: URL, app: SourceApp): { lonlat: LonLat | null; name: string | null } {
  const q = (k: string) => u.searchParams.get(k);
  let lonlat: LonLat | null = null;
  let name: string | null = null;
  if (app === 'google-maps') {
    // the place's own pin (!3d lat !4d lon) is better than the map's view (@lat,lon)
    const pin = u.href.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
    const view = u.pathname.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
    lonlat = (pin && pair(num(pin[1]), num(pin[2]))) ?? latLon(q('q')) ?? latLon(q('query')) ?? latLon(q('ll')) ?? latLon(q('destination')) ?? (view && pair(num(view[1]), num(view[2])));
    const place = u.pathname.match(/\/maps\/(?:place|search)\/([^/@]+)/);
    const named = place ? clean(decode(place[1])) : null;
    const qn = [q('q'), q('query'), q('destination')].find((x) => x && !latLon(x));
    name = named && !latLon(named) ? named : qn ? clean(qn) : null;
  } else if (app === 'apple-maps') {
    lonlat = latLon(q('ll')) ?? latLon(q('sll')) ?? latLon(q('coordinate'));
    const qn = q('q') ?? q('name') ?? q('address');
    name = qn && !latLon(qn) ? clean(qn) : null;
  }
  return { lonlat, name };
}

/** Read what another app shared. Never throws. */
export function parseShared(raw: string): SharedLink {
  const text = (raw ?? '').slice(0, MAX_TEXT).replace(/\r/g, '');
  const found = text.match(URL_RE) ?? [];
  const rest = text.replace(URL_RE, ' ').split('\n').map((l) => l.trim()).filter((l) => l && l.length <= 120 && !/^(check out|shared via|see this|look at this)/i.test(l));
  let out: SharedLink = { url: null, app: 'text', name: null, lonlat: null, hints: [] };
  let refused: string | undefined;
  for (const f of found) {
    // trailing punctuation from the sentence around it, but not the ) closing a geo: label
    const raw = f.replace(f.includes('(') ? /[.,;!?]+$/ : /[).,;!?]+$/, '');
    if (raw.toLowerCase().startsWith('geo:')) {
      // geo:lat,lon?q=lat,lon(Name)
      const m = raw.match(/^geo:(-?[\d.]+),(-?[\d.]+)(?:\?q=([^&]*))?/i);
      const label = m?.[3] ? decode(m[3]).match(/\(([^)]+)\)/)?.[1] ?? null : null;
      const at = m ? pair(num(m[1]), num(m[2])) ?? (m[3] ? latLon(decode(m[3]).replace(/\(.*\)/, '')) : null) : null;
      out = { url: null, app: 'geo', name: label ? clean(label) : null, lonlat: at, hints: [] };
      break;
    }
    const s = safeUrl(raw);
    if (!s.ok) { refused = s.why; continue; }
    const app = appOf(s.url.hostname.toLowerCase(), s.url.pathname);
    const map = fromMapLink(s.url, app);
    // tracking parameters are dropped from what we keep (the link still opens)
    for (const k of [...s.url.searchParams.keys()]) if (/^(utm_|igsh|igshid|si$|fbclid|gclid|mibextid)/i.test(k)) s.url.searchParams.delete(k);
    out = { url: s.url.toString(), app, name: map.name, lonlat: map.lonlat, hints: [] };
    break;
  }
  // a map app's share text is usually "Name\nAddress\nlink": the first line names the place
  if (!out.name && rest.length && out.app !== 'instagram' && out.app !== 'tiktok' && out.app !== 'youtube' && out.app !== 'facebook') out.name = rest[0];
  out.hints = rest.filter((l) => l !== out.name).slice(0, 3);
  if (!found.length && rest.length) out = { ...out, app: 'text', name: rest[0], hints: rest.slice(1, 4) };
  if (refused && !out.url && out.app !== 'geo') out.refused = refused;
  return out;
}

/** The words to search for when the person confirms the place. */
export function searchTextFor(s: SharedLink): string {
  return (s.name ?? s.hints[0] ?? '').slice(0, 80);
}
