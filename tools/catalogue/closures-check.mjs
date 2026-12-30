#!/usr/bin/env node
/**
 * Re-reads the official closure notices behind src/data/closures.json and says what changed, for a
 * person to look at. It never edits closures.json: a place opens or closes in the app only when
 * somebody has read the page and changed the entry (with today's date in `checked`).
 *
 *   node tools/catalogue/closures-check.mjs            the notices, and South Australia's own list of them
 *   node tools/catalogue/closures-check.mjs --parks    also each park page we read for a place (a few minutes)
 *   node tools/catalogue/closures-check.mjs --save     remember today's reading, once you have acted on it
 *
 * One page at a time, with a pause; a host that refuses or asks us to slow down is left alone for the
 * rest of the run. Pages whose alerts load separately (New South Wales, New Zealand, Norway) are
 * counted, to be opened by hand.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), at = (...p) => path.join(here, ...p);
const json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const SEEN = at('closures-read.json');
const INDEX = 'https://www.parks.sa.gov.au/know-before-you-go/closures-and-alerts';
const PARKS = /parks\.sa\.gov\.au|nationalparks\.nsw\.gov\.au|doc\.govt\.nz|plitvicka|nasjonaleturistveger/, APART = /nationalparks\.nsw\.gov\.au|doc\.govt\.nz|nasjonaleturistveger/;
const DAY = 86_400_000, today = new Date().toISOString().slice(0, 10), age = (d) => Math.floor((Date.parse(today) - Date.parse(d)) / DAY);

const refused = new Set();
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/** The page, or why not. */
function read(url) {
  const host = new URL(url).host;
  if (refused.has(host)) return { why: 'left alone: this site refused earlier in the run' };
  pause(1200);
  let out;
  try { out = execFileSync('curl', ['-sL', '-m', '40', '-A', 'PlacesCatalogue/1.0', '-w', '\n%{http_code}', url], { maxBuffer: 2e7 }).toString(); } catch { refused.add(host); return { why: 'no answer' }; }
  const i = out.lastIndexOf('\n'), code = out.slice(i + 1);
  if (['403', '429', '503'].includes(code)) refused.add(host);
  return code === '200' ? { html: out.slice(0, i) } : { why: `HTTP ${code}` };
}
const words = (html) => html.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&(#39|#8217|rsquo);/g, '’').replace(/\s+/g, ' ').trim();
/** Only the part that matters: the notice itself, or a park page's alerts and closure sentences. */
function notice(url, html) {
  const t = words(html);
  if (url.includes('/closures-and-alerts/')) {
    const start = t.lastIndexOf('Closures & alerts', t.search(/(Published|Updated): \d/)), end = t.indexOf('Open navigation', start);
    return start < 0 ? t.slice(0, 1500) : t.slice(start + 17, end > start ? end : start + 3000).trim();
  }
  const a = /Park alerts\s+(Dismiss )?([\s\S]*?)\s+Park fees/.exec(t);
  const said = t.match(/[^.!?]*\b(closed (?:until|for|due|while)|(?:is|are|remains?) (?:currently |temporarily )?closed|re-?opened)\b[^.!?]*[.!?]/gi) ?? [];
  return [a?.[2] ?? '', ...new Set(said.map((x) => x.trim()).filter((x) => !/Fire Danger/i.test(x)))].filter(Boolean).join(' | ').slice(0, 2500);
}

const { closures, care } = json(at('../../src/data/closures.json'));
const picks = json(at('../../src/data/worldPicks.json')).places.filter((p) => PARKS.test(p.evidence?.pick?.page ?? ''));
const seen = fs.existsSync(SEEN) ? json(SEEN) : {}, next = {}, say = [], unread = [], usedBy = new Map();
for (const c of [...closures, ...care]) usedBy.set(c.page, [...(usedBy.get(c.page) ?? []), c.name ?? c.ids[0]]);
const list = read(INDEX);
const listed = list.html ? [...new Set([...list.html.matchAll(/know-before-you-go\/closures-and-alerts\/([a-z0-9-]+)/g)].map((m) => `${INDEX}/${m[1]}`))].filter((u) => !u.endsWith('park-closure-descriptions')) : [];
if (!list.html) unread.push(`${INDEX} (${list.why})`);
else for (const u of usedBy.keys()) if (u.startsWith(`${INDEX}/`) && !listed.includes(u)) say.push(`NO LONGER LISTED, may have opened: ${usedBy.get(u).join(', ')}\n    ${u}`);
for (const u of new Set([...usedBy.keys(), ...listed, ...(process.argv.includes('--parks') ? picks.map((p) => p.evidence.pick.page) : [])])) {
  const r = read(u);
  if (!r.html) { unread.push(`${u} (${r.why})`); if (seen[u]) next[u] = seen[u]; continue; }
  const text = notice(u, r.html), was = seen[u], who = usedBy.get(u)?.join(', ') ?? 'nothing in the app';
  next[u] = { read: today, text };
  if (!was) say.push(`NEW (${who})\n    ${u}\n    ${text.slice(0, 600)}`);
  else if (was.text !== text) say.push(`CHANGED (${who})\n    ${u}\n    was: ${was.text.slice(0, 600)}\n    now: ${text.slice(0, 600)}`);
}
for (const u of Object.keys(seen)) if (!next[u]) next[u] = seen[u];
for (const c of closures) {
  if (c.until && c.until < today) say.push(`PAST ITS DATE (${c.until}), still held back in the app: ${c.name}\n    ${c.page}`);
  if (age(c.checked) > 45) say.push(`READ ${age(c.checked)} DAYS AGO: ${c.name}. At 60 the app tells people to check first.\n    ${c.page}`);
  const last = c.times?.map((t) => t.dates[1]).sort().at(-1);
  if (last && last < today) say.push(`ITS LAST DATE HAS PASSED (${last}): ${c.name}\n    ${c.page}`);
}
const old = picks.filter((p) => age(p.evidence.pick.at) > 45), byHand = picks.filter((p) => APART.test(p.evidence.pick.page));
console.log(say.length ? `To look at (${say.length}):\n\n- ${say.join('\n\n- ')}` : 'Nothing has changed since the last saved reading.');
if (old.length) console.log(`\nPark pages not read for 45 days (${old.length}): ${old.map((p) => p.name).join(', ')}`);
if (unread.length) console.log(`\nCouldn’t be read (${unread.length}):\n  ${unread.join('\n  ')}`);
console.log(`\nOpen by hand, their alerts load separately: ${byHand.length} pages in New South Wales, New Zealand and Norway.`);
if (process.argv.includes('--save')) { fs.writeFileSync(SEEN, `${JSON.stringify(next, null, 1)}\n`); console.log(`\nRemembered in ${path.relative(process.cwd(), SEEN)}. closures.json was not touched.`); }
