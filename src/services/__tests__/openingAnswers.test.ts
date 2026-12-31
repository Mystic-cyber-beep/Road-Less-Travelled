/** How the walkthrough tells a pause on opening the app from one during the drive, and what is said about a large road answer. */
import * as fs from 'node:fs';
import * as path from 'node:path';
const g = globalThis as any;
const load = (on: boolean) => { jest.resetModules(); if (on) process.env.EXPO_PUBLIC_SAMPLE_DATA = '1'; else delete process.env.EXPO_PUBLIC_SAMPLE_DATA; return require('../trace') as typeof import('../trace'); };
const said: string[] = [];
beforeEach(() => { said.length = 0; jest.spyOn(console, 'log').mockImplementation((x: string) => { said.push(String(x)); }); });
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); delete process.env.EXPO_PUBLIC_SAMPLE_DATA; });

const FILE = fs.readFileSync(path.join(__dirname, '../../../tools/live-test/flows/answers.js'), 'utf8');
/** What the walkthrough's own judge says of it: null when all is well. */
const judge = (a: object): string | null => { try { new Function('json', 'SAID', 'WHAT', 'FOR', 'console', FILE)(JSON.parse, `Answers ${JSON.stringify(a)}`, 'a drive', '100', { log: () => {} }); return null; } catch (e: any) { return e.message; } };

test('a pause on opening and one in the drive are told apart, each with the same limit', () => {
  jest.useFakeTimers({ now: 1_800_000_000_000 });
  const T = load(true), run = (ms: number) => jest.advanceTimersByTime(ms), stuck = (ms: number) => { jest.setSystemTime(Date.now() + ms); run(100); };
  const drive = (opening: number, driving: number, started = true) => {
    T.answers.begin(); run(5000); if (opening) stuck(opening); run(3000);
    if (started) T.answers.driving(); run(110_000); if (driving) stuck(driving); run(2000);
    T.answers.press('rec-finish', 0); T.answers.shown('rec-finish'); T.answers.press('rec-save-drive', 0); T.answers.shown('rec-save-drive'); run(500);
    return T.answers.read() as any;
  };
  T.traceStalls();
  let a = drive(1440, 0);
  expect(a).toMatchObject({ driving: true, before: 1440, beforeOver: 1, longest: 0, over: 0 });
  expect(judge(a)).toBe('a drive: it didn’t answer for 1440 ms on opening the app, before the trip was recording'); // it still fails
  a = drive(400, 1440);
  expect(a).toMatchObject({ before: 400, longest: 1440, over: 1 });
  expect(judge(a)).toBe('a drive: it didn’t answer for 1440 ms during the drive');
  expect(judge(drive(900, 900))).toBeNull();
  expect(judge(drive(1001, 1001))).toMatch(/on opening the app.*; .*during the drive/);
  expect(judge(drive(0, 0, false))).toMatch(/never said the trip was recording/);
});

const answer = JSON.stringify({ elements: Array.from({ length: 3000 }, (_, i) => ({ type: 'way', id: i + 1, nodes: [i, i + 1], tags: { highway: 'residential', name: `Secret Street ${i}` }, geometry: [{ lat: -34.81, lon: 138.76 }, { lat: -34.8123, lon: 138.7612 }] })) });
async function fetchRoads(on: boolean) {
  load(on); require('expo-sqlite').__resetAll();
  g.fetch = jest.fn(async () => ({ ok: true, status: 200, text: async () => { const until = Date.now() + (on ? 300 : 0); await new Promise((r) => setTimeout(r, 5)); while (Date.now() < until); return answer; } }));
  const R = require('../roadData') as typeof import('../roadData');
  expect(await R.ensureTiles(['2775_-697'], undefined, 1, false, R.PRIORITY.now)).toEqual([]);
  expect((await R.savedWays(['2775_-697'])).get('2775_-697')).toHaveLength(3000);
}
test('a large road answer: each step says its size and how long it held the app, and never where or which road', async () => {
  await fetchRoads(true);
  const of = (w: string) => said.filter((l) => l.startsWith(`[rlt] ${w} `)).map((l) => JSON.parse(l.slice(l.indexOf('{'))));
  expect(of('roads-answer')[0]).toMatchObject({ kb: Math.round(answer.length / 1024) });
  expect(of('roads-answer')[0].held).toBeGreaterThan(150); // the phone handing it over in one go
  expect(of('roads-read')[0].n).toBeGreaterThan(5);
  expect(of('roads-made')[0]).toMatchObject({ roads: 3000, n: 30 });
  expect(of('roads-stored')[0]).toMatchObject({ squares: 1, kb: expect.any(Number), text: expect.any(Number), hand: expect.any(Number) });
  expect(said.filter((l) => /roads-/.test(l)).join(' ').replace(/"at":"[^"]*"/g, '')).not.toMatch(/Secret|138\.|34\.|2775|697/); // the seconds it was said at can be 34 too
});
test('and nothing at all in a real build', async () => {
  await fetchRoads(false);
  expect(said.filter((l) => l.includes('[rlt]'))).toEqual([]);
});
