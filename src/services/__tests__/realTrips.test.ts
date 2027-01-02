import * as fs from 'node:fs';
import * as path from 'node:path';
import { gunzipSync, strFromU8 } from 'fflate';
import { performance } from 'node:perf_hooks';
import { LonLat, bboxIntersects, bboxOf, bearing, expandBBox, haversine, lerp } from '../../core/geo';
import { RouteStep, turnWords } from '../../core/navigation';
import { PhoneWay, phoneWay } from '../../core/phoneRoute';
import { Way } from '../../core/roads';
import { squareBox, unpackSquare } from '../../core/roadSquares';
import { Rules, WayGraph, addRules, noRules, turnBy } from '../../core/wayGraph';

/**
 * Named trips between public places, each judged the way a careful passenger would: does it get there, is every turn legal,
 * is it a sensible way, and do the words match the road? Skipped unless REAL_SQUARES names a folder made by
 * tools/roads/build.ts and REAL_PACK the file tools/roads/pack.ts made from it: the same file that comes with the app.
 *   bash tools/roads/trips.sh            (fetches South Australia's squares from this repository's own run, then runs this)
 * The law is checked here from the roads themselves, apart from the route finder's own code, and the time against the best
 * there is over every road in the map. No other route service is asked. Nobody has driven any of them.
 */
process.env.EXPO_PUBLIC_NAVIGATION = '1';
jest.mock('expo-router', () => ({ router: { push: () => {} } }));
/** REAL_OLD=1: the app is given the same squares as they were made before 2 January 2027, without bollards, gates, the side of a ban, bans through a whole road or bus-only marks. The judge still knows them all. */
const mockOld = process.env.REAL_OLD === '1';
jest.mock('../../core/roadSquares', () => {
  const real = jest.requireActual('../../core/roadSquares');
  return { ...real, *unpacking(...a: unknown[]): Generator<void, any, void> {
    const s = yield* real.unpacking(...a); if (!mockOld) return s;
    for (const w of s.ways) if (w.x) { w.x = w.x.replace('b', ''); if (!w.x) delete w.x; }
    return { ways: s.ways, rules: { turns: s.rules.turns.map(({ side: _, ...t }: any) => t), round: s.rules.round } };
  } };
});
const SQUARES = process.env.REAL_SQUARES, PACK = process.env.REAL_PACK, OUT = process.env.REAL_OUT, out = (s: string) => process.stdout.write(s + '\n');
/** How much slower than this computer a phone is taken to be (finishBusy.test.ts). */
const PHONE = 20;
/** Seconds that are too long on a phone. GitHub's computers are slower and busier than the one PHONE was worked out on. */
const SLOW = process.env.CI ? 45 : 15;

