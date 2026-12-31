import { contrast, mix, skyLook } from '../posterMap';

/** Every page has the same sky at its top, with its name on it: it has to be easy to read there, in every colour choice, by day and by night. */
test.each(['gulf', 'earth', 'afterdark', 'original'])('the big words on the sky can be read: %s', (palette) => {
  for (const dark of [false, true]) {
    const { sky, skyText } = skyLook(palette, dark);
    for (const k of [0, 0.25, 0.5, 0.75, 1]) expect(contrast(skyText, mix(sky[0], sky[1], k))).toBeGreaterThanOrEqual(4.5);
  }
});
