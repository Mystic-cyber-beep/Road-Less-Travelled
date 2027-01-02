/** Voices with their own words: the plain directions come first and stay the same, and a character only ever speaks with room to spare. Switched off. */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { unzipSync } from 'fflate';
import { Character, LONGEST, MOMENTS, cover, keyOf, newTalk, plainSets, readCharacters, roomOn, secondsFor, soundsIn, talk, unfit } from '../characters';
import { forEar } from '../forEar';
import { NavView, RouteStep } from '../navigation';
import { firstWords, heardNothing, nextWords } from '../navVoice';
import { setUnits } from '../units';
import { page, sets } from '../../../tools/voices/lines';

const ROOT = path.resolve(__dirname, '../../..'), FILE = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/voices/characters.json'), 'utf8')), all = readCharacters(FILE);
beforeAll(() => setUnits('km')); afterAll(() => setUnits('auto'));
const view = (x: Partial<NavView> = {}): NavView => ({ phase: 'following', next: { turn: 'left', at: 9000, road: 'Port Road' }, toNext: 9000, then: null, left: 9000, leftSec: 600, gps: 'good', age: 0, ahead: [], limit: null, ...x });

test('every line in the file may be said, and there are enough that a drive never hears one twice', () => {
  expect(all.map((c) => c.id)).toEqual(FILE.characters.map((c: any) => c.id));
  const every = FILE.characters.flatMap((c: any) => MOMENTS.flatMap((m) => c.words[m])) as string[];
  expect(every.filter((l) => unfit(l)).map((l) => `${l}: ${unfit(l)}`)).toEqual([]); expect(new Set(every).size).toBe(every.length);
  for (const c of all) for (const m of MOMENTS) expect(c.words[m].length).toBeGreaterThanOrEqual(5);
});
test('speed, drink, police, the driver’s body, and anything that sounds like a direction are left out whoever writes them', () => {
  for (const l of ['Put your foot down.', 'You deserve a beer.', 'Mind the cops.', 'Smile for the camera.', 'You look tired.', 'Turn left, I dare you.', 'Right, off we go.', 'Only 3 more of these.', 'Watch this.', 'x'.repeat(LONGEST + 1), ' ']) expect([l, !!unfit(l)]).toEqual([l, true]);
  expect(unfit('No, no, it’s fine.')).toBeNull();
  const c = readCharacters({ characters: [{ id: 'a', name: 'A', words: { setOff: ['Hello.', 'Floor it.', 7] } }, { name: 'no id' }, null] });
  expect(c).toHaveLength(1); expect(c[0].words).toEqual({ setOff: ['Hello.'], wrongTurn: [], quiet: [], arrive: [] }); expect(readCharacters(null)).toEqual([]);
});

const C: Character = { id: 'c', name: 'C', about: '', pack: null, unnamed: 'phone', words: { setOff: ['Off we go.'], wrongTurn: ['Oh well.', 'Never mind.'], quiet: ['Still here.', 'Nice out.'], arrive: ['Made it.'] } };
/** A second at a time from 0, as the directions tell it. */
function run(secs: number, at: (s: number) => Partial<Parameters<typeof talk>[2]>, again = false) { let t = newTalk(0, again); const heard: [number, string][] = []; for (let s = 1; s <= secs; s++) { const r = talk(t, C, { now: s * 1000, view: view(), speed: 15, line: 'Starting. Head off on Port Road.', lines: 1, short: false, ...at(s) }, () => 0); t = r.talk; if (r.say) heard.push([s, r.say]); } return heard; }
test('the plain words first, to their end; then one of its own; nothing when the app was only opened again', () => {
  const h = run(60, () => ({})); expect(h).toHaveLength(1); expect(h[0][1]).toBe('Off we go.'); expect(h[0][0]).toBeGreaterThan(secondsFor('Starting. Head off on Port Road.'));
  expect(run(60, () => ({}), true)).toEqual([]);
});
test('not with a turn near, a weak signal, no speed, trouble reported ahead, or the sound off; and too late is never', () => {
  for (const x of [{ view: view({ toNext: 250 }) }, { view: view({ gps: 'poor' }) }, { speed: null }, { view: view({ ahead: [{ away: 900 } as any] }) }, { quiet: true }]) expect(run(60, () => x)).toEqual([]);
  expect(run(200, (s) => (s < 120 ? { view: view({ toNext: 250 }) } : {}))).toEqual([]);
});
test('room is what is left before the next words could come, whatever the car does next', () => {
  for (let m = 10; m < 6000; m += 10) for (const v of [0, 8, 16, 30]) { const r = roomOn(view({ toNext: m }), v), end = m - r.word * Math.max(17, v); for (const line of [2000, 800]) if (m > line) expect(end).toBeGreaterThanOrEqual(line - 1e-6); expect(r.turn * 17).toBeLessThanOrEqual(m + 1e-6); }
});
test('a wrong turn is only joked about once the new way is there, and never the same way twice', () => {
  const off = (s: number) => [100, 200, 300].some((a) => s >= a && s < a + 10), h = run(400, (s) => (off(s) ? { view: view({ phase: 'off' }), lines: 2 + Math.floor(s / 100) * 2, line: 'You’re off the route.' } : { lines: 3 + Math.floor((s - 10) / 100) * 2, line: 'New route.' }));
  const after = h.filter(([s]) => s > 50); expect(after.map((x) => x[1])).toEqual(['Oh well.', 'Never mind.']); expect(after.every(([s]) => !off(s) && s % 100 > 10)).toBe(true);
});
test('a long stretch: after five quiet minutes, then twelve more; and arriving, unless the road ended short', () => {
  const h = run(3000, () => ({ view: view({ toNext: 90_000 }) })).slice(1); expect(h.map((x) => x[1])).toEqual(['Still here.', 'Nice out.']); expect(h[0][0]).toBeGreaterThan(300); expect(h[1][0] - h[0][0]).toBeGreaterThanOrEqual(720);
  const there = (short: boolean) => run(40, (s) => (s > 20 ? { view: view({ phase: 'arrived', next: null, toNext: null }), speed: 0, lines: 2, line: 'You’re at A.', short } : { quiet: true })); expect(there(false).map((x) => x[1])).toEqual(['Made it.']); expect(there(true)).toEqual([]);
});

