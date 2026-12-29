/**
 * Store pictures and Google's banner, from the simulator pictures of the store version (made-up trips only).
 *   node tools/store/build-pictures.js <android|iphone> <folder with P1-home.png …>   |   … banner
 * Writes docs/store/pictures/<google|apple>/N-name.png and docs/store/pictures/google-banner.png
 */
const fs = require('fs');
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');

const ROOT = path.join(__dirname, '..', '..');
const OUT = path.join(ROOT, 'docs/store/pictures');
const C = { forest: '#173B31', deep: '#102C24', ivory: '#F5F0E6', sage: '#A5B197', amber: '#D68A35' };
const font = (f) => path.join(ROOT, 'node_modules/@expo-google-fonts', f);
const FONTS = [font('barlow-condensed/700Bold/BarlowCondensed_700Bold.ttf'), font('barlow-condensed/500Medium/BarlowCondensed_500Medium.ttf')];
const MARK = [...fs.readFileSync(path.join(ROOT, 'docs/brand/approved-mark-reference.svg'), 'utf8').matchAll(/<path d="([^"]+)"/g)].map((m) => `<path d="${m[1]}"/>`).join('');

/** [picture, file name, caption lines, small line under it]. The small line says when a part belongs to Wanderer. */
const SHOTS = JSON.parse(fs.readFileSync(path.join(__dirname, 'shots.json'), 'utf8'));
const SIZES = {
  android: { dir: 'google', w: 1080, h: 1920, shot: 730, top: 262, line: 82, size: 80, small: 32, radius: 44 }, // Play: no side more than twice the other
  iphone: { dir: 'apple', w: 1320, h: 2868, shot: 1070, top: 470, line: 124, size: 122, small: 46, radius: 120 }, // Apple's 6.9-inch size
};

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
/** Quiet contour lines, as on the app's own headers. */
function contours(w, h) {
  let out = '';
  for (const [cx, cy, n] of [[w * 0.92, h * 0.07, 9], [w * 0.05, h * 0.62, 8], [w * 0.97, h * 0.95, 7]]) {
    for (let r = 1; r <= n; r++) {
      const pts = [];
      for (let a = 0; a < 360; a += 6) {
        const t = (a * Math.PI) / 180, R = r * w * 0.055 * (1 + 0.16 * Math.sin(3 * t + r * 0.35 + cx) + 0.09 * Math.sin(5 * t - r * 0.5));
        pts.push(`${(cx + R * Math.cos(t) * 1.25).toFixed(1)},${(cy + R * Math.sin(t)).toFixed(1)}`);
      }
      out += `<polygon points="${pts.join(' ')}"/>`;
    }
  }
  return `<g fill="none" stroke="${C.sage}" stroke-opacity="0.13" stroke-width="${w / 540}">${out}</g>`;
}
const render = (svg, file) => {
  const img = new Resvg(svg, { font: { fontFiles: FONTS, loadSystemFonts: false, defaultFontFamily: 'Barlow Condensed' } }).render();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, img.asPng());
  console.log(path.relative(ROOT, file), `${img.width}×${img.height}`);
};
const pngSize = (b) => [b.readUInt32BE(16), b.readUInt32BE(20)];

function pictures(os, from) {
  const S = SIZES[os];
  SHOTS.forEach(({ shot, name, caption, small }, i) => {
    const png = fs.readFileSync(path.join(from, `${shot}.png`)), [pw, ph] = pngSize(png);
    const h = Math.round((S.shot * ph) / pw), x = (S.w - S.shot) / 2;
    const room = S.top - (small ? S.small * 1.5 : 0), y0 = (room - caption.length * S.line) / 2 + S.size * 0.88 + S.w * 0.012;
    render(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${S.w}" height="${S.h}" viewBox="0 0 ${S.w} ${S.h}">
      <defs><clipPath id="c"><rect x="${x}" y="${S.top}" width="${S.shot}" height="${h}" rx="${S.radius}"/></clipPath></defs>
      <rect width="100%" height="100%" fill="${C.forest}"/>${contours(S.w, S.h)}
      <g font-family="Barlow Condensed" text-anchor="middle">
      ${caption.map((l, k) => `<text x="${S.w / 2}" y="${y0 + k * S.line}" font-weight="700" font-size="${S.size}" letter-spacing="1" fill="${C.ivory}">${esc(l.toUpperCase())}</text>`).join('')}
      ${small ? `<text x="${S.w / 2}" y="${S.top - S.small * 0.95}" font-weight="500" font-size="${S.small}" letter-spacing="1" fill="${C.amber}">${esc(small)}</text>` : ''}</g>
      <rect x="${x - 10}" y="${S.top - 10}" width="${S.shot + 20}" height="${h + 20}" rx="${S.radius + 10}" fill="${C.deep}"/>
      <image x="${x}" y="${S.top}" width="${S.shot}" height="${h}" clip-path="url(#c)" xlink:href="data:image/png;base64,${png.toString('base64')}"/></svg>`,
    path.join(OUT, S.dir, `${i + 1}-${name}.png`));
  });
}

/** Google's banner, 1024×500: the mark, the name and one line. No screenshot, no claims. */
function banner() {
  const road = 'M 560 560 C 640 430 860 450 830 340 C 806 250 650 280 690 180 C 720 105 860 120 900 -40';
  render(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="500" viewBox="0 0 1024 500">
    <rect width="1024" height="500" fill="${C.forest}"/>${contours(1024, 500)}
    <path d="${road}" fill="none" stroke="${C.deep}" stroke-width="64" stroke-linecap="round"/>
    <path d="${road}" fill="none" stroke="${C.amber}" stroke-width="46" stroke-linecap="round"/>
    <path d="${road}" fill="none" stroke="${C.ivory}" stroke-width="4" stroke-dasharray="26 22"/>
    <g transform="translate(70 128) scale(${150 / 213})" fill="${C.ivory}">${MARK}</g>
    <g font-family="Barlow Condensed" fill="${C.ivory}"><text x="244" y="196" font-weight="700" font-size="82" letter-spacing="2">ROAD LESS</text>
    <text x="244" y="276" font-weight="700" font-size="82" letter-spacing="2">TRAVELLED</text>
    <text x="74" y="352" font-weight="500" font-size="40" letter-spacing="1" fill="${C.ivory}">Every road you drive, mapped.</text></g></svg>`, path.join(OUT, 'google-banner.png'));
}

const [what, from] = process.argv.slice(2);
if (what === 'banner') banner(); else if (SIZES[what] && from) pictures(what, from); else { console.error('build-pictures.js <android|iphone> <folder> | banner'); process.exit(1); }
