import { onAccountChange } from '../state/accountChange';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { LonLat, decodePolyline, expandBBox, haversine, projectToSegment } from '../core/geo';
import { LOOP, SMALL, StreetMode, newStreets, streetLoops, thereAndBack, walkedPieces } from '../core/newStreet';
import { THEMED_KINDS } from '../core/places';
import { tileKeyFor } from '../core/roads';
import { Choice, LIT, MOVED_M, Pick, around, busy, choicesIn, chooseRoad, dayKey, evening, shareTaken } from '../core/unlit';
import { getDb, kvGet, kvSet } from '../data/db';
import { store, useApp } from '../state/store';
import { myWalks } from './closer';
import { PRIORITY, cachedTileKeys, ensureTiles, loadNetwork, tilesAround, tilesWithoutCare, yieldToUI } from './roadData';
import { exploredIdSet } from './stats';

/**
 * "Today's unlit road". Worked out on this phone from the roads it already holds; the day's road is then kept with its
 * own small picture, so for the rest of the day it needs nothing. If the square of road map somebody is standing in isn't
 * here, that one square is asked for, once a day at most, and by its square, never their position. The note (`unlit`)
 * is never uploaded or shared, and goes when the person's data does.
 */
const KEY = 'unlit';
interface Note {
  pick?: Pick;
  /** the day they said "Not today" */ no?: string;
  /** kept for this day too */ keep?: string;
  lit?: { at: number; journeyId: string; /** they have watched it light up */ seen?: boolean };
  /** the one before today's, until they have watched it light up: they may have gone late, or its roads may only have come today */ owed?: Pick;
  /** what was offered lately, so tomorrow is different */ lately?: string[];
  /** the day the one question was asked */ asked?: string;
  /** a day, and about where, nothing suited: not worked out again */ none?: string;
}
export type Unlit =
  /** `wait`: a trip is still being saved, or they went and its roads haven't arrived. Nothing is claimed until they have */
  | { state: 'dark'; pick: Pick; wait?: 'saving' | 'roads' }
  | { state: 'lit'; pick: Pick; journeyId: string; /** still to be watched */ fresh: boolean }
  | { state: 'no'; pick: Pick | null }
  /** where: nobody knows where they are. roads: no road map here yet. none: nothing here that suits */
  | { state: 'nothing'; why: 'where' | 'roads' | 'none' };

const read = () => kvGet<Note>(KEY, {});
let line: Promise<unknown> = Promise.resolve();
/** One at a time: a card and the page asking together get the same road. */
const queue = <T,>(f: () => Promise<T>): Promise<T> => { const p = line.catch(() => {}).then(f); line = p; return p; };
const change = (f: (n: Note) => Note) => queue(async () => { await kvSet(KEY, f(await read())); subs.forEach((s) => s()); });
const subs = new Set<() => void>();

/** A trip should be worked out well within this; after it, the road is simply still to do. */
const SAVING_MS = 15 * 60_000;
/** Has it been gone down since it was offered? Only a trip that is saved, with its roads, says yes. */
async function gone(p: Pick, now: number): Promise<{ at: number; journeyId: string } | 'saving' | 'roads' | null> {
  const rows = await (await getDb()).getAllAsync<{ id: string; route: string | null; ended_at: number; status: string }>(
    "SELECT id, route, ended_at, status FROM journeys WHERE user_id = ? AND status IN ('complete', 'pending', 'processing') AND ended_at >= ? ORDER BY ended_at", store.get().me.id, p.at);
  const done: LonLat[][] = [], all: LonLat[][] = [];
  let saving = false;
  for (const r of rows) {
    const lines: LonLat[][] = [];
    try { for (const e of (r.route ? JSON.parse(r.route) : []) as string[]) lines.push(decodePolyline(e)); } catch {}
    if (r.status === 'processing' && now - r.ended_at < SAVING_MS) { saving = true; continue; }
    all.push(...lines);
    if (r.status !== 'complete') continue;
    done.push(...lines);
    if (shareTaken(p.road, done, p.here) >= LIT) return { at: r.ended_at, journeyId: r.id };
  }
  return shareTaken(p.road, all, p.here) >= LIT ? 'roads' : saving ? 'saving' : null;
}
const stillThere = async (id: string) => !!(await (await getDb()).getFirstAsync('SELECT 1 AS x FROM journeys WHERE id = ?', id));

/** A checked, open place beside the way. */
function placeOnWay(way: LonLat[], within: number): string | null {
  try {
    const C = require('./catalogue') as typeof import('./catalogue'), { closureFor } = require('./closures') as typeof import('./closures');
    const xs = way.map((p) => p[0]), ys = way.map((p) => p[1]), b = expandBBox({ minLon: Math.min(...xs), minLat: Math.min(...ys), maxLon: Math.max(...xs), maxLat: Math.max(...ys) }, within);
    return C.catalogueIn([b.minLon, b.minLat, b.maxLon, b.maxLat]).find((e) => !!e.name && C.verified(e) && !THEMED_KINDS.includes(e.kind) && !closureFor(C.asPlace(e))
      && way.some((q, i) => i > 0 && projectToSegment(e.lonlat, way[i - 1], q).dist <= within))?.name ?? null;
  } catch { return null; }
}

