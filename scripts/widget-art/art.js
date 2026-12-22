// Renders the widget artwork (road badge, control glyphs) from SVG to PNG with the
// pre-installed Chromium:  node scripts/widget-art/art.js <outDir>
const { chromium } = require('playwright');
const path = require('path');

// Little road badge: forest-green disc, sage hills, a low amber sun and a cream road winding
// to the horizon. The same scene as the app icon, simplified to read at 40 px.
// the road: discs along a curved centreline, wide in front and narrowing to the horizon
function roadPaths() {
  const bez = (p0, p1, p2, p3, t) => p0.map((_, i) => (1 - t) ** 3 * p0[i] + 3 * (1 - t) ** 2 * t * p1[i] + 3 * (1 - t) * t * t * p2[i] + t ** 3 * p3[i]);
  const segs = [[[96, 214], [84, 180], [138, 166], [124, 140]], [[124, 140], [114, 122], [96, 118], [108, 104]]];
  const pts = [];
  segs.forEach((sg, si) => { for (let i = si ? 1 : 0; i <= 120; i++) pts.push(bez(...sg, i / 120)); });
  const n = pts.length;
  const road = pts.map(([x, y], i) => {
    const w = 3 + 52 * (1 - i / (n - 1)) ** 2.1;
    return `M${(x - w / 2).toFixed(1)},${y.toFixed(1)}a${(w / 2).toFixed(1)},${(w / 2).toFixed(1)} 0 1,0 ${w.toFixed(1)},0a${(w / 2).toFixed(1)},${(w / 2).toFixed(1)} 0 1,0 ${(-w).toFixed(1)},0Z`;
  }).join('');
  const centre = 'M' + pts.slice(0, Math.floor(n * 0.62)).map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' L');
  return { road, centre };
}
const R = roadPaths();
const badge = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="SIZE" height="SIZE">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F6EEDC"/><stop offset="1" stop-color="#EBD3A4"/></linearGradient>
    <linearGradient id="land" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3C7556"/><stop offset="1" stop-color="#1E4433"/></linearGradient>
    <clipPath id="c"><circle cx="100" cy="100" r="96"/></clipPath>
  </defs>
  <g clip-path="url(#c)">
    <rect width="200" height="200" fill="url(#sky)"/>
    <circle cx="128" cy="78" r="22" fill="#F3C77E"/>
    <path d="M-10,112 L42,66 L70,88 L104,52 L150,98 L176,80 L214,112 Z" fill="#AFC3A3"/>
    <path d="M94,60 L104,52 L114,62 L108,62 L104,66 L99,62Z" fill="#FBF6EA"/>
    <path d="M-10,118 C40,100 70,112 100,104 C130,96 170,104 214,98 L214,214 L-10,214Z" fill="url(#land)"/>
    <path d="${R.road}" fill="#F4E9D2"/>
    <path d="${R.centre}" fill="none" stroke="#E2A84E" stroke-width="2.6" stroke-dasharray="7 7" stroke-linecap="round"/>
  </g>
  <circle cx="100" cy="100" r="95" fill="none" stroke="#FFFFFF" stroke-opacity="0.35" stroke-width="3"/>
</svg>`;

const glyph = (d) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="SIZE" height="SIZE"><path d="${d}" fill="#FFFFFF"/></svg>`;
const jobs = [
  [badge, 'widget_badge.png', 192],
  // rounded play triangle, rounded stop square, pause bars
  [glyph('M8 5.6c0-1 1.1-1.6 1.9-1.1l9 6.4c.7.5.7 1.6 0 2.1l-9 6.4C9.1 19.9 8 19.4 8 18.4z'), 'widget_ic_play.png', 72],
  [glyph('M7 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z'), 'widget_ic_stop.png', 72],
  [glyph('M7 5h2.5a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm7.5 0H17a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1h-2.5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z'), 'widget_ic_pause.png', 72],
];

(async () => {
  const out = process.argv[2];
  const b = await chromium.launch();
  const p = await b.newPage();
  for (const [svg, name, size] of jobs) {
    await p.setViewportSize({ width: size, height: size });
    await p.setContent(`<html><body style="margin:0;background:transparent">${svg.replace(/SIZE/g, size)}</body></html>`);
    await p.screenshot({ path: path.join(out, name), omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  }
  await b.close();
})();
