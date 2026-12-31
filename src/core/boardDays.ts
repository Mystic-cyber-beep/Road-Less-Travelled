import { LonLat, haversine } from './geo';
import {
  Outing, OutingCandidate, OutingPrefs, OutingStop, bestOrder, budgetMinutes, cautionsFor, fmtBudget, fmtDuration, legEstimate, recompute,
  sameStop, stayFor, whyGo,
} from './outings';
import { BoardDay, BoardEntry, Omitted, Pin, itinerary, pinAsPlace, pinLabel, samePinPlace } from './pins';

/**
 * A holiday board as days: the board's pins (or the ones you ticked) shared out into days that each
 * fit the time you have per day, every day a real outing with its stops in driving order and the
 * drive between them. Two ways to travel:
 *  - base:     you stay in one place (the board's start, a hotel town): each day goes out and back
 *  - roadtrip: you move on each day: a day ends where you'll spend the night (its last stop), the next
 *              day starts there, and the last day ends at the finish (or back at the start)
 * Or, when you've already arranged days on the board yourself, each of YOUR days planned as it is.
 * Times are the planner's straight-line estimates (outings.legEstimate). Nothing is invented to fill a
 * day, and a pin that doesn't fit is listed with the reason. Pure: storage is in services/boardDays.ts.
 */

export type DaysMode = 'base' | 'roadtrip';

export interface DaysInput {
  boardId: string;
  boardName: string;
  from: LonLat;
  startName: string;
  /** the pin the trip starts at (it's the start, not a stop) */
  startPinId?: string;
  /** road trips: where the last day ends (leave out to end back at the start) */
  finish?: { lonlat: LonLat; name: string };
  pins: Pin[];
  /** the time budget is the time EACH day */
  prefs: OutingPrefs;
  mode: DaysMode;
  /** at most this many days (default 14) */
  maxDays?: number;
}

export interface PlannedDay {
  /** "Day 1", or the board's own day label */
  label: string;
  /** the board day it came from (your own days) */
  dayId?: string;
  outing: Outing;
  /** pins in the day, in driving order */
  pinIds: string[];
  /** where the day starts (the base, or where the night before was spent) */
  from: LonLat;
  startName: string;
  /** a road-trip day whose one drive alone is longer than the time you have each day */
  long?: boolean;
}

export interface DaysPlan {
  days: PlannedDay[];
  omitted: Omitted[];
  perDayMin: number;
  mode: DaysMode | 'mine';
  /** plain words when nothing fits */
  note?: string;
  /** whole trip: every day's estimate added up */
  totalMin: number;
  totalKm: number;
}

const MAX_DAYS = 14;
const asCandidate = (p: Pin): OutingCandidate => ({ ...pinAsPlace(p), exploredKmNear: 0, ...(p.arrival ? { curated: { access: '', arrival: p.arrival } } : {}) });

/** Pins that can be a stop: not the start, not a shared route or scenic drive, not the same place twice. */
function usablePins(input: Pick<DaysInput, 'pins' | 'startPinId'>): { pool: Pin[]; omitted: Omitted[] } {
  const pool: Pin[] = [], omitted: Omitted[] = [];
  for (const p of input.pins) {
    if (p.id === input.startPinId) continue;
    if (p.origin === 'route') { omitted.push({ pinId: p.id, name: pinLabel(p), reason: 'A shared route: open it to follow its own stops' }); continue; }
    if (p.place.kind === 'scenic') { omitted.push({ pinId: p.id, name: pinLabel(p), reason: 'A scenic drive: open it on the map to drive it' }); continue; }
    const twin = pool.find((q) => samePinPlace(q.place, p.place) || sameStop(pinAsPlace(q), pinAsPlace(p)));
    if (twin) { omitted.push({ pinId: p.id, name: pinLabel(p), reason: `The same place as ${pinLabel(twin)}: planned once` }); continue; }
    pool.push(p);
  }
  return { pool, omitted };
}

function stopFor(p: Pin, prefs: OutingPrefs, main: boolean): OutingStop {
  const c = asCandidate(p);
  return { place: c, visitMin: stayFor(c, prefs, main), legKm: 0, legMin: 0, main, why: whyGo(c, prefs).slice(0, 2), cautions: cautionsFor(c, prefs) };
}

/** The destination of a day: its furthest stop from where the day starts (full time there); the rest are stops on the way. */
function withMain(stops: OutingStop[], from: LonLat, pins: Map<string, Pin>, prefs: OutingPrefs): OutingStop[] {
  if (!stops.length) return stops;
  const far = stops.reduce((m, s) => (haversine(from, s.place.lonlat) > haversine(from, m.place.lonlat) ? s : m), stops[0]);
  return stops.map((s) => {
    const want = s === far;
    return s.main === want ? s : stopFor(pins.get(s.place.id)!, prefs, want);
  });
}

