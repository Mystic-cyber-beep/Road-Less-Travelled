import { bigSize, lineCount, wordWidth } from '../bigType';

const NAMES = ['Henley Beach', 'Port Willunga', 'Where haven’t you been?', 'Onkaparinga River National Park', 'Tjoritja West MacDonnell', 'Gros Piton', 'Þingvellir', 'Ngaut Ngaut Conservation Park', '清水寺', 'You'];
test.each([272, 320, 372])('on a screen with %s of room, no word is ever wider than it and the lines are kept', (width) => {
  for (const scale of [1, 1.25]) for (const n of NAMES) {
    const size = bigSize(n, width, { max: 74, scale });
    for (const w of n.split(' ')) expect(wordWidth(w) * size * scale).toBeLessThanOrEqual(width + 1);
    expect(size).toBeLessThanOrEqual(74);
    if (size > 26) expect(lineCount(n, size * scale, width)).toBeLessThanOrEqual(3);
  }
});
test('short names are as big as asked; long ones step down', () => {
  expect(bigSize('You', 372, { max: 60 })).toBe(60);
  expect(bigSize('Onkaparinga River National Park', 372, { max: 74 })).toBeLessThan(60);
});
