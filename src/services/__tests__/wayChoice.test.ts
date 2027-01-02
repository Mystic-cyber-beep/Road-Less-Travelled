/** The page before setting off, as Kara had it in 1.0.197: "I'm trying to pick roads I've never been on, and it just glitches back to this spot". */
import { readFileSync } from 'node:fs';
import { LonLat, bearingDiff, haversine } from '../../core/geo';
import { guideCam } from '../../core/guideCam';
import { m } from '../../core/__tests__/helpers';
import { newNav, planOf, stepNav, viewNav } from '../../core/navigation';
import { Choice, Choosing, sameWay, stillWords, wayChooser } from '../../core/wayChoice';
import { getDb } from '../../data/db';
import { exploredCounts, exploredIdSet } from '../stats';

interface R { line: LonLat[]; distance: number; fresh?: number }
const way = (x: number): R => ({ line: [m(0, 0), m(x, 500), m(0, 1000)], distance: 1000 + x }), usual = way(0), newer = way(400);
const settle = () => new Promise((r) => setImmediate(r));
/** The page, with each search ended by hand. */
function page(go = true) {
  const asked: { c: Choice; ok: (r: R) => void; no: (e: unknown) => void; signal: AbortSignal }[] = [], seen: Choosing<R>[] = [];
  const w = wayChooser<R>({ walk: false }, true, (c, signal) => new Promise((ok, no) => asked.push({ c, ok, no, signal })), (s) => seen.push(s));
  return { w, asked, seen, press: (c: Partial<Choice>) => w.choose({ ...w.state().choice, ...c }, go), end: async (i: number, r: R | Error) => { if (r instanceof Error) asked[i].no(r); else asked[i].ok(r); await settle(); } };
}
const begun = async (r = usual) => { const p = page(); void p.w.find(); await p.end(0, r); return p; };

