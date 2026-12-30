/**
 * The real planner task, end to end on the bundled data: an unfamiliar start, a time budget, a finish
 * or a pin board → a plan. The live map search is replaced by "offline" (the bundled catalogue, the
 * curated destinations and the reviewed scenic drives are what's planned with), so these run anywhere.
 *
 * Every plan must: fit the time (drive there, between stops and back or on to the finish, the
 * reviewed walk, time at each stop, a few minutes per stop to park); never list one destination
 * twice; drive in a sensible order (no worse than nearest-first by more than 25%); never call a hall,
 * church or school a lookout; and only mention sunrise or sunset where a reviewed or mapped
 * description says so.
 */
jest.mock('../planner', () => ({ placesFor: async () => ({ places: [], offline: true }), exploredNear: async () => 0 }));
jest.mock('../exploreActions', () => ({ getHere: async () => null }));

import { haversine, LonLat } from '../../core/geo';
import { baseName, idsOf } from '../../core/canonical';
import { DEFAULT_PREFS, Outing, OutingStop, arrivalOf, fmtDuration, recompute, withBudget } from '../../core/outings';
import { Pin } from '../../core/pins';
import { planFromBoard } from '../../core/pins';
import { DaysPlan, planMyDays, splitIntoDays } from '../../core/boardDays';
import { setUnits } from '../../core/units';
import { asPlace, catalogue } from '../catalogue';

const UBUD: LonLat = [115.2625, -8.5069];
const LORNE: LonLat = [143.978, -38.541];
const ADELAIDE: LonLat = [138.6007, -34.9285];
const VICTOR: LonLat = [138.6169, -35.5522];
const NULLARBOR: LonLat = [130.0, -31.45];

beforeAll(() => setUnits('km'));
const report: string[] = [];
afterAll(() => console.log(report.join('\n')));
const say = (label: string, o: Outing | undefined) =>
  report.push(o ? `${label}: ${o.stops.length} stop${o.stops.length === 1 ? '' : 's'}, ${fmtDuration(o.totalMin)} (${o.totalMin} min: ${o.driveMin} driving, ${o.visitMin} there, ${o.allowanceMin} parking) · ${o.stops.map((s) => s.place.name).join(' → ')}` : `${label}: nothing (honest empty state)`);

/** Nearest-first order from the start, for the zig-zag check. */
function nearestFirst(from: LonLat, stops: OutingStop[]): OutingStop[] {
  const out: OutingStop[] = [], rest = [...stops];
  let cur = from;
  while (rest.length) {
    const n = rest.reduce((m, s) => (haversine(cur, arrivalOf(s.place)) < haversine(cur, arrivalOf(m.place)) ? s : m), rest[0]);
    out.push(n); rest.splice(rest.indexOf(n), 1); cur = n.place.route ? n.place.route.to : arrivalOf(n.place);
  }
  return out;
}

const LOOKOUT_FAKES = /\b(hall|church|chapel|school|institute|community centre|clubrooms?|oval|cemetery|car ?park)\b/i;

