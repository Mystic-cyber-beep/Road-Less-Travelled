import type { Away, BackupSummary } from '../state/store';
import { fmtCount } from './units';

const many = (n: number, one: string, more: string) => `${fmtCount(n)} ${n === 1 ? one : more}`;
/** What the backup has no room for yet, counted. */
const onPhone = ({ kept: k }: BackupSummary) => (!k ? [] : [k.walks ? many(k.walks, 'walk', 'walks') : '', k.notes ? `the notes and purposes on ${many(k.notes, 'trip', 'trips')}` : '', k.pins ? many(k.pins, 'pin', 'pins') : '', k.other ? many(k.other, 'other thing', 'other things') : ''].filter(Boolean));
/** What another phone has deleted from the backup, and this one still has. */
const onlyLeft = (a?: Away) => {
  if (!a) return [];
  const l = ([[a.walks, 'walk', 'walks'], [a.drives, 'drive', 'drives'], [a.places, 'place', 'places'], [a.pins, 'pin', 'pins'], [a.boards, 'board', 'boards'], [a.photos, 'photo', 'photos']] as const).filter(([n]) => n).map(([n, one, more]) => many(n, one, more));
  if (a.notes) l.push(`the notes and purposes on ${many(a.notes, 'trip', 'trips')}`);
  if (a.other) l.push(l.length ? 'some other things' : many(a.other, 'other thing', 'other things'));
  return l;
};
const and = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`);
/** Said before anybody signs up or leans on it, and in Privacy: what a new phone wouldn't get back. True until docs/LAUNCH_CHECKLIST.md's server update is on. */
export const NOT_YET_BACKED_UP = 'The backup holds your drives, the roads you’ve explored, and the places you save with their photos. It doesn’t hold your walks, trip notes, trip photos or My Pins yet. Those are only on this phone, so if you lose it, they’re gone. To keep a copy, use Export all my data.';
/** The same, once walks, notes, trip photos and pins are saved online too (config/release.ts KEEP_ONLINE, and a server that is ready). */
export const BACKED_UP_NOW = 'Saved online: your drives, roads, walks, notes, trip photos, places and My Pins. Family can’t see your walks, notes, trip photos or pins. Not yet: videos and your profile photo. Your steps for each day and what you can eat stay on this phone.';
/** Nothing is waiting, stuck or only on this phone: the only time the app may call it all backed up. */
export const allBackedUp = (b: BackupSummary) => !b.waiting && !b.stuck && !b.onlyHere && !onPhone(b).length && !onlyLeft(b.away).length && !b.online?.going && !b.online?.coming && !b.online?.noRoom && !b.unsaid;

const heldRoads = (n: number) => `The roads of ${many(n, 'trip', 'trips')} are only for you until you say what ${n === 1 ? 'it was' : 'they were'} for.`;
export interface BackupWords {
  /** under what is on this phone */
  line: string; worry: boolean;
  /** roads held until they say what a trip was for (`BackupSummary.unsaid`): said with a button that opens the trip */
  say?: string;
  /** what the backup hasn't got and why, where it is safe, and what to do about it */
  notes: string[];
}
export function backupWords(b: BackupSummary): BackupWords {
  const more = onPhone(b), gone = onlyLeft(b.away), o = b.online, left = b.stuck + b.onlyHere + more.length + gone.length + (o?.noRoom ?? 0), photos = (n: number) => many(n, 'photo', 'photos');
  const single = gone.length === 1 && /^1 /.test(gone[0]);
  const notes = [
    b.stuck ? `${many(b.stuck, 'photo isn’t', 'photos aren’t')} backed up. ${b.stuck === 1 ? 'It still says where it was taken, and we couldn’t take that out, so we haven’t sent it. It’s' : 'They still say where they were taken, and we couldn’t take that out, so we haven’t sent them. They’re'} safe on this phone. We try again after each app update, and when you tap Back up now.` : null,
    o?.going ? `${photos(o.going)} still to save. ${o.going === 1 ? 'It goes' : 'They go'} up by ${o.going === 1 ? 'itself' : 'themselves'} on Wi-Fi.` : null,
    o?.coming ? `${photos(o.coming)} still to come to this phone. ${o.coming === 1 ? 'It comes' : 'They come'} by ${o.coming === 1 ? 'itself' : 'themselves'} on Wi-Fi.` : null,
    o?.noRoom ? `${photos(o.noRoom)} ${o.noRoom === 1 ? 'is' : 'are'} only on this phone. There’s no room online for more right now.` : null,
    o?.smaller ? `${photos(o.smaller)} ${o.smaller === 1 ? 'is' : 'are'} saved online a little smaller than here.` : null,
    o && b.onlyHere ? `${many(b.onlyHere, 'photo or video is', 'photos and videos are')} only on this phone. Videos and your profile photo aren’t saved online yet.` : null,
    !o && b.onlyHere ? `${many(b.onlyHere, 'photo or video', 'photos and videos')} on your pins, profile or trips ${b.onlyHere === 1 ? 'is' : 'are'} only on this phone. The backup can’t hold ${b.onlyHere === 1 ? 'it' : 'them'} yet.` : null,
    gone.length ? `${and(gone).replace(/^t/, 'T')} ${single ? 'was' : 'were'} deleted from your backup on another phone. ${single ? 'It’s' : 'They’re'} still here, but only on this phone.` : null,
    more.length ? `${and(more).replace(/^t/, 'T')} ${more.length === 1 && b.kept!.walks + b.kept!.pins + (b.kept!.other ?? 0) === 1 ? 'is' : 'are'} only on this phone. The backup can’t hold ${more.length === 1 && b.kept!.walks + b.kept!.pins + (b.kept!.other ?? 0) === 1 ? 'it' : 'them'} yet, so if you lose this phone, ${more.length === 1 && b.kept!.walks + b.kept!.pins + (b.kept!.other ?? 0) === 1 ? 'it’s' : 'they’re'} gone.` : null,
    left ? 'For your own copy, use Export all my data and choose to include photos.' : null,
  ].filter((x): x is string => !!x);
  return { line: b.waiting ? `${b.waiting} not backed up yet.` : left || o?.going || o?.coming || b.unsaid ? 'The rest is backed up.' : 'All of this is backed up.', worry: b.waiting + left + (o?.going ?? 0) > 0, notes, ...(b.unsaid ? { say: heldRoads(b.unsaid.n) } : {}) };
}
/** One line for the way in to it. */
export const backupLine = (email: string | null, b: BackupSummary | null) =>
  `Signed in as ${email ?? 'you'}${!b || allBackedUp(b) ? '' : b.stuck + b.onlyHere + (b.online?.noRoom ?? 0) ? `. ${many(b.stuck + b.onlyHere + (b.online?.noRoom ?? 0), 'photo or video is', 'photos and videos are')} only on this phone` : b.waiting ? `. ${b.waiting} not backed up yet` : b.online && !onPhone(b).length && !onlyLeft(b.away).length ? (b.online.going || b.online.coming ? '. Photos go on Wi-Fi' : `. Say what ${many(b.unsaid?.n ?? 0, 'trip was', 'trips were')} for`) : '. Some things are only on this phone'}`;
