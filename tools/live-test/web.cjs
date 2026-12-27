// The read-only web page for someone without the app, in a real browser against the throwaway server.
//   npx tsx tools/live-test/server.ts &   then   node tools/live-test/web.cjs <outDir>
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const OUT = process.argv[2] || 'out'; fs.mkdirSync(OUT, { recursive: true });
const root = path.join(__dirname, '../../site'), type = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png' };
const step = async (s) => { const r = await fetch('http://127.0.0.1:8788/' + s); if (!r.ok) throw new Error(s + ' ' + await r.text()); return r.json(); };
const ok = (b, w) => { if (!b) throw new Error('FAILED: ' + w); console.log('ok:', w); };
(async () => {
  const web = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': type[f.split('.').pop()] || 'text/plain' }); r.end(fs.readFileSync(f)); }).listen(8790);
  const { key } = await step('info');
  await step('host?kind=share&who=Sam'); await step('drive?who=Sam&from=-35.0300,138.8000&to=-35.0100,138.8250&speed=14');
  const { code, pin } = await step('web?who=Sam');
  const b = await chromium.launch();
  const open = async (hash) => {
    const c = await b.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile' });
    const p = await c.newPage(); p.problems = []; p.sent = [];
    p.on('console', (m) => { if (m.type() === 'error') p.problems.push(m.text()); });
    p.on('request', (r) => p.sent.push(r.url()));
    await p.route('https://sbskjaijjgebbcnrrhgy.supabase.co/**', async (r) => { // never the live server
      const res = await fetch(r.request().url().replace(/^https:\/\/[^/]+/, 'http://127.0.0.1:8787'), { method: 'POST', headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: r.request().postData() });
      await r.fulfill({ status: res.status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: await res.text() });
    });
    if (!process.env.REAL_TILES) await p.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ version: 8, sources: {}, layers: [{ id: 'b', type: 'background', paint: { 'background-color': '#E9E4D6' } }] }) }));
    await p.goto('http://127.0.0.1:8790/rlt/live/#' + hash);
    return p;
  };
  const inv = await open('code=ABCDEFGHJKLMNPQR');
  ok(await inv.isVisible('#open') && (await inv.getAttribute('#open', 'href')).includes('live/join?code=ABCDEFGHJKLMNPQR'), 'an invitation opens the app');
  const v = await open('view=' + code);
  ok(!v.url().includes(code), 'the code does not stay in the address bar');
  await v.screenshot({ path: OUT + '/web-1-number.png' });
  await v.fill('#number', pin === '000000' ? '000001' : '000000'); await v.click('#go'); await v.waitForFunction(() => document.getElementById('wrong').textContent.length > 5);
  ok(!(await v.isVisible('#view')), 'a wrong number shows nothing');
  await v.fill('#number', pin); await v.click('#go'); await v.waitForSelector('.me');
  await v.waitForFunction(() => /On the move/.test(document.getElementById('state').textContent)); await v.waitForTimeout(process.env.REAL_TILES ? 6000 : 1000);
  await v.screenshot({ path: OUT + '/web-2-following.png' });
  ok(true, 'the right number shows where Sam is');
  ok(!v.sent.some((u) => u.includes(code) || u.includes(pin) || /138\.8|35\.0[123]/.test(u)), 'no code, number or position in any web address asked for');
  const again = await open('view=' + code); await again.fill('#number', pin); await again.click('#go'); await again.waitForFunction(() => document.getElementById('wrong').textContent.length > 5);
  ok(!(await again.isVisible('#view')), 'the same link does not open on a second browser');
  await step('leave?who=Sam'); await v.waitForFunction(() => /ended/.test(document.getElementById('state').textContent), null, { timeout: 15000 });
  await v.screenshot({ path: OUT + '/web-3-ended.png' }); ok(!(await v.$('.me')), 'when Sam finishes it ends and the position goes');
  const bad = v.problems.filter((x) => !/Failed to load resource/.test(x)); ok(!bad.length, 'no page errors ' + bad.join(' | '));
  await b.close(); web.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
