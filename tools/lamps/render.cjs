// Step 1 of 2: renders the street lanterns (model.html) to tools/lamps/source/<style>/*.png, seen through, with nothing around them. Step 2 is pack.py.
//   PLAYWRIGHT=... THREE=<folder of the three package> node tools/lamps/render.cjs [style,style]      three.js is MIT; nothing of it goes in the app
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright'), THREE = process.env.THREE || path.dirname(path.dirname(require.resolve('three')));
const styles = (process.argv[2] || 'heritage,crown,harbour').split(','), out = process.env.OUT || path.join(__dirname, 'source');
const YAW = { heritage: 0.32, crown: 0.2, harbour: 0.15 };
(async () => {
  const srv = http.createServer((q, r) => { const f = q.url.startsWith('/three/') ? path.join(THREE, q.url.slice(7)) : path.join(__dirname, 'model.html'); r.setHeader('content-type', f.endsWith('.js') ? 'text/javascript' : 'text/html'); fs.createReadStream(f).on('error', () => { r.statusCode = 404; r.end(); }).pipe(r); }).listen(0);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] }), p = await b.newPage(); p.on('console', (m) => /error/i.test(m.type()) && console.log(m.text())); p.on('pageerror', (e) => console.log(String(e)));
  await p.goto(`http://127.0.0.1:${srv.address().port}/`); await p.waitForFunction(() => window.ready);
  for (const style of styles) { const info = {}; fs.mkdirSync(path.join(out, style), { recursive: true });
    for (const small of [false, true]) for (const night of [true, false]) for (const lit of [false, true]) {
      const n = `${small ? 'small' : 'big'}-${night ? 'night' : 'day'}-${lit ? 'lit' : 'off'}`, s = await p.evaluate(([style, o]) => window.shot(style, o), [style, { small, night, lit, yaw: small && style === 'heritage' ? 0.2 : YAW[style], px: 2000 }]);
      fs.writeFileSync(path.join(out, style, n + '.png'), Buffer.from(s.url.split(',')[1], 'base64')); info[small ? 'small' : 'big'] = { light: +s.light.toFixed(4), foot: +s.foot.toFixed(4) };
    }
    fs.writeFileSync(path.join(out, style, 'lamp.json'), JSON.stringify(info) + '\n'); console.log(style, JSON.stringify(info)); }
  await b.close(); srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
