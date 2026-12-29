// The public pages the stores ask for, from docs/legal/*.md into site/rlt/.   node scripts/build-legal.mjs
// docs/legal/owner.json holds the details only the owner can give. While any is missing the pages are marked
// as drafts, and `--check` fails, so an unfinished policy can't be published (android.yml, main only).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const owner = JSON.parse(read('docs/legal/owner.json'));
const missing = Object.keys(owner).filter((k) => !owner[k]);
if (process.argv.includes('--check')) {
  if (missing.length) { console.error(`Not ready to publish: ${missing.join(', ')} missing in docs/legal/owner.json`); process.exit(1); }
  process.exit(0);
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fill = (s) => s.replace(/\{\{(\w+)\}\}/g, (_, k) => owner[k] ?? `[${k.toLowerCase().replace('_', ' ')}]`);
const inline = (s) => esc(s).replace(/\*\*([\s\S]+?)\*\*/g, '<b>$1</b>').replace(/[\w.+-]+@[\w-]+\.[\w.]+\w/g, (m) => `<a href="mailto:${m}">${m}</a>`);

export function html(md) {
  const out = [];
  for (const b of md.split(/\n{2,}/)) {
    const t = b.trim(), lines = t.split('\n');
    if (!t || t.startsWith('>')) continue; // notes to the owner
    if (/^#{1,2} /.test(t)) { const n = t.match(/^#+/)[0].length; out.push(`<h${n}>${inline(lines[0].slice(n + 1).replace(/ \(DRAFT.*\)/, ''))}</h${n}>`); if (lines.length > 1) out.push(html(lines.slice(1).join('\n'))); continue; }
    if (t.startsWith('|')) {
      const rows = lines.filter((l) => !/^\|[-| ]+\|$/.test(l)).map((l) => l.slice(1, -1).split('|').map((c) => inline(c.trim())));
      const [h, ...r] = rows;
      out.push(...r.map((c) => `<div class="card"><p>${c[0]}</p>${c.slice(1).map((x, i) => `<p><small>${h[i + 1]}</small><br>${x}</p>`).join('')}</div>`)); // cards read better than a table on a phone
      continue;
    }
    const m = t.match(/^([\s\S]*?)^((?:- |1\. )[\s\S]*)$/m);
    if (m) {
      const tag = m[2].startsWith('- ') ? 'ul' : 'ol';
      if (m[1].trim()) out.push(`<p>${inline(m[1].trim())}</p>`);
      out.push(`<${tag}>${m[2].split(/^(?:- |\d+\. )/m).slice(1).map((x) => `<li>${inline(x.trim())}</li>`).join('')}</${tag}>`);
      continue;
    }
    out.push(`<p>${inline(t)}</p>`);
  }
  return out.join('\n');
}

for (const [src, dir] of [['PRIVACY_POLICY_DRAFT', 'privacy'], ['TERMS_DRAFT', 'terms'], ['SUPPORT', 'support'], ['DELETE_ACCOUNT', 'delete-account']]) {
  const md = fill(read(`docs/legal/${src}.md`));
  const title = md.match(/^# (.+)$/m)[1].replace(/ \(DRAFT.*\)/, '').replace(/^Road Less Travelled — /, '');
  mkdirSync(new URL(`site/rlt/${dir}/`, root), { recursive: true });
  writeFileSync(new URL(`site/rlt/${dir}/index.html`, root), `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'">
<title>${esc(title)} · Road Less Travelled</title><link rel="stylesheet" href="../style.css"><link rel="icon" href="../icon.png">
</head><body><main>
<img class="logo" src="../icon.png" alt="" width="72" height="72">
${missing.length ? '<p class="card"><b>Draft.</b> Not published yet.</p>\n' : ''}${html(md)}
<p><small><a href="../privacy/">Privacy</a> · <a href="../terms/">Terms</a> · <a href="../support/">Support</a> · <a href="../delete-account/">Delete your account</a></small></p>
</main></body></html>
`);
}
console.log(missing.length ? `Drafts built. Still needed: ${missing.join(', ')}` : 'Pages built.');