interface Trip { name: string; from: LonLat; to: LonLat; heading?: number; prefs?: { dirt?: boolean }; unsealed?: boolean; /** must go by */ by?: LonLat[]; /** roads that must, or mustn't, be used */ uses?: RegExp; not?: RegExp; /** the longest it may sensibly be, in km */ most: number; /** the road it should end on */ ends?: RegExp; /** m from the place it may end */ near?: number }
const P: Record<string, LonLat> = {
  victoriaSquare: [138.5999, -34.9285], glenelg: [138.5115, -34.9803], airport: [138.5331, -34.9403], botanic: [138.6115, -34.9215], market: [138.5975, -34.9297], oval: [138.5975, -34.9160], hahndorf: [138.8077, -35.0291], lofty: [138.7088, -34.9745], stirling: [138.7160, -35.0040], barker: [138.8580, -35.0690],
  portAdelaide: [138.5040, -34.8460], semaphore: [138.4810, -34.8385], ttp: [138.6925, -34.8320], salisbury: [138.6420, -34.8000], victor: [138.6215, -35.5510], goolwa: [138.7830, -35.5020], strath: [138.8920, -35.2600], mclaren: [138.5440, -35.2190], willungaBeach: [138.4625, -35.2600], noarlunga: [138.4960, -35.1410], aldinga: [138.4480, -35.2780],
  moana: [138.4715, -35.1960], seaford: [138.4900, -35.1900], myponga: [138.4630, -35.3920], compass: [138.6210, -35.3500], marion: [138.5560, -35.0150], flinders: [138.5690, -35.0210], henley: [138.4945, -34.9190], waterfall: [138.6800, -34.9683], morialta: [138.6660, -34.9030], norton: [138.7240, -34.9240], belair: [138.6480, -35.0150], blackwood: [138.6150, -35.0210],
  burnside: [138.6410, -34.9400], oldNoarlunga: [138.5030, -35.1790], jetty: [138.4690, -35.1490], hallett: [138.4950, -35.0800], magill: [138.6750, -34.9150], woodside: [138.8770, -34.9530], lobethal: [138.8750, -34.9040], zoo: [138.6060, -34.9145], meadows: [138.7590, -35.1810], willunga: [138.5530, -35.2710], macclesfield: [138.8360, -35.1720], unley: [138.6070, -34.9510], brighton: [138.5150, -35.0180], gawlerPl: [138.6022, -34.9245],
};
const T = (name: string, from: LonLat, to: LonLat, most: number, o: Partial<Trip> = {}): Trip => ({ name, from, to, most, ...o });
const ADELAIDE: Trip[] = [
  T('Victoria Square to Glenelg', P.victoriaSquare, P.glenelg, 13, { uses: /Anzac Highway|Sir Donald Bradman/ }),
  T('Glenelg to Adelaide Airport', P.glenelg, P.airport, 9.5),
  T('Botanic Garden to Central Market (one-way city)', P.botanic, P.market, 3),
  T('Central Market to Adelaide Oval', P.market, P.oval, 3),
  T('Gawler Place to the Zoo (one-way city)', P.gawlerPl, P.zoo, 2.5),
  T('Victoria Square to Hahndorf (freeway on and off)', P.victoriaSquare, P.hahndorf, 30, { uses: /South Eastern Freeway|M1/ }),
  T('Hahndorf to Victoria Square (freeway)', P.hahndorf, P.victoriaSquare, 30, { uses: /South Eastern Freeway|M1/ }),
  T('Hahndorf to Mount Lofty summit', P.hahndorf, P.lofty, 19),
  T('Stirling to Glenelg', P.stirling, P.glenelg, 30),
  T('Victoria Square to Mount Barker', P.victoriaSquare, P.barker, 40, { uses: /South Eastern Freeway|M1/ }),
  T('Port Adelaide to Semaphore', P.portAdelaide, P.semaphore, 4),
  T('Semaphore to Tea Tree Plaza', P.semaphore, P.ttp, 26, { near: 200, uses: /Grand Junction Road|Port River Expressway|Salisbury Highway/ }),
  T('Tea Tree Plaza to Victoria Square', P.ttp, P.victoriaSquare, 18),
  T('Salisbury to Victor Harbor (over 100 km)', P.salisbury, P.victor, 112, { uses: /Victor Harbor Road/ }),
  T('Victoria Square to Victor Harbor', P.victoriaSquare, P.victor, 90, { uses: /Victor Harbor Road/ }),
  T('Victor Harbor to Goolwa', P.victor, P.goolwa, 20),
  T('Goolwa to Strathalbyn', P.goolwa, P.strath, 36),
  T('Strathalbyn to McLaren Vale', P.strath, P.mclaren, 52),
  T('McLaren Vale to Port Willunga beach car park', P.mclaren, P.willungaBeach, 13, { near: 80 }),
  T('Noarlunga Centre to Aldinga Beach car park', P.noarlunga, P.aldinga, 22, { near: 200 }),
  T('Seaford to Moana beach car park', P.seaford, P.moana, 4, { near: 60 }),
  T('Myponga to Mount Compass, dirt kept off', P.myponga, P.compass, 27),
  T('Myponga to Mount Compass, dirt on', P.myponga, P.compass, 27, { prefs: { dirt: true }, unsealed: true }),
  T('Willunga to Meadows, dirt kept off', P.willunga, P.meadows, 42),
  T('Willunga to Meadows, dirt on', P.willunga, P.meadows, 42, { prefs: { dirt: true } }),
  T('Marion shops to Flinders Medical Centre', P.marion, P.flinders, 4),
  T('Henley Square to Semaphore', P.henley, P.semaphore, 12),
  T('Burnside Village to Waterfall Gully (dead end)', P.burnside, P.waterfall, 7.5, { ends: /Waterfall Gully/, near: 150 }),
  T('Waterfall Gully to Belair National Park', P.waterfall, P.belair, 20),
  T('Morialta to Norton Summit', P.morialta, P.norton, 13),
  T('Belair National Park to Blackwood station', P.belair, P.blackwood, 6),
  T('Magill to Woodside', P.magill, P.woodside, 32),
  T('Lobethal to the Zoo', P.lobethal, P.zoo, 38),
  T('Old Noarlunga to Hallett Cove (expressway on and off)', P.oldNoarlunga, P.hallett, 20, { near: 200 }),
  T('Port Noarlunga jetty to Marion shops', P.jetty, P.marion, 24),
  T('Macclesfield to Hahndorf', P.macclesfield, P.hahndorf, 24),
  T('A shop on the south side of Anzac Highway, from the city', P.victoriaSquare, [138.5720, -34.9514], 6, { near: 30 }),
  T('The same shop, from Glenelg', P.glenelg, [138.5720, -34.9514], 9.5, { near: 30 }),
  T('Port Road, the far side, from Port Adelaide', P.portAdelaide, [138.5480, -34.8795], 7),
  T('Unley side street, car facing the wrong way', [138.6045, -34.9560], P.victoriaSquare, 5, { heading: 180 }),
  T('Brighton jetty to Marion shops', P.brighton, P.marion, 7),
];
const BAYREUTH: Trip[] = [
  T('Bayreuth: Ruh to Altenplos', [11.6011, 49.9823], [11.5083, 49.9861], 12, { near: 200 }),
  T('Bayreuth: Altenplos to Ramsenthal', [11.5083, 49.9861], [11.5917, 50.0081], 14, { near: 200 }),
  T('Bayreuth: Neudrossenfeld to Harsdorf', [11.5011, 50.0183], [11.5686, 50.0275], 9, { near: 200 }),
  T('Bayreuth: Ramsenthal to Neudrossenfeld', [11.5917, 50.0081], [11.5011, 50.0183], 14, { near: 200 }),
];