/** The rules every plan keeps. */
function checkPlan(o: Outing, budget: number, from: LonLat, to: LonLat = from) {
  // the whole time, recomputed from scratch: drive to each stop, the stop, and back (or on to the finish)
  const r = recompute(from, o.stops, to);
  expect(o.totalMin).toBe(r.totalMin);
  expect(o.totalMin).toBe(o.driveMin + o.visitMin + (o.allowanceMin ?? 0));
  expect(o.totalMin).toBeLessThanOrEqual(budget);
  expect(o.homeMin).toBeGreaterThanOrEqual(haversine(r.stops[r.stops.length - 1]?.place.lonlat ?? from, to) > 1500 ? 3 : 0);
  for (const s of o.stops) {
    // a reviewed walk from the car park is inside the time there, with time at the place itself
    if (s.place.curated?.walkMin) expect(s.visitMin).toBeGreaterThanOrEqual(s.place.curated.walkMin + 10);
    if (s.place.kind !== 'scenic') expect(s.visitMin).toBeGreaterThanOrEqual(15);
    // never a hall or church called a lookout
    if (s.place.kind === 'lookout') expect(s.place.name ?? '').not.toMatch(LOOKOUT_FAKES);
    // sunrise / sunset only from evidence (a reviewed or mapped description), never made up
    for (const w of s.why) if (/sunrise|sunset/i.test(w)) expect((s.place.info.description ?? '').toLowerCase()).toContain(w.replace(/…$/, '').toLowerCase().slice(0, 60));
  }
  expect(`${o.title} ${o.style}`).not.toMatch(/sunrise|sunset/i);
  // one destination once: no shared id or alias, no same name within a few km
  for (let i = 0; i < o.stops.length; i++) for (let j = i + 1; j < o.stops.length; j++) {
    const a = o.stops[i].place, b = o.stops[j].place;
    expect(idsOf(a).some((x) => idsOf(b).includes(x))).toBe(false);
    if (baseName(a.name) && baseName(a.name) === baseName(b.name)) expect(haversine(a.lonlat, b.lonlat)).toBeGreaterThan(5000);
  }
  // a sensible order: no worse than nearest-first by more than 25%
  const nn = recompute(from, nearestFirst(from, o.stops), to);
  expect(o.totalKm).toBeLessThanOrEqual(nn.totalKm * 1.25 + 0.5);
}

/** Different outings are different: never the same stops shown twice. */
function distinct(outings: Outing[]) {
  const keys = outings.map((o) => o.stops.map((s) => s.place.id).sort().join('+'));
  expect(new Set(keys).size).toBe(keys.length);
}

async function plan(start: LonLat, minutes: number, finish?: LonLat, interests: any[] = []) {
  require('expo-sqlite').__resetAll();
  const { planOutings } = require('../outings') as typeof import('../outings');
  return planOutings({ ...withBudget(DEFAULT_PREFS, minutes), interests, newRoads: false }, () => {}, 0,
    { start: { lonlat: start, name: 'Start', kind: 'place' }, ...(finish ? { finish: { lonlat: finish, name: 'Finish', kind: 'place' } } : {}) });
}

