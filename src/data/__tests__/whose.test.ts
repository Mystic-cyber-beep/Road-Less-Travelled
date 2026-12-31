/** Every setting and every table says whose it is, so that a new one can't show one person's things to the next on a shared phone. */
import * as fs from 'fs';
import * as path from 'path';
import { SETTINGS, TABLES, whoseSetting } from '../whose';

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

test('the check itself: a new setting or a new table is noticed', () => {
  expect(named("'brand:new'", '')).toEqual(['brand:new']); expect(whoseSetting('brand:new')).toBeUndefined();
  expect(named('KEY', "const KEY = 'brand:new';")).toEqual(['brand:new']); expect(named('`${KEY}:${id}`', "const KEY = 'brand:new';")).toEqual(['brand:new:']);
  expect(calls("kvGet<Record<string, () => void>>(KEY, {}); kvSet('x', 1)")).toEqual(['KEY', "'x'"]);
});