/** Every road in the folder, whole, within about 30 km of the trips: the squares may be a whole state's. */
function everyRoadIn(dir: string): { ways: Way[]; rules: Rules } {
  const root = path.join(dir, 'v1'), l = JSON.parse(fs.readFileSync(path.join(root, 'latest.json'), 'utf8')), folder = path.join(root, l.set, 'full'), ways = new Map<number, Way>(), rules = noRules(), had = new Set<string>();
  const near = [ADELAIDE, BAYREUTH].map((l) => expandBBox(bboxOf(l.flatMap((t) => [t.from, t.to])), 30_000));
  for (const f of fs.readdirSync(folder)) {
    if (!near.some((b) => bboxIntersects(b, squareBox('full', f.replace('.rsq', ''))))) continue;
    const s = unpackSquare('full', f.replace('.rsq', ''), strFromU8(gunzipSync(new Uint8Array(fs.readFileSync(path.join(folder, f))))));
    for (const w of s.ways) ways.set(w.id, w);
    addRules(rules, s.rules, had);
  }
  return { ways: [...ways.values()], rules };
}
const key = (p: LonLat) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`;
/** The law and the words, read off the line that is drawn and nothing else. */
function judge(line: LonLat[], steps: RouteStep[], roads: Map<string, { w: Way; i: number }[]>, rules: Map<number, Rules['turns']>, more: Rules, left: boolean, last: string[]) {
  const wrong: string[] = [], shut = new Set(more.shut), on: { w: Way; fwd: boolean; n: number; at: number }[] = [], far = [0];
  for (let i = 1; i < line.length; i++) far.push(far[i - 1] + haversine(line[i - 1], line[i]));
  const end = far[far.length - 1];
  for (let i = 1; i < line.length - 2; i++) {
    const a = key(line[i]), b = key(line[i + 1]); if (a === b) continue;
    const c = (roads.get(a) ?? []).flatMap(({ w, i: k }) => [1, -1].filter((s) => w.c[k + s] && key(w.c[k + s]) === b).map((s) => ({ w, fwd: s > 0, n: w.n[k], at: far[i] })));
    if (!c.length) { wrong.push(`not on any road at ${a}`); continue; }
    const ok = c.find((x) => !(x.w.ow === 1 && !x.fwd) && !(x.w.ow === -1 && x.fwd) && !(x.w.rb && !x.fwd && x.w.ow !== -1));
    if (!ok) wrong.push(`the wrong way along ${c[0].w.nm ?? c[0].w.h} at ${a}`);
    const x = ok ?? c[0], p = on[on.length - 1];
    if (key(line[i - 1]) === b) wrong.push(`turns round in the middle of ${x.w.nm ?? x.w.h} at ${a}`);
    // where a road goes on both ways from the junction, the sign's own side says which turn it means
    const by = turnBy(bearing(line[i - 1], line[i]), bearing(line[i], line[i + 1])), runs = (id: number) => (roads.get(a) ?? []).some((q) => q.w.id === id && q.i > 0 && q.i < q.w.c.length - 1);
    const bars = (r: Rules['turns'][number], to: { w: Way }) => r.to === to.w.id && (!r.side || !(runs(r.from) || runs(r.to)) || (r.side === 'l' ? by < -25 : r.side === 'r' ? by > 25 : r.side === 'u' ? Math.abs(by) > 100 : Math.abs(by) < 60));
    if (p) for (const r of rules.get(x.n) ?? []) { if (r.from !== p.w.id || (r.from === r.to && p.w === x.w)) continue; if (!r.only ? bars(r, x) : !rules.get(x.n)!.some((o) => o.only && o.from === p.w.id && bars(o, x))) wrong.push(`a banned turn onto ${x.w.nm ?? x.w.h} at ${a}`); }
    if (x.w.x?.includes('b')) wrong.push(`${x.w.nm ?? x.w.h} isn't for the public to drive`);
    if (shut.has(x.n)) wrong.push(`through a bollard or a locked gate at ${a}`);
    on.push(x);
  }
  // bans through a whole road: from it, along all of it, onto the last
  const went = on.map((x) => x.w.id).filter((id, i, l) => id !== l[i - 1]).join(), told = (more.long ?? []).filter((l) => !l.only && l.from !== l.through[0] && `,${went},`.includes(`,${[l.from, ...l.through, l.to].join()},`));
  for (const l of told) wrong.push(`a banned turn by way of road ${l.through.join(', ')}`);
  const p = (m: number) => { let k = 1; while (k < line.length - 1 && far[k] < m) k++; return lerp(line[k - 1], line[k], Math.max(0, Math.min(1, (m - far[k - 1]) / (far[k] - far[k - 1] || 1)))); };
  // just after turning round, the way the car came from there is only as far back as that turn
  const round = (at: number) => steps.find((s) => s.turn === 'u-turn' && s.at > at - 35 && s.at < at - 8)?.at;
  const comes = (at: number) => { const u = round(at); return u == null ? bearing(p(at - 35), p(at - 10)) : bearing(p(u + (at - u) / 4), p(at - (at - u) / 4)); }, goes = (at: number) => bearing(p(at + 10), p(at + 35));
  const ring = (at: number) => on.some((x) => x.w.rb && Math.abs(x.at - at) < 90);
  /** where the road that was named begins: a slip lane may lead to it */
  const into = (s: RouteStep) => on.find((x) => x.at >= s.at && x.at < s.at + 300 && x.w.nm?.split(';')[0].trim() === s.road)?.at ?? s.at + 30;
  for (const s of steps) {
    if (s.at < 40 || s.at > end - 40) continue;
    const by = turnBy(comes(s.at), goes(s.at)), says = turnWords(s);
    if (/^(sharp-)?(left|right)$/.test(s.turn) && !ring(s.at) && Math.abs(by) > 25 && s.turn.endsWith('left') !== by < 0) wrong.push(`"${says}" but the road goes ${by.toFixed(0)}° at ${key(p(s.at))}`);
    const here = turnBy(bearing(p(s.at - 12), p(s.at - 1)), bearing(p(s.at + 1), p(s.at + 12)));
    if (/^(left|right)$/.test(s.turn) && !ring(s.at) && Math.abs(here) < 35 && Math.abs(by) < 15 && Math.abs(turnBy(comes(s.at), goes(into(s)))) < 25) wrong.push(`"${says}" but it is straight on (${by.toFixed(0)}°) at ${key(p(s.at))}`);
    if (s.road && s.turn !== 'u-turn' && s.turn !== 'start') { const later = on.filter((x) => x.at >= s.at - 30 && x.at < s.at + 1600).map((x) => x.w.nm?.split(';')[0].trim()); if (!later.includes(s.road) && !(s.at > end - 400 && last.includes(s.road))) wrong.push(`"${says}": that road isn't next`); }
    // the ways out of a roundabout, counted again from the map
    if (s.turn === 'roundabout') {
      const k = on.findIndex((x) => x.at >= s.at - 1 && x.w.rb); let exits = 0, j = k;
      for (; on[j] && on[j].w.rb; j++) { const next = on[j + 1]; if (!next) break; if ((roads.get(key(line[line.findIndex((q, z) => far[z] >= next.at - 0.01)])) ?? []).some(({ w, i }) => !w.rb && ((w.ow ?? 0) >= 0 && i < w.c.length - 1 || (w.ow ?? 0) <= 0 && i > 0))) exits++; }
      if (k >= 0 && on[j] && s.exit !== exits) wrong.push(`"${says}" but counting the ways out gives ${exits} at ${key(p(s.at))}`);
      const net = on[j] && k > 0 ? turnBy(comes(s.at), goes(on[j].at)) : 0;
      if (s.exit === 1 && (left ? net > 100 : net < -100)) wrong.push(`exit 1, but the way goes ${net.toFixed(0)}° across`);
    }
  }
  // a real corner onto another road with no word
  for (let i = 1; i < on.length; i++) {
    const at = on[i].at; if (on[i].w === on[i - 1].w || on[i].w.rb || on[i - 1].w.rb || at < 45 || at > end - 45) continue;
    if ((roads.get(key(p(at))) ?? []).length < 3) continue;
    const by = turnBy(comes(at), goes(at)); if (Math.abs(by) < (on[i].w.nm === on[i - 1].w.nm ? 80 : 65) || ring(at)) continue;
    if (!steps.some((s) => Math.abs(s.at - at) < 60 && s.turn !== 'start' || (s.road && s.road === on[i].w.nm && at > s.at && at - s.at < 250))) wrong.push(`no word for a ${by.toFixed(0)}° corner from ${on[i - 1].w.nm} to ${on[i].w.nm} at ${key(p(at))}`);
  }
  // small streets used as a short cut, away from both ends
  const quick: Record<string, number> = {};
  for (let i = 0; i < on.length - 1; i++) { const d = on[i + 1].at - on[i].at, h = on[i].w.h; if (on[i].at > 1500 && on[i].at < end - 1500) quick[h] = (quick[h] ?? 0) + d; }
  const small = (quick.residential ?? 0) + (quick.living_street ?? 0) + (quick.service ?? 0) + (quick.track ?? 0);
  return { wrong, on, end, small };
}