describe('(a) an unfamiliar start, 45 min to a full day', () => {
  test('15 and 30 minutes: a real place close by, or what a little longer would give', async () => {
    for (const [name, at] of Object.entries({ Adelaide: ADELAIDE, Lorne: LORNE, 'Victor Harbor': VICTOR, Ubud: UBUD })) for (const m of [15, 20, 30]) {
      const r = await plan(at, m);
      say(`${name} ${m} min`, r.outings[0]);
      for (const o of r.outings) checkPlan(o, m, at);
      if (m === 15) expect(r.outings).toEqual([]);
      if (!r.outings.length) {
        report.push(`  ${r.widen[0]}`);
        expect(r.alternative!.longer).toBe(true); expect(r.alternative!.minutes).toBeGreaterThan(m);
        expect((await plan(at, r.alternative!.minutes)).outings.length).toBeGreaterThan(0); // and it really does
      }
    }
  });
  test('Ubud, Bali: honest about what fits, and Bali’s slow roads are counted', async () => {
    for (const m of [45, 90, 180, 480]) {
      const r = await plan(UBUD, m);
      say(`Ubud ${m} min`, r.outings[0]);
      for (const o of r.outings) checkPlan(o, m, UBUD);
      distinct(r.outings);
      if (!r.outings.length) {
        // nothing padded in: the nearest real outing and the time it needs instead
        expect(r.widen.join(' ')).toMatch(/Nothing worthwhile fits|too close/);
        expect(r.alternative!.minutes).toBeGreaterThan(m);
      }
    }
    // the hill places are 33–37 km away (over an hour each way on Bali's roads): 45 min keeps to the town, one place and a short look
    for (const o of (await plan(UBUD, 45)).outings) { expect(o.stops).toHaveLength(1); expect(o.totalKm).toBeLessThan(15); }
    // 3 h: temples and terraces whose official pages were checked fill the three ideas
    const three = await plan(UBUD, 180);
    expect(three.outings.length).toBe(3);
    // asked for a bush walk: the Campuhan Ridge Walk, a few minutes from the centre, whose own walk (about
    // 75 min there and back) is the outing; the walk is counted in the time there
    const bush = await plan(UBUD, 180, undefined, ['bush']);
    for (const o of bush.outings) checkPlan(o, 180, UBUD);
    const near = bush.outings.find((o) => o.stops.some((s) => /Campuhan/.test(s.place.name ?? '')))!;
    const ridge = near?.stops.find((s) => /Campuhan/.test(s.place.name ?? ''));
    expect(ridge).toBeTruthy();
    expect(ridge!.visitMin).toBeGreaterThanOrEqual(75);
    expect(ridge!.legMin).toBeLessThanOrEqual(15);
    for (const o of three.outings) expect(o.totalMin).toBeLessThanOrEqual(180);
    const day = await plan(UBUD, 480);
    expect(day.outings.length).toBeGreaterThan(0);
    const o = day.outings[0];
    // each way to Munduk's lake is well over an hour (not the 34 min a 75 km/h estimate would claim)
    expect(o.stops[0].legMin).toBeGreaterThanOrEqual(75);
    expect(o.homeMin).toBeGreaterThanOrEqual(75);
    // Banyumala's steep steps (40 min return) are counted in the time there
    const falls = o.stops.find((s) => /Banyumala/.test(s.place.name ?? ''));
    if (falls) expect(falls.visitMin).toBeGreaterThanOrEqual(55);
  });

  test('Lorne, Great Ocean Road: 45 min to a full day', async () => {
    for (const m of [45, 90, 180, 480]) {
      const r = await plan(LORNE, m);
      say(`Lorne ${m} min`, r.outings[0]);
      for (const o of r.outings) checkPlan(o, m, LORNE);
      distinct(r.outings);
    }
    const three = await plan(LORNE, 180);
    expect(three.outings.length).toBeGreaterThan(0);
  });

  test('a place with nothing checked nearby: an honest empty state, not padding', async () => {
    const r = await plan(NULLARBOR, 180);
    say('Nullarbor 3 h', r.outings[0]);
    expect(r.outings).toEqual([]);
    expect(r.searched).toBe(0); // the world's scenic drives aren't counted as "checked near here"
    expect(r.widen.join(' ')).toMatch(/No checked places worth the trip are known within about 150 km/);
    expect(r.alternative).toBeUndefined();
  });
});

describe('(b) start and finish', () => {
  test('Adelaide CBD → Victor Harbor, one way: stops on the way, the drive to the finish counted', async () => {
    const tooShort = await plan(ADELAIDE, 60, VICTOR);
    expect(tooShort.direct!.tooLong).toBe(true); // about 1 h 15 min of driving alone
    expect(tooShort.outings).toEqual([]);
    for (const m of [180, 300]) {
      const r = await plan(ADELAIDE, m, VICTOR);
      say(`Adelaide → Victor Harbor ${m} min`, r.outings[0]);
      expect(r.outings.length).toBeGreaterThan(0);
      for (const o of r.outings) {
        checkPlan(o, m, ADELAIDE, VICTOR);
        expect(o.finish!.lonlat).toEqual(VICTOR);
        expect(o.directMin).toBe(r.direct!.min);
        expect(o.totalMin).toBeGreaterThan(o.directMin!);
      }
      distinct(r.outings);
      // different ideas, not one set of stops with another of them called the destination
      const mains = r.outings.map((o) => o.stops.find((s) => s.main)!.place.id);
      for (const [i, o] of r.outings.entries()) for (const m2 of mains.filter((_, j) => j !== i)) expect(o.stops.map((s) => s.place.id)).not.toContain(m2);
    }
  });

  test('Adelaide CBD round trip: back where it started', async () => {
    for (const m of [45, 180, 480]) {
      const r = await plan(ADELAIDE, m);
      say(`Adelaide round trip ${m} min`, r.outings[0]);
      for (const o of r.outings) { checkPlan(o, m, ADELAIDE); expect(o.finish).toBeUndefined(); }
      distinct(r.outings);
    }
  });
});

