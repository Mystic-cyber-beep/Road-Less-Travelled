import { LINE, SMALLEST, fitSize, wordsSize } from '../fitWords';
const ROOM = 236 - 20 - 76; // under the distance, on the directions screen
test('what to do next is as big on an iPhone as on a Samsung, in three lines, and never the small print of run 119', () => {
  const words = 'At the roundabout, take exit 2 onto Anzac Highway', iphone = wordsSize(words, 402 - 136, ROOM), samsung = wordsSize(words, 411 - 136, ROOM);
  expect(iphone).toBeGreaterThanOrEqual(29); expect(samsung - iphone).toBeLessThanOrEqual(1); expect(3 * Math.ceil(iphone * LINE)).toBeLessThanOrEqual(ROOM);
});
test('short words are full size, longer ones step down and still fit, with large text and on a small phone too', () => {
  expect(wordsSize('Turn left onto West Terrace', 266, ROOM)).toBe(34);
  const long = 'At the roundabout, take exit 3 onto Sir Donald Bradman Drive Service Road';
  for (const [width, grown] of [[402, 1], [375, 1], [320, 1], [402, 1.4], [360, 1.4]]) {
    const s = wordsSize(long, (width - 136) / grown, (236 * Math.min(1.5, grown) - 20 - 76 * Math.min(1.3, grown)) / grown);
    expect(s).toBeGreaterThanOrEqual(18); expect(s).toBeLessThan(34);
  }
  expect(wordsSize(long, 266, ROOM)).toBeGreaterThanOrEqual(22);
});
test('one very long word is made narrow enough, and another alphabet is never taken as narrower than it is', () => {
  expect(wordsSize('Keep left onto Donaudampfschifffahrtsstraße', 266, ROOM)).toBeLessThan(24);
  expect(wordsSize('Turn left onto 中央通り', 266, ROOM)).toBeLessThanOrEqual(34);
});

test('words made smaller are never too small to read (run 122: the bus north of Ubud, 3 points high)', () => {
  expect(fitSize('Bus north of Ubud', 24, 362)).toBe(24); expect(fitSize('Bus north of Ubud', 24, null)).toBe(24);
  for (const size of [13.5, 15, 16, 24, 42, 68]) for (const grown of [0.8, 1, 1.4, 2]) for (const room of [1, 40, 200]) expect(fitSize('Somewhere with a very long name indeed', size, room, 1, grown) * grown).toBeGreaterThanOrEqual(Math.min(size * grown, SMALLEST) - 0.01);
  const s = fitSize('Grandmother’s long way round', 42, 300); expect(s).toBeLessThan(42); expect(fitSize('Grandmother’s long way round', 42, 300, 2)).toBeGreaterThan(s);
  const unsure = fitSize('Somewhere in the shaded part, give or take 120 m', 16, 280, 1, 1, 0.93); expect(unsure).toBeGreaterThanOrEqual(12); expect(unsure).toBeLessThan(16);
});
test('the phone’s own shrinking, which has no smallest size on an iPhone, is used nowhere', () => {
  const fs = require('fs') as typeof import('fs'), path = require('path') as typeof import('path'), root = path.join(__dirname, '../..');
  const bad = (fs.readdirSync(root, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/__tests__/.test(f) && /adjustsFontSizeToFit|minimumFontScale/.test(fs.readFileSync(path.join(root, f), 'utf8')));
  expect(bad).toEqual([]);
  expect(fs.readFileSync(path.join(root, 'components/ui.tsx'), 'utf8')).toMatch(/useLayoutEffect\(\(\) => \{ at\.current\?\.measure[^\n]*\[key\]\)/); // new words in the same room are measured again
});
test('the live test presses Pause without waiting for a moving map to come to rest', () => {
  const fs = require('fs') as typeof import('fs'), dir = require('path').join(__dirname, '../../../tools/live-test/flows/');
  for (const f of fs.readdirSync(dir).filter((x: string) => x.endsWith('.yaml'))) for (const l of fs.readFileSync(dir + f, 'utf8').split('\n')) if (/tapOn:.*text: 'Pause'/.test(l)) expect(`${f}: ${l}`).toMatch(/waitToSettleTimeoutMs: \d+/);
});
