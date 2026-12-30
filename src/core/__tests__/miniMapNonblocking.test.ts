import { inflateSync } from 'node:zlib';
import { renderMiniMap, renderMiniMapAsync, toBase64, toBase64Async } from '../miniMap';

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
  let longest = 0;
  let last = Date.now();
  let ticking = true;
  const tick = () => {
    const now = Date.now();
    longest = Math.max(longest, now - last);
    last = now;
    if (ticking) setTimeout(tick, 0);
  };
  setTimeout(tick, 0);
  const png = await renderMiniMapAsync(input, 12);
  ticking = false;
  // a computer is ~10× faster than a phone: 12 ms slices here stay well under a frame or two there
  expect(longest).toBeLessThan(120);
  expect(Buffer.from(png).equals(Buffer.from(renderMiniMap(input)))).toBe(true);
}, 60_000);

test('packed a band at a time, it is still a whole picture', async () => {
  const png = Buffer.from(renderMiniMap(input)), data: Buffer[] = [];
  for (let i = 8; i < png.length; i += 12 + png.readUInt32BE(i)) if (png.toString('latin1', i + 4, i + 8) === 'IDAT') data.push(png.subarray(i + 8, i + 8 + png.readUInt32BE(i)));
  expect(data.length).toBeGreaterThan(0);
  expect(inflateSync(Buffer.concat(data)).length).toBe((720 * 4 + 1) * 340);
  expect(await toBase64Async(png)).toBe(toBase64(png));
}, 60_000);
