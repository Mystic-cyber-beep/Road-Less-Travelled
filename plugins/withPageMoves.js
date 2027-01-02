// How a page comes in on Android. The screens library has its own times for this (a slide in 200 ms, a fade in 150) and no setting for
// them; files of the same names in the app itself are used instead. An iPhone does its own. src/components/motion.tsx says what they are.
const { withDangerousMod } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const SLIDE = 320, FADE = 350;
const file = (body) => `<?xml version="1.0" encoding="utf-8"?>\n${body}\n`;
const ns = 'xmlns:android="http://schemas.android.com/apk/res/android"', soft = 'android:interpolator="@android:interpolator/fast_out_slow_in"';
const slide = (from, to) => file(`<translate ${ns} ${soft} android:duration="${SLIDE}" android:fromXDelta="${from}%" android:toXDelta="${to}%" />`);
const fade = (from, to) => file(`<alpha ${ns} android:duration="${FADE}" android:fromAlpha="${from}" android:toAlpha="${to}" />`);
const MOVES = {
  rns_ios_from_right_foreground_open: slide(100, 0), rns_ios_from_right_background_open: slide(0, -30),
  rns_ios_from_right_background_close: slide(-30, 0), rns_ios_from_right_foreground_close: slide(0, 100),
  rns_fade_in: fade('0.0', '1.0'), rns_fade_out: fade('1.0', '0.0'),
};

module.exports = function withPageMoves(config) {
  return withDangerousMod(config, ['android', (c) => {
    const dir = path.join(c.modRequest.platformProjectRoot, 'app/src/main/res/anim');
    fs.mkdirSync(dir, { recursive: true });
    for (const [name, xml] of Object.entries(MOVES)) fs.writeFileSync(path.join(dir, `${name}.xml`), xml);
    return c;
  }]);
};
module.exports.MOVES = MOVES;
