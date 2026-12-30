import * as fs from 'node:fs';
import * as path from 'node:path';
import { STUCK_MS, clipClock, clipFacts, clipWarning, clipWatch, mediaWords, startsItself } from '../tripVideo';

/** reads out of memory, and counts how much was read */
const from = (b: Uint8Array) => { const o = { read: 0, at: async (off: number, n: number) => { const x = b.slice(off, off + n); o.read += x.length; return x; } }; return o; };
const box = (type: string, body: Buffer) => { const h = Buffer.alloc(8); h.writeUInt32BE(body.length + 8); h.write(type, 4, 'latin1'); return Buffer.concat([h, body]); };
const secs = (t: number) => t / 1000 + 2_082_844_800;
const mvhd = (made: number, o: { long?: boolean; ran?: number } = {}) => {
  const b = Buffer.alloc(o.long ? 112 : 100);
  if (o.long) { b[0] = 1; b.writeBigUInt64BE(BigInt(made), 4); b.writeUInt32BE(600, 20); b.writeBigUInt64BE(BigInt(o.ran ?? 6000), 24); }
  else { b.writeUInt32BE(made, 4); b.writeUInt32BE(600, 12); b.writeUInt32BE(o.ran ?? 6000, 16); }
  return box('mvhd', b);
};
const T = Date.UTC(2026, 5, 4, 23, 18);

describe('what a video says about itself', () => {
  test('a real (generated) video: when it was taken and how long it is, from a few small reads', async () => {
    const b = fs.readFileSync(path.join(__dirname, '../../../assets/demo/clip.mp4')), r = from(b);
    const f = await clipFacts(r.at, b.length);
    expect(f.takenAt).toBe(T);
    expect(Math.abs(f.durationMs! - 6000)).toBeLessThan(100);
    expect(r.read).toBeLessThan(300);
  });
  test('the header may come after gigabytes of picture, which are never read', async () => {
    const head = Buffer.alloc(16); head.writeUInt32BE(1); head.write('mdat', 4, 'latin1'); head.writeBigUInt64BE(5_000_000_000n, 8);
    const tail = box('moov', Buffer.concat([box('free', Buffer.alloc(4)), mvhd(secs(T), { long: true })])), size = 5_000_000_000 + tail.length;
    let read = 0;
    const f = await clipFacts(async (at, n) => { read += n; return at < 16 ? head.subarray(at, at + n) : tail.subarray(at - 5_000_000_000, at - 5_000_000_000 + n); }, size);
    expect(f).toEqual({ takenAt: T, durationMs: 10_000 });
    expect(read).toBeLessThan(300);
  });
  test('no date, a silly date or a damaged file: unknown, never a guess', async () => {
    const f = (b: Buffer) => clipFacts(from(b).at, b.length, Date.UTC(2027, 0, 1));
    expect((await f(box('moov', mvhd(0)))).takenAt).toBeNull(); // wiped
    expect((await f(box('moov', mvhd(secs(Date.UTC(1970, 0, 1)))))).takenAt).toBeNull(); // a clock never set
    expect((await f(box('moov', mvhd(secs(Date.UTC(2031, 0, 1)))))).takenAt).toBeNull(); // not yet
    expect(await f(Buffer.from('this is not a video at all, only words'))).toEqual({ takenAt: null, durationMs: null });
    expect(await f(Buffer.alloc(0))).toEqual({ takenAt: null, durationMs: null });
    expect(await f(box('moov', mvhd(secs(T))).subarray(0, 24))).toEqual({ takenAt: null, durationMs: null }); // cut short
  });
});

test('a long, heavy or last-of-the-room video asks first, and says the space', () => {
  expect(clipWarning({ bytes: 40e6, ms: 20_000, free: 30e9 })).toBeNull();
  expect(clipWarning({ bytes: 40e6, ms: null, free: null })).toBeNull();
  expect(clipWarning({ bytes: 1.4e9, ms: 12 * 60_000, free: 8.2e9 })).toBe('It is 12 min long and takes 1.4 GB. The app keeps its own full-size copy, so that much space is used again. 8.2 GB would be left on this phone.');
  expect(clipWarning({ bytes: 90e6, ms: 6 * 60_000, free: null })).toMatch(/^It is 6 min long and takes 90 MB/);
  expect(clipWarning({ bytes: 60e6, ms: 9000, free: 0.4e9 })).toMatch(/^It takes 60 MB\..*400 MB would be left/);
});

test('a video starts by itself only as its stop opens on it, and never with reduced motion or a screen reader', () => {
  const o = { kind: 'video' as const, index: 0, still: false, reader: false };
  expect(startsItself(o)).toBe(true);
  for (const x of [{ kind: 'photo' as const }, { index: 1 }, { still: true }, { reader: true }, { missing: true }]) expect(startsItself({ ...o, ...x })).toBe(false);
});

test('words', () => {
  expect([0, 7400, 750_000, 3_723_000].map(clipClock)).toEqual(['0:00', '0:07', '12:30', '1:02:03']);
  expect(mediaWords([])).toBe('');
  expect(mediaWords([{ kind: 'photo' }, { kind: 'video' }, { kind: 'photo' }])).toBe('2 photos, 1 video');
});

it('a video that should be running and isn’t is noticed after a while, and one that is paused, moving or done never is', () => {
  const w = clipWatch();
  expect(w(true, 0, 0)).toBe(false); expect(w(true, 0, STUCK_MS - 1)).toBe(false); expect(w(true, 0, STUCK_MS)).toBe(true); // never started
  const slow = clipWatch(); for (let i = 0; i < 60; i++) expect(slow(true, i * 0.1, i * 1000)).toBe(false); // slow, but going
  expect(slow(true, 5.9, 59_000 + STUCK_MS)).toBe(true); // then stopped half way
  const rest = clipWatch(); rest(true, 2, 0); expect(rest(false, 2, 60_000)).toBe(false); expect(rest(true, 2, 61_000)).toBe(false); // time paused doesn't count
});
