/**
 * What the walkthrough's own checks (tools/live-test/flows/unlit.js, lit.js) let through on a pretend phone. It draws without a graphics chip,
 * so how even the lights look isn't asked there; that the app never stands still under them, that it draws at least a few pictures a second and that it ends, is.
 */
import * as fs from 'fs';
import * as path from 'path';
import * as vm from 'vm';
import { haversine } from '../geo';

const DIR = path.resolve(__dirname, '../../../tools/live-test/flows');
type Line = [string, Record<string, unknown>];
function check(file: string, what: string, lines: Line[]) {
  const said: string[] = [];
  vm.runInNewContext(fs.readFileSync(path.join(DIR, file), 'utf8'), { WHAT: what, SAID: `Unlit log ${lines.map(([w, v]) => `${w} ${JSON.stringify(v)}`).join(' ; ')}`, json: JSON.parse, output: {}, http: {}, console: { log: (s: string) => said.push(s) } });
  return said;
}
const light = (more = {}) => ['frames', { what: 'light-up', n: 28, fps: 7.7, half: 142, p95: 201, worst: 256, over50: 24, at: '03.014', ...more }] as Line, dawn = (more = {}) => ['frames', { what: 'daybreak', n: 15, fps: 6.3, half: 90, p95: 380, worst: 412, over50: 9, at: '05.823', ...more }] as Line;
const page = (what: string, says: string, at: string, more = {}): Line => [what, { says, at, ...more }];
const unlit = (f: Line = light(), end = true) => [page('unlit-page', 'lit', '58.900'), page('unlit-page', 'lit now', '59.333'), f, ...(end ? [page('unlit-page', 'lit day', '05.846')] : [])];
const lit = (f: Line = light()) => [page('lit-page', 'ready', '12.900', { by: 'itself', dark: false }), page('lit-page', 'now', '12.981', { by: 'itself', dark: false }), f, page('lit-page', 'day', '21.248', { by: 'itself', dark: false })];