test('the way they have stays on the map until the new one is ready, and never under Start', async () => {
  const p = await begun(); p.seen.length = 0; p.press({ fresh: true });
  expect(p.w.state()).toMatchObject({ busy: true, choice: { fresh: true }, shown: { route: usual, choice: { walk: false } } });
  await p.end(1, newer);
  expect(p.seen.every((s) => s.shown)).toBe(true); // not one moment without a way: without one the map goes to the place
  expect(new Set(p.seen.map((s) => s.shown!.route)).size).toBe(2); // and it moves once
  expect(p.w.state()).toMatchObject({ busy: false, shown: { route: newer, choice: { fresh: true } }, note: null });
});
test('pressed while the first is still being worked out, or after it failed: the newest choice is looked for', async () => {
  const p = page(); void p.w.find(); p.press({ fresh: true });
  expect(p.asked.map((a) => [!!a.c.fresh, a.signal.aborted])).toEqual([[false, true], [true, false]]); expect(p.w.state().busy).toBe(true);
  await p.end(0, usual); expect(p.w.state().shown).toBeNull(); // the first one's answer comes too late
  await p.end(1, new Error('slow')); expect(p.w.state()).toMatchObject({ busy: false, shown: null, choice: { fresh: true } });
  p.press({ dirt: true }); expect(p.asked[2].c).toMatchObject({ fresh: true, dirt: true }); await p.end(2, newer); expect(p.w.state().shown!.route).toBe(newer);
});
test('pressed again and again: the last one wins, whatever order the answers come in', async () => {
  const p = await begun(); p.press({ fresh: true }); p.press({ dirt: true }); p.press({ fresh: false });
  await p.end(3, newer); await p.end(1, way(900)); await p.end(2, new Error('x'));
  expect(p.w.state()).toMatchObject({ busy: false, note: null, shown: { route: newer, choice: { fresh: false, dirt: true } } });
  // on, and off again before it was ready: nothing is looked for, and it is the way they had
  p.press({ fresh: true }); p.press({ fresh: false }); expect(p.asked).toHaveLength(5); expect(p.asked[4].signal.aborted).toBe(true);
  expect(p.w.state()).toMatchObject({ busy: false, shown: { route: newer } });
});
test('no such way: the old one stays, the choice says what is really shown, and a few words say so', async () => {
  const p = await begun(); p.press({ fresh: true }); await p.end(1, new Error('none'));
  expect(p.w.state()).toMatchObject({ busy: false, error: null, shown: { route: usual }, choice: { walk: false } }); expect(p.w.state().choice.fresh).toBeFalsy();
  expect(stillWords(p.w.state().note!)).toBe('No way by roads you’ve never been on could be found just now, so this is still the one you had.');
});
test('the same way again: it says so, the map is given nothing new, and the choice holds', async () => {
  const p = await begun(); p.press({ fresh: true }); await p.end(1, { line: [m(3, -4), m(2, 300), m(0, 1000)], distance: 1004, fresh: 250 });
  const s = p.w.state(); expect(s.shown!.route.line).toBe(usual.line); expect(s.shown!.route.fresh).toBe(250); expect(s.choice.fresh).toBe(true);
  expect(stillWords(s.note!)).toBe('No newer roads on the way, so it stays the same.');
  expect(sameWay(usual, newer)).toBe(false); expect(sameWay({ line: [m(0, 0), m(0, 1000)], distance: 1000 }, { line: [m(0, 0), m(50, 500), m(0, 1000)], distance: 1005 })).toBe(false);
});
test('where looking would tell a service where they are, it waits for a press, with no old way left standing', async () => {
  const p = page(false); void p.w.find(); await p.end(0, usual); p.press({ walk: true });
  expect(p.asked).toHaveLength(1); expect(p.w.state()).toMatchObject({ shown: null, busy: false, choice: { walk: true } });
});
test('the page keeps to it: one plan for one way, so nothing else pressed moves the map, and Start only for the way shown', () => {
  const src = readFileSync(`${__dirname}/../../app/nav/preview.tsx`, 'utf8');
  expect(src).toMatch(/const plan = useMemo\(\(\) => \(route && trip \? planOf/); expect(src).not.toMatch(/setRoute\(/);
  expect(src).toMatch(/\{old \? <Button [^\n]* disabled \/>\s*: route \? <Rise><Button title="Start"/); expect(src).toMatch(/finding=\{busy && !shut && !route \? from : null\} old=\{old\}/);
});

test('standing still near a corner while guided, the reading swaying: the map stays', () => {
  const line = [...Array.from({ length: 31 }, (_, i) => m(0, i * 10)), ...Array.from({ length: 60 }, (_, i) => m((i + 1) * 10, 300))];
  const p = planOf({ line, distance: 900, duration: 90, steps: [{ turn: 'start', at: 0 }, { turn: 'right', at: 300 }, { turn: 'arrive', at: 900 }], notices: [], by: 'x', credit: 'x', at: 0 } as any, m(600, 300));
  let s = newNav(), cam: any = null, moved = 0, turned = 0;
  const step = (t: number, at: LonLat, speed: number) => { s = stepNav(p, s, { t: t * 1000, lonlat: at, acc: 12, speed, heading: null }); const c: any = guideCam(p, s, viewNav(p, s, t * 1000), { at, speed, heading: null }, cam, 1000, false, 400); if (cam) { moved += haversine(cam.center, c.center); turned += bearingDiff(cam.bearing, c.bearing); } cam = c; };
  for (let t = 1; t < 300; t++) step(t, m(10 * Math.sin(t / 5), 285 + 12 * Math.sin(t / 7)), 0);
  expect(moved).toBeLessThan(40); expect(turned).toBeLessThan(90); // it was 417 m and 767 degrees
  for (let i = 1; i <= 10; i++) step(300 + i, m(i * 10, 300), 10);
  expect(s.along).toBeGreaterThan(390); // and it goes with them the moment they do
});

test('a very large history of roads is read a little at a time, and comes to the same', async () => {
  const db = await getDb(); await db.execAsync('BEGIN');
  for (let i = 0; i < 20_000; i++) await db.runAsync('INSERT INTO explored (user_id,piece_id,way_id,seq,lon1,lat1,lon2,lat2,len,first_at,last_at) VALUES (?,?,1,0,0,0,0,0,50,0,0)', i % 3 ? 'local' : 'me', `${Math.floor(i / 4)}-${Math.floor(i / 4) + 1}-${i % 4}`);
  await db.runAsync("INSERT INTO explored (user_id,piece_id,way_id,seq,lon1,lat1,lon2,lat2,len,first_at,last_at) VALUES ('me','0-1-1',1,0,0,0,0,0,50,0,0)"); await db.execAsync('COMMIT'); // one both have
  const all = new Map<string, number>(); for (const id of await exploredIdSet(['me', 'local'])) { const k = id.slice(0, id.lastIndexOf('-')); all.set(k, (all.get(k) ?? 0) + 1); }
  let rests = 0; const n = await exploredCounts(['me', 'local'], async () => { rests++; });
  expect(rests).toBeGreaterThan(4); expect([...n!].sort()).toEqual([...all].sort());
  expect(await exploredCounts(['me', 'local'], async () => {}, () => false)).toBeNull();
});
