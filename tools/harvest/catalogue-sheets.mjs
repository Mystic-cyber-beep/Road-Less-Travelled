#!/usr/bin/env node
// Contact sheets of the photos a new catalogue build found that the app doesn't ship yet, so each is
// looked at before it is merged. Same politeness as harvest.mjs: one at a time, Retry-After honoured,
// and it stops altogether when Wikimedia keeps refusing.
//   node tools/harvest/catalogue-sheets.mjs <shipped catalogue.json> <new catalogue.json> <out dir>
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const UA = /const UA = '([^']+)'/.exec(fs.readFileSync(new URL('./harvest.mjs', import.meta.url), 'utf8'))[1];
const [was, now, out] = process.argv.slice(2);
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8')).places;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const files = (e) => [e?.photo, ...(e?.more ?? [])].filter(Boolean);
const old = new Map(read(was).map((e) => [e.id, e]));
const list = read(now).flatMap((e) => {
  const had = new Set(files(old.get(e.id)).map((p) => p.file));
  return files(e).filter((p) => !had.has(p.file)).map((p) => ({ id: e.id, name: e.name, kind: e.kind, region: e.region, file: p.file, thumb: p.thumb }));
});
fs.mkdirSync(path.join(out, 'thumbs'), { recursive: true });
let refused = 0;
const got = [];
for (const [i, p] of list.entries()) {
  const file = path.join(out, 'thumbs', `${String(i).padStart(3, '0')}.jpg`);
  const url = p.thumb.replace(/\/960px-/, '/330px-');
  for (let t = 0; t < 3; t++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(45_000) }).catch(() => null);
    await sleep(500);
    if (r?.ok) { fs.writeFileSync(file, Buffer.from(await r.arrayBuffer())); got.push(file); refused = 0; break; }
    if (r && r.status !== 429 && r.status < 500) break;
    refused++;
    await sleep(Math.min(120, Math.max(Number(r?.headers.get('retry-after')) || 0, 10 * (t + 1))) * 1000);
  }
  if (refused >= 6) { console.log('Wikimedia keeps refusing: stopping here'); break; }
}
fs.writeFileSync(path.join(out, 'new-photos.json'), JSON.stringify(list, null, 1));
for (let s = 0; s * 30 < got.length; s++)
  execFileSync('montage', ['-label', '%t', ...got.slice(s * 30, s * 30 + 30), '-tile', '6x5', '-geometry', '250x185+3+3', '-pointsize', '15', '-quality', '82', path.join(out, `sheet-${s + 1}.jpg`)]);
fs.rmSync(path.join(out, 'thumbs'), { recursive: true });
console.log(`${list.length} new photos, ${got.length} on the sheets`);