test.each([['unlit.js', 'lighting', unlit], ['lit.js', 'itself', lit]] as const)('%s: slow all the way is the pretend phone; a pause is ours', (file, what, of) => {
  expect(check(file, what, of()).join('\n')).toContain('real phone');
  expect(() => check(file, what, of(light({ worst: 1387 })))).toThrow(/light-up was held up for 1387 ms/);
  const l = of(); expect(() => check(file, what, [...l.slice(0, -1), dawn(), l[l.length - 1]])).toThrow(/the day broke/); // night to the end, in the light app too
  expect(() => check(file, what, of(light({ fps: 2.4 })))).toThrow(/only 2.4 pictures/); expect(() => check(file, what, of(light({ fps: 4.5 })))).not.toThrow();
  expect(() => check(file, what, of(light({ n: 4, fps: 1 })))).toThrow(/too few pictures/);
  expect(() => check(file, what, of(['stall', { ms: 1, at: '01.000' }]))).toThrow(/never drawn/);
});
test('opened with the wrong colours of the app, or the wrong way, is noticed', () => {
  const l = (more: object) => lit().map(([w, v]) => [w, w === 'lit-page' ? { ...v, ...more } : v] as Line);
  expect(() => check('lit.js', 'itself', l({ dark: true }))).toThrow(/wrong app colours/); expect(() => check('lit.js', 'itself', l({ by: 'save' }))).toThrow(/wrong way/);
});
test('every time it plays is judged, the one just after Save too, and each has to end', () => {
  const save = [page('lit-page', 'now', '12.981'), light({ worst: 1387, n: 26 }), page('lit-page', 'day', '21.248')];
  expect(() => check('unlit.js', 'lighting', [...save, ...unlit()])).toThrow(/held up for 1387 ms/);
  expect(() => check('unlit.js', 'lighting', unlit(light(), false))).toThrow();
  expect(() => check('unlit.js', 'lighting', [page('lit-page', 'now', '12.981'), ...unlit()])).toThrow(/did not end/);
});
test('streets left out once are fine; left out every time are not', () => {
  const plays = (...s: string[]) => s.flatMap((streets, i) => [page('lit-page', 'now', `${10 + i * 10}.000`, { by: 'itself', dark: false, streets }), light(), page('lit-page', 'day', `${17 + i * 10}.000`, { by: 'itself', dark: false })]);
  for (const [file, what] of [['lit.js', 'itself'], ['unlit.js', 'lighting']]) {
    const l = (...s: string[]) => [...plays(...s), ...(file === 'unlit.js' ? unlit() : [])];
    expect(check(file, what, l('given up', 'there')).join()).toMatch(/given up, there/); expect(() => check(file, what, l('none'))).not.toThrow();
    expect(() => check(file, what, l('given up'))).toThrow(/given up every time/); expect(() => check(file, what, l('given up', 'none'))).toThrow(/every time/);
  }
});
test('left half way by a tap on Skip is not a pause, and is not asked to end by itself', () => {
  const v = { by: 'save', dark: true, streets: 'there', drawn: 12 }, l = [page('lit-page', 'now', '10.000', v), ['lit-skip', { at: '11.000' }] as Line, page('lit-page', 'day', '11.100', v), page('lit-page', 'now', '20.000', v), light(), page('lit-page', 'day', '27.000', v)];
  expect(() => check('lit.js', 'skipped', l)).not.toThrow();
  // the walk goes among the made-up streets: none found, or found with none drawn, is a fault
  const but = (more: object) => l.map(([w, x]) => [w, w === 'lit-page' ? { ...x, ...more } : x] as Line);
  expect(() => check('lit.js', 'skipped', but({ streets: 'none' }))).toThrow(/never had its streets/); expect(() => check('lit.js', 'skipped', but({ drawn: 0 }))).toThrow(/never had its streets/);
});
test('today’s road opens on the road; by its link it may first say it is finding it, but never that there is none', () => {
  const open = (row: string | undefined, ...says: string[]) => () => { const said = says.map((s, i) => `unlit-page ${JSON.stringify({ says: s, at: `1${i}.000` })}`).join(' ; '); vm.runInNewContext(fs.readFileSync(path.join(DIR, 'unlit.js'), 'utf8'), { WHAT: 'opening', SAID: `Unlit log ${said}`, json: JSON.parse, output: {}, http: {}, console: { log: () => {} }, ...(row ? { ROW: row } : {}) }); };
  expect(open('1', 'dark')).not.toThrow(); expect(open(undefined, 'dark')).not.toThrow(); expect(open(undefined, 'finding', 'dark')).not.toThrow();
  expect(open('1', 'finding', 'dark')).toThrow(/not on the road/); // its row on Home was showing it already
  for (const row of ['1', undefined]) { expect(open(row, 'finding', 'nothing', 'dark')).toThrow(/said there was no road/); expect(open(row, 'dark', 'nothing')).toThrow(/said there was no road/); expect(open(row, 'finding')).toThrow(/not on the road/); expect(open(row)).toThrow(/not on the road/); }
});
test('the walk begins where the drive ended, where the phone was last put, and is over well within the wait for it', () => {
  const output: any = { lat: -29.98, lon: -85.28 }, sent: any[] = [];
  const run = (WHAT: string, SAID = '') => vm.runInNewContext(fs.readFileSync(path.join(DIR, 'lit.js'), 'utf8'), { WHAT, SAID, json: JSON.parse, output, console: { log: () => {} }, http: { get: (u: string) => (sent.push(u), { ok: true }), post: (u: string, o: any) => (sent.push({ u, line: JSON.parse(o.body).line }), { ok: true }) } });
  run('back', 'Last trip {"end":[-29.98,-85.27756732098922]}'); expect(sent[0]).toContain('me?from=-29.980000,-85.277567&');
  run('walk'); const { u, line } = sent[1] as { u: string; line: [number, number][] }, at: [number, number][] = [[-85.277567, -29.98], ...line];
  const m = at.slice(1).reduce((s, p, i) => s + haversine(at[i], p), 0); expect(m).toBeGreaterThan(300); expect(m).toBeLessThan(600);
  expect(m / Number(/speed=([\d.]+)/.exec(u)![1])).toBeLessThan(300); // seconds; the flow waits for 500
});
