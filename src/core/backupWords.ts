import type { BackupSummary } from '../state/store';
import { fmtCount } from './units';

const many = (n: number, one: string, more: string) => `${fmtCount(n)} ${n === 1 ? one : more}`;
/** Nothing is waiting, stuck or only on this phone: the only time the app may call it all backed up. */
export const allBackedUp = (b: BackupSummary) => !b.waiting && !b.stuck && !b.onlyHere;

export interface BackupWords {
  /** under what is on this phone */
  line: string; worry: boolean;
  /** what the backup hasn't got and why, where it is safe, and what to do about it */
  notes: string[];
}
export function backupWords(b: BackupSummary): BackupWords {
  const left = b.stuck + b.onlyHere;
  const notes = [
    b.stuck ? `${many(b.stuck, 'photo isn’t', 'photos aren’t')} backed up. ${b.stuck === 1 ? 'It still says where it was taken, and we couldn’t take that out, so we haven’t sent it. It’s' : 'They still say where they were taken, and we couldn’t take that out, so we haven’t sent them. They’re'} safe on this phone. We try again after each app update, and when you tap Back up now.` : null,
    b.onlyHere ? `${many(b.onlyHere, 'photo or video', 'photos and videos')} on your pins, profile or trips ${b.onlyHere === 1 ? 'is' : 'are'} only on this phone. The backup can’t hold ${b.onlyHere === 1 ? 'it' : 'them'} yet.` : null,
    left ? 'For your own copy, use Export all my data and choose to include photos.' : null,
  ].filter((x): x is string => !!x);
  return { line: b.waiting ? `${b.waiting} not backed up yet.` : left ? 'The rest is backed up.' : 'All of this is backed up.', worry: b.waiting + left > 0, notes };
}
/** One line for the way in to it. */
export const backupLine = (email: string | null, b: BackupSummary | null) =>
  `Signed in as ${email ?? 'you'}${!b || allBackedUp(b) ? '' : b.stuck + b.onlyHere ? `. ${many(b.stuck + b.onlyHere, 'photo or video is', 'photos and videos are')} only on this phone` : `. ${b.waiting} not backed up yet`}`;
