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
const known = (id: string) => ids.some((i) => { const m = new RegExp(`^(?:${i})$`).exec(id); return !!m && m.slice(1).every((g) => /^\$\{\w+\}$/.test(g) /* handed in by whichever walkthrough uses it */ || new RegExp(`['"\`]${g}['"\`]|\\b${/^\d+$/.test(g) ? g : '(?!)'}\\b`).test(APP)); });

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
/** Made up by the walkthroughs, by tools/live-test/server.ts or by services/coolPractice.ts. */
const MADE_UP = /\b(Sam|Alex|Jo|Riley|Kara|Test Library|Hills weekend|Flight north|Aldinga|Ridgeback Road|Wheatfield Road)\b/;
/** The plain words in one option of a pattern, each as a pattern of its own: numbers, names and punctuation are filled in as the app runs. */
const words = (o: string) => o.split(/\.[*+]|\[[^\]]*\](?:\{[\d,]+\}|[+*])?|\$\{[^}]*\}|\\[sdwn][+*]?|\\[.$?]|[·,:]|\b\d+\b/).flatMap((p) => p.split(MADE_UP).filter((_, i) => i % 2 === 0)).map((p) => p.trim()).filter((p) => (p.match(/[A-Za-z]/g) ?? []).length > 2);

type Look = { file: string; id?: string; text?: string };
const looks: Look[] = [];
const KEYS = new Set(['tapOn', 'visible', 'notVisible', 'assertVisible', 'assertNotVisible', 'element', 'copyTextFrom', 'rightOf', 'above', 'below', 'text']);
function read(file: string, x: any, key = '') {
  if (typeof x === 'string') { if (KEYS.has(key)) looks.push({ file, text: x }); else if (key === 'id') looks.push({ file, id: x }); }
  else if (Array.isArray(x)) x.forEach((y) => read(file, y));
  else if (x && typeof x === 'object') for (const k of Object.keys(x)) if (k !== 'env') read(file, x[k], k);
}
for (const f of walk(FLOWS, (n) => n.endsWith('.yaml'))) yaml.loadAll(fs.readFileSync(f, 'utf8')).slice(1).forEach((d: any) => read(path.relative(FLOWS, f), d));

/** Words that belong to the phone, or to nothing on purpose. */
const NOT_OURS = [/^Go to Glenelg Beach/, /^OK$/i, /^Open( in)?$/, /^dismiss popup$/, /^isn.t responding$/, /^Wait$/, /^nothing$/, /^a wait with the screen off$/, /^Back to the map should have left that screen$/,
  /^Open Convoy$/, /^a month$/, /^Close the (photo|video)$/, // these three are put together as the app runs
  /^Dogs only on a lead$/]; // from what is written down about a place (41-ask)

