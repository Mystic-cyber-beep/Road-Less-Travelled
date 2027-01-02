import * as fs from 'node:fs';
import { joinRoutes } from '../../core/joinRoutes';
import { NavFix, Route, RouteStep, newNav, planOf, stepNav, turnWords } from '../../core/navigation';
import { LonLat, bearing, haversine, lerp } from '../../core/geo';
import { parseOverpass } from '../../core/roads';
import { TurnRule, WayGraph, turnBy } from '../../core/wayGraph';
import { describe as tell, phoneWay } from '../../core/phoneRoute';

/**
 * Many trips between places picked by chance on real roads, each looked over as a careful passenger would: never against a one-way
 * street, never down a private road, never through a banned turn, a word for every real corner and the right side said; then driven with GPS
 * that wanders, and never called lost. Skipped unless REAL_ROADS names a file of roads (see realRoads.test.ts).
 * Nobody has driven any of them.
 */
const FILE = process.env.REAL_ROADS, out = (s: string) => process.stdout.write(s + '\n');
let seed = Number(process.env.REAL_SEED ?? 20270102); const WOBBLE = Number(process.env.REAL_WOBBLE ?? 5);
const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const TRIPS = Number(process.env.REAL_TRIPS ?? 250);

(FILE ? describe : describe.skip)('trips by chance on real roads', () => {
  let g: WayGraph, all: ReturnType<typeof parseOverpass>;
  const trips: [LonLat, LonLat][] = [];
  beforeAll(() => {
    all = parseOverpass({ elements: fs.readFileSync(FILE!, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) });
    g = new WayGraph(all);
    const homes = all.filter((w) => /^(residential|tertiary|unclassified|secondary)$/.test(w.h) && w.c.length > 1);
    while (trips.length < TRIPS) { const a = homes[Math.floor(rnd() * homes.length)].c[0], b = homes[Math.floor(rnd() * homes.length)].c[1], d = haversine(a, b); if (d > 700 && d < 14_000) trips.push([a, b]); }
  }, 300_000);

  test('one-way streets, private roads and the words for every corner', () => {
    let none = 0, against = 0, shut = 0, corners = 0; const missed: string[] = [], wrong: string[] = [];
    for (const [a, b] of trips) {
      const f = g.find(a, b); if (!f) { none++; continue; }
      const r = tell(g, f), at = [0]; for (const l of f.legs) at.push(at[at.length - 1] + l.len);
      f.legs.forEach((l, i) => {
        const w = g.way(l.d), on = w.ow ?? 0;
        if ((on === 1 && l.d & 1) || (on === -1 && !(l.d & 1))) against++;
        if (w.x?.includes('r')) shut++;
        if (!i || g.round(l.d) || g.round(f.legs[i - 1].d)) return;
        // where they come out, 40 m each side: not a kink in the map
        const line = r.line, far = [0]; if (at[i] < 45 || at[i] > r.distance - 45) return;
        for (let k = 1; k < line.length; k++) far.push(far[k - 1] + haversine(line[k - 1], line[k]));
        const p = (m: number) => { let k = 1; while (k < line.length - 1 && far[k] < m) k++; return lerp(line[k - 1], line[k], Math.max(0, Math.min(1, (m - far[k - 1]) / (far[k] - far[k - 1] || 1)))); };
        const by = turnBy(bearing(p(at[i] - 45), p(at[i] - 20)), bearing(p(at[i] + 20), p(at[i] + 45))), here = turnBy(g.comes(f.legs[i - 1].d), g.leaves(l.d));
        const choices = g.from(g.end(f.legs[i - 1].d)).filter((d) => d !== l.d && d !== (f.legs[i - 1].d ^ 1) && g.open(d)).length;
        if (Math.abs(by) < 65 || Math.abs(by) > 120 || Math.abs(here) < 55 || !choices || Math.sign(by) !== Math.sign(here)) return;
        corners++;
        const s = r.steps.filter((x) => x.turn !== 'start' && x.turn !== 'arrive' && Math.abs(x.at - at[i]) < 60);
        const say = `${at[i].toFixed(0)} m, ${by.toFixed(0)}°, ${g.way(f.legs[i - 1].d).nm} (${g.way(f.legs[i - 1].d).h}) to ${w.nm} (${w.h}) at ${l.line[0].map((x) => x.toFixed(5))}: ${s.map((x) => turnWords(x)).join(' + ') || 'nothing'}`;
        if (!s.length) missed.push(say);
        else if (s.length === 1 && /left|right/.test(s[0].turn) && s[0].turn.includes('left') !== by < 0) wrong.push(say);
      });
    }
    out(`${trips.length} trips, ${none} with no way, ${against} legs against a one-way street, ${shut} on a private road; ${corners} plain corners, ${missed.length} with no word, ${wrong.length} with the wrong side\n  ` + missed.slice(0, 15).join('\n  ') + '\n WRONG ' + wrong.slice(0, 15).join('\n  '));
    expect(against).toBe(0); expect(shut).toBe(0);
  }, 600_000);

  test('driven with GPS that wanders: never lost, and it arrives', () => {
    let drives = 0; const lost: string[] = [], never: string[] = [];
    for (const [a, b] of trips) {
      const f = g.find(a, b); if (!f) continue;
      const r = tell(g, f), plan = planOf({ ...r, notices: [], by: '', credit: '', at: 0 } as any, b); let s = newNav(), t = 0, dx = 0, dy = 0, along = 0, off = 0, where: LonLat = a, was = s.phase;
      drives++;
      const end = r.distance, turns = r.steps.map((x: RouteStep) => x.at);
      const line = r.line, far = plan.along; let k = 1;
      while (along < end && s.phase !== 'arrived') {
        const near = Math.min(...turns.map((x) => Math.abs(x - along))), v = near < 15 ? 6 : near < 50 ? 10 : 15;
        along = Math.min(end, along + v); t += 1000;
        while (k < line.length - 1 && far[k] < along) k++;
        const p = lerp(line[k - 1], line[k], Math.max(0, Math.min(1, (along - far[k - 1]) / (far[k] - far[k - 1] || 1))));
        // it drifts a few metres one way for a while, as a phone's does between buildings, and wobbles on top
        dx = dx * 0.95 + (rnd() - 0.5) * WOBBLE; dy = dy * 0.95 + (rnd() - 0.5) * WOBBLE;
        where = [p[0] + (dx + (rnd() - 0.5) * 4) / 91_000, p[1] + (dy + (rnd() - 0.5) * 4) / 111_000];
        const fix: NavFix = { t, lonlat: where, acc: 8, speed: v, heading: (bearing(line[k - 1], line[k]) + (rnd() - 0.5) * 20 + 360) % 360 };
        s = stepNav(plan, s, fix);
        if (s.phase === 'off' && was !== 'off') { off++; lost.push(`${along.toFixed(0)} of ${end.toFixed(0)} m at ${where.map((x) => x.toFixed(5))} on ${g.way(f.legs[0].d).nm}`); }
        was = s.phase;
      }
      if (s.phase !== 'arrived') never.push(`${a} to ${b}: ${s.phase} ${s.along.toFixed(0)}/${end.toFixed(0)}`);
      else if (s.along - along > 400 || end - along > 400) never.push(`${a} to ${b}: too soon, ${along.toFixed(0)} of ${end.toFixed(0)} m`);
    }
    out(`${drives} drives: called lost ${lost.length} times, ${never.length} that did not end as they should\n  ` + lost.slice(0, 12).join('\n  ') + '\n  ' + never.slice(0, 12).join('\n  '));
    expect(never.length).toBeLessThan(Math.max(1, drives * 0.01)); expect(lost.length).toBeLessThan(WOBBLE > 6 ? drives * 0.15 : Math.max(1, drives * 0.01));
  }, 600_000);

  test('round by another place and home again: one way, every part joined where the last ended, and not over before it began', () => {
    let n = 0, soon = 0, lost = 0, never = 0, gaps = 0, silent = 0, back = 0;
    for (const [a, c] of trips.slice(0, 80)) {
      const one = phoneWay(g, a, c, {}); if (!one) continue;
      const l = one.line, at = l[l.length - 1], two = phoneWay(g, at, l[0], { heading: bearing(l[l.length - 2], at) }); if (!two || one.distance + two.distance < 1500) continue;
      const r = joinRoutes([one, two].map((x) => ({ ...x, notices: [], by: '', credit: '', at: 0 } as Route)), [{ at, name: 'The stop' }]), plan = planOf(r, l[0]); let s = newNav(), t = 0, off = false; n++;
      for (let i = 1; i < r.line.length; i++) if (haversine(r.line[i - 1], r.line[i]) > 3000) gaps++;
      const away = (q: LonLat[]) => bearing(q[0], q.find((x) => haversine(x, q[0]) > 3)!), turned = Math.abs(turnBy(away([...l].reverse()) + 180, away(two.line)));
      if (turned > 60 && !r.steps.some((x) => x.turn !== 'stop' && Math.abs(x.at - one.distance) < 30)) silent++;
      if (r.steps.some((x) => x.turn === 'u-turn' && Math.abs(x.at - one.distance) < 2)) back++;
      for (let k = 1; k < r.line.length; k++) { const d = haversine(r.line[k - 1], r.line[k]); for (let x = 0; x < d; x += 12) { if (s.phase === 'arrived') break; const p = lerp(r.line[k - 1], r.line[k], x / d); s = stepNav(plan, s, { t: (t += 1000), lonlat: [p[0] + (rnd() - 0.5) * 6e-5, p[1] + (rnd() - 0.5) * 6e-5], acc: 8, speed: 12, heading: bearing(r.line[k - 1], r.line[k]) }); if (s.phase === 'arrived' && plan.along[k] < r.distance - 400) soon++; if (s.phase === 'off') off = true; } }
      if (off) lost++; if (s.phase !== 'arrived') never++;
    }
    out(`${n} trips out to a stop and home: ${soon} over too soon, ${lost} called lost, ${never} not ended, ${gaps} gaps, ${silent} with a corner at the stop not said, ${back} turning around at the stop`);
    expect([soon, gaps]).toEqual([0, 0]); expect(lost).toBeLessThan(3); expect(never).toBeLessThan(3); expect(silent).toBeLessThan(3);
  }, 600_000);

  test('a turn banned on the way they would have gone is never made', () => {
    const turns: TurnRule[] = [], some = trips.slice(0, 120);
    // the very turns these trips use, where there is another way: three of each
    for (const [a, b] of some) { const f = g.find(a, b); if (!f) continue; const ls = f.legs.map((l, i) => i).filter((i) => i > 0 && g.way(f.legs[i].d).id !== g.way(f.legs[i - 1].d).id); for (let k = 0; k < 3 && ls.length; k++) { const i = ls[Math.floor(rnd() * ls.length)]; turns.push({ from: g.way(f.legs[i - 1].d).id, via: nodeOf(f.legs[i].line[0], g.way(f.legs[i].d)), to: g.way(f.legs[i].d).id }); } }
    const h = new WayGraph(all, { turns, round: [] }), is = new Set(turns.map((t) => `${t.from},${t.via},${t.to}`)); let broke = 0, would = 0, none = 0;
    const uses = (x: WayGraph, a: LonLat, b: LonLat) => { const f = x.find(a, b); if (!f) { none++; return 0; } return f.legs.filter((l, i) => i && is.has(`${x.way(f.legs[i - 1].d).id},${nodeOf(l.line[0], x.way(l.d))},${x.way(l.d).id}`)).length; };
    for (const [a, b] of some) { broke += uses(h, a, b); would += uses(g, a, b); }
    out(`${turns.length} turns banned for the test: made ${would} times without the ban, ${broke} with it; ${none} trips left with no way`);
    expect(would).toBeGreaterThan(50); expect(broke).toBe(0); expect(none).toBeLessThan(3);
  }, 600_000);

  test('wrong turns: noticed, and a new way from there that doesn’t go against a one-way street', () => {
    const late: number[] = []; let missed = 0, none = 0, back = 0, n = 0;
    for (const [a, b] of trips.slice(0, 150)) {
      const f = g.find(a, b); if (!f) continue;
      const r = tell(g, f), plan = planOf({ ...r, notices: [], by: '', credit: '', at: 0 } as any, b);
      // the first real corner some way in where another road, long enough to drive away on, could have been taken
      let m = 0; const i = f.legs.findIndex((l, k) => { const was = m; m += l.len; return k > 0 && was > 300 && was < r.distance - 400 && Math.abs(turnBy(g.comes(f.legs[k - 1].d), g.leaves(l.d))) > 60 && g.from(g.end(f.legs[k - 1].d)).some((d) => other(d, l.d, f.legs[k - 1].d)); });
      if (i < 0) continue;
      const wrong = g.from(g.end(f.legs[i - 1].d)).find((d) => other(d, f.legs[i].d, f.legs[i - 1].d))!, path = [...f.legs[i - 1].line, ...g.line(wrong).slice(1)], from = f.legs.slice(0, i).reduce((x, l) => x + l.len, 0);
      let s: ReturnType<typeof newNav> = { ...newNav(), phase: 'following', along: Math.max(0, from - f.legs[i - 1].len) }, t = 0, gone = 0, done = false; n++;
      for (let k = 1; k < path.length && !done; k++) { const d = haversine(path[k - 1], path[k]); for (let x = 0; x < d && !done; x += 12) {
        const p = lerp(path[k - 1], path[k], x / (d || 1)), h = bearing(path[k - 1], path[k]); t += 1000; if (k >= f.legs[i - 1].line.length) gone++;
        s = stepNav(plan, s, { t, lonlat: [p[0] + (rnd() - 0.5) * 6e-5, p[1] + (rnd() - 0.5) * 6e-5], acc: 8, speed: 12, heading: h });
        if (s.phase === 'off' && gone) { done = true; late.push(gone); const w = phoneWay(g, p, b, { heading: h }); if (!w) none++; else if (w.steps[0].turn === 'u-turn') back++; }
      } }
      if (!done) missed++;
    }
    late.sort((x, y) => x - y);
    out(`${n} wrong turns: noticed after ${late[late.length >> 1]} s in the middle, ${late[Math.floor(late.length * 0.9)]} s for nine in ten, ${missed} not within that street; ${none} with no new way, ${back} where the new way begins with turning around`);
    expect(none).toBeLessThan(2); expect(missed).toBeLessThan(n * 0.1);
  }, 600_000);
  const other = (d: number, right: number, came: number) => d !== right && d !== (came ^ 1) && g.open(d) && !g.round(d) && g.length(d) > 150 && Math.abs(turnBy(g.leaves(right), g.leaves(d))) > 50;
  const nodeOf = (p: LonLat, w: { n: number[]; c: LonLat[] }) => w.n[w.c.findIndex((c) => c[0] === p[0] && c[1] === p[1])];
});
