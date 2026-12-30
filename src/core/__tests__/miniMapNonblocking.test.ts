import { inflateSync } from 'node:zlib';
import { renderMiniMap, renderMiniMapAsync, toBase64, toBase64Async } from '../miniMap';
import { longestStep, worked } from './helpers';

// Regression for the Samsung freeze (24 Dec 2026): drawing the four widget maps in one go
// blocked the app's JavaScript for many seconds on a phone with lots of explored roads, so taps
// on the tabs did nothing. The drawing must hand control back often, and give the same picture.
const c: [number, number] = [138.6, -34.92];
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const roads = Array.from({ length: 6000 }, () => {
  const a: [number, number] = [c[0] + (rnd() - 0.5) * 0.2, c[1] + (rnd() - 0.5) * 0.2];
  return { a, b: [a[0] + 0.001, a[1] + 0.0008] as [number, number], color: '#7A5AA6', mine: rnd() > 0.2 };
});
const base = Array.from({ length: 3000 }, () => {
  const a: [number, number] = [c[0] + (rnd() - 0.5) * 0.3, c[1] + (rnd() - 0.5) * 0.3];
  return { pts: [a, [a[0] + 0.002, a[1]] as [number, number], [a[0] + 0.003, a[1] + 0.002] as [number, number]], major: rnd() > 0.7 };
});
const input = { width: 720, height: 340, center: c, radiusM: 8000, roads, base, here: c, dark: false, scale: 2 } as any;

test('widget map drawing never blocks taps for long, and draws the same map', async () => {
  // against drawing it all in one go on this same computer, a moment before: on a phone that is many seconds
  const t = worked(), whole = renderMiniMap(input), inOneGo = worked() - t;
  let longest = Infinity, png!: Uint8Array;
  for (let i = 0; i < 3; i++) { const r = await longestStep(() => renderMiniMapAsync(input, 12)); longest = Math.min(longest, r.longest); png = r.result; }
  // about 2% now; 7 to 15% when the finished picture was packed in one go; 100% when it was all in one go
  expect(longest / inOneGo).toBeLessThan(0.04);
  expect(Buffer.from(png).equals(Buffer.from(whole))).toBe(true);
}, 60_000);

test('packed a band at a time, it is still a whole picture', async () => {
  const png = Buffer.from(renderMiniMap(input)), data: Buffer[] = [];
  for (let i = 8; i < png.length; i += 12 + png.readUInt32BE(i)) if (png.toString('latin1', i + 4, i + 8) === 'IDAT') data.push(png.subarray(i + 8, i + 8 + png.readUInt32BE(i)));
  expect(data.length).toBeGreaterThan(0);
  expect(inflateSync(Buffer.concat(data)).length).toBe((720 * 4 + 1) * 340);
  expect(await toBase64Async(png)).toBe(toBase64(png));
}, 60_000);
