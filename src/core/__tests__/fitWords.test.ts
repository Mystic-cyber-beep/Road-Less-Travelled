import { LINE, wordsSize } from '../fitWords';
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
