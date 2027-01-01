/** A drive inside a link: there and back, hostile links, and following the exact line. Made-up shapes only. */
import { setUnits } from '../units';
import { straight } from '../bySteps';
import { turnsSteps } from '../driveTurns';
import { Fix, Following, between, joinAt, pointAt, startFollowing, stepFollow, viewFollow, wayOf } from '../followLine';
import { LonLat, bearing, haversine, lerp } from '../geo';
import { DRIVE_RULES, SharedDrive, codeIn, driveLength, driveMinutes, isLoop, linkOf, openDrive, packDrive, plain } from '../sharedDrive';
import { beforeWords, driveWords } from '../sharedDriveWords';

const at = (x: number, y: number): LonLat => [139 + x / (111_320 * Math.cos((33 * Math.PI) / 180)), -33 + y / 111_320]; // metres east and north
const path = (...pts: [number, number][]): LonLat[] => pts.slice(1).flatMap(([x, y], i) => { const [a, b] = pts[i], n = Math.max(1, Math.round(Math.hypot(x - a, y - b) / 50)); return Array.from({ length: n }, (_, k) => at(a + ((x - a) * (k + 1)) / n, b + ((y - b) * (k + 1)) / n)); }).reduce<LonLat[]>((l, p) => [...l, p], [at(...pts[0])]);
const drive = (parts: LonLat[][], o: Partial<SharedDrive> = {}): SharedDrive => ({ name: 'Made-up Loop', parts, dirt: 30, turns: [], ...o });
const opened = (code: string) => { const r = openDrive(code); if (!r.ok) throw new Error(r.why); return r.drive; };

test('there and back: the same way to a few metres, the same words, and nothing else in it', () => {
  const d = drive([path([0, 0], [4000, 0], [4000, 3000]), path([6000, 3000], [9000, 3000])], { name: 'Ridge “über” 小路', turns: [{ at: 0, turn: 'start', road: 'First Rd' }, { at: 4000, turn: 'left', road: 'Second Rd' }] });
  const r = opened(packDrive(d));
  expect(Object.keys(r).sort()).toEqual(['dirt', 'name', 'parts', 'turns']);
  expect(r.name).toBe(d.name); expect(r.dirt).toBe(30); expect(r.turns).toEqual(d.turns); expect(r.parts.map((l) => l.length)).toEqual(d.parts.map((l) => l.length));
  r.parts.flat().forEach((p, i) => expect(haversine(p, d.parts.flat()[i])).toBeLessThan(3.5));
  expect(packDrive(r)).toBe(packDrive(opened(packDrive(r)))); // what they look at and what goes are one and the same
  expect(packDrive({ ...d, startedAt: 1_700_000_000_000, driver: 'Somebody', speed: 31 } as any)).toBe(packDrive(d)); // there is no room for more
});
test('over the date line, and both halves of the world', () => {
  for (const c of [[179.9, -17], [-122, 48], [0, 0]] as LonLat[]) { const l = Array.from({ length: 40 }, (_, i) => [c[0] + i * 0.001, c[1] + i * 0.001] as LonLat); expect(haversine(opened(packDrive(drive([l]))).parts[0][39], l[39])).toBeLessThan(3.5); }
});
test('a link is found in a whole message, after # or ?, and the code by itself', () => {
  const code = packDrive(drive([path([0, 0], [5000, 0])])), link = linkOf('https://example.test/rlt/drive', code);
  for (const s of [link, `Look at this!\n\n${link}\n\nTap it.`, `https://x.test/rlt/drive/?d=${code}&utm=1`, `  ${code}\n`]) expect(codeIn(s)).toBe(code);
  for (const s of ['', 'hello', 'https://example.test/rlt/join#code=AB12', 'x'.repeat(100_000)]) expect(codeIn(s)).toBeNull();
});

