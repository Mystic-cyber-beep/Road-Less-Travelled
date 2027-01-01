// Makes assets/markers/lamp-*@3x.png, the street lamp as the maps draw it, from the app's own drawing (src/core/lamp.ts).
//   node tools/lamps/render.cjs        needs playwright (its path in PLAYWRIGHT if it isn't in this project)
const fs = require('fs'), path = require('path'), ts = require('typescript'), root = path.join(__dirname, '../..');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright'), m = { exports: {} };
new Function('exports', 'require', ts.transpile(fs.readFileSync(path.join(root, 'src/core/lamp.ts'), 'utf8'), { module: 'commonjs', target: 'es2020' }))(m.exports, () => ({})); // what it asks for is only needed for standing lamps beside a road
const H = 28, W = 50, T = 48; // the foot is in the middle, 3 above the bottom (see src/components/MapLamps.tsx)
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: W, height: T }, deviceScaleFactor: 3 });
  for (const blue of [false, true]) for (const day of [false, true]) for (const on of [0, 1]) for (const lean of [-1, 1]) {
    if (blue && !(day && on)) continue;
    await p.setContent(`<body style="margin:0;background:transparent"><svg style="display:block" width="${W}" height="${T}">${m.exports.lampSvg({ x: W / 2, y: T - 3, h: H, on, lean, day, blue })}</svg>`);
    await p.screenshot({ path: path.join(root, `assets/markers/lamp-${blue ? 'blue' : day ? 'day' : 'night'}-${on ? 'lit' : 'off'}-${lean > 0 ? 'r' : 'l'}@3x.png`), omitBackground: true });
  }
  await b.close();
})();
