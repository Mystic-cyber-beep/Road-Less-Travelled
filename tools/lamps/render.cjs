// Makes assets/markers/lamp-*@3x.png, the street lamp as the maps draw it, from the app's own drawing (src/core/lamp.ts).
//   node tools/lamps/render.cjs        needs playwright (its path in PLAYWRIGHT if it isn't in this project)
const fs = require('fs'), path = require('path'), ts = require('typescript'), root = path.join(__dirname, '../..');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright'), m = { exports: {} };
new Function('exports', 'require', ts.transpile(fs.readFileSync(path.join(root, 'src/core/lamp.ts'), 'utf8'), { module: 'commonjs', target: 'es2020' }))(m.exports, () => ({})); // what it asks for is only needed for standing lamps beside a road
const H = 28, W = 50, T = 48; // the foot is in the middle, 3 above the bottom (see src/components/MapLamps.tsx)
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: W, height: T }, deviceScaleFactor: 3 });
  for (const day of [false, true]) for (const on of [0, 1]) for (const lean of [-1, 1]) {
    await p.setContent(`<body style="margin:0;background:transparent"><svg style="display:block" width="${W}" height="${T}">${m.exports.lampSvg({ x: W / 2, y: T - 3, h: H, on, lean, day })}</svg>`);
    await p.screenshot({ path: path.join(root, `assets/markers/lamp-${day ? 'day' : 'night'}-${on ? 'lit' : 'off'}-${lean > 0 ? 'r' : 'l'}@3x.png`), omitBackground: true });
  }
  // for a trip watched again: the lamp without its rings, and its light by itself, soft all the way out, with a little of it on the ground (src/components/ReplayLamps.tsx)
  const gw = 78, gt = 64, R = 26, L = m.exports.LAMP;
  for (const day of [false, true]) for (const lean of [-1, 1]) {
    const n = `${day ? 'day' : 'night'}-${lean > 0 ? 'r' : 'l'}@3x.png`, parts = m.exports.lampParts({ x: W / 2, y: T - 3, h: H, on: 1, lean, day }), post = parts.findIndex((q) => q.t === 'line');
    const bare = parts.slice(post).map((q) => (q.t === 'line' ? `<path d="${q.d}" fill="none" stroke="${q.stroke}" stroke-width="${q.w}" stroke-linecap="round"/>` : `<circle cx="${q.x}" cy="${q.y}" r="${q.r}" fill="${q.fill}"${q.stroke ? ` stroke="${q.stroke}" stroke-width="${q.w}"` : ''}/>`)).join('');
    await p.setViewportSize({ width: W, height: T });
    await p.setContent(`<body style="margin:0;background:transparent"><svg style="display:block" width="${W}" height="${T}">${bare}</svg>`);
    await p.screenshot({ path: path.join(root, 'assets/markers/lampon-' + n), omitBackground: true });
    const c = day ? L.dayGlow : L.glow, x = gw / 2 + lean * H * 0.18, y = gt - 3 - H * 0.94, stop = (o, a) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`;
    await p.setViewportSize({ width: gw, height: gt });
    await p.setContent(`<body style="margin:0;background:transparent"><svg style="display:block" width="${gw}" height="${gt}"><defs><radialGradient id="a">${stop(0, 0.8)}${stop(0.35, 0.44)}${stop(0.7, 0.13)}${stop(1, 0)}</radialGradient><radialGradient id="b">${stop(0, 0.3)}${stop(0.5, 0.12)}${stop(1, 0)}</radialGradient></defs><ellipse cx="${gw / 2}" cy="${gt - 8}" rx="24" ry="8" fill="url(#b)"/><circle cx="${x}" cy="${y}" r="${R}" fill="url(#a)"/></svg>`);
    await p.screenshot({ path: path.join(root, 'assets/markers/lampglow-' + n), omitBackground: true });
  }
  await b.close();
})();