/** All that's needed to work on a failure from the log alone, short: what was said and where, the roads driven, and the roads, bans and barriers within 60 m of each spot named. Node numbers are their last five digits, with metres east and north of the spot. */
function explain(faults: string[], r: { line: LonLat[]; steps: RouteStep[] }, on: { w: Way; at: number }[], all: { ways: Way[]; rules: Rules }, quicker?: PhoneWay | null, whole?: WayGraph): string {
  const far = [0]; for (let i = 1; i < r.line.length; i++) far.push(far[i - 1] + haversine(r.line[i - 1], r.line[i]));
  const spot = (m: number) => { const i = Math.max(1, far.findIndex((d) => d >= m - 0.01)); return lerp(r.line[i - 1], r.line[i], Math.min(1, (m - far[i - 1]) / (far[i] - far[i - 1] || 1))); }, five = (n: number) => n % 100_000;
  const runs = (l: { w: Way; at: number }[], end: number) => { const a: { k: string; from: number }[] = []; for (const x of l) { const k = `${x.w.h} ${x.w.nm ?? '-'}${x.w.ms ? ` ${x.w.ms}` : ''}`; if (a[a.length - 1]?.k !== k) a.push({ k, from: x.at }); } return a.map((x, i) => `${x.k} ${Math.round((a[i + 1]?.from ?? end) - x.from)}m`).join(' | '); };
  const out2 = [`  said: ${r.steps.map((s) => `${Math.round(s.at)} ${s.turn}${s.exit ? s.exit : ''} ${s.road ?? '-'} ${spot(s.at).map((v) => v.toFixed(5)).join()}`).join(' | ')}`];
  if (quicker && whole) out2.push(`  driven: ${runs(on, far[far.length - 1])}`, `  quicker (${Math.round(quicker.distance)} m, ${Math.round(quicker.duration)} s): ${quicker.steps.map((s) => `${Math.round(s.at)} ${s.turn} ${s.road ?? '-'}`).join(' | ')}`, `  quicker, driven: ${runs(roadsOf(whole, quicker.line), quicker.distance)}`);
  const spots = [...new Set([...faults.flatMap((f) => f.match(/ at (-?\d+\.\d+,-?\d+\.\d+)$/)?.[1] ?? []), ...(faults.some((f) => f.startsWith('a U-turn')) ? r.steps.filter((s, i) => i && s.turn === 'u-turn').map((s) => key(spot(s.at))) : [])])].slice(0, 3);
  for (const s of spots) {
    const c = s.split(',').map(Number) as LonLat, kx = 111_320 * Math.cos((c[1] * Math.PI) / 180), near = all.ways.filter((w) => Math.abs(w.c[0][0] - c[0]) < 0.3 && w.c.some((q) => haversine(q, c) < 60)).slice(0, 30), ids = new Set(near.map((w) => w.id)), nodes = new Set<number>();
    out2.push(`  roads at ${s}:`);
    for (const w of near) out2.push(`    ${w.id} ${w.h} ${w.nm ?? '-'}${w.ow ? ` oneway${w.ow}` : ''}${w.rb ? ' ring' : ''}${w.x ? ` x${w.x}` : ''} ${w.c.flatMap((q, i) => { if (haversine(q, c) > 110) return []; nodes.add(w.n[i]); return [`${five(w.n[i])}(${Math.round((q[0] - c[0]) * kx)},${Math.round((q[1] - c[1]) * 110_574)})`]; }).join(' ')}`);
    const t = all.rules.turns.filter((x) => nodes.has(x.via) && ids.has(x.from)).map((x) => `${x.only ? 'only' : 'no'}${x.side ?? ''} ${x.from}>${five(x.via)}>${x.to}`), l = (all.rules.long ?? []).filter((x) => x.through.some((v) => ids.has(v))).map((x) => `${x.only ? 'only' : 'no'} ${[x.from, ...x.through, x.to].join('>')}`), at = (k: 'shut' | 'gates') => (all.rules[k] ?? []).filter((v) => nodes.has(v)).map((v) => `${k} ${five(v)}`);
    out2.push(`    bans: ${[...t, ...l, ...at('shut'), ...at('gates')].join(', ') || 'none'}`);
  }
  return out2.join('\n');
}
/** The shortest lawful way by distance alone, in metres, from each of these roads (and the way along it): none of the way-finder's own opinions, so it can be measured against. Turning back across the gap of a median doesn't count: the judge has nobody sent that way. */
function shortest(g: WayGraph, from: { d: number; left: number }[], to: LonLat): number {
  const ends = new Map(g.near(to).map((s) => [s.edge, s])), dist = new Map<number, number>(), prev = new Map<number, number>(), queue: [number, number][] = [];
  const put = (v: number, d: number, by?: number) => { if (v >= (dist.get(d) ?? Infinity)) return; dist.set(d, v); if (by != null) prev.set(d, by); let i = queue.length; queue.push([v, d]); while (i) { const p = (i - 1) >> 1; if (queue[p][0] <= v) break; [queue[p], queue[i]] = [queue[i], queue[p]]; i = p; } };
  const take = () => { const top = queue[0], x = queue.pop()!; if (queue.length) { queue[0] = x; for (let i = 0; ;) { let k = 2 * i + 1; if (k >= queue.length) break; if (queue[k + 1]?.[0] < queue[k][0]) k++; if (queue[k][0] >= queue[i][0]) break; [queue[k], queue[i]] = [queue[i], queue[k]]; i = k; } } return top; };
  for (const f of from) put(f.left, f.d);
  while (queue.length) {
    const [v, d] = take(); if (v > dist.get(d)!) continue;
    if (ends.has(d >> 1)) return v; // to the end of the road it's on: the same for every start
    const p = prev.get(d), l = g.line(d), q = p == null ? null : g.line(p);
    for (const b of g.from(g.end(d))) {
      if (!g.allowed(d, b)) continue;
      const o = g.line(b), by = Math.abs(turnBy(bearing(l[l.length - 2], l[l.length - 1]), bearing(o[0], o[1])));
      if (by > 150 || (q && g.length(d) <= 45 && !g.way(d).rb && Math.abs(turnBy(bearing(q[q.length - 2], q[q.length - 1]), bearing(o[0], o[1]))) >= 150)) continue;
      put(v + g.length(b), b, d);
    }
  }
  return Infinity;
}
/** How much longer the trip has to be because the car stands on that side of a divided road and can only set off that way: nothing, when it may go either way from the kerb or the way it went is the shorter. */
function forced(g: WayGraph, line: LonLat[], from: LonLat, to: LonLat): number {
  const left = (s: { edge: number; along: number }, d: number) => (d & 1 ? s.along : g.length(d) - s.along), both = (s: { edge: number }) => [s.edge * 2, s.edge * 2 + 1].filter((d) => g.open(d));
  const at = g.near(line[0], 50, 6)[0]; if (!at) return 0;
  if (both(at).length > 1) return 0;
  const mine = shortest(g, both(at).map((d) => ({ d, left: left(at, d) })), to), any = shortest(g, g.near(from, 2000, 8).filter((s) => !g.way(s.edge * 2).h.endsWith('_link')).flatMap((s) => both(s).map((d) => ({ d, left: left(s, d) }))), to);
  return mine < Infinity ? Math.max(0, mine - any) : 0;
}
/** The roads under a line. */
function roadsOf(g: WayGraph, line: LonLat[]): { w: Way; at: number }[] {
  const out: { w: Way; at: number }[] = []; let at = 0;
  for (let i = 1; i < line.length; i++) { const len = haversine(line[i - 1], line[i]), mid = lerp(line[i - 1], line[i], 0.5), s = len > 0.5 ? g.near(mid)[0] : undefined; if (s) out.push({ w: g.way(s.edge * 2), at }); at += len; }
  return out;
}

