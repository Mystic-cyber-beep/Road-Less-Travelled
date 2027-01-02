/**
 * Makes assets/voices/beeps.zip: a stand-in for a made voice, one beep for each word, so the joining and the playing can be tried before there is
 * a voice. The same list and the same shape as a real one. No voice, no account, nothing asked of anyone.
 *   npx tsx tools/voices/beeps.ts
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { keyOf, wordsIn } from '../../src/core/characters';
import { forEar } from '../../src/core/forEar';
import { sets, toMake } from './lines';

const RATE = 8000;
/** One channel, and waves that repeat exactly, which pack down small. Each word a little higher or lower, so a turn and a road name sound different. */
export function beeps(text: string | null): Uint8Array {
  const tone = (w: string) => 12 + ([...w].reduce((a, c) => a + c.charCodeAt(0), 0) % 8) * 2, all: number[] = [];
  if (text == null) for (let i = 0; i < RATE * 0.35; i++) all.push(0);
  else for (const w of wordsIn(text)) { const n = Math.round(RATE * Math.min(0.4, 0.08 + w.length * 0.03)), f = tone(w); for (let i = 0; i < n; i++) all.push(Math.round(50 * Math.min(1, i / 80, (n - i) / 80) * Math.sin((2 * Math.PI * i) / f))); for (let i = 0; i < RATE * 0.05; i++) all.push(0); }
  const b = new DataView(new ArrayBuffer(44 + all.length)), s = (at: number, x: string) => [...x].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)));
  s(0, 'RIFF'); b.setUint32(4, 36 + all.length, true); s(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, RATE, true); b.setUint32(28, RATE, true); b.setUint16(32, 1, true); b.setUint16(34, 8, true); s(36, 'data'); b.setUint32(40, all.length, true);
  all.forEach((v, i) => b.setUint8(44 + i, 128 + v));
  return new Uint8Array(b.buffer);
}
export function pack(): Uint8Array {
  const files: Record<string, Uint8Array> = {}, clips: Record<string, string> = { '~': 'c0.wav' }; files['c0.wav'] = beeps(null);
  let n = 0;
  for (const text of new Set(sets(forEar).characters.flatMap((c) => toMake(c, forEar).map((x) => x.text)))) { const k = keyOf(forEar(text)); if (clips[k]) continue; const f = `c${++n}.wav`; clips[k] = f; files[f] = beeps(text); }
  // always the same file from the same words
  return zipSync({ 'index.json': strToU8(JSON.stringify({ by: 'beeps', clips })), ...files }, { level: 9, mtime: new Date(2027, 0, 1) });
}
if (require.main === module) { const z = pack(); fs.writeFileSync(path.resolve(__dirname, '../../assets/voices/beeps.zip'), z); process.stdout.write(`${z.length} bytes\n`); }