describe('lines made once', () => {
  const has = () => { const k = new Set([...plainSets().flatMap((s) => s.lines), 'Port Road', 'King William Road', 'A 1'].map(keyOf)); return (x: string) => k.has(x); };
  test('everything the directions can say is made of them, when the road names are', () => {
    const k = has(), miss: string[] = [], say = (l: string | null) => { if (l && !soundsIn(forEar(l), k)) miss.push(l); }, turns: RouteStep['turn'][] = ['straight', 'slight-left', 'left', 'sharp-left', 'slight-right', 'right', 'sharp-right', 'u-turn', 'merge', 'exit-left', 'exit-right', 'roundabout', 'ferry', 'stop', 'arrive'];
    const steps: RouteStep[] = turns.flatMap((turn) => [{ turn, at: 9 }, { turn, at: 9, road: 'Port Rd' }, ...(turn === 'roundabout' ? [1, 2, 8].flatMap((exit) => [{ turn, at: 9, exit }, { turn, at: 9, exit, road: 'King William Road' }]) : [])]);
    for (const next of steps) for (const then of [null, ...steps]) for (const toNext of [20, 140, 290, 560, 1400, 1990]) for (const was of ['following', 'off'] as const) for (const speed of [4, 12, 30])
      say(nextWords(view({ next, then, toNext }), speed, { ...heardNothing(), phase: was }, { again: 'no', there: 'You’re at Nan’s', auto: true, offline: false }).text);
    for (const auto of [true, false]) for (const offline of [true, false]) for (const onPhone of [true, false]) for (const again of ['no', 'failed', 'new'] as const) for (const phase of ['off', 'following', 'arrived'] as const) for (const gps of ['good', 'poor'] as const)
      for (const lost of [true, false]) say(nextWords(view({ phase, gps }), 10, { ...heardNothing(), phase: phase === 'off' && again !== 'failed' ? 'following' : 'off', lost }, { again, there: 'You’re at Nan’s', auto, offline, onPhone }).text);
    for (const s of [{ steps: [{ turn: 'start', at: 0, road: 'A1' }] }, { steps: [{ turn: 'start', at: 0 }] }, { steps: [] }] as any[]) { say(firstWords(s)); say(firstWords(s, true)); }
    expect([...new Set(miss)]).toEqual([]);
  });
  test('a name never made: the phone’s voice has the whole line, or it is said without that name; never half', () => {
    const k = has(), l = 'In 300 metres, turn left onto Tiny Lane, then turn right onto Port Road.';
    expect(soundsIn('In 300 metres, turn left onto Port Road.', k)).toEqual(['in 300 metres', 'turn left onto', 'port road']);
    expect(soundsIn(l, k)).toBeNull(); expect(soundsIn(l, k, 'leave-out')).toEqual(['in 300 metres', 'turn left', 'then turn right onto', 'port road']);
    expect(soundsIn('The beach has a kiosk.', k, 'leave-out')).toBeNull(); expect(cover('', k)).toBeNull();
    expect(soundsIn('In 1.5 kilometres, turn left.', k)).toEqual(['in 1.5 kilometres', 'turn left']); expect(soundsIn('You’re at the Port Road gate.', k)).toEqual(["you're there"]);
  });
  test('the page for reading, and the stand-in sounds, are the ones these words make', () => {
    expect(fs.readFileSync(path.join(ROOT, 'docs/voices/CHARACTERS.md'), 'utf8')).toBe(page(forEar));
    const f = unzipSync(new Uint8Array(fs.readFileSync(path.join(ROOT, 'assets/voices/beeps.zip')))), { clips } = JSON.parse(Buffer.from(f['index.json']).toString()) as { clips: Record<string, string> };
    expect(Object.values(clips).filter((x) => !f[x])).toEqual([]); const { plain, roads, characters } = sets(forEar);
    for (const x of [...plain.flatMap((s) => s.lines), ...roads, ...characters.flatMap((c) => MOMENTS.flatMap((m) => c.words[m]))]) expect([x, !!clips[keyOf(forEar(x))]]).toEqual([x, true]);
  });
});
test('switched off everywhere', () => {
  const look = (d: string): string[] => fs.readdirSync(path.join(ROOT, d)).filter((f) => /\.(ya?ml|json|js|ts|sh)$/.test(f)).map((f) => path.join(ROOT, d, f));
  for (const f of [...look('.github/workflows'), ...look('.')]) expect([f, /EXPO_PUBLIC_VOICE_(CHARACTERS|BEEPS)/.test(fs.readFileSync(f, 'utf8'))]).toEqual([f, false]);
});