function dayOuting(input: Pick<DaysInput, 'boardId' | 'boardName'>, label: string, from: LonLat, startName: string, stops: OutingStop[], to: LonLat, finish: { lonlat: LonLat; name: string } | undefined, budget: number): Outing {
  const r = recompute(from, stops, to);
  return {
    id: `board:${input.boardId}:${label}:${r.stops.map((s) => s.place.id).join('+')}`,
    title: `${label}: ${input.boardName}`,
    style: `From your board · ${r.stops.length} pin${r.stops.length === 1 ? '' : 's'}`,
    ...r, budgetMin: budget, newRoads: 'familiar', score: 0, startName, boardId: input.boardId,
    ...(finish ? { finish, directMin: legEstimate(from, finish.lonlat).min } : {}),
  };
}

/** Index pins by every id a stop can carry (its place id). */
const byPlaceId = (pins: Pin[]) => new Map(pins.map((p) => [p.place.id, p]));

function totals(days: PlannedDay[]) {
  return { totalMin: days.reduce((m, d) => m + d.outing.totalMin, 0), totalKm: days.reduce((m, d) => m + d.outing.totalKm, 0) };
}

/**
 * Share the pins out into days that each fit the time per day. Base: the day's seed is the furthest
 * pin still to place, and the pins that add the least time join it while the day still fits, so each
 * day keeps to one area. Road trip: the pins in travelling order (along the way to the finish, or a
 * nearest-first loop), cut into days as the time runs out; each night is spent at the day's last stop.
 */
