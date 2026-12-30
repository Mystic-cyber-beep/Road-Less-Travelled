import { CONTACT } from './gems';

/**
 * Photos people add to a place that's already on the map (built-in or a Hidden Gem).
 * Rules checked on the phone before anything is sent for review; the same rules belong on the
 * server when this goes live. Nothing is uploaded automatically: each photo is chosen on purpose.
 */
export interface ContributionDraft {
  caption: string; // optional, up to 140 letters
  creditName: string; // how the photo is credited: a first name or nickname, never an email
  ownPhoto: boolean; // "I took this photo"
  noPeople: boolean; // anyone recognisable is an adult who agreed; no children, number plates or homes
  rightPlace: boolean; // it really shows this place
  consentShow: boolean; // may be shown to everyone with my credit name; I can withdraw it
  photos: number;
}

export const MAX_PHOTOS_PER_PLACE = 3;

export function contributionProblems(d: ContributionDraft, ctx: { adult: boolean | null; pendingHere: number }): string[] {
  const p: string[] = [];
  if (d.photos < 1) p.push('Choose a photo.');
  if (d.photos + ctx.pendingHere > MAX_PHOTOS_PER_PLACE) p.push(`Up to ${MAX_PHOTOS_PER_PLACE} photos of one place can wait for review at a time.`);
  const cap = d.caption.trim(), name = d.creditName.trim();
  if (cap.length > 140) p.push('Keep the caption to 140 letters.');
  if (name.length < 2 || name.length > 30) p.push('Choose a credit name of 2 to 30 letters (a first name or nickname).');
  if (CONTACT.some((r) => r.test(cap) || r.test(name))) p.push('Leave out phone numbers, emails, links, social handles and street addresses.');
  if (!d.ownPhoto) p.push('Only photos you took yourself can be added.');
  if (!d.rightPlace) p.push('Confirm the photo really shows this place.');
  if (!d.noPeople) p.push('Confirm that anyone who can be recognised is an adult who has said yes, and there are no children, number plates or homes.');
  if (!d.consentShow) p.push('Confirm it can be shown to everyone with your credit name, and that you can withdraw it any time.');
  return p;
}

/** Moderator's checks before a photo is shown on a place. */
export const PHOTO_CHECKS = [
  'It shows this place (not somewhere else, not a stock photo)',
  'Clear and well lit: it would make someone want to go',
  'Anyone recognisable is an adult who has said yes; no children, number plates, homes or private property',
  'Nothing unsafe, misleading or inappropriate',
];

export const PHOTO_REJECT_REASONS = ['Doesn’t show this place', 'Too blurry or dark', 'Shows people or private property', 'Not suitable'];

/** Useful contributions earn a stamp: counts only photos a person approved, never how many were sent. */
export function contributorLevel(approved: number): { title: string; next: number | null } {
  if (approved >= 10) return { title: 'Trail Photographer', next: null };
  if (approved >= 3) return { title: 'Place Scout', next: 10 };
  if (approved >= 1) return { title: 'Contributor', next: 3 };
  return { title: 'Not yet', next: 1 };
}
