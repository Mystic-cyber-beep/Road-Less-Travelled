/**
 * The walkthroughs on pretend phones (tools/live-test/flows) press and look for things in the app. A screen can
 * change its words or its place freely as long as the few main controls keep their testID; when one is lost, or
 * words a walkthrough looks for are gone from the app, this says so in seconds instead of after two hours on a
 * pretend phone. It matters most for "must NOT be on the screen" checks: those would go on passing for ever.
 */
import * as fs from 'fs';
import * as path from 'path';
const yaml = require('js-yaml');

const ROOT = path.resolve(__dirname, '../../..'), FLOWS = path.join(ROOT, 'tools/live-test/flows');
const walk = (dir: string, ok: (f: string) => boolean): string[] => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? (e.name === '__tests__' ? [] : walk(path.join(dir, e.name), ok)) : ok(e.name) ? [path.join(dir, e.name)] : []));
const code = (f: string) => fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
const APP = walk(path.join(ROOT, 'src'), (n) => /\.tsx?$/.test(n)).map(code).join('\n');

/** Every testID the app gives, `${…}` in one standing for anything. */
const ids = [...APP.matchAll(/(?:testID|tabBarButtonTestID)[=:]\s*(?:\{([^{}]*(?:\$\{[^}]*\}[^{}]*)*)\}|('[^']*'|"[^"]*"))/g)]
  .flatMap((m) => [...(m[1] ?? m[2]).matchAll(/'([^']+)'|"([^"]+)"|`([^`]+)`/g)].map((x) => x[1] ?? x[2] ?? x[3]))
  .map((s) => s.split(/\$\{[^}]*\}/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+)'));
/** What fills a gap has to be in the app too, as a word or a number of its own: "start-${key}" doesn't make "start-anything" real. */
const known = (id: string) => ids.some((i) => { const m = new RegExp(`^(?:${i})$`).exec(id); return !!m && m.slice(1).every((g) => new RegExp(`['"\`]${g}['"\`]|\\b${/^\d+$/.test(g) ? g : '(?!)'}\\b`).test(APP)); });

/** a(b|c)d|e -> abd, acd, e */
function options(re: string): string[] {
  const out: string[] = ['']; let rows = [''], depth = 0, i = 0, inner = '';
  const done: string[] = []; out.pop();
  for (; i < re.length; i++) {
    const c = re[i];
    if (c === '\\') { if (depth) inner += c + re[++i]; else { const e = c + re[++i]; rows = rows.map((r) => r + e); } continue; }
    if (c === '[') { const end = re.indexOf(']', i), s = re.slice(i, end + 1); i = end; if (depth) inner += s; else rows = rows.map((r) => r + s); continue; }
    if (c === '(') { if (depth++) inner += c; else inner = ''; continue; }
    if (c === ')') { if (--depth) { inner += c; continue; } const o = options(inner); if (re[i + 1] === '?') { i++; o.push(''); } rows = rows.flatMap((r) => o.map((x) => r + x)); continue; }
    if (c === '|' && !depth) { done.push(...rows); rows = ['']; continue; }
    if (depth) inner += c; else rows = rows.map((r) => r + c);
  }
  return [...done, ...rows];
}
/** Made up by the walkthroughs or by tools/live-test/server.ts. */
const MADE_UP = /\b(Sam|Alex|Jo|Riley|Kara|Test Library|Hills weekend|Flight north|Aldinga)\b/;
/** The plain words in one option of a pattern, each as a pattern of its own: numbers, names and punctuation are filled in as the app runs. */
const words = (o: string) => o.split(/\.[*+]|\[[^\]]*\](?:\{\d+\})?|\$\{[^}]*\}|\\[sdwn][+*]?|\\[.$?]|[·,:]|\b\d+\b/).flatMap((p) => p.split(MADE_UP).filter((_, i) => i % 2 === 0)).map((p) => p.trim()).filter((p) => (p.match(/[A-Za-z]/g) ?? []).length > 2);

type Look = { file: string; id?: string; text?: string };
const looks: Look[] = [];
const KEYS = new Set(['tapOn', 'visible', 'notVisible', 'assertVisible', 'assertNotVisible', 'element', 'copyTextFrom', 'rightOf', 'text']);
function read(file: string, x: any, key = '') {
  if (typeof x === 'string') { if (KEYS.has(key)) looks.push({ file, text: x }); else if (key === 'id') looks.push({ file, id: x }); }
  else if (Array.isArray(x)) x.forEach((y) => read(file, y));
  else if (x && typeof x === 'object') for (const k of Object.keys(x)) if (k !== 'env') read(file, x[k], k);
}
for (const f of walk(FLOWS, (n) => n.endsWith('.yaml'))) yaml.loadAll(fs.readFileSync(f, 'utf8')).slice(1).forEach((d: any) => read(path.relative(FLOWS, f), d));

/** Words that belong to the phone, or to nothing on purpose. */
const NOT_OURS = [/^OK$/i, /^Open( in)?$/, /^dismiss popup$/, /^isn.t responding$/, /^Wait$/, /^nothing$/, /^a wait with the screen off$/, /^Back to the map should have left that screen$/,
  /^Open Convoy$/, /^a month$/, /^Close the (photo|video)$/]; // these last are put together as the app runs

test('every part starts from a freshly opened app, so a crash in one can’t fail the next', () => {
  const late = fs.readdirSync(FLOWS).filter((f) => /^\d.*\.yaml$/.test(f) && f !== '00-setup.yaml').filter((f) => yaml.loadAll(fs.readFileSync(path.join(FLOWS, f), 'utf8'))[1][0].runFlow !== 'fresh.yaml');
  expect(late).toEqual([]);
});

test('the walkthroughs were read', () => { expect(looks.length).toBeGreaterThan(200); expect(ids.length).toBeGreaterThan(15); });

test('an id nothing in the app gives is noticed', () => { for (const x of ['start-driver', 'time-bar', 'discover/how-long', 'home-map']) expect(known(x)).toBe(true); for (const x of ['start-zeppelin', 'discover/zeppelin', 'home-mapp', 'time-98765']) expect(known(x)).toBe(false); });

test('every control a walkthrough presses by its testID is still in the app', () => {
  const lost = looks.filter((l) => l.id).flatMap((l) => options(l.id!).filter((o) => !known(o)).map((o) => `${l.file}: ${o}`));
  expect([...new Set(lost)]).toEqual([]);
});

test('every word a walkthrough looks for, or must not find, is still in the app', () => {
  const seen = new Map<string, boolean>();
  const there = (w: string, any: boolean) => { const k = `${any}${w}`; if (!seen.has(k)) seen.set(k, new RegExp(w, any ? 'i' : '').test(APP)); return seen.get(k)!; };
  // clean.yaml looks for wording that must never come back: it isn't in the app, and that is the point
  const lost = looks.filter((l) => l.text && l.file !== 'store/clean.yaml').flatMap((l) => {
    const any = l.text!.startsWith('(?i)');
    return options(l.text!.replace('(?i)', '')).flatMap(words).filter((w) => !NOT_OURS.some((n) => n.test(w)) && !there(w, any)).map((w) => `${l.file}: ${w}`);
  });
  expect([...new Set(lost)]).toEqual([]);
});

test('the pretend-phone scripts for the widget and the notice press things that exist', () => {
  const sh = ['run-preview.sh', 'notice-check.sh'].map((f) => fs.readFileSync(path.join(ROOT, 'tools/widget-host', f), 'utf8')).join('\n');
  const used = [...sh.matchAll(/(?:tap|maybe|where|seek) "#([^"]+)"/g)].map((m) => m[1]);
  expect(used).toContain('home-map');
  const androids = ['switch_widget']; // on Android's own settings page, not in the app
  expect(used.filter((u) => !known(u) && !androids.includes(u))).toEqual([]);
});

test('every copy of the Start button carries its id: the bold map draws its own', () => {
  const map = fs.readFileSync(path.join(__dirname, '../../app/(tabs)/index.tsx'), 'utf8');
  const starts = map.match(/<Button [^>]*title="Start adventure"/g) ?? [];
  expect(starts.length).toBeGreaterThan(1);
  for (const b of starts) expect(b).toContain('testID="map-start"');
});