test('the judge: only the way a kerb forces at the start is let off, by what it must cost and no more', () => {
  const at = (x: number, y: number): LonLat => [138 + x / 91_000, -35 + y / 110_574], road = (id: number, pts: [number, number][], n: number[], ow = 0) => ({ id, h: 'secondary', nm: `R${id}`, c: pts.map(([x, y]) => at(x, y)), n, ...(ow ? { ow } : {}) }) as Way;
  // a divided road, its left side going west: to go east is round a block of 200 m, or a kilometre round
  const g = new WayGraph([road(1, [[1000, 0], [0, 0], [-300, 0]], [1, 2, 3], 1), road(2, [[-300, 0], [-300, -12]], [3, 4]), road(3, [[-300, -12], [0, -12], [1000, -12]], [4, 5, 6], 1), road(4, [[1000, 0], [1000, -12], [2000, -12]], [1, 6, 7]), road(5, [[-300, 0], [-300, 200], [1000, 200], [1000, 0]], [3, 8, 9, 1])], noRules());
  const from = at(100, 5), to = at(1900, -12), west = [at(100, 0), at(0, 0)], east = [at(100, -12), at(1000, -12)];
  const extra = forced(g, west, from, to);
  expect(Math.round(extra / 20) * 20).toBe(1220); // round the block, not back across the gap at the end, which would be 812
  expect(forced(g, east, from, to)).toBe(0); // set off the short way: nothing is let off
  expect(forced(g, [at(1100, -12), at(1500, -12)], at(1100, -10), to)).toBe(0); // may go either way from the kerb: nor here
});

