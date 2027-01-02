import type { BackupSummary } from '../state/store';
import { fmtCount } from './units';

const many = (n: number, one: string, more: string) => `${fmtCount(n)} ${n === 1 ? one : more}`;
/** What the backup has no room for yet, counted. */
const onPhone = ({ kept: k }: BackupSummary) => (!k ? [] : [k.walks ? many(k.walks, 'walk', 'walks') : '', k.notes ? `the notes and purposes on ${many(k.notes, 'trip', 'trips')}` : '', k.pins ? many(k.pins, 'pin', 'pins') : ''].filter(Boolean));
const and = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`);
/** Said before anybody signs up or leans on it, and in Privacy: what a new phone wouldn't get back. True until docs/LAUNCH_CHECKLIST.md's server update is on. */
export const NOT_YET_BACKED_UP = 'The backup holds your drives, the roads you’ve explored, and the places you save with their photos. It doesn’t hold your walks, trip notes, trip photos or My Pins yet. Those are only on this phone, so if you lose it, they’re gone. To keep a copy, use Export all my data.';
/** Nothing is waiting, stuck or only on this phone: the only time the app may call it all backed up. */
export const allBackedUp = (b: BackupSummary) => !b.waiting && !b.stuck && !b.onlyHere && !onPhone(b).length;

export interface BackupWords {
  /** under what is on this phone */
  line: string; worry: boolean;
  /** what the backup hasn't got and why, where it is safe, and what to do about it */
  notes: string[];
}
export function backupWords(b: BackupSummary): BackupWords {
  const more = onPhone(b), left = b.stuck + b.onlyHere + more.length;
  const notes = [
    b.stuck ? `${many(b.stuck, 'photo isn’t', 'photos aren’t')} backed up. ${b.stuck === 1 ? 'It still says where it was taken, and we couldn’t take that out, so we haven’t sent it. It’s' : 'They still say where they were taken, and we couldn’t take that out, so we haven’t sent them. They’re'} safe on this phone. We try again after each app update, and when you tap Back up now.` : null,
    b.onlyHere ? `${many(b.onlyHere, 'photo or video', 'photos and videos')} on your pins, profile or trips ${b.onlyHere === 1 ? 'is' : 'are'} only on this phone. The backup can’t hold ${b.onlyHere === 1 ? 'it' : 'them'} yet.` : null,
    more.length ? `${and(more).replace(/^t/, 'T')} ${more.length === 1 && b.kept!.walks + b.kept!.pins === 1 ? 'is' : 'are'} only on this phone. The backup can’t hold ${more.length === 1 && b.kept!.walks + b.kept!.pins === 1 ? 'it' : 'them'} yet, so if you lose this phone, ${more.length === 1 && b.kept!.walks + b.kept!.pins === 1 ? 'it’s' : 'they’re'} gone.` : null,
    left ? 'For your own copy, use Export all my data and choose to include photos.' : null,
  ].filter((x): x is string => !!x);
  return { line: b.waiting ? `${b.waiting} not backed up yet.` : left ? 'The rest is backed up.' : 'All of this is backed up.', worry: b.waiting + left > 0, notes };
}
/** One line for the way in to it. */
export const backupLine = (email: string | null, b: BackupSummary | null) =>
  `Signed in as ${email ?? 'you'}${!b || allBackedUp(b) ? '' : b.stuck + b.onlyHere ? `. ${many(b.stuck + b.onlyHere, 'photo or video is', 'photos and videos are')} only on this phone` : b.waiting ? `. ${b.waiting} not backed up yet` : '. Some things are only on this phone'}`;
