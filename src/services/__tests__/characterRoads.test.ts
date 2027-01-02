/**
 * How often a made voice could say the whole line, and how often a character gets a word in, on made-up drives over real roads round Adelaide.
 * Skipped unless REAL_ROADS names a file of OpenStreetMap roads (services/__tests__/realRoads.test.ts). Half the drives choose which road names
 * are worth making; the other half, which those names have never seen, are measured.
 *   REAL_ROADS=/path/adelaide.ndjson npx jest --maxWorkers=1 services/__tests__/characterRoads
 * With ROAD_NAMES_OUT=file it writes the chosen names, the most useful first (assets/voices/adelaide-roads.json).
 */
import * as fs from 'node:fs';
import { LonLat, haversine } from '../../core/geo';
import { Moment, keyOf, newTalk, plainSets, readCharacters, soundsIn, talk } from '../../core/characters';
import { NavState, newNav, planOf, viewNav } from '../../core/navigation';
import { firstWords, heardNothing, nextWords } from '../../core/navVoice';
import { phoneWay } from '../../core/phoneRoute';
import { Way, parseOverpass } from '../../core/roads';
import { setUnits } from '../../core/units';
import { WayGraph } from '../../core/wayGraph';
import { forEar } from '../voice';
jest.mock('../../../modules/rlt-voice', () => ({ ownVoice: () => null }));
jest.mock('../../data/db', () => ({ kvGet: async (_: string, d: unknown) => d, kvSet: async () => {} }));
jest.mock('react-native', () => ({ Platform: { OS: 'android' }, AppState: {} }));

const FILE = process.env.REAL_ROADS, out = (s: string) => process.stdout.write(s + '\n'), EACH = Number(process.env.DRIVES ?? 300);
/** The suburbs, Gawler Road to Noarlunga, the sea to the hills. */
const inTown = (p: LonLat) => p[0] > 138.46 && p[0] < 138.76 && p[1] > -35.16 && p[1] < -34.74;
let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
type Said = { line: string; road: string[] };