export function splitIntoDays(input: DaysInput): DaysPlan {
  const budget = budgetMinutes(input.prefs);
  const prefs: OutingPrefs = { ...input.prefs, newRoads: false };
  const maxDays = Math.max(1, Math.min(MAX_DAYS, input.maxDays ?? MAX_DAYS));
  const { pool, omitted } = usablePins(input);
  const pins = byPlaceId(pool);
  const days: PlannedDay[] = [];
  const mode = input.mode;

  if (mode === 'base') {
    const rest: Pin[] = [];
    for (const p of pool) {
      const solo = recompute(input.from, [stopFor(p, prefs, true)]);
      if (solo.totalMin <= budget) { rest.push(p); continue; }
      const each = legEstimate(input.from, p.arrival ?? p.place.lonlat).min;
      omitted.push({ pinId: p.id, name: pinLabel(p), reason: `About ${fmtDuration(each)} each way from ${input.startName}: more than a ${fmtBudget(budget)} day there and back. Plan it as a road trip, or a night nearer` });
    }
    const groups: Pin[][] = [];
    while (rest.length && groups.length < maxDays) {
      const seed = rest.reduce((m, p) => (haversine(input.from, p.place.lonlat) > haversine(input.from, m.place.lonlat) ? p : m), rest[0]);
      rest.splice(rest.indexOf(seed), 1);
      let stops = [stopFor(seed, prefs, true)];
      for (;;) {
        // the pin nearest the day's places that still fits: one area a day
        let best: { p: Pin; stops: OutingStop[]; d: number } | null = null;
        for (const p of rest) {
          const d = Math.min(...stops.map((s) => haversine(s.place.lonlat, p.place.lonlat)));
          if (best && d >= best.d) continue;
          const tryStops = withMain(bestOrder(input.from, [...stops, stopFor(p, prefs, false)]), input.from, pins, prefs);
          if (recompute(input.from, tryStops).totalMin <= budget) best = { p, stops: tryStops, d };
        }
        if (!best) break;
        stops = best.stops;
        rest.splice(rest.indexOf(best.p), 1);
      }
      groups.push(stops.map((s) => pins.get(s.place.id)!));
    }
    // then tidy: move a pin to another day, or swap two, when the days still fit and take less time
    // in all (two places 5 km apart end up on one day rather than two long drives)
    const dayMin = (g: Pin[]) => (g.length ? recompute(input.from, withMain(bestOrder(input.from, g.map((p) => stopFor(p, prefs, false))), input.from, pins, prefs)).totalMin : 0);
    for (let pass = 0, moved = true; moved && pass < 20; pass++) {
      moved = false;
      for (let a = 0; a < groups.length; a++) for (const p of [...groups[a]]) {
        for (let b = 0; b < groups.length; b++) {
          if (a === b || !groups[a].includes(p)) continue;
          const fromA = groups[a].filter((q) => q !== p), toB = [...groups[b], p];
          const after = dayMin(toB);
          const before = dayMin(groups[a]) + dayMin(groups[b]);
          if (after <= budget && dayMin(fromA) + after < before - 1) { groups[a] = fromA; groups[b] = toB; moved = true; continue; }
          // or swap it with one of that day's pins
          for (const q of groups[b]) {
            const a2 = [...fromA, q], b2 = groups[b].filter((x) => x !== q).concat(p);
            const ma = dayMin(a2), mb = dayMin(b2);
            if (ma <= budget && mb <= budget && ma + mb < before - 1) { groups[a] = a2; groups[b] = b2; moved = true; break; }
          }
        }
      }
    }
    for (const g of groups.filter((x) => x.length)) {
      const stops = withMain(bestOrder(input.from, g.map((p) => stopFor(p, prefs, false))), input.from, pins, prefs);
      const label = `Day ${days.length + 1}`;
      const outing = dayOuting(input, label, input.from, input.startName, stops, input.from, undefined, budget);
      days.push({ label, outing, pinIds: outing.stops.map((s) => pins.get(s.place.id)!.id), from: input.from, startName: input.startName });
    }
    for (const p of rest) omitted.push({ pinId: p.id, name: pinLabel(p), reason: `Didn’t fit in ${maxDays} days of ${fmtBudget(budget)}: allow more days or more time each day` });
    // nearer days first reads better: order days by where they go, clockwise from north
    days.sort((a, b) => bearing(input.from, centre(a)) - bearing(input.from, centre(b)));
    days.forEach((d, i) => relabel(d, `Day ${i + 1}`, input));
  } else {
    // travelling order: along the way to the finish, or a nearest-first loop that comes back
    const end = input.finish?.lonlat ?? input.from;
    const ordered = travelOrder(input.from, input.finish?.lonlat ?? null, pool);
    const endName = input.finish?.name ?? input.startName;
    let cur = input.from, curName = input.startName, i = 0, atEnd = false;
    while (i < ordered.length && days.length < maxDays) {
      // as many pins as fit today, ending the night at the last one; the day with the last pin also
      // drives on to the finish when that still fits (otherwise the drive there is a day of its own)
      let take = 0;
      atEnd = false;
      for (let k = i + 1; k <= ordered.length; k++) {
        const raw = ordered.slice(i, k).map((p) => stopFor(p, prefs, false));
        const stops = withMain(k === ordered.length ? bestOrder(cur, raw, end) : raw, cur, pins, prefs);
        const last = ordered[k - 1].place.lonlat;
        if (k === ordered.length && recompute(cur, stops, end).totalMin <= budget) { take = k - i; atEnd = true; }
        else if (recompute(cur, stops, last).totalMin <= budget) take = k - i;
        else break;
      }
      const long = take === 0;
      if (long) take = 1; // one drive longer than the day: a travel day, said plainly rather than hidden
      const k = i + take;
      if (long && k === ordered.length && haversine(ordered[i].place.lonlat, end) <= 1500) atEnd = true;
      const dayPins = ordered.slice(i, k);
      let stops = dayPins.map((p) => stopFor(p, prefs, false));
      stops = atEnd ? bestOrder(cur, stops, end) : stops;
      stops = withMain(stops, cur, pins, prefs);
      const lastStop = stops[stops.length - 1].place;
      const label = `Day ${days.length + 1}`;
      const finish = atEnd ? { lonlat: end, name: endName } : { lonlat: lastStop.lonlat, name: `Overnight near ${lastStop.name}` };
      const o = dayOuting(input, label, cur, curName, stops, finish.lonlat, finish, budget);
      days.push({ label, outing: o, pinIds: o.stops.map((s) => pins.get(s.place.id)!.id), from: cur, startName: curName, ...(o.totalMin > budget ? { long: true } : {}) });
      cur = atEnd ? end : lastStop.lonlat; curName = atEnd ? endName : lastStop.name ?? 'the last stop'; i = k;
    }
    // every pin placed, and the drive to the finish (or home) still to come: a travel day
    if (i >= ordered.length && days.length && !atEnd && haversine(cur, end) > 1500 && days.length < maxDays) {
      const label = `Day ${days.length + 1}`;
      const o: Outing = { ...dayOuting(input, label, cur, curName, [], end, { lonlat: end, name: endName }, budget), style: 'Travel day' };
      days.push({ label, outing: o, pinIds: [], from: cur, startName: curName, ...(o.totalMin > budget ? { long: true } : {}) });
    }
    for (const p of ordered.slice(i)) omitted.push({ pinId: p.id, name: pinLabel(p), reason: `Didn’t fit in ${maxDays} days of ${fmtBudget(budget)}: allow more days or more time each day` });
  }

  const note = days.length ? undefined : pool.length ? `None of these pins fits in a ${fmtBudget(budget)} day from ${input.startName}. Allow more time each day, or start somewhere closer.` : 'Choose at least one pin to plan with.';
  return { days, omitted, perDayMin: budget, mode, ...(note ? { note } : {}), ...totals(days) };
}