async function pickFor(here: LonLat, now: number, lately: string[], ask: () => Promise<boolean>): Promise<Pick | 'roads' | 'none'> {
  const day = dayKey(now), home = tileKeyFor(here[0], here[1]), allowUnsealed = store.get().settings.allowUnsealed, late = evening(here, now);
  if (!(await cachedTileKeys([home])).size || (await tilesWithoutCare([home])).length) {
    const force = (await cachedTileKeys([home])).size > 0; // saved before the app looked at who a road is for
    if (await ask()) await ensureTiles([home], undefined, 1, force, PRIORITY.normal);
    if (!(await cachedTileKeys([home])).size) return 'roads';
  }
  // on foot first; by car where there's no nice walk, or once the sun is down
  const modes: StreetMode[] = late ? ['drive', 'walk'] : ['walk', 'drive'];
  const unsure = (await tilesWithoutCare([home])).length > 0;
  for (const mode of modes) {
    const keys = tilesAround(here, LOOP[mode].reach + 200), have = await cachedTileKeys(keys), net = await loadNetwork(keys.filter((k) => have.has(k)));
    await yieldToUI();
    const done = await exploredIdSet([store.get().me.id]);
    for (const id of walkedPieces(net, await myWalks(expandBBox({ minLon: here[0], minLat: here[1], maxLon: here[0], maxLat: here[1] }, LOOP[mode].reach)))) done.add(id);
    const dirt = allowUnsealed && !late; // no dirt roads in the dark
    const past = (c: Choice) => ({ ...c, past: placeOnWay(c.trip.line, mode === 'walk' ? 60 : 120) });
    const find = async (size: typeof SMALL | undefined, not: readonly string[]) => {
      const list: Choice[] = choicesIn(await streetLoops(net, here, done, mode, { allowUnsealed: dirt, limit: 8, size, breathe: yieldToUI }), here), news = (l: Choice[]) => l.filter((c) => !not.includes(c.street.name) && !(size && busy(c)));
      let more = 0, tried = 0;
      if (news(list).length < 3) for (const s of newStreets(net, here, done, mode, dirt, 60)) {
        if (not.includes(s.name) || list.some((c) => c.street.name === s.name)) continue;
        if (more >= 5 || tried++ >= 30) break;
        await yieldToUI();
        const t = thereAndBack(net, here, s.name, done, mode, dirt, size), c = t && choicesIn([t], here, false).find((x) => x.street.name === s.name);
        if (c && !(size && busy(c))) { list.push(c); more++; }
      }
      return news(list).map(past);
    };
    // an everyday size first, even one from a fortnight ago; the long way round only when there is nothing smaller
    const sizes = mode === 'walk' ? [[SMALL, lately], [SMALL, lately.slice(-14)], [undefined, lately], [SMALL, []], [undefined, []]] as const : [[undefined, lately], [undefined, []]] as const;
    for (const [size, not] of sizes) {
      const c = chooseRoad(await find(size, not), day, []);
      if (!c) continue;
      const x = { here, line: c.trip.line, road: c.street.parts! };
      return { day, at: now, mode, name: c.street.name, loop: c.loop, ...x, meters: c.trip.meters, minutes: c.trip.minutes, past: c.past ?? null, ...around(net, x, done) };
    }
  }
  return unsure ? 'roads' : 'none';
}

const OWED_MS = 3 * 86_400_000;
const said = (n: Note): Unlit => (n.lit ? { state: 'lit', pick: n.pick!, journeyId: n.lit.journeyId, fresh: !n.lit.seen } : { state: 'dark', pick: n.pick! });
/**
 * Today's road. `here` may be missing: one already picked today still shows. `again`: somebody pressed "Try again", so
 * the road map may be asked for once more.
 */