(FILE ? test : test.skip)('made-up Adelaide drives', () => {
  setUnits('km');
  const all: any[] = fs.readFileSync(FILE!, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((e) => e.geometry?.some((g: any) => inTown([g.lon, g.lat])));
  const ways: Way[] = parseOverpass({ elements: all }), homes = ways.filter((w) => w.h === 'residential' && w.c.length > 1 && inTown(w.c[0])), g = new WayGraph(ways);
  out(`${ways.length} roads, ${homes.length} streets to live in`);
  const c = readCharacters(JSON.parse(fs.readFileSync('assets/voices/characters.json', 'utf8')))[0];
  const fired: Record<Moment, number> = { setOff: 0, wrongTurn: 0, quiet: 0, arrive: 0 }; let strayed = 0, close = 0, kms = 0, mins = 0;
  const drive = (): Said[] | null => {
    const a = homes[Math.floor(rnd() * homes.length)].c[0], far = 2000 + rnd() ** 2 * 26_000, near = homes.filter((w) => Math.abs(haversine(w.c[0], a) - far) < 1500), b = near[Math.floor(rnd() * near.length)]?.c[0];
    const r = b && phoneWay(g, a, b); if (!r || r.distance < 1500) return null;
    kms += r.distance / 1000; mins += r.duration / 60;
    const route: any = { ...r, notices: [], about: [], by: '', credit: '', at: 0 }, plan = planOf(route, b), end = plan.along[plan.along.length - 1], said: Said[] = [], roads = route.steps.map((s: any) => s.road?.split(/[;/]/)[0].trim()).filter(Boolean) as string[];
    const note = (line: string) => said.push({ line: forEar(line), road: roads.filter((x) => line.includes(x)) });
    let h = heardNothing(), line = firstWords(route), lines = 1, t = newTalk(0), now = 0, off = rnd() < 0.3 ? end * (0.2 + rnd() * 0.6) : Infinity; note(line);
    const avg = Math.max(8, r.distance / r.duration);
    for (let m = 0; ;) {
      const lim = route.limits?.find((l: any) => m >= l.from && m < l.to)?.kmh, speed = lim ? (lim / 3.6) * 0.85 : avg, lost = m > off && m < off + 200; if (lost) strayed += m - speed <= off ? 1 : 0;
      now += 1000; m += speed;
      const s: NavState = { ...newNav(), phase: m >= end - 20 ? 'arrived' : lost ? 'off' : 'following', along: Math.min(m, end), fixAt: now, goodAt: now }, v = viewNav(plan, s, now), x = nextWords(v, speed, h, { again: 'no', there: 'You’re at Somewhere', auto: true, offline: false, onPhone: true });
      h = x.heard; if (x.text) { line = x.text; lines++; note(x.text); }
      const k = talk(t, c, { now, view: v, speed, line, lines, short: false }, (n) => Math.floor(rnd() * n));
      if (k.say) { const what = (Object.keys(fired) as Moment[]).find((w) => k.talk.n[w] > t.n[w])!; fired[what]++; if (what !== 'arrive' && v.toNext! / speed < 20) close++; }
      t = k.talk;
      if (s.phase === 'arrived' && t.owed === null) break;
    }
    return said;
  };
  const many = () => { const l: Said[][] = []; while (l.length < EACH) { const d = drive(); if (d) l.push(d); } return l; };
  const learn = many(), n = new Map<string, number>();
  for (const d of learn) for (const s of d) for (const r of s.road) n.set(r, (n.get(r) ?? 0) + 1);
  // then the longest of the bigger roads: a name few of these drives happened on is still worth having
  const long = new Map<string, number>(); for (const w of ways) if (w.nm && /^(motorway|trunk|primary|secondary|tertiary)$/.test(w.h) && inTown(w.c[0])) { const k = w.nm.split(/[;/]/)[0].trim(); let m = 0; for (let i = 1; i < w.c.length; i++) m += haversine(w.c[i - 1], w.c[i]); long.set(k, (long.get(k) ?? 0) + m); }
  const big = [...long].sort((a, b) => b[1] - a[1]).map(([k]) => k), names = [...new Set([...[...n].filter(([k, x]) => long.has(k) && x > 2).sort((a, b) => b[1] - a[1]).map(([k]) => k), ...big])], everyone = new Set(ways.flatMap((w) => (w.nm && inTown(w.c[0]) ? [w.nm.split(/[;/]/)[0].trim()] : [])));
  for (const k of Object.keys(fired) as Moment[]) fired[k] = 0; strayed = 0; close = 0; kms = 0; mins = 0;
  const seen = many(), lines = seen.flat(), plain = new Set(plainSets().flatMap((s) => s.lines.map(keyOf)));
  out(`${EACH} drives measured: ${(kms / EACH).toFixed(1)} km and ${(mins / EACH).toFixed(0)} min each, ${(lines.length / EACH).toFixed(1)} lines each; ${big.length} bigger road names, ${everyone.size} names of any kind in town`);
  const named = lines.filter((l) => l.road.length).length; out(`${Math.round((100 * named) / lines.length)}% of lines have a road's name in them`);
  for (const top of [0, 50, 100, 200, 300, 400, 600, names.length, Infinity]) {
    const use = top === Infinity ? [...everyone] : names.slice(0, top), has = new Set([...plain, ...use.map((x) => keyOf(forEar(x)))]), whole = (l: Said) => !!soundsIn(l.line, (k) => has.has(k)), less = (l: Said) => !!soundsIn(l.line, (k) => has.has(k), 'leave-out');
    const miss = lines.filter((l) => !whole(l)), clean = seen.filter((d) => d.every(whole)).length, mid = seen.flatMap((d) => d.slice(2, -2)).filter((l) => !whole(l)).length / seen.flatMap((d) => d.slice(2, -2)).length;
    out(`${String(use.length).padStart(5)} names (${use.reduce((a, x) => a + forEar(x).length + 1, 0)} letters): the phone's voice says ${(100 * miss.length / lines.length).toFixed(0)}% of lines (${(miss.length / EACH).toFixed(1)} a drive; ${(100 * mid).toFixed(0)}% away from both ends); ${(100 * clean / EACH).toFixed(0)}% of drives wholly in the one voice. Leaving the name out instead: ${(100 * lines.filter((l) => !whole(l) && less(l)).length / lines.length).toFixed(0)}% of lines say no name, ${(100 * lines.filter((l) => !less(l)).length / lines.length).toFixed(1)}% need the phone's voice`);
    if (top === Infinity && miss.length) out(`  never made: ${[...new Set(miss.map((l) => l.line))].slice(0, 8).join(' | ')}`);
  }
  out(`a character's own words, in ${EACH} drives with ${strayed} wrong turns: ${JSON.stringify(fired)}; with the turn under 20 s away: ${close}`);
  expect(close).toBe(0);
  if (process.env.ROAD_NAMES_OUT) fs.writeFileSync(process.env.ROAD_NAMES_OUT, JSON.stringify({ about: 'Bigger roads round Adelaide whose names are worth having made in a character’s voice, the most useful first (services/__tests__/characterRoads.test.ts). Names © OpenStreetMap contributors.', names: names.slice(0, 300) }, null, 1) + '\n');
}, 900_000);