// ——— (c) pins on a board ———

/** A pin for a catalogue place (by name), as pinning it from its card would store it. */
function pinOf(name: string, id = name): Pin {
  const e = catalogue().places.find((p) => p.name === name);
  if (!e) throw new Error(`not in the catalogue: ${name}`);
  const p = asPlace(e);
  return { id, origin: 'place', createdAt: 1, place: { id: p.id, name: p.name ?? name, kind: p.kind, lonlat: p.lonlat, ...(p.aliases ? { aliases: p.aliases } : {}), ...(p.wikidata ? { wikidata: p.wikidata } : {}) } };
}
const pin = (id: string, name: string, kind: any, lonlat: LonLat): Pin => ({ id, origin: 'place', createdAt: 1, place: { id: `osm:${id}`, name, kind, lonlat } });

// a Fleurieu weekend: pins people really save, from the bundled catalogue and a couple by hand
const fleurieu: Pin[] = [
  pin('willunga', 'Port Willunga', 'beach', [138.465, -35.262]),
  pin('ochre', 'Ochre Point, Moana', 'reserve', [138.47338, -35.2031]),
  pin('ingalalla', 'Ingalalla Falls', 'waterfall', [138.34283, -35.53108]),
  pin('second', 'Second Valley', 'beach', [138.2186, -35.5115]),
  pin('granite', 'Granite Island', 'reserve', [138.632, -35.565]),
  pin('horseshoe', 'Horseshoe Bay', 'beach', [138.682, -35.533]),
  pin('deepcreek', 'Deep Creek Conservation Park', 'reserve', [138.235, -35.62]),
  // the same beach pinned again from a feed post: planned once
  pin('willunga2', 'Port Willunga Beach', 'beach', [138.4655, -35.2625]),
];
const boardBase = { boardId: 'b1', boardName: 'Fleurieu weekend', from: ADELAIDE, startName: 'Adelaide CBD', prefs: DEFAULT_PREFS };

function checkDays(p: DaysPlan, budget: number, label: string, allowLong = false) {
  const seen = new Set<string>();
  for (const d of p.days) {
    report.push(`  ${label} ${d.label}: ${d.outing.stops.length} stops, ${fmtDuration(d.outing.totalMin)} (${d.outing.totalMin} min) from ${d.startName} → ${d.outing.finish?.name ?? 'back'} · ${d.outing.stops.map((s) => s.place.name).join(' → ')}${d.long ? ' [long travel day]' : ''}`);
    if (!(allowLong && d.long)) checkPlan(d.outing, budget, d.from, d.outing.finish?.lonlat ?? d.from);
    for (const id of d.pinIds) { expect(seen.has(id)).toBe(false); seen.add(id); }
  }
}

