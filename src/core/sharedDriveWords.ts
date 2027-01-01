import { fmtDuration } from './outings';
import { fmtKm } from './units';
import { SharedDrive, driveLength, driveMinutes, isLoop } from './sharedDrive';

const km = (m: number) => fmtKm(m, 0);
/**
 * "84 km, about 1 h 45 min, at least 30% dirt, a loop". The time is ours, from the road alone. `dirt` is what the map marks as dirt: a road it says
 * nothing about is counted as sealed on this phone (core/roads.ts, `us`), so the true share can be more and never less.
 */
export function driveWords(d: SharedDrive): string {
  return [km(driveLength(d)), `about ${fmtDuration(driveMinutes(d))}`, ...(d.dirt == null || d.dirt < 5 ? [] : [d.dirt >= 97 ? 'dirt all the way' : `at least ${d.dirt}% dirt`]), ...(isLoop(d) ? ['a loop'] : [])].join(', ');
}
export const startWords = (d: SharedDrive): string | null => { const s = d.turns.find((t) => t.turn === 'start'); return s ? `Starts on ${s.road}.` : null; };
export const partsWords = (d: SharedDrive): string | null => (d.parts.length > 1 ? `It’s in ${d.parts.length} pieces, where something in between was left out.` : null);
/** Nobody has checked it: it is somebody's word that it is good. */
export const beforeWords = (): string => 'Somebody’s own drive, not checked by us. Dirt and turns are by the map, which can be wrong. See that the roads are open, and go by the signs.';
export const dirtWords = (d: SharedDrive): string | null => (d.dirt ? 'Dirt roads can close or turn to mud after rain.' : null);
/** What they are told isn't in it, each only when it is so. */
export function leftWords(r: { drive: SharedDrive; leftOut: number; stops: { canShow: boolean }[]; past: boolean; gaps: boolean }): string {
  const left = ['where you started and finished', ...(r.gaps ? ['where nothing was recorded'] : []), ...(r.stops.length ? [`your stops${r.stops.some((s) => s.canShow) ? ' unless you show them' : ''}`] : [])], n = r.drive.parts.length;
  return [`Left out${r.leftOut >= 1000 ? ` (${km(r.leftOut)})` : ''}: ${left.length > 1 ? `${left.slice(0, -1).join(', ')}, and ${left[left.length - 1]}` : left[0]}.`, ...(r.past ? ['A short stop at the roadside isn’t: the line goes past it.'] : [])].join(' ') + (n > 1 ? ` It’s in ${n} pieces.` : '');
}