test('a drag is written in numbers: the test tool reads it before anything is worked out, and stops the whole part (run 106)', () => {
  const dir = path.join(__dirname, '../../../tools/live-test/flows'), bad = (t: string) => [...t.matchAll(/\bswipe: \{[^\n]*?\b(?:start|end): '([^']*)'/g)].filter((m) => !/^\d+%?, ?\d+%?$/.test(m[1])).length;
  expect(bad("- swipe: { start: '${output.from}', end: '10, 20' }")).toBe(1); expect(bad("- swipe: { start: '50%, 60%', end: '40%, 50%' }")).toBe(0);
  for (const f of fs.readdirSync(dir).filter((f: string) => f.endsWith('.yaml'))) expect([f, bad(fs.readFileSync(path.join(dir, f), 'utf8'))]).toEqual([f, 0]);
});
test('every part starts from a freshly opened app, so a crash in one can’t fail the next', () => {
  const late = fs.readdirSync(FLOWS).filter((f) => /^\d.*\.yaml$/.test(f) && f !== '00-setup.yaml').filter((f) => yaml.loadAll(fs.readFileSync(path.join(FLOWS, f), 'utf8'))[1][0].runFlow !== 'fresh.yaml');
  expect(late).toEqual([]);
});

test('the walkthroughs were read', () => { expect(looks.length).toBeGreaterThan(200); expect(ids.length).toBeGreaterThan(15); });

test('an id nothing in the app gives is noticed', () => { for (const x of ['start-driver', 'time-bar', 'discover/new-street', 'home-map']) expect(known(x)).toBe(true); for (const x of ['start-zeppelin', 'discover/zeppelin', 'home-mapp', 'time-98765']) expect(known(x)).toBe(false); });

/** The phone's own controls, such as its "share with" box: Android puts whose it is in front, and ours have nothing there. */
const PHONES_ID = /^(android|com\.android\.[a-z.]+):id\//;
test('every control a walkthrough presses by its testID is still in the app', () => {
  const lost = looks.filter((l) => l.id).flatMap((l) => options(l.id!).filter((o) => !known(o) && !PHONES_ID.test(o)).map((o) => `${l.file}: ${o}`));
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

/** The picture tour and its two checks (tools/widget-host), without their notes. */
const SHELL = ['run-preview.sh', 'postcard-check.sh', 'auto-drive.sh', 'notice-check.sh'].map((file) => ({ file, text: fs.readFileSync(path.join(ROOT, 'tools/widget-host', file), 'utf8').replace(/(^|\s)#\s.*$/gm, '$1') }));
/** What a script presses, waits for or reads on the app's screen: `tap "…"`, `has "…"` and the rest. */
const pressed = (sh: string) => [...sh.matchAll(/(?<![\w-])(?:tap|maybe|seek|seek_up|bring|gone_from_feed|where|has|wait_for|choose|tab_ms) "((?:[^"\\]|\\.)*)"(?: "((?:[^"\\$]|\\.)*)")?/g)]
  .flatMap((m) => [m[1], ...(/^(choose|tab_ms)/.test(m[0]) && m[2] ? [m[2]] : [])]).filter((x) => !x.startsWith('$')).map((x) => x.replace(/\\([\\$"`])/g, '$1'));
/** On Android's own pages, not in the app. */
const ANDROIDS = ['switch_widget', '^Turn on$', '^While using the app$', '^Show notifications'];
/** What the tour itself types or has made for it (services/sampleData.ts), as it comes back after the app's own words: "Go to Australia". */
const TYPED = /^(Morialta|Goolwa|Adelaide|Ubud|Seminyak|Lorne|Australia|Munduk|Victor Harbo|Florence|Tuscany|Kyoto|Peru|Hahndorf|Second Valley|Semaphore|Granite Island|Tegenungan|Bali)\b/;
/** Where the app puts a name into its own words: `Go to ${name}` gives "Go to ". */
const BEFORE_A_NAME = [...new Set([...APP.matchAll(/`([A-Z][A-Za-z ]* )\$\{/g)].map((m) => m[1]))].sort((a, b) => b.length - a.length);
/**
 * One option of a pattern against the app's own words. A pattern that says where the words start ("^Layers") or end
 * ("^Finish$") must find them at the start or end of something the app says, so a longer word elsewhere doesn't count.
 */
const said = (o: string): boolean => {
  const own = o.startsWith('^') ? BEFORE_A_NAME.find((w) => o.startsWith(`^${w}`)) : undefined, name = own ? o.slice(own.length + 1) : '';
  if (own && (TYPED.test(name) || plainly(name))) return true;
  return plainly(o);
};
const plainly = (o: string) => {
  const from = o.startsWith('^'), to = o.endsWith('$') && !o.endsWith('\\$'), ws = words(o.replace(/^\^/, '').replace(/\$$/, '').replace(/\\\|/g, '·'));
  return ws.every((w, i) => new RegExp(`${from && i === 0 && o.replace(/^\^/, '').startsWith(w) ? '(?:[\'"`>}]|^\\s*|: |, )' : ''}${w}${to && i === ws.length - 1 && o.replace(/\$$/, '').endsWith(w) ? '(?:[\'"`<{]|\\s*$|:)' : ''}`, 'm').test(APP));
};

test('the pretend-phone scripts press and look for things that exist', () => {
  const all = SHELL.flatMap(({ file, text }) => pressed(text).map((x) => ({ file, x })));
  expect(all.length).toBeGreaterThan(120);
  expect(all.map((l) => l.x)).toContain('#home-map');
  const lost = all.flatMap(({ file, x }) => x.startsWith('#')
    ? options(x.slice(1)).filter((o) => !known(o) && !ANDROIDS.includes(o)).map((o) => `${file}: #${o}`)
    : options(x).filter((o) => !ANDROIDS.includes(o) && !said(o)).map((o) => `${file}: ${o}`));
  expect([...new Set(lost)]).toEqual([]);
});

test('every copy of the Start button carries its id: the bold map draws its own', () => {
  const map = fs.readFileSync(path.join(__dirname, '../../app/(tabs)/index.tsx'), 'utf8');
  const starts = map.match(/<Button [^>]*title="Start adventure"/g) ?? [];
  expect(starts.length).toBeGreaterThan(1);
  for (const b of starts) expect(b).toContain('testID="map-start"');
});

test('a replay is waited for by its page, never by its controls: they leave while it plays, and a slow phone may only be read after that', () => {
  const [, steps] = yaml.loadAll(fs.readFileSync(path.join(FLOWS, 'replay-ready.yaml'), 'utf8')) as any[];
  expect(steps[0].extendedWaitUntil.visible).toEqual({ id: 'replay-page' });
  const back = steps.find((s: any) => s.repeat).repeat.commands.find((c: any) => c.runFlow?.when?.notVisible === 'Pause'); // a touch on the map has them back
  expect(back.runFlow.commands[0].tapOn.point).toBeTruthy();
  // and slower still, it is already over: put back near its beginning, where it waits for Play
  const over = steps.find((s: any) => s.repeat).repeat.commands[0].runFlow;
  expect(over.when.visible).toBe('Play again'); expect(over.commands[0].tapOn).toMatchObject({ text: 'Place in the trip', point: '1%, 50%' });
});

test('the first stop of the made-up trip: seen as anybody would see it, then from near the beginning with time to look, and a touch is waited out for longer than the real four seconds', () => {
  const [, steps] = yaml.loadAll(fs.readFileSync(path.join(FLOWS, '19-trips.yaml'), 'utf8')) as any[], text = steps.map((s: any) => JSON.stringify(s)), at = (w: string, from = 0) => { const i = text.findIndex((x: string, k: number) => k >= from && x.includes(w)); expect([w, i >= 0]).toEqual([w, true]); return i; };
  const real = at('went on by itself after'), slow = at('watch=slow'), start = at('"Place in the trip","point":"1%, 50%"', slow), play = at('"text":"Play"', start), stay = at('stay-at-stop.yaml', play), still = at('from < 7000', stay);
  expect(real).toBeLessThan(slow); expect(play).toBe(start + 1); expect(steps[still + 1]).toEqual({ assertVisible: 'Carry on' }); expect(at('was kept by a touch')).toBeGreaterThan(still); at('watch=real', still);
  // what it may read there: about the real time, and never the long one
  const may = new RegExp(`^${steps[real].runFlow.commands.find((c: any) => c.assertVisible).assertVisible}$`);
  for (const ok of ['4.0', '4.3', '7.9', '3.9']) expect(`Stops so far: 1 went on by itself after ${ok} s, meant 4.0 s; 2 went on by itself after 7.5 s, meant 7.5 s`).toMatch(may);
  for (const no of ['Stops so far: 1 went on by itself after 2.0 s, meant 4.0 s', 'Stops so far: 1 went on by itself after 600.0 s, meant 600.0 s', 'Stops so far: 1 was kept by a touch']) expect(no).not.toMatch(may);
});
