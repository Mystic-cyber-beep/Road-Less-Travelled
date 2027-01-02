import { DIET_TAGS, Diet, EatPart, Eats, canAll, dietLine, dietTags, eatsOf, mapNeeds } from '../core/eat';
import { LonLat, haversine } from '../core/geo';
import { NEAR, Near } from '../core/nearWords';
import { foldName } from '../core/placeMatch';
import { getDb, kvGet, kvSet } from '../data/db';
import { catalogueIn } from './catalogue';
import type { Place } from './geocode';
import { foodNeeds } from './foodNeeds';
import { RoadsBusy, overpassRequest } from './roadData';

/**
 * "Petrol", "toilets", "coffee near me": what the map has close by, nearest first.
 *
 * The road-map server is asked about whole squares of the map, never about a point, and the phone works out what
 * is nearest. At most two requests for one search. What a day out can turn on (petrol, toilets, water, a
 * chemist, a hospital, a charger) is asked for together and kept, so it is there with no reception and the phone
 * holds no record of which was looked for. Everything else is remembered only while the app is open.
 *
 * Somewhere to eat: the same questions are asked of the map whatever somebody can eat, set or not, and the phone chooses from
 * the answer. So neither the question nor how many there are tells anybody anything about them.
 */
export interface NearPlace extends Place { near: true; distance: number; /** somewhere to eat: what the map has of it, which part of the list it belongs to, and what it says of their needs */ eats?: Eats; part?: EatPart; says?: string }
export interface NearFound {
  list: NearPlace[];
  /** everything there is this far out has been looked at, in metres */
  reach: number;
  /** the map couldn't be asked: what's listed was kept from before, or came with the app */
  offline: boolean;
  /** it is there and too busy to answer, which isn't want of reception */
  busy?: boolean;
  /** somewhere to eat: their needs, and how far out the ones that say anything about food needs have been looked for */
  needs?: Diet[]; said?: number;
}
/** [category, name, lon, lat, detail, osm, somewhere to eat] */
type Kept = [string, string, number, number, string, string, Eats?];
interface Block { box: [number, number, number, number]; /** and this far, those that say something about food needs */ said?: Block['box']; at: number; list: Kept[] }

const FRESH = 30 * 86_400_000, MOST = 3000, KEEP = 24, LIST = 12;
const SMALL = 0.05, USUAL = 0.1, WIDE = 0.3;
const mem = new Map<string, Block>(), coming = new Map<string, Promise<Block | null>>();
const INDEX = 'near:blocks';
const NEEDED = NEAR.filter((k) => k.needed);
export const forgetNearby = () => { mem.clear(); coming.clear(); };

/** The square someone is in and its neighbours: `side` degrees each, so at least one whole square in every direction. One square alone where there's too much. */
export function blockAt([lon, lat]: LonLat, side: number, alone = false): { key: string; box: Block['box'] } {
  const x = Math.floor(lon / side), y = Math.floor(lat / side), m = alone ? 0 : 1, r = (v: number) => Math.round(v * 1e6) / 1e6;
  return { key: `${side}${alone ? 'a' : ''}_${x}_${y}`, box: [r((x - m) * side), r((y - m) * side), r((x + 1 + m) * side), r((y + 1 + m) * side)] };
}
/** Few places say anything about food needs, so those are asked for further out, all of them and for everybody. */
const SAYS = `[~"^diet:(${DIET_TAGS.join('|')})$"~"."]`;
export function nearQuery(cats: Near[], box: Block['box'], said?: Block['box']): string {
  const lines = ([w, s, e, n]: Block['box'], more = '') => cats.flatMap((c) => c.tags.map((t) => `  nwr${t}${more}(${s},${w},${n},${e});`));
  return `[out:json][timeout:25];\n(\n${[...lines(box), ...(said ? lines(said, SAYS) : [])].join('\n')}\n);\nout center tags ${MOST};`;
}
/** How far from here to the nearest edge of what was looked at. */
function edge(p: LonLat, [w, s, e, n]: Block['box']): number {
  const k = 111_320 * Math.max(0.05, Math.cos((p[1] * Math.PI) / 180));
  return Math.max(0, Math.min((p[0] - w) * k, (e - p[0]) * k, (p[1] - s) * 110_574, (n - p[1]) * 110_574));
}

