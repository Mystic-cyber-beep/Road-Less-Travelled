import type { Media } from './tripStory';

/** A person's own videos at a stop. Everything here is pure; files are handled in services/tripStories.ts. */

/** Reads up to `length` bytes at a place in a file. */
export type ReadAt = (offset: number, length: number) => Promise<Uint8Array>;
export interface ClipFacts { takenAt: number | null; durationMs: number | null }

const EPOCH_1904 = 2_082_844_800; // seconds from 1904, which these files count from, to 1970
/**
 * When a video was taken and how long it runs, by its own header ("mvhd" in an .mp4 or .mov): a few
 * small reads, whatever the size. The header's clock is UTC. Its place is never read. A camera whose
 * clock was never set, or an app that wiped the date, gives null: unknown stays unknown.
 */
export async function clipFacts(read: ReadAt, size: number, now = Date.now()): Promise<ClipFacts> {
  const none: ClipFacts = { takenAt: null, durationMs: null };
  let at = 0, end = size;
  for (let n = 0; n < 500 && at + 8 <= end; n++) {
    const b = await read(at, 16);
    if (b.length < 8) return none;
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), type = String.fromCharCode(b[4], b[5], b[6], b[7]);
    let len = v.getUint32(0), head = 8;
    if (len === 1) { if (b.length < 16) return none; len = v.getUint32(8) * 2 ** 32 + v.getUint32(12); head = 16; } else if (len === 0) len = end - at;
    if (len < head) return none; // damaged
    if (type === 'moov') { end = Math.min(end, at + len); at += head; continue; }
    if (type === 'mvhd') {
      const h = await read(at + head, 32);
      if (h.length < 20 || (h[0] === 1 && h.length < 32)) return none;
      const w = new DataView(h.buffer, h.byteOffset, h.byteLength), long = h[0] === 1;
      const big = (o: number) => w.getUint32(o) * 2 ** 32 + w.getUint32(o + 4);
      const made = long ? big(4) : w.getUint32(4), scale = w.getUint32(long ? 20 : 12), ran = long ? big(24) : w.getUint32(16);
      const t = (made - EPOCH_1904) * 1000;
      return { takenAt: t >= Date.UTC(2000, 0, 2) && t <= now + 24 * 3600_000 ? t : null, durationMs: scale && ran && ran < 2 ** 32 - 1 ? Math.round((ran / scale) * 1000) : null };
    }
    at += len;
  }
  return none;
}

// ───────────────────────── room on the phone
export const BIG_CLIP = { ms: 5 * 60_000, bytes: 500e6, spare: 1e9 };
export const sizeWords = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`);
/** What to ask before keeping a video that takes a lot of room; null when it doesn't. `free` is what is left with the copy already made. */
export function clipWarning(c: { bytes: number; ms: number | null; free: number | null }): string | null {
  const long = c.ms != null && c.ms >= BIG_CLIP.ms, heavy = c.bytes >= BIG_CLIP.bytes, tight = c.free != null && c.free < BIG_CLIP.spare;
  if (!long && !heavy && !tight) return null;
  const what = c.ms != null && c.ms >= 60_000 ? `It is ${Math.round(c.ms / 60_000)} min long and takes ${sizeWords(c.bytes)}.` : `It takes ${sizeWords(c.bytes)}.`;
  return `${what} The app keeps its own full-size copy, so that much space is used again.${c.free != null ? ` ${sizeWords(c.free)} would be left on this phone.` : ''}`;
}

// ───────────────────────── words
/** "0:07", "12:30", "1:02:03" */
export function clipClock(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000)), two = (n: number) => String(n).padStart(2, '0'), h = Math.floor(s / 3600);
  return h ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}
/** "2 photos, 1 video"; empty when there are none. */
export function mediaWords(media: Pick<Media, 'kind'>[]): string {
  const v = media.filter((m) => m.kind === 'video').length, p = media.length - v;
  return [p ? `${p} photo${p === 1 ? '' : 's'}` : '', v ? `${v} video${v === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ');
}
export const mediaNoun = (m: Pick<Media, 'kind'> | undefined) => (m?.kind === 'video' ? 'video' : 'photo');

/** A video starts by itself only when its stop opens on it, and never for someone who asked for less motion or is listening to a screen reader. */
export const startsItself = (o: { kind: Media['kind']; index: number; missing?: boolean; still: boolean; reader: boolean }) => o.kind === 'video' && o.index === 0 && !o.missing && !o.still && !o.reader;

/** How long a video may stand still, when it should be running, before the app says that it isn't playing. It's a file on the phone, so it never waits for a download. */
export const STUCK_MS = 12_000;
/** Watches a video's clock: `true` once it should have moved and hasn't for too long. Never while it is paused, finished or out of sight. */
export function clipWatch() {
  let at = -1, since: number | null = null;
  return (should: boolean, position: number, now: number): boolean => {
    if (!should || since == null || Math.abs(position - at) > 0.01) { at = position; since = should ? now : null; return false; }
    return now - since >= STUCK_MS;
  };
}