export const unlitToday = (here: LonLat | null, { now = Date.now(), again = false }: { now?: number; again?: boolean } = {}): Promise<Unlit> => queue(async (): Promise<Unlit> => {
  const day = dayKey(now);
  let n = await read(), p = n.pick;
  const save = async (x: Note) => { n = x; await kvSet(KEY, x); };
  // kept from yesterday
  if (p && p.day !== day && n.keep === day && !n.lit) { p = { ...p, day }; await save({ ...n, pick: p, keep: undefined }); }
  const today = p?.day === day;
  if (n.lit && !(await stillThere(n.lit.journeyId))) await save({ ...n, lit: undefined }); // the trip was deleted
  // one from before, lit since they last looked: theirs to watch first
  let owed: Pick | undefined;
  for (const x of [today || n.lit?.seen ? undefined : p, n.owed]) {
    if (!x || now - x.at >= OWED_MS) continue;
    const l = await gone(x, now);
    if (l && typeof l === 'object') return { state: 'lit', pick: x, journeyId: l.journeyId, fresh: true };
    if (l || !owed) owed = x; // one they went down comes before one they didn't
  }
  let wait: 'saving' | 'roads' | undefined;
  if (p && today && !n.lit) { const l = await gone(p, now); if (l && typeof l === 'object') await save({ ...n, lit: l, no: undefined }); else wait = l ?? undefined; }
  if (today && n.lit) return said(n);
  if (p && today && (wait === 'roads' || (wait && n.no !== day))) return { state: 'dark', pick: p, wait };
  if (n.no === day) return { state: 'no', pick: today ? p! : null };
  if (p && today && !(here && haversine(here, p.here) > MOVED_M)) return said(n);
  if (!here) return { state: 'nothing', why: 'where' };
  const spot = `${day} ${here[0].toFixed(2)} ${here[1].toFixed(2)} ${store.get().settings.allowUnsealed}`;
  if (n.none === spot && !again) return { state: 'nothing', why: 'none' };
  const made = await pickFor(here, now, n.lately ?? [], async () => {
    if (n.asked === day && !again) return false;
    await save({ ...n, asked: day });
    return true;
  });
  if (typeof made === 'string') { if (made === 'none') await save({ ...n, none: spot }); return { state: 'nothing', why: made }; }
  await save({ pick: made, owed: owed ?? (today && !n.lit ? p : undefined), asked: n.asked, lately: [...(n.lately ?? []).filter((x) => x !== made.name), made.name].slice(-30) });
  return said(n);
});
/** Not today, and nothing more said about it. */
export const notToday = (now = Date.now()) => change((n) => ({ ...n, no: dayKey(now) }));
export const showAgain = () => change((n) => ({ ...n, no: undefined }));
/** The same road tomorrow, in daylight. */
export const keepForTomorrow = (now = Date.now()) => { const d = new Date(now); d.setDate(d.getDate() + 1); return change((n) => ({ ...n, keep: dayKey(d.getTime()), no: dayKey(now) })); };
export const keptForTomorrow = async (now = Date.now()) => { const k = (await read()).keep; return !!k && k > dayKey(now); };
export const watched = (x: { pick: Pick; journeyId: string }) => change((n) => ({ ...n,
  ...(n.owed?.at === x.pick.at ? { owed: undefined } : {}), ...(n.pick?.at === x.pick.at ? { lit: { at: n.lit?.at ?? x.pick.at, journeyId: x.journeyId, seen: true } } : {}) }));

/** The last answer, so the page opens straight onto the road the row on Home was showing. Checked again straight after. */
let last: { key: string; u: Unlit } | null = null;
onAccountChange(() => { last = null; subs.forEach((s) => s()); });
const keyNow = () => `${dayKey(Date.now())} ${store.get().me.id}`;
export const look = async (here: LonLat | null, o?: { again: boolean }) => { const key = keyNow(), u = await unlitToday(here, o); last = { key, u }; return u; };
export const shownNow = (): Unlit | null => (last?.key === keyNow() && (last.u.state === 'dark' || last.u.state === 'lit') ? last.u : null);

/** Nothing to say yet: it isn't known where they are, or it is and the road for there is still being picked. Never "nothing" in between. */
export const stillFinding = (u: Unlit | null, looked: boolean, here: LonLat | null) => !u || (u.state === 'nothing' && u.why === 'where' && (!looked || !!here));

/** Today's road for a card or a page: looked at again after each trip, when the app comes back, and on a new day. */
export function useUnlit(here: LonLat | null): { today: Unlit | null; again: () => void } {
  const version = useApp((s) => s.dataVersion), busy = useApp((s) => !!s.recording), at = here ? `${here[0].toFixed(2)},${here[1].toFixed(2)}` : '';
  const [today, setToday] = useState<Unlit | null>(shownNow), [n, setN] = useState(0);
  useEffect(() => {
    const on = () => setN((x) => x + 1), sub = AppState.addEventListener('change', (s) => { if (s === 'active') on(); });
    subs.add(on);
    return () => { subs.delete(on); sub.remove(); };
  }, []);
  useEffect(() => {
    let live = true;
    // once the page itself is drawn
    const job = setTimeout(() => { look(here).then((u) => { if (live) setToday(u); }).catch(() => {}); }, 300);
    return () => { live = false; clearTimeout(job); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, version, busy, n]);
  const again = useCallback(() => { setToday(null); look(here, { again: true }).then(setToday).catch(() => setToday({ state: 'nothing', why: 'roads' })); }, [at]);
  return { today, again };
}