for (const [set, trips, left] of [['South Australia', ADELAIDE, true], ['Bayreuth', BAYREUTH, false]] as const)
  (SQUARES && PACK ? test : test.skip)(`${set}: the trips`, async () => {
    const all = everyRoadIn(SQUARES!), roads = new Map<string, { w: Way; i: number }[]>(), rules = new Map<number, Rules['turns']>();
    for (const w of all.ways) w.c.forEach((c, i) => { const k = key(c), l = roads.get(k); if (l) l.push({ w, i }); else roads.set(k, [{ w, i }]); });
    for (const r of all.rules.turns) rules.set(r.via, [...(rules.get(r.via) ?? []), r]);
    const whole = new WayGraph(all.ways, all.rules);
    const sq = require('../shippedRoads') as typeof import('../shippedRoads'), { getRoute } = require('../routing') as typeof import('../routing'), { forgetPhoneRoads } = require('../phoneRoutes') as typeof import('../phoneRoutes');
    sq.useRoadsIn(path.resolve(PACK!)); let asked = 0;
    (globalThis as any).fetch = async () => { asked++; throw new Error('no internet in this test'); };
    await (require('../../data/db') as typeof import('../../data/db')).getDb();
    const rows: string[] = [], bad: string[] = [], about: string[] = []; let ran = 0;
    for (const t of trips) {
      if (!roadsNear(all.ways, t.from) || !roadsNear(all.ways, t.to)) continue; // not in this map
      ran++; forgetPhoneRoads();
      const go = async () => { forgetPhoneRoads(); const c0 = process.cpuUsage(), t0 = performance.now(), r = await getRoute({ from: t.from, to: t.to, heading: t.heading, prefs: t.prefs }).catch((e) => e as Error), c = process.cpuUsage(c0); return { r, ms: Math.min((c.user + c.system) / 1000, performance.now() - t0) }; };
      // other programs share this computer: a slow one is tried again before it is believed
      let { r, ms } = await go(); if (ms * PHONE > 12_000) { const again = await go(); ms = Math.min(ms, again.ms); }
      const why: string[] = [];
      if (r instanceof Error) { rows.push(`| ${t.name} | none | | | FAIL: ${r.message} |`); bad.push(t.name); continue; }
      const j = judge(r.line, r.steps, roads, rules, all.rules, left, whole.near(r.line[r.line.length - 1]).map((x) => whole.way(x.edge * 2).nm?.split(';')[0].trim() ?? '')), km = r.distance / 1000, straight = haversine(t.from, t.to) / 1000, off = haversine(r.line[r.line.length - 1], t.to), best = whole.find(t.from, t.to, { wish: { dirt: 'avoid' }, heading: t.heading });
      why.push(...j.wrong);
      if (off > (t.near ?? 120)) why.push(`ends ${Math.round(off)} m from the place`);
      // `most` is from the place, whichever way the car faces: setting off the only way the kerb allows may cost some more, and only as much as it must
      if (km > t.most && km > t.most + forced(whole, r.line, t.from, t.to) / 1000) why.push(`${km.toFixed(1)} km is too far round`);
      if (best && !t.prefs && r.duration > best.duration * 1.12 + 60) why.push(`${Math.round(best.duration / 60)} min is possible`);
      const kmh = km / (r.duration / 3600); if (kmh < 14 || kmh > 95) why.push(`${Math.round(kmh)} km/h on average`);
      if (j.small > Math.max(400, r.distance * 0.06) && !t.prefs) why.push(`${Math.round(j.small)} m of small streets in the middle`);
      const names = new Set(j.on.map((x) => x.w.nm ?? '')); if (t.uses && ![...names].some((n) => t.uses!.test(n))) why.push(`doesn't use ${t.uses.source}`); if (t.not && [...names].some((n) => t.not!.test(n))) why.push(`uses ${t.not.source}`);
      if (t.ends && !whole.near(r.line[r.line.length - 1]).some((x) => x.off < 2 && t.ends!.test(whole.way(x.edge * 2).nm ?? ''))) why.push(`ends on ${j.on[j.on.length - 1]?.w.nm}`);
      if (t.unsealed && !(r.unsealed! > 2000)) why.push('no dirt, though it was asked for'); if (!t.prefs && (r.unsealed ?? 0) > 300) why.push(`${Math.round(r.unsealed!)} m of dirt, though it is off`);
      if (r.steps.length > 8 + km * 1.2) why.push(`${r.steps.length} things to say`);
      if (r.steps.some((s, i) => i && s.turn === 'u-turn')) why.push('a U-turn on the way');
      if ((ms * PHONE) / 1000 > SLOW) why.push(`about ${Math.round((ms * PHONE) / 1000)} s on a phone`);
      if (why.length) { bad.push(t.name); about.push(`${t.name}: ${[...new Set(why)].join('; ')}\n${explain(why, r, j.on, all, why.some((x) => /possible|U-turn|too far/.test(x)) ? phoneWay(whole, t.from, t.to, { heading: t.heading, wish: { dirt: 'avoid' } }) : null, whole)}`); }
      rows.push(`| ${t.name} | ${km.toFixed(1)} km (${straight.toFixed(1)} straight), ${Math.round(r.duration / 60)} min | ${r.steps.length} | ${((ms * PHONE) / 1000).toFixed(0)} s | ${why.length ? `FAIL: ${[...new Set(why)].join('; ')}` : 'pass'} |`);
      if (process.env.REAL_SAY) out(`${t.name}\n   ${r.steps.map((s) => `${Math.round(s.at)} ${turnWords(s)}`).join('\n   ')}`);
    }
    const table = ['| Trip | Way | Things said | A phone, about | Verdict |', '|---|---|---|---|---|', ...rows].join('\n');
    if (mockOld) { if (ran) out([`OLDER SQUARES, ${set}: ${ran - bad.length} of ${ran} right`, ...rows.filter((x) => x.includes('FAIL')).map((r) => `OLDER SQUARES ${r}`)].join('\n')); return; }
    if (ran) out(`${table}\n${set}: ${ran - bad.length} of ${ran} pass`);
    if (OUT && ran) fs.writeFileSync(`${OUT}-${set.split(' ')[0].toLowerCase()}.md`, table + '\n');
    for (const r of rows.filter((x) => x.includes('FAIL'))) out(`FAILED TRIP ${r}`);
    for (const a of about) out(`WHY ${a}`);
    if (!process.env.REAL_LOOK) expect(bad).toEqual([]);
    expect(asked).toBe(0);
  }, 600_000);

