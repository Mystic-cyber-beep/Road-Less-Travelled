/**
 * Draws the miniature vehicles and walkers (models.html, three.js) into assets/markers and writes the
 * list the app reads, src/data/markerArt.ts. Only needed when a model changes:
 *   mkdir /tmp/m && cp tools/markers/* /tmp/m && cd /tmp/m && npm i three@0.170
 *   node render.cjs /path/to/repo [big] && python3 shrink.py /path/to/repo   (pip install imagequant pillow)
 *   node render.cjs /path/to/repo figures && python3 pack.py /path/to/repo     the two people you can choose
 * With "big" only the big ones for the first screens are drawn again.
 */
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const repo = path.resolve(process.argv[2]), dir = path.join(repo, 'assets/markers');
const s = http.createServer((q, r) => { const f = path.join(__dirname, path.normalize(decodeURI(q.url.split('?')[0]))); fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : 'text/html' }); r.end(b); }); }).listen(0, '127.0.0.1', async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage(); p.on('pageerror', (e) => { console.error(e.message); process.exit(1); });
  await p.goto(`http://127.0.0.1:${s.address().port}/models.html`); await p.waitForFunction(() => document.title === 'ok');
  if (process.argv[3] === 'figures') {
    const f = await p.evaluate(() => window.figures()); fs.mkdirSync('figures', { recursive: true });
    for (const k of Object.keys(f)) fs.writeFileSync(`figures/${k}.png`, Buffer.from(f[k].split(',')[1], 'base64'));
    await b.close(); s.close(); return console.log(Object.keys(f).length, 'pictures');
  }
  const only = process.argv[3] === 'big';
  const out = only ? {} : await p.evaluate(() => window.make());
  const ids = Object.keys(out);
  for (const k of ids) fs.writeFileSync(path.join(dir, `${k}@3x.png`), Buffer.from(out[k].split(',')[1], 'base64'));
  const row = (n) => `  ${JSON.stringify(n)}: [${ids.filter((k) => k.replace(/-\d+(-\d)?$/, '') === n && k !== 'steps').map((k) => `require('../../assets/markers/${k}.png')`).join(', ')}],`;
  const names = [...new Set(ids.filter((k) => k !== 'steps').map((k) => k.replace(/-\d+(-\d)?$/, '')))];
  if (!only) fs.writeFileSync(path.join(repo, 'src/data/markerArt.ts'), `/** Made by tools/markers/render.cjs. Vehicles: 16 headings clockwise from up. Walkers: 8 headings standing, then the 8 with the left foot, then the 8 with the right foot. */\nexport const ART: Record<string, number[]> = {\n${names.map(row).join('\n')}\n};\nexport const STEPS: number = require('../../assets/markers/steps.png');\n`);
  // the big ones: assets/people, listed by hand in src/data/bigArt.ts
  const big = await p.evaluate(() => window.big()); fs.mkdirSync(path.join(repo, 'assets/people'), { recursive: true });
  for (const k of Object.keys(big)) fs.writeFileSync(path.join(repo, 'assets/people', `${k}.png`), Buffer.from(big[k].split(',')[1], 'base64'));
  await b.close(); s.close(); console.log(ids.length, 'pictures');
});
