/**
 * Builds the Road Less Travelled brand masters and app icon exports from one vector source:
 * the founder-approved bold R with a winding road cut through it (docs/brand/approved-concept.jpg.b64).
 * Run: node tools/brand/build-brand.js   (writes docs/brand/svg/*.svg, docs/brand/png/*.png and assets/*.png)
 * The mark is not trademark-cleared; this is a design master only.
 */
const fs = require('fs');
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');

const ROOT = path.join(__dirname, '..', '..');
const C = { forest: '#173B31', ivory: '#F5F0E6', charcoal: '#25332D', sage: '#A5B197', amber: '#D68A35' };
// 100×100 grid. The R (with its counter) and the road that is cut out of it.
const R = 'M14 10 H58 C77 10 88 21 88 35 C88 47 80 55 69 58 L90 90 H63 L46 61 H40 V90 H14 Z M40 31 H56 C61 31 63.5 33.5 63.5 37 C63.5 40.5 61 43 56 43 H40 Z';
const ROAD = 'M8 61 C 26 54, 44 49, 62 47.5 C 72 46.8, 80 44, 87 38.5 C 82 47, 73 52.5, 62 55.5 C 44 60, 26 67, 8 77 Z';
const FONT = path.join(ROOT, 'node_modules/@expo-google-fonts/barlow-condensed/700Bold/BarlowCondensed_700Bold.ttf');
const FONT_M = path.join(ROOT, 'node_modules/@expo-google-fonts/barlow-condensed/500Medium/BarlowCondensed_500Medium.ttf');

/** The mark as a group: the road is a true cut-out (transparent), so it works on clothing and any background. */
const markGroup = (fill, id = 'm') =>
  `<defs><mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100"><rect width="100" height="100" fill="#fff"/><path d="${ROAD}" fill="#000"/></mask></defs>` +
  `<path d="${R}" fill="${fill}" fill-rule="evenodd" mask="url(#${id})"/>`;

const svg = (vb, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}">${body}</svg>\n`;
const mark = (fill) => svg('0 0 100 100', markGroup(fill));
/** Mark placed at `scale` of a square canvas, centred, on an optional background. */
const iconSvg = ({ bg, fill, scale, rx = 0 }) => {
  const s = scale, o = (100 - 100 * s) / 2;
  return svg('0 0 100 100', `${bg ? `<rect width="100" height="100" rx="${rx}" fill="${bg}"/>` : ''}<g transform="translate(${o} ${o}) scale(${s})">${markGroup(fill)}</g>`);
};
const lockup = (fg, bg, tagline = true) => svg('0 0 330 120',
  `${bg ? `<rect width="330" height="120" rx="18" fill="${bg}"/>` : ''}` +
  `<g transform="translate(14 14) scale(0.92)">${markGroup(fg)}</g>` +
  `<line x1="122" y1="24" x2="122" y2="96" stroke="${fg}" stroke-opacity="0.35" stroke-width="1.5"/>` +
  `<text x="138" y="${tagline ? 56 : 62}" font-family="Barlow Condensed" font-weight="700" font-size="40" letter-spacing="1" fill="${fg}">ROAD LESS</text>` +
  `<text x="138" y="${tagline ? 92 : 100}" font-family="Barlow Condensed" font-weight="700" font-size="40" letter-spacing="1" fill="${fg}">TRAVELLED</text>` +
  (tagline ? `<text x="140" y="110" font-family="Barlow Condensed" font-weight="500" font-size="11" letter-spacing="3.2" fill="${fg}">LIFE, MAPPED.</text>` : ''));

function png(svgText, out, width) {
  const r = new Resvg(svgText, { fitTo: { mode: 'width', value: width }, font: { fontFiles: [FONT, FONT_M], loadSystemFonts: false, defaultFontFamily: 'Barlow Condensed' } });
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, r.render().asPng());
}
function write(rel, text) { const f = path.join(ROOT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); }

// Vector masters
const masters = {
  'mark-forest': mark(C.forest), 'mark-ivory': mark(C.ivory), 'mark-black': mark('#000000'), 'mark-white': mark('#FFFFFF'),
  'lockup-positive': lockup(C.forest, null), 'lockup-reversed': lockup(C.ivory, C.forest), 'lockup-mono-black': lockup('#000000', null),
  'app-icon': iconSvg({ bg: C.forest, fill: C.ivory, scale: 0.64, rx: 22 }),
};
for (const [k, v] of Object.entries(masters)) write(`docs/brand/svg/${k}.svg`, v);
write('docs/brand/tokens.json', JSON.stringify({ color: C, type: { display: 'Barlow Condensed 700, uppercase', heading: 'Barlow 700', body: 'system sans (Roboto / SF Pro)' }, tagline: 'Life, mapped.' }, null, 2) + '\n');

// App exports
png(iconSvg({ bg: C.forest, fill: C.ivory, scale: 0.6 }), path.join(ROOT, 'assets/icon.png'), 1024); // iOS: full-bleed square, the system rounds it
png(iconSvg({ fill: C.ivory, scale: 0.5 }), path.join(ROOT, 'assets/android-icon-foreground.png'), 1024); // inside the adaptive safe zone
png(svg('0 0 100 100', `<rect width="100" height="100" fill="${C.forest}"/>`), path.join(ROOT, 'assets/android-icon-background.png'), 1024);
png(iconSvg({ fill: '#FFFFFF', scale: 0.5 }), path.join(ROOT, 'assets/android-icon-monochrome.png'), 1024);
png(iconSvg({ bg: C.forest, fill: C.ivory, scale: 0.62, rx: 22 }), path.join(ROOT, 'assets/splash-icon.png'), 1024);
png(iconSvg({ bg: C.forest, fill: C.ivory, scale: 0.7 }), path.join(ROOT, 'assets/favicon.png'), 48);
png(iconSvg({ fill: '#FFFFFF', scale: 0.8 }), path.join(ROOT, 'assets/notification-icon.png'), 192);
// Widget badge: forest disc with the ivory mark (Android drawable + iPhone shared folder copy)
const badgeSvg = svg('0 0 100 100', `<circle cx="50" cy="50" r="49" fill="${C.forest}"/><g transform="translate(19 19) scale(0.62)">${markGroup(C.ivory)}</g>`);
png(badgeSvg, path.join(ROOT, 'assets/widget/widget_badge.png'), 192);
{
  const r = new Resvg(badgeSvg, { fitTo: { mode: 'width', value: 144 } });
  write('src/widgets/badgeData.ts', `// Generated from the brand mark (144 px) by tools/brand/build-brand.js: the widget badge,\n// written into the shared widget folder on iPhone (Android has it built in as a drawable).\nexport const BADGE_PNG_BASE64 =\n  '${r.render().asPng().toString('base64')}';\n`);
}
for (const k of ['lockup-positive', 'lockup-reversed', 'mark-forest', 'app-icon']) png(masters[k], path.join(ROOT, `docs/brand/png/${k}.png`), 1200);
console.log('brand assets written');