/** Going off the way, at junctions all along ten of the trips: a wrong turn into every other road there, or straight past. */
(SQUARES && PACK ? test : test.skip)('wrong turns all along ten trips: a new legal way, at once, and never turning round on a big or fast road', () => {
  const all = everyRoadIn(SQUARES!), g = new WayGraph(all.ways, all.rules), roads = new Map<string, { w: Way; i: number }[]>(), rules = new Map<number, Rules['turns']>();
  for (const w of all.ways) w.c.forEach((c, i) => { const k = key(c), l = roads.get(k); if (l) l.push({ w, i }); else roads.set(k, [{ w, i }]); });
  for (const r of all.rules.turns) rules.set(r.via, [...(rules.get(r.via) ?? []), r]);
  const some = [...ADELAIDE, ...BAYREUTH].filter((t) => /Hahndorf to Victoria|to Hahndorf \(|Mount Barker$|expressway on|to Glenelg$|Zoo \(|Market \(|Tea Tree Plaza$|Morialta|Goolwa$|Bayreuth/.test(t.name) && roadsNear(all.ways, t.from) && roadsNear(all.ways, t.to));
  let n = 0, none = 0, around = 0, exits = 0, slow = 0; const bad: string[] = [], long: string[] = [], about: string[] = [];
  for (const t of some) {
    const f = g.find(t.from, t.to)!, legs = f.legs, spots = legs.map((_, i) => i).filter((i) => i > 0 && i < legs.length - 1), step = Math.max(1, Math.floor(spots.length / 30));
    for (const i of spots.filter((k, z) => z % step === 0 || g.way(legs[k - 1].d).h === 'motorway' && g.way(legs[k].d).h !== 'motorway')) {
      const a = legs[i - 1].d;
      for (const d of g.from(g.end(a))) {
        if (d === legs[i].d || d === (a ^ 1) || !g.allowed(a, d) || g.length(d) < 30) continue;
        // about six seconds into it, going the way the road goes there
        const l = g.line(d), want = Math.min(g.length(d) * 0.8, g.way(d).h === 'motorway' ? 160 : 70); let m = 0, k = 1;
        while (k < l.length - 1 && m + haversine(l[k - 1], l[k]) < want) { m += haversine(l[k - 1], l[k]); k++; }
        const here = lerp(l[k - 1], l[k], Math.min(1, (want - m) / (haversine(l[k - 1], l[k]) || 1))), heading = bearing(l[k - 1], l[k]), t0 = performance.now(), w = phoneWay(g, here, t.to, { heading, wish: { dirt: 'avoid' } });
        n++; slow = Math.max(slow, performance.now() - t0); const where = `${t.name}, ${g.way(d).nm ?? g.way(d).h} at ${key(here)}`;
        if (g.way(a).h === 'motorway') exits++;
        if (!w) { none++; if (bad.length < 20) bad.push(`no way: ${where}`); continue; }
        const before = bad.length, j = judge(w.line, w.steps, roads, rules, all.rules, t.name[0] !== 'B', g.near(w.line[w.line.length - 1]).map((x) => g.way(x.edge * 2).nm?.split(';')[0].trim() ?? '')), faults = [...new Set(j.wrong)];
        for (const x of faults) bad.push(`${x}: ${where}`);
        if (haversine(w.line[0], here) > 25) bad.push(`starts ${Math.round(haversine(w.line[0], here))} m away: ${where}`);
        if (w.steps[0].turn === 'u-turn') { around++; const r = g.way(d); if (/^(motorway|trunk|primary)/.test(r.h) || (r.ms ?? 50) > 60 && w.duration < 900 || r.ow) bad.push(`told to turn round on ${r.h}: ${where}`); }
        if (bad.length > before && about.length < 8) about.push(`${where}, heading ${Math.round(heading)}\n${explain([...faults, ...(w.steps[0].turn === 'u-turn' ? [`here at ${key(here)}`] : [])], { ...w, steps: w.steps.slice(0, 8) }, j.on, all)}`);
        if (w.duration > f.duration + 900) long.push(`${Math.round((w.duration - f.duration) / 60)} min longer: ${where}`);
      }
    }
  }
  const said = `${some.length} trips, ${n} wrong turns (${exits} from a motorway): ${none} with no way, ${around} that begin with turning round, slowest ${Math.round(slow)} ms here`;
  out([said, ...bad.map((b) => (b.startsWith('no way') ? `NO NEW WAY (a few are let pass) ${b}` : `FAILED WRONG TURN ${b}`)), ...long.slice(0, 10).map((l) => `long: ${l}`)].join('\n'));
  for (const a of about) out(`WHY ${a}`);
  if (OUT && n) fs.writeFileSync(`${OUT}-wrong-turns.md`, [`${said}.`, '', ...bad.map((b) => `- ${b.startsWith('no way') ? 'let pass' : 'FAIL'}: ${b}`)].join('\n') + '\n');
  expect(n).toBeGreaterThan(20);
  if (!process.env.REAL_LOOK) { expect(bad.filter((b) => !b.startsWith('no way'))).toEqual([]); expect(none).toBeLessThan(n * 0.02); }
}, 600_000);
const roadsNear = (ways: Way[], p: LonLat) => ways.some((w) => Math.abs(w.c[0][0] - p[0]) < 0.02 && Math.abs(w.c[0][1] - p[1]) < 0.02);
