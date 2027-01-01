/**
 * Community Hidden Gems: checks a suggestion must pass before anyone else could see it.
 * The same rules are enforced again by the server (see supabase/migrations/*_hidden_gems.sql).
 */
import { A_FEW, Steps, straight } from './bySteps';
import { LonLat, haversine } from './geo';
import { nearIndex } from './nearIndex';
import type { PlaceKind } from './places';

export const GEM_CATEGORIES: Record<string, PlaceKind> = { beach: 'beach', waterfall: 'waterfall', lookout: 'lookout', picnic: 'picnic', walk: 'reserve', camp: 'camp' };
export type ReportReason = 'private' | 'unsafe' | 'closed' | 'inappropriate' | 'other';
export const REPORT_REASONS: { key: ReportReason; label: string }[] = [
  { key: 'private', label: 'It’s private property or someone’s home' },
  { key: 'unsafe', label: 'It’s unsafe or encourages risky behaviour' },
  { key: 'closed', label: 'It’s closed or doesn’t exist' },
  { key: 'inappropriate', label: 'The words or photos are inappropriate' },
  { key: 'other', label: 'Something else' },
];

export interface GemDraft {
  title: string;
  description: string;
  category: string;
  lonlat: LonLat;
  consentPublic: boolean; // understands it'll be public (without their name) and can withdraw it
  consentAccess: boolean; // it's publicly accessible, not private land or a home
  consentPhotos: boolean; // anyone recognisable is an adult who agreed; no children, number plates or homes in photos (only when there are photos)
  photos: number;
}

/** Places you often start or finish trips (home, work, school) and every work-trip stop. */
export const privateSpots = (endpoints: { lonlat: LonLat; work: boolean }[], minVisits = 3, within = 200): LonLat[] => straight(privateSpotsSteps(endpoints, minVisits, within));
/** The same with places to stop: years of trips have thousands of ends. */
export function* privateSpotsSteps(endpoints: { lonlat: LonLat; work: boolean }[], minVisits = 3, within = 200): Steps<LonLat[]> {
  const out: LonLat[] = [], all = nearIndex<LonLat>(within), had = nearIndex<LonLat>(within);
  let n = 0;
  for (const e of endpoints) { if (++n % A_FEW === 0) yield; all.add(e.lonlat, e.lonlat); }
  next: for (const e of endpoints) {
    if (++n % 5 === 0) yield;
    for (const o of had.about(e.lonlat)) if (haversine(o, e.lonlat) < within) continue next;
    let visits = 0;
    if (!e.work) for (const x of all.about(e.lonlat)) if (haversine(x, e.lonlat) < within && ++visits >= minVisits) break;
    if (e.work || visits >= minVisits) { out.push(e.lonlat); had.add(e.lonlat, e.lonlat); }
  }
  return out;
}

export const CONTACT = [
  /\b\d[\d\s-]{7,}\d\b/, // phone numbers
  /\S+@\S+\.\S+/, // emails
  /https?:\/\/|www\./i, // links
  /(^|\s)@\w{2,}/, // social handles
  /\b\d{1,5}[a-z]?\s+\w+(\s\w+)?\s+(st|street|rd|road|ave|avenue|cres|crescent|ct|court|dr|drive|pl|place|tce|terrace|lane|ln|way|pde|parade)\b/i, // street addresses
];

export function gemProblems(d: GemDraft, ctx: { adult: boolean | null; spots: LonLat[] }): string[] {
  const p: string[] = [];
  if (!GEM_CATEGORIES[d.category]) p.push('For now, Hidden Gems are outdoor public places: beaches, waterfalls, lookouts, picnic spots, walks and campgrounds.');
  const title = d.title.trim(), desc = d.description.trim();
  if (title.length < 3 || title.length > 60) p.push('Give it a name of 3 to 60 letters.');
  if (desc.length < 10 || desc.length > 400) p.push('Describe it in 10 to 400 letters: what makes it worth the detour?');
  if (CONTACT.some((r) => r.test(title) || r.test(desc))) p.push('Leave out phone numbers, emails, links, social handles and street addresses.');
  if (ctx.spots.some((s) => haversine(s, d.lonlat) < 400))
    p.push('This is close to somewhere you often start or finish trips (like home or school), or a stop you keep private. To protect you, it can’t be shared.');
  if (!d.consentAccess) p.push('Confirm it’s open to the public (not private land or someone’s home).');
  if (!d.consentPublic) p.push('Confirm you understand it will be public (without your name), and that you can withdraw it.');
  if (d.photos > 0 && !d.consentPhotos) p.push('Confirm that anyone who can be recognised in the photos is an adult who has said yes, and there are no children, number plates or homes.');
  if (d.photos > 3) p.push('Choose up to 3 photos.');
  return p;
}