/**
 * Your own days (the board's itinerary), each planned as an outing: its pins in the best driving
 * order from the start and back (or on to the finish on the last day). Days you haven't filled are
 * left out; a day longer than the time you have says so (nothing is dropped from YOUR day).
 */
export function planMyDays(input: Omit<DaysInput, 'mode' | 'maxDays'>, entries: BoardEntry[], boardDays: BoardDay[]): DaysPlan {
  const budget = budgetMinutes(input.prefs);
  const prefs: OutingPrefs = { ...input.prefs, newRoads: false };
  const { pool, omitted } = usablePins(input);
  const pins = byPlaceId(pool);
  const byId = new Map(pool.map((p) => [p.id, p]));
  const it = itinerary(entries.filter((e) => e.boardId === input.boardId), boardDays.filter((d) => d.boardId === input.boardId));
  const filled = it.days.filter((g) => g.entries.some((e) => byId.has(e.pinId)));
  const days: PlannedDay[] = [];
  filled.forEach((g, n) => {
    const dayPins = g.entries.map((e) => byId.get(e.pinId)).filter((p): p is Pin => !!p);
    const finish = n === filled.length - 1 ? input.finish : undefined;
    const to = finish?.lonlat ?? input.from;
    const stops = withMain(bestOrder(input.from, dayPins.map((p) => stopFor(p, prefs, false)), to), input.from, pins, prefs);
    const label = g.day!.label;
    const o = dayOuting(input, label, input.from, input.startName, stops, to, finish, budget);
    days.push({ label, dayId: g.day!.id, outing: o, pinIds: o.stops.map((s) => pins.get(s.place.id)!.id), from: input.from, startName: input.startName, ...(o.totalMin > budget ? { long: true } : {}) });
  });
  const note = days.length ? undefined : 'None of the chosen pins is on one of your days yet. Split into days, or add days in the Itinerary.';
  return { days, omitted, perDayMin: budget, mode: 'mine', ...(note ? { note } : {}), ...totals(days) };
}

/** Pins in travelling order: by how far along the way to the finish they are, or a nearest-first loop from the start. */
export function travelOrder(from: LonLat, finish: LonLat | null, pins: Pin[]): Pin[] {
  if (finish && haversine(from, finish) > 1500) {
    const lat0 = (from[1] * Math.PI) / 180;
    const x = (q: LonLat) => [(q[0] - from[0]) * Math.cos(lat0), q[1] - from[1]];
    const [bx, by] = x(finish);
    const L2 = bx * bx + by * by || 1;
    return [...pins].sort((a, b) => { const [ax, ay] = x(a.place.lonlat), [cx, cy] = x(b.place.lonlat); return (ax * bx + ay * by) / L2 - (cx * bx + cy * by) / L2; });
  }
  const out: Pin[] = [], rest = [...pins];
  let cur = from;
  while (rest.length) {
    const next = rest.reduce((m, p) => (haversine(cur, p.place.lonlat) < haversine(cur, m.place.lonlat) ? p : m), rest[0]);
    out.push(next); rest.splice(rest.indexOf(next), 1); cur = next.place.lonlat;
  }
  return out;
}

const centre = (d: PlannedDay): LonLat => {
  const pts = d.outing.stops.map((s) => s.place.lonlat);
  return pts.length ? [pts.reduce((m, p) => m + p[0], 0) / pts.length, pts.reduce((m, p) => m + p[1], 0) / pts.length] : d.from;
};
const bearing = (a: LonLat, b: LonLat) => (Math.atan2(b[0] - a[0], b[1] - a[1]) + 2 * Math.PI) % (2 * Math.PI);
function relabel(d: PlannedDay, label: string, input: Pick<DaysInput, 'boardId' | 'boardName'>) {
  d.label = label;
  d.outing = { ...d.outing, id: `board:${input.boardId}:${label}:${d.outing.stops.map((s) => s.place.id).join('+')}`, title: `${label}: ${input.boardName}` };
}