describe('hostile links', () => {
  const good = packDrive(drive([path([0, 0], [5000, 0], [5000, 2000])], { turns: [{ at: 5000, turn: 'left', road: 'A Rd' }] }));
  test('cut short, a letter changed, rubbish, too long, or the wrong kind of thing: refused, never thrown', () => {
    for (let n = 0; n < good.length; n += 3) expect(openDrive(good.slice(0, n)).ok).toBe(false);
    for (let i = 4; i < good.length - 1; i += 2) expect(openDrive(good.slice(0, i) + (good[i] === 'A' ? 'B' : 'A') + good.slice(i + 1)).ok).toBe(false);
    for (const s of ['', '<script>', '../../etc', 'A'.repeat(DRIVE_RULES.code + 1), 'A'.repeat(20_000), null, 5, {}, []] as any[]) expect(openDrive(s).ok).toBe(false);
    let seed = 7; for (let k = 0; k < 3000; k++) { let s = ''; for (let i = 0; i < 20 + (k % 60); i++) { seed = (seed * 16807) % 2147483647; s += 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'[seed % 64]; } expect(openDrive(s).ok).toBe(false); }
  });
  // a stranger can work out the check as well as we can, so each rule is tried with a right one
  const forged = (d: SharedDrive) => openDrive(packDrive(d)).ok;
  test('with the check right, and the insides wrong', () => {
    expect(forged(drive([path([0, 0], [100, 0])]))).toBe(false); // nothing to follow
    expect(forged(drive([[at(0, 0), [100, 40]]]))).toBe(false); // a jump across the world
    expect(forged(drive([[[10, 84], [10, 86], [10, 84]]]))).toBe(false);
    expect(forged(drive([[[179, 0], [181, 0], [179, 0]]]))).toBe(false);
    expect(forged(drive(Array.from({ length: DRIVE_RULES.parts + 1 }, () => path([0, 0], [1000, 0]))))).toBe(false);
    expect(forged(drive([Array.from({ length: DRIVE_RULES.points + 1 }, (_, i) => at(i, 0))]))).toBe(false);
    expect(forged(drive([Array.from({ length: 40 }, (_, i) => [i % 2 ? 101.5 : 100, 0] as LonLat)]))).toBe(false); // 6,000 km of it
    expect(forged(drive([[]]))).toBe(false); expect(forged(drive([]))).toBe(false);
  });
  test('words are only words: no line breaks, no hidden letters, nothing turned round, and short', () => {
    const r = opened(packDrive(drive([path([0, 0], [5000, 0])], { name: `a\u202Eb\u0000c\n\nd\u200B ${'x'.repeat(300)}`, turns: [{ at: 10, turn: 'left', road: `Evil\u2066 <b>Rd</b>${'y'.repeat(300)}` }] })));
    expect([...r.name].length).toBeLessThanOrEqual(DRIVE_RULES.name); expect(r.name).not.toMatch(/[\p{C}\n]/u); expect([...r.turns[0].road].length).toBeLessThanOrEqual(DRIVE_RULES.road); expect(r.turns[0].road).not.toMatch(/\p{C}/u);
    expect(plain('  two   words ', 60)).toBe('two words');
  });
  test('a newer kind is said to be newer', () => {
    const raw = Buffer.from(good, 'base64url'); raw[0] = 2; let h = 0x811c9dc5; for (let i = 0; i < raw.length - 2; i++) h = Math.imul(h ^ raw[i], 0x01000193); const c = (h ^ (h >>> 16)) & 0xffff; raw[raw.length - 2] = c >> 8; raw[raw.length - 1] = c & 255;
    expect(openDrive(raw.toString('base64url'))).toEqual({ ok: false, why: 'newer' });
  });
});

test('words: our own time, never theirs; dirt; a loop; and a warning that nobody checked it', () => {
  const d = drive([path([0, 0], [30_000, 0], [30_000, 20_000], [0, 20_000], [0, 400])]);
  expect(isLoop(d)).toBe(true); expect(driveLength(d) / 1000).toBeCloseTo(99.6, 0); expect(driveMinutes(d) % 5).toBe(0); setUnits('km'); expect(driveWords(d)).toMatch(/^100 km, about .*, at least 30% dirt, a loop$/); expect(beforeWords()).toMatch(/not checked by us/);
});

describe('turns', () => {
  const bit = (name: string | null, a: LonLat, b: LonLat, unsealed = false) => ({ a, b, name, unsealed });
  test('told where a named road is left for another and the way bends; not at a bend, not where there is no name', () => {
    const l = path([0, 0], [2000, 0], [2000, 2000], [4000, 2000], [4000, 0], [6000, 0]);
    const r = straight(turnsSteps([l], [bit('Low Rd', at(0, 0), at(2000, 0)), bit('High Rd', at(2000, 0), at(2000, 2000)), bit('High Rd', at(2000, 2000), at(4000, 2000)), bit(null, at(4000, 2000), at(4000, 0), true), bit('End Rd', at(4000, 0), at(6000, 0), true)]));
    expect(r.turns.map((t) => [t.turn, t.road])).toEqual([['start', 'Low Rd'], ['left', 'High Rd'], ['left', 'End Rd']]);
    expect(Math.abs(r.turns[1].at - 2000)).toBeLessThan(30); expect(r.dirt).toBe(40);
  });
  test('a road crossed isn’t one turned into; and dirt isn’t guessed when the map knows half of it', () => {
    const l = path([0, 0], [4000, 0]), r = straight(turnsSteps([l], [bit('Long Rd', at(0, 0), at(2000, 0)), bit('Cross Rd', at(1000, -500), at(1000, 500))]));
    expect(r.turns.map((t) => t.turn)).toEqual(['start']); expect(r.dirt).toBeNull();
  });
});

// ───────────────────────── following
/** Along a line at 16 m a second, a reading each second. */
function* along(l: LonLat[], off: [number, number] = [0, 0]): Generator<Fix> { let left = 0; for (let i = 1; i < l.length; i++) { const d = haversine(l[i - 1], l[i]), h = bearing(l[i - 1], l[i]); while (left <= d) { const p = lerp(l[i - 1], l[i], left / d); yield { lonlat: [p[0] + off[0] / 93_000, p[1] + off[1] / 111_320], acc: 8, heading: h, speed: 16 }; left += 16; } left -= d; } }
const go = (w: ReturnType<typeof wayOf>, s: Following, l: LonLat[], see?: (s: Following, f: Fix) => void) => { for (const f of along(l, [4, -4])) { s = stepFollow(w, s, f); see?.(s, f); } return s; };

test('a figure of eight: where it crosses itself they stay on the part they are on, right to the end', () => {
  const l = path([0, 0], [4000, 0], [4000, 3000], [2000, 3000], [2000, -3000], [0, -3000], [0, -200]), w = wayOf({ parts: [l], turns: [] });
  let was = 0, biggest = 0, phases = new Set<string>();
  const s = go(w, startFollowing(0), l, (x) => { if (phases.has('on')) biggest = Math.max(biggest, x.along - was); if (x.along < was) throw new Error('went back'); was = x.along; phases.add(x.phase); });
  expect(s.phase).toBe('done'); expect(biggest).toBeLessThan(60); expect(phases.has('off')).toBe(false); // never off it, never thrown ahead to the other pass
});
test('the same road out and back: they are on the way out until they turn round', () => {
  const l = path([0, 0], [3000, 0], [3000, 20], [0, 20]), w = wayOf({ parts: [l], turns: [] });
  const s = go(w, startFollowing(0), path([0, 0], [2000, 0])); expect(s.phase).toBe('on'); expect(s.along).toBeGreaterThan(1900); expect(s.along).toBeLessThan(2100);
});
test('off it: said after a few readings, with the way back, and on again where they come back to it', () => {
  const l = path([0, 0], [10_000, 0]), w = wayOf({ parts: [l], turns: [{ at: 9000, turn: 'left', road: 'Far Rd' }] });
  let s = go(w, startFollowing(0), path([0, 0], [3000, 0])); expect(s.phase).toBe('on');
  const one = stepFollow(w, s, { lonlat: at(3016, 200), acc: 10, heading: 0, speed: 16 }); expect(one.phase).toBe('on'); // one wild reading says nothing
  s = go(w, s, path([3000, 0], [3000, 1500])); expect(s.phase).toBe('off');
  const v = viewFollow(w, s, at(3000, 1500)); expect(v.back!.word).toBe('south'); expect(v.back!.away).toBeCloseTo(1500, -2); expect(v.turn).toBeNull();
  s = go(w, s, path([3000, 1500], [6000, 1500], [6000, 0], [7000, 0])); expect(s.phase).toBe('on'); expect(s.along).toBeGreaterThan(6800); expect(s.along).toBeLessThan(7100);
  expect(viewFollow(w, s, at(7000, 0)).turn).toMatchObject({ road: 'Far Rd', turn: 'left' });
});
test('crossing it, or driving it the wrong way, isn’t being back on it', () => {
  const w = wayOf({ parts: [path([0, 0], [10_000, 0])], turns: [] });
  let s: Following = { ...startFollowing(2000), phase: 'off' };
  s = go(w, s, path([5000, -800], [5000, 800])); expect(s.phase).toBe('off');
  s = go(w, s, path([5000, 800], [6000, 800], [6000, 0], [4000, 0])); expect(s.phase).toBe('off');
  expect(viewFollow(w, { ...s, along: 2000 }, at(4000, 0), 270).back!.round).toBe(true);
});
test('a piece left out: on to where it goes on, and that is joined like the start', () => {
  const a = path([0, 0], [3000, 0]), b = path([6000, 0], [9000, 0]), w = wayOf({ parts: [a, b], turns: [] });
  let s = go(w, startFollowing(0), a); expect(s.phase).toBe('gap'); expect(viewFollow(w, s, at(3000, 0)).back).toMatchObject({ word: 'east' });
  s = go(w, s, path([3000, 0], [3000, 500], [6000, 500], [6000, 0], [9000, 0])); expect(s.phase).toBe('done');
  expect(between(w, 2000, 4000)).toHaveLength(2);
});
test('where to join: the start, unless plainly nearer to some of a loop; a one-way drive isn’t begun near its end', () => {
  const one = wayOf({ parts: [path([0, 0], [20_000, 0])], turns: [] }), ring = wayOf({ parts: [path([0, 0], [8000, 0], [8000, 8000], [0, 8000], [0, 300])], turns: [] });
  expect(joinAt(one, at(19_000, 100), false)).toBeLessThan(10_100); expect(joinAt(one, at(100, 100), false)).toBe(0); expect(joinAt(one, null, false)).toBe(0);
  const j = joinAt(ring, at(7800, 7900), true); expect(haversine(pointAt(ring, j), at(8000, 7900))).toBeLessThan(250);
});
test('a poor signal changes nothing', () => { const w = wayOf({ parts: [path([0, 0], [5000, 0])], turns: [] }), s = go(w, startFollowing(0), path([0, 0], [1000, 0])); expect(stepFollow(w, s, { lonlat: at(1000, 3000), acc: 400, heading: null, speed: null })).toBe(s); });