describe('(c) a saved board into an outing, and into a holiday', () => {
  test('one day: the pins that fit, in driving order, the rest explained', () => {
    const r = planFromBoard({ ...boardBase, pins: fleurieu, prefs: withBudget(DEFAULT_PREFS, 480) });
    say('Fleurieu board, one 8 h day from Adelaide', r.outing ?? undefined);
    expect(r.outing).not.toBeNull();
    checkPlan(r.outing!, 480, ADELAIDE);
    expect(r.omitted.find((x) => x.pinId === 'willunga2')!.reason).toMatch(/same place as Port Willunga/);
    expect(r.included.length + r.omitted.length).toBe(fleurieu.length);
    expect(r.included.length).toBeGreaterThanOrEqual(3);
  });

  test('a holiday from one base: every pin placed in days that each fit, one area a day', () => {
    const p = splitIntoDays({ ...boardBase, pins: fleurieu, prefs: withBudget(DEFAULT_PREFS, 360), mode: 'base' });
    report.push(`Fleurieu board, base Adelaide, 6 h days: ${p.days.length} days, ${fmtDuration(p.totalMin)} in all`);
    checkDays(p, 360, 'base');
    expect(p.days.length).toBeGreaterThanOrEqual(2);
    // all seven different places are planned; the duplicate is explained
    expect(p.days.flatMap((d) => d.pinIds).sort()).toEqual(['deepcreek', 'granite', 'horseshoe', 'ingalalla', 'ochre', 'second', 'willunga'].sort());
    expect(p.omitted.map((x) => x.pinId)).toEqual(['willunga2']);
    // Victor Harbor's Granite Island and Horseshoe Bay (5 km apart) are on the same day
    const dayOf = (id: string) => p.days.findIndex((d) => d.pinIds.includes(id));
    expect(dayOf('granite')).toBe(dayOf('horseshoe'));
  });

  test('a road trip: move on each day, sleep near the last stop, finish at Victor Harbor', () => {
    const p = splitIntoDays({ ...boardBase, pins: fleurieu, prefs: withBudget(DEFAULT_PREFS, 240), mode: 'roadtrip', finish: { lonlat: VICTOR, name: 'Victor Harbor' } });
    report.push(`Fleurieu road trip, 4 h days, Adelaide → Victor Harbor: ${p.days.length} days`);
    checkDays(p, 240, 'trip');
    for (const [i, d] of p.days.entries()) {
      if (i > 0) expect(d.from).toEqual(p.days[i - 1].outing.finish!.lonlat); // starts where the night was spent
      if (i < p.days.length - 1) expect(d.outing.finish!.name).toMatch(/^Overnight near /);
    }
    expect(p.days[p.days.length - 1].outing.finish!.name).toBe('Victor Harbor');
    expect(p.days.flatMap((d) => d.pinIds).length).toBe(7);
  });

  test('a pin too far for a day out from the base is explained, not squeezed in', () => {
    const far = [...fleurieu.slice(0, 3), pin('flinders', 'Wilpena Pound', 'reserve', [138.6, -31.53])];
    const p = splitIntoDays({ ...boardBase, pins: far, prefs: withBudget(DEFAULT_PREFS, 300), mode: 'base' });
    expect(p.omitted.find((x) => x.pinId === 'flinders')!.reason).toMatch(/each way .* road trip/);
    checkDays(p, 300, 'far');
  });

  test('your own days, each planned as it is (nothing dropped from your day)', () => {
    const days = [{ id: 'd1', boardId: 'b1', label: 'Saturday', ord: 0 }, { id: 'd2', boardId: 'b1', label: 'Sunday', ord: 1 }];
    const e = (pinId: string, dayId: string | null, ord: number) => ({ boardId: 'b1', pinId, addedAt: 1, dayId, ord });
    // Saturday listed in a zig-zag order on purpose: the plan drives it in a sensible one
    const entries = [e('granite', 'd1', 0), e('willunga', 'd1', 1), e('horseshoe', 'd1', 2), e('ingalalla', 'd2', 0), e('second', 'd2', 1), e('ochre', null, 0)];
    const p = planMyDays({ ...boardBase, pins: fleurieu, prefs: withBudget(DEFAULT_PREFS, 480) }, entries, days);
    checkDays(p, 480, 'mine');
    expect(p.days.map((d) => d.label)).toEqual(['Saturday', 'Sunday']);
    expect(p.days[0].pinIds.sort()).toEqual(['granite', 'horseshoe', 'willunga']);
    const sat = p.days[0].outing.stops.map((s) => s.place.name);
    expect(sat.indexOf('Granite Island') - sat.indexOf('Horseshoe Bay')).not.toBe(2); // not Granite → Willunga → Horseshoe
  });

  test('two people bring Bali pins to one shared board, then it is split into days', () => {
    const S = require('../../core/sharedBoards') as typeof import('../../core/sharedBoards');
    // A's pins carry private notes and photos; B's include the same waterfall under another record
    const a = ['Gitgit Waterfall', 'Banyumala Waterfall', 'Kebun Raya Bali'].map((n, i) => ({ ...pinOf(n, `a${i}`), note: 'our villa is near here', photo: 'file:///a-private.jpg' }));
    const gitgitAgain: Pin = { id: 'b0', origin: 'place', createdAt: 2, place: { id: 'curated:gitgit-copy', name: 'Gitgit Waterfall', kind: 'waterfall', lonlat: [a[0].place.lonlat[0] + 0.0002, a[0].place.lonlat[1] + 0.0001] } };
    const b = [gitgitAgain, pinOf('Sekumpul Waterfall', 'b1'), pinOf('Ubud Monkey Forest', 'b2')];
    let s = S.createShared(S.EMPTY_SHARED, 'explorer-a', 'Bali 2027 together', 'sb1', 1);
    s = S.invite(s, 'explorer-a', 'sb1', 'explorer-b', 'editor');
    s = S.accept(s, 'explorer-b', 'sb1');
    let k = 0;
    s = S.addPins(s, 'explorer-a', 'sb1', a.map((p) => S.publicPin(p, 'explorer-a', `sp${++k}`, k))).state;
    const r = S.addPins(s, 'explorer-b', 'sb1', b.map((p) => S.publicPin(p, 'explorer-b', `sp${++k}`, k)));
    s = r.state;
    const board = s.boards[0];
    // one Gitgit, everyone credited for what they added, nothing private on the shared board
    expect(r.added).toBe(2);
    expect(board.pins.map((p) => p.place.name).sort()).toEqual(['Banyumala Waterfall', 'Gitgit Waterfall', 'Kebun Raya Bali', 'Sekumpul Waterfall', 'Ubud Monkey Forest']);
    expect(board.pins.filter((p) => p.addedBy === 'explorer-b').map((p) => p.place.name).sort()).toEqual(['Sekumpul Waterfall', 'Ubud Monkey Forest']);
    expect(JSON.stringify(s)).not.toMatch(/villa|a-private|note|photo/);
    // the combined pins, as days from a base in Ubud (6 h a day)
    const pins: Pin[] = board.pins.map((p) => ({ id: p.id, origin: 'place', createdAt: p.addedAt, place: p.place as Pin['place'] }));
    const plan = splitIntoDays({ boardId: 'sb1', boardName: board.name, from: UBUD, startName: 'Ubud', pins, prefs: withBudget(DEFAULT_PREFS, 360), mode: 'base' });
    report.push(`Shared Bali board (2 people, 5 places), base Ubud, 6 h days: ${plan.days.length} days, ${plan.omitted.length} left out`);
    checkDays(plan, 360, 'shared-bali');
    const placed = plan.days.flatMap((d) => d.pinIds);
    expect(placed.length + plan.omitted.length).toBe(5);
    expect(new Set(placed).size).toBe(placed.length); // nothing in two days
    expect(plan.days.length).toBeGreaterThanOrEqual(2);
  });

  test('pins from Bali: a road trip from Ubud with honest Bali drive times', () => {
    const bali = ['Banyumala Waterfall', 'Gitgit Waterfall', 'Sekumpul Waterfall', 'Ubud Monkey Forest', 'Kebun Raya Bali'].map((n, i) => pinOf(n, `bali${i}`));
    const p = splitIntoDays({ boardId: 'bali', boardName: 'Bali 2027', from: UBUD, startName: 'Ubud', pins: bali, prefs: withBudget(DEFAULT_PREFS, 360), mode: 'base' });
    report.push(`Bali board, base Ubud, 6 h days: ${p.days.length} days`);
    checkDays(p, 360, 'bali');
    expect(p.days.flatMap((d) => d.pinIds).length + p.omitted.length).toBe(5);
    expect(p.days.length).toBeGreaterThanOrEqual(2); // the north's waterfalls are a day of their own
  });
});