const holds = (tags: Record<string, string>, filter: string) => [...filter.matchAll(/\["([^"]+)"(?:(=|~|!~)"([^"]*)")?\]/g)].every(([, k, op, v]) =>
  !op ? tags[k] != null : op === '=' ? tags[k] === v : op === '~' ? tags[k] != null && new RegExp(v).test(tags[k]) : tags[k] == null || !new RegExp(v).test(tags[k]));
function read(json: any, cats: Near[]): Kept[] {
  const out: Kept[] = [];
  for (const el of json?.elements ?? []) {
    const t: Record<string, string> = el.tags ?? {}, lon = el.lon ?? el.center?.lon, lat = el.lat ?? el.center?.lat;
    if (typeof lon !== 'number' || typeof lat !== 'number') continue;
    for (const c of cats) {
      if (!c.tags.some((f) => holds(t, f))) continue;
      const street = t['addr:street'] ? [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ') : '';
      const says = [street, t['addr:suburb'] ?? t['addr:city'], !c.eat && t.opening_hours === '24/7' ? 'Open 24 hours by the map' : '', c.id === 'toilets' && t.wheelchair === 'yes' ? 'Wheelchair access' : '', t.fee === 'yes' ? 'There’s a fee' : ''];
      const k: Kept = [c.id, (t.name || t.brand || t.operator && `${c.one}, ${t.operator}` || c.one).slice(0, 80), Math.round(lon * 1e6) / 1e6, Math.round(lat * 1e6) / 1e6, says.filter(Boolean).join(' · ').slice(0, 120), `${String(el.type ?? 'n')[0]}${el.id}`];
      if (c.eat) { const e = eatsOf(t); if (!t.name && !t.brand && !t.operator) { e.unnamed = true; k[1] = `${e.is}, no name on the map`; } k.push(e); }
      out.push(k);
    }
  }
  return out;
}

async function kept(): Promise<Record<string, number>> { return (await kvGet<Record<string, number>>(INDEX, {}).catch(() => ({}))) ?? {}; }
async function keep(key: string, b: Block) {
  const all = { ...(await kept()), [key]: b.at }, old = Object.keys(all).sort((x, y) => all[y] - all[x]).slice(KEEP);
  await kvSet(`near:b:${key}`, b);
  for (const k of old) { delete all[k]; await (await getDb()).runAsync('DELETE FROM kv WHERE k = ?', `near:b:${k}`); }
  await kvSet(INDEX, all);
}
/** Ask the map about a block, once however many are waiting for it. Null when there's too much in it to send whole. */
function ask(cats: Near[], id: string, at: LonLat, side: number, alone: boolean, needed: boolean): Promise<Block | null> {
  const { key, box } = blockAt(at, side, alone), name = `${id}:${key}`, said = cats.some((c) => c.eat) && side < WIDE ? blockAt(at, alone ? SMALL : WIDE).box : undefined;
  const on = coming.get(name);
  if (on) return on;
  const p = (async () => {
    const json = await overpassRequest(nearQuery(cats, box, said), 20_000, 30_000);
    if ((json?.elements?.length ?? 0) >= MOST) return null;
    const b: Block = { box, ...(said ? { said } : {}), at: Date.now(), list: read(json, cats) };
    if (mem.size >= 40) mem.delete(mem.keys().next().value!);
    mem.set(name, b);
    if (needed) await keep(key, b).catch(() => {});
    return b;
  })().finally(() => coming.delete(name));
  coming.set(name, p);
  return p;
}
/** Blocks already on the phone that someone here is inside, newest first. */
async function have(what: Near, at: LonLat): Promise<Block[]> {
  const inside = (b: Block) => at[0] >= b.box[0] && at[0] <= b.box[2] && at[1] >= b.box[1] && at[1] <= b.box[3];
  const out = [...mem].filter(([k, b]) => k.startsWith(`${what.needed ? 'needed' : what.id}:`) || k.startsWith(`${what.id}:`)).map(([, b]) => b).filter(inside);
  if (what.needed) for (const k of Object.keys(await kept())) {
    if (mem.has(`needed:${k}`)) continue;
    const m = /^([\d.]+)a?_(-?\d+)_(-?\d+)$/.exec(k); // only the ones near enough are read
    if (!m || Math.abs(at[0] / Number(m[1]) - Number(m[2])) > 2.5 || Math.abs(at[1] / Number(m[1]) - Number(m[3])) > 2.5) continue;
    const b = await kvGet<Block | null>(`near:b:${k}`, null).catch(() => null);
    if (b) { mem.set(`needed:${k}`, b); if (inside(b)) out.push(b); }
  }
  return out.sort((a, b) => b.at - a.at);
}

/** Nearest first, one of each: a shop mapped as a point and as a building is one, and so are toilets side by side. */
function sort(what: Near, at: LonLat, blocks: Block[]): NearPlace[] {
  const all: NearPlace[] = blocks.flatMap((b) => b.list).filter((k) => k[0] === what.id && !k[6]?.unnamed).map(([, name, lon, lat, detail, osm]) => ({
    id: `near:${osm}`, name, detail, lonlat: [lon, lat], kind: what.id, near: true, distance: haversine(at, [lon, lat]), osm: { type: osm[0].toUpperCase(), id: Number(osm.slice(1)) },
  }));
  if (what.kinds) {
    const r = 0.6 / Math.max(0.2, Math.cos((at[1] * Math.PI) / 180));
    for (const e of catalogueIn([at[0] - r, at[1] - 0.6, at[0] + r, at[1] + 0.6])) {
      if (e.name && (what.kinds.includes(e.kind) || e.also?.some((k) => what.kinds!.includes(k)))) all.push({ id: e.id, name: e.name, detail: '', lonlat: e.lonlat as LonLat, kind: what.id, near: true, distance: haversine(at, e.lonlat as LonLat) });
    }
  }
  const out: NearPlace[] = [];
  for (const p of all.sort((a, b) => a.distance - b.distance)) {
    if (out.length >= 60) break;
    if (!out.some((x) => haversine(x.lonlat, p.lonlat) < (foldName(x.name) === foldName(p.name) ? 120 : 0) || x.osm && p.osm && x.osm.id === p.osm.id && x.osm.type === p.osm.type)) out.push(p);
  }
  return out;
}
const PICK = 12;
/**
 * Places to eat, for what somebody can eat: first those that say they can do all of it, then those that don't say, nearest
 * first in each. With nuts nobody is in the first part: those that say the rest are in one of their own, to be asked. A place with
 * no name can't be found or rung, so it is only there when it says all of it. One that says it can't is left out, also when it is on the map twice and only one of the two says so.
 */
function forNeeds(what: Near, at: LonLat, blocks: Block[], needs: Diet[]): NearPlace[] {
  const all: NearPlace[] = blocks.flatMap((b) => b.list).filter((k) => k[0] === what.id).map(([, name, lon, lat, detail, osm, eats]) => ({
    id: `near:${osm}`, name, detail, lonlat: [lon, lat] as LonLat, kind: what.id, near: true as const, distance: haversine(at, [lon, lat]), osm: { type: osm[0].toUpperCase(), id: Number(osm.slice(1)) }, eats,
  }));
  if (what.kinds) { // the app's own, so there is something with no reception
    const r = 0.3 / Math.max(0.2, Math.cos((at[1] * Math.PI) / 180));
    for (const e of catalogueIn([at[0] - r, at[1] - 0.3, at[0] + r, at[1] + 0.3])) if (e.name && what.kinds.includes(e.kind)) {
      const own = /^osm:([nwr])(\d+)$/.exec(e.id);
      if (own && all.some((p) => p.osm?.id === Number(own[2]) && p.osm.type === own[1].toUpperCase())) continue; // the map's own word is newer
      all.push({ id: e.id, name: e.name, detail: '', lonlat: e.lonlat as LonLat, kind: what.id, near: true, distance: haversine(at, e.lonlat as LonLat), eats: { is: 'Café', diet: dietTags(Object.fromEntries(Object.entries(e.info.diet ?? {}).map(([k, v]) => [`diet:${k}`, v ?? '']))), ...(e.info.hours ? { hours: e.info.hours } : {}), ...(e.info.website ? { web: e.info.website } : {}) } });
    }
  }
  all.sort((a, b) => a.distance - b.distance);
  const twin = (l: NearPlace[], p: NearPlace) => l.some((x) => x.id === p.id || haversine(x.lonlat, p.lonlat) < 120 && foldName(x.name) === foldName(p.name));
  const verdict = new Map(all.map((p) => [p, canAll(p.eats?.diet, needs)])), cant = all.filter((p) => verdict.get(p) === 'no'), out: NearPlace[][] = [];
  const says = mapNeeds(needs), nuts = says.length < needs.length, rest = new Map(all.map((p) => [p, nuts && says.length ? canAll(p.eats?.diet, says) : verdict.get(p)]));
  for (const part of needs.length ? (['yes', 'unsaid'] as const) : (['yes'] as const)) {
    const l: NearPlace[] = [];
    for (const p of all) { if (l.length >= PICK) break; if (rest.get(p) === part && !(p.eats?.unnamed && (!needs.length || verdict.get(p) !== 'yes')) && ![cant, l, ...out].some((x) => twin(x, p))) l.push(p); }
    out.push(l);
  }
  return out.flatMap((l, i) => l.map((p) => ({ ...p, ...(needs.length ? { part: i ? 'ask' as const : nuts ? 'nuts' as const : 'can' as const, says: dietLine(p.eats?.diet, needs, true) } : {}) })));
}
const enough = (l: NearPlace[], reach: number) => l.filter((p) => p.distance <= reach).length >= 3;

/** What the phone already has, at once, with nothing asked of anyone. */
export async function nearKept(what: Near, at: LonLat): Promise<NearFound> {
  const b = await have(what, at);
  return answer(what, at, b, b, false);
}
/** The list, and how far it looked. Somebody's food needs come in here, after everything has been asked. */
async function answer(what: Near, at: LonLat, blocks: Block[], looked: Block[], offline: boolean, busy = false): Promise<NearFound> {
  const reach = Math.max(0, ...looked.map((x) => edge(at, x.box))), rest = { reach, offline, ...(busy ? { busy } : {}) };
  if (!what.eat) return { list: sort(what, at, blocks).slice(0, LIST), ...rest };
  const needs = await foodNeeds();
  return { list: forNeeds(what, at, blocks, needs), ...rest, needs, said: Math.max(0, ...looked.map((x) => edge(at, x.said ?? x.box))) };
}

export async function findNear(what: Near, at: LonLat, stop?: AbortSignal): Promise<NearFound> {
  const here = () => { if (stop?.aborted) throw new Error('Search stopped'); };
  let blocks = await have(what, at);
  const fresh = () => blocks.filter((b) => Date.now() - b.at < FRESH), reachOf = (l: Block[]) => Math.max(0, ...l.map((x) => edge(at, x.box)));
  here();
  const good = fresh();
  if (good.length && (enough(sort(what, at, good), reachOf(good)) || good.some((b) => b.box[2] - b.box[0] > 0.8))) return answer(what, at, good, good, false);
  let asked = 0, offline = false, busy = false;
  try {
    // close by first, unless that has been looked at already
    const near = what.dense ? SMALL : USUAL;
    if (!good.some((b) => edge(at, b.box) > near * 80_000)) {
      asked++;
      let b = await (what.needed ? ask(NEEDED, 'needed', at, near, false, true) : ask([what], what.id, at, near, false, false));
      here();
      if (!b) { asked++; b = await ask([what], what.id, at, SMALL, true, false); if (!b) throw new Error('Too many to send'); } // a very big city
      if (b) blocks = [b, ...blocks];
    }
    here();
    if (asked < 2 && !enough(sort(what, at, fresh()), reachOf(fresh()))) {
      const b = await (what.needed ? ask(NEEDED, 'needed', at, WIDE, false, true) : ask([what], what.id, at, WIDE, false, false));
      if (b) blocks = [b, ...blocks];
    }
  } catch (e) { if (stop?.aborted) throw e; offline = true; busy = e instanceof RoadsBusy; }
  here();
  return answer(what, at, blocks, offline ? blocks : fresh(), offline, busy);
}
