/**
 * Builds the map markers (assets/markers/*.png) from the vector drawings below: vehicles seen from
 * above, pointing north, in the brand's ivory and forest. The person's own colour is not in the
 * drawing: the map draws it as a disc underneath, so one small set works for everyone.
 * Run: node tools/markers/build-markers.js
 */
const fs = require('fs');
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');
const OUT = path.join(__dirname, '../../assets/markers');
const I = '#F8F4EA', F = '#173B31', S = '#C9D0BE', A = '#D68A35';
const body = (x, y, w, h, r, fill = I) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${F}" stroke-width="2.2"/>`;
const glass = (d) => `<path d="${d}" fill="${F}"/>`;
const wheel = (x, y, w = 4, h = 9) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.6" fill="${F}"/>`;
const line = (d, w = 1.6, c = F) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

const BODY = 'M32 25 L30.5 39 L23 55 M30.5 39 L38 45 L40 56 M32 26 L39 34 L45 32';
const ART = {
  car: `<path d="M22 20 Q22 9 32 9 Q42 9 42 20 L43 45 Q43 55 32 55 Q21 55 21 45 Z" fill="${I}" stroke="${F}" stroke-width="2.2"/>
    <path d="M20.6 26 l-3 2 M43.4 26 l3 2" stroke="${F}" stroke-width="2.6" stroke-linecap="round"/>
    ${glass('M25 26 Q32 21.5 39 26 L37.6 31.5 Q32 29.5 26.4 31.5 Z')}${glass('M26 45 Q32 47.4 38 45 L38.8 49.4 Q32 52.4 25.2 49.4 Z')}`,
  '4wd': `${wheel(16.5, 14, 6, 11)}${wheel(41.5, 14, 6, 11)}${wheel(16.5, 39, 6, 11)}${wheel(41.5, 39, 6, 11)}
    ${body(20, 9, 24, 44, 5)}${line('M24 9.5 v-3 h16 v3', 2.4)}${glass('M23.5 21 h17 l-1.6 6 h-13.8 Z')}
    ${line('M25 32 h14 M25 37 h14 M25 42 h14 M25 30 v14 M39 30 v14', 1.7)}<circle cx="32" cy="55" r="5" fill="${S}" stroke="${F}" stroke-width="2.2"/>`,
  motorbike: `${wheel(29, 6, 6, 14)}${wheel(28.5, 43, 7, 15)}${line('M17 21 Q32 13.5 47 21', 4.6)}${line('M17.4 21 Q32 14 46.6 21', 1.8, I)}
    <path d="M27 21 Q32 17 37 21 L38 34 Q36 40 35.5 48 h-7 Q28 40 26 34 Z" fill="${I}" stroke="${F}" stroke-width="2.2"/><circle cx="32" cy="32" r="6.4" fill="${A}" stroke="${F}" stroke-width="2.2"/>`,
  campervan: `${body(19.5, 7, 25, 50, 6)}${glass('M22.5 15 Q32 10.5 41.5 15 L40 21 H24 Z')}${line('M20 24.5 h24', 1.5)}
    <rect x="25" y="29" width="14" height="10" rx="2" fill="${S}" stroke="${F}" stroke-width="1.6"/><rect x="25" y="43.5" width="14" height="8" rx="2" fill="${F}"/>${line('M29.6 44 v7 M34.4 44 v7', 1.1, S)}`,
  caravan: `<path d="M24.5 10 Q24.5 3.5 32 3.5 Q39.5 3.5 39.5 10 L40 23 Q40 27 32 27 Q24 27 24 23 Z" fill="${I}" stroke="${F}" stroke-width="2.2"/>${glass('M26.8 13 Q32 10 37.2 13 L36.2 17 H27.8 Z')}
    ${line('M32 27 v6', 2.6)}${body(20.5, 33, 23, 27, 5)}<rect x="27" y="38" width="10" height="7" rx="1.6" fill="${S}" stroke="${F}" stroke-width="1.5"/>${line('M24.5 51 h15 M24.5 55 h15', 1.5, A)}`,
  truck: `${body(22, 4.5, 20, 14, 4)}${glass('M24.6 9.5 Q32 6.5 39.4 9.5 L38.4 13 H25.6 Z')}${body(19.5, 20.5, 25, 39, 3)}${line('M24.5 27 v26 M32 27 v26 M39.5 27 v26', 1.5, S)}`,
  // a person, not turned with the heading: a hiker upside down helps nobody
  walk: `<circle cx="34" cy="12.5" r="6" fill="${I}" stroke="${F}" stroke-width="2.2"/><rect x="18.5" y="20" width="10" height="17" rx="4" fill="${A}" stroke="${F}" stroke-width="2.2" transform="rotate(6 23 28)"/>
    ${line('M33 24 L30.5 39 L23 55 M30.5 39 L39 45 L41 56 M33 25 L41 34 L47 33', 9)}${line('M33 24 L30.5 39 L23 55 M30.5 39 L39 45 L41 56 M33 25 L41 34 L47 33', 5, I)}${line('M48 27 L46 57', 2.2)}`,
  // the same person, a few ways: nothing about who they are, just easier to tell apart
  walkhat: `<circle cx="32" cy="14" r="6" fill="${I}" stroke="${F}" stroke-width="2.2"/><path d="M21 12.5 Q32 8.5 43 12.5 Q32 15.5 21 12.5 Z M26.5 11 Q27 4.5 32 4.5 Q37 4.5 37.5 11 Z" fill="${A}" stroke="${F}" stroke-width="2.2" stroke-linejoin="round"/>
    ${line(BODY, 9)}${line(BODY, 5, I)}`,
  walkumbrella: `<circle cx="30" cy="19" r="5.4" fill="${I}" stroke="${F}" stroke-width="2.2"/>${line('M41 13 V34', 2.4)}<path d="M20 14 Q22 3 38 3 Q56 4 58 15 Q53 11.5 48.5 14.5 Q44 11 39 14 Q34 10.5 29.5 13.8 Q25 11 20 14 Z" fill="${A}" stroke="${F}" stroke-width="2.2" stroke-linejoin="round"/>
    ${line('M30 29 L29 42 L23 56 M29 42 L36 47 L38 57 M30 30 L35 36 L41 33', 9)}${line('M30 29 L29 42 L23 56 M29 42 L36 47 L38 57 M30 30 L35 36 L41 33', 5, I)}`,
  walkdog: `<circle cx="22" cy="12.5" r="5.6" fill="${I}" stroke="${F}" stroke-width="2.2"/>${line('M21 23 L20 38 L14 54 M20 38 L27 44 L28 55 M21 24 L28 32 L34 31', 8.5)}${line('M21 23 L20 38 L14 54 M20 38 L27 44 L28 55 M21 24 L28 32 L34 31', 4.8, I)}${line('M34 31 L48 41', 1.8)}
    <path d="M37 42 L49 42 L51 37 L56.5 39 L58 42.5 L54 45 L53 55 L49.5 55 L49 49.5 L41.5 49.5 L41 55 L37.5 55 L37 47 L33.5 41 Z" fill="${A}" stroke="${F}" stroke-width="2.2" stroke-linejoin="round"/>`,
  bicycle: `${wheel(30, 4, 4, 17)}${wheel(30, 43, 4, 17)}${line('M20 20 Q32 15 44 20', 4)}${line('M20.3 20 Q32 15.3 43.7 20', 1.4, I)}${line('M32 18 V46', 4.4)}
    <path d="M23.5 31 Q32 22 40.5 31 Q39 39 32 40 Q25 39 23.5 31 Z" fill="${I}" stroke="${F}" stroke-width="2.2"/><circle cx="32" cy="28.5" r="5.6" fill="${A}" stroke="${F}" stroke-width="2.2"/>`,
};
const wrap = (b) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${b}</svg>`;
// the direction of travel: a small arrow head that sits just outside the disc
const NIB = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 2.5 L21 19 Q12 13.5 3 19 Z" fill="${I}" stroke="${F}" stroke-width="2.4" stroke-linejoin="round"/></svg>`;
const png = (svg, name, w) => { for (const k of [1, 2, 3]) fs.writeFileSync(path.join(OUT, `${name}${k > 1 ? `@${k}x` : ''}.png`), new Resvg(svg, { fitTo: { mode: 'width', value: w * k } }).render().asPng()); };
fs.mkdirSync(OUT, { recursive: true });
for (const [k, b] of Object.entries(ART)) png(wrap(b), k === '4wd' ? 'fourwd' : k, 32);
png(NIB, 'nib', 14);
if (process.argv[2]) { // a sheet to look at: every marker on three road colours
  const cols = ['#3A86FF', '#FFD23F', '#FF5A5F', '#173B31'];
  const keys = Object.keys(ART);
  const s = keys.map((k, i) => cols.map((c, j) => `<g transform="translate(${20 + i * 100} ${20 + j * 100})"><circle cx="40" cy="40" r="34" fill="${c}" stroke="#fff" stroke-width="4"/><g transform="translate(13 13) scale(.845)">${ART[k]}</g></g>`).join('')).join('');
  fs.writeFileSync(process.argv[2], new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 820 420"><rect width="820" height="420" fill="#e9e4d8"/>${s}</svg>`, { fitTo: { mode: 'width', value: 1640 } }).render().asPng());
}
