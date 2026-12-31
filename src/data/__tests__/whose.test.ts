/** Every setting and every table says whose it is, so that a new one can't show one person's things to the next on a shared phone. */
import * as fs from 'fs';
import * as path from 'path';
import { join, JOINS, ONE } from '../joinKept';
import { SETTINGS, settingsOf, TABLES, whoseSetting } from '../whose';

const SRC = path.join(__dirname, '../..');
const files = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.name === '__tests__' ? [] : f.isDirectory() ? files(path.join(d, f.name)) : /\.tsx?$/.test(f.name) ? [path.join(d, f.name)] : []));
const code = files(SRC).map((f) => ({ f: path.relative(SRC, f), s: fs.readFileSync(f, 'utf8') }));

/** The first thing between the brackets, up to its comma. */
function firstArg(s: string, i: number) {
  let depth = 0, q = '';
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (q) { if (c === q) q = ''; continue; }
    if (`'"\``.includes(c)) q = c; else if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) { if (!depth--) return s.slice(i, j).trim(); } else if (c === ',' && !depth) return s.slice(i, j).trim();
  }
  return '';
}
/** kvGet<…>( : past the type, however it nests */
function calls(s: string) {
  const out: string[] = [];
  for (const m of s.matchAll(/\bkv(?:Get|Set)\b/g)) {
    let i = m.index! + m[0].length;
    if (s[i] === '<') { let d = 0; for (; i < s.length; i++) { if (s[i] === '<') d++; else if (s[i] === '>' && s[i - 1] !== '=' && !--d) { i++; break; } } }
    if (s[i] === '(') out.push(firstArg(s, i + 1));
  }
  return out;
}
/** What the setting is called, or how its name begins. */
function named(arg: string, s: string, deep = 0): string[] {
  if (deep > 4) return [];
  const whole = /^(['"`])([^'"`$]*)\1$/.exec(arg); if (whole) return [whole[2]];
  const inner = /^`\$\{(\w+)\}(.?)/.exec(arg); if (inner) return named(inner[1], s, deep + 1).map((x) => x + inner[2].replace(/[`$]/, ''));
  const start = /^`([^`$]+)\$\{/.exec(arg); if (start) return [start[1]];
  const plus = /^(\w+) \+/.exec(arg); if (plus) return named(plus[1], s, deep + 1);
  const id = /^(\w+)(?:\(|$)/.exec(arg)?.[1]; if (!id) return [];
  const own = [...s.matchAll(new RegExp(`\\b${id} = (?:\\([^)]*\\)(?:: \\w+)? => )?((?:typeof \\w+ === '\\w+'\\s*\\? )?['"\`][^;\\n]*|\\w+)`, 'g'))].map((m) => m[1].replace(/^typeof[^?]*\? /, ''));
  const anywhere = own.length ? [] : code.flatMap((c) => [...c.s.matchAll(new RegExp(`export const ${id} = (['"\`][^;\\n]*)`, 'g'))].map((m) => m[1]));
  return [...own, ...anywhere].flatMap((x) => { const lit = /^(['"`]).*?\1/.exec(x); return named(lit ? lit[0] : x, s, deep + 1); });
}
/** Where the name is worked out somewhere this can't follow: each looked at by hand, and what it can be. */
const BY_HAND: Record<string, string[]> = {
  'data/db.ts k: string': [], 'services/feedMix.ts key': ['feed:liked'], 'services/stamp.ts key': ['stamp:v1:'],
};

test('every setting the app keeps says whose it is', () => {
  const unsaid: string[] = [], lost: string[] = [];
  let n = 0;
  for (const { f, s } of code) for (const arg of calls(s)) {
    const hand = BY_HAND[`${f} ${arg}`], names = hand ?? named(arg, s);
    if (!hand && !names.length) lost.push(`${f} ${arg}`);
    for (const k of names) { n++; if (!whoseSetting(k) && !whoseSetting(`${k}:`)) unsaid.push(`${f} ${k}`); }
  }
  for (const { f, s } of code) for (const m of s.matchAll(/(?:INTO kv[^'"`]*VALUES \(|FROM kv WHERE k = )'([^']+)'/g)) if (!whoseSetting(m[1])) unsaid.push(`${f} ${m[1]}`);
  // say in data/whose.ts whether it belongs to the account or to the phone
  expect({ unsaid, lost }).toEqual({ unsaid: [], lost: [] });
  expect(n).toBeGreaterThan(200);
});

test('every table the app makes says whose it is, and nothing is listed that is gone', () => {
  const made = new Set(code.flatMap(({ s }) => [...s.matchAll(/CREATE TABLE (?:IF NOT EXISTS )?(\w+)/g)].map((m) => m[1])));
  expect([...made].filter((t) => !TABLES[t])).toEqual([]);
  expect(Object.keys(TABLES).filter((t) => !made.has(t))).toEqual([]);
  const all = code.filter((c) => c.f !== 'data/whose.ts').map((c) => c.s).join('\n');
  expect(Object.keys(SETTINGS).filter((k) => !all.includes(k.replace(/:$/, '')))).toEqual([]);
});

test('every setting of an account’s says how two of them are joined, or that there can be only one', () => {
  const { one, many } = settingsOf('account'), said = [...Object.keys(JOINS), ...ONE];
  expect([...one, ...many].filter((k) => said.filter((x) => x === k).length !== 1)).toEqual([]); expect(said.filter((k) => ![...one, ...many].includes(k))).toEqual([]);
});

test('joining: nothing of either is lost, nothing is twice, their own comes first unless the other was changed later', () => {
  expect(join('list', [{ id: 1, v: 'hers' }, { id: 2 }], [{ id: 3 }, { id: 1, v: 'now' }])).toEqual([{ id: 3 }, { id: 1, v: 'hers' }, { id: 2 }]);
  expect(join('set', ['a', 'b'], ['b', 'c'])).toEqual(['a', 'b', 'c']); expect(join('map', { a: 1 }, { a: 2, b: 3 })).toEqual({ a: 1, b: 3 });
  expect(join('lists', { p: { url: 'u', app: 'web', at: 1 } }, { p: [{ url: 'u', app: 'web', at: 1 }, { url: 'w', app: 'web' }], q: [{ url: 'x' }] })).toEqual({ p: [{ url: 'u', app: 'web', at: 1 }, { url: 'w', app: 'web' }], q: [{ url: 'x' }] });
  const w = JOINS['work:report'];
  expect(join(w, { name: 'Ada', shifts: [{ id: 's', entered: 5, breakMs: 1 }], notes: { a: 'hers' }, trips: { t: { edited: 9, note: 'hers' } } }, { name: 'B', noClients: true, shifts: [{ id: 's', entered: 1, changed: 8, breakMs: 2 }, { id: 'z', entered: 2 }], notes: { a: 'now', b: 'now' }, trips: { t: { edited: 3, note: 'now' } } }))
    .toEqual({ name: 'Ada', noClients: true, shifts: [{ id: 's', entered: 1, changed: 8, breakMs: 2 }, { id: 'z', entered: 2 }], notes: { a: 'hers\nnow', b: 'now' }, trips: { t: { edited: 9, note: 'hers\nnow' } } });
  // the same words once; the newer of a trip's other answers
  expect(join(w, { notes: { a: 'Same ' }, trips: { t: { edited: 1, out: true, note: 'hers' }, u: { note: 'only hers' } } }, { notes: { a: 'Same' }, trips: { t: { edited: 2 }, u: { out: true } } })).toEqual({ notes: { a: 'Same' }, trips: { t: { edited: 2, note: 'hers' }, u: { note: 'only hers' } } });
  expect(join(JOINS['work:forms'], { forms: [{ form: { id: 'f' }, mine: true }], answers: { f: { mon: '7' } } }, { forms: [{ form: { id: 'g' } }], answers: { f: { mon: '8', tue: '6' }, g: { x: '1' } } })).toEqual({ forms: [{ form: { id: 'g' } }, { form: { id: 'f' }, mine: true }], answers: { f: { mon: '7', tue: '6' }, g: { x: '1' } } });
  // the names people were joined or told apart by, how each one's travel is paid, and a number that is one person's for good
  expect(join(w, { clients: [{ id: 'a', who: 'AB', entered: 1 }], clientNumbers: { of: { AB: 1 }, to: 3, id: 'p' }, apart: [['AB', 'ab']], travelFor: { AB: { by: 'km' } }, travel: { AB: 15 } }, { clients: [{ id: 'c', who: 'CD', entered: 2 }], clientNumbers: { of: { CD: 1 }, to: 1, id: 'q' }, jobNumbers: { of: { M: 1 }, to: 1 }, apart: [['AB', 'ab'], ['X', 'x']], travelFor: { CD: { by: 'none' } }, travel: { CD: 5 }, initials: true, noClients: true }))
    .toEqual({ clients: [{ id: 'a', who: 'AB', entered: 1 }, { id: 'c', who: 'CD', entered: 2 }], clientNumbers: { of: { AB: 1 }, to: 3, id: 'p' }, jobNumbers: { of: { M: 1 }, to: 1 }, apart: [['AB', 'ab'], ['X', 'x']], travelFor: { AB: { by: 'km' }, CD: { by: 'none' } }, travel: { AB: 15, CD: 5 }, noClients: true });
  expect(join(JOINS['work:calendar'], { read: ['1'], write: null, taken: { x: true }, check: [{ id: 'k', who: 'AB' }], wrote: { a: 'e1' } }, { read: ['2'], write: '2', taken: { y: true }, check: [{ id: 'l', who: 'CD' }], wrote: { c: 'e2' } })).toEqual({ read: ['1'], write: null, taken: { x: true, y: true }, check: [{ id: 'k', who: 'AB' }, { id: 'l', who: 'CD' }], wrote: { a: 'e1', c: 'e2' } });
  expect(join(JOINS['live:kept'], { on: 'old', codes: { a: 'x' } }, { on: 'new', codes: { b: 'y' } })).toEqual({ on: 'new', codes: { b: 'y' } });
  expect([join('list', null, ['x']), join('map', { a: 1 }, null), join(undefined, 'hers', 'now'), join('map', 'odd', { a: 1 })]).toEqual([['x'], { a: 1 }, 'hers', 'odd']);
});

test('the check itself: a new setting or a new table is noticed', () => {
  expect(named("'brand:new'", '')).toEqual(['brand:new']); expect(whoseSetting('brand:new')).toBeUndefined();
  expect(named('KEY', "const KEY = 'brand:new';")).toEqual(['brand:new']); expect(named('`${KEY}:${id}`', "const KEY = 'brand:new';")).toEqual(['brand:new:']);
  expect(calls("kvGet<Record<string, () => void>>(KEY, {}); kvSet('x', 1)")).toEqual(['KEY', "'x'"]);
});
