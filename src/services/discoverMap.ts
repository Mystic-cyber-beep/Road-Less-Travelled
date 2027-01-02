import { firstLine, needsBoat } from '../core/closer';
import { upToFive } from '../core/driveEstimate';
import { needs4wd } from '../core/gemFit';
import { LonLat, haversine } from '../core/geo';
import { legEstimate } from '../core/outings';
import { Place, PlaceKind, THEMED_KINDS, whyGo } from '../core/places';
import { viewOf } from '../core/tripStory';
import { fmtKm } from '../core/units';
import { idsOf, mergeSteps } from '../core/canonical';
import { Steps } from '../core/bySteps';
import { dayOf } from '../core/deck';
import { kvGet } from '../data/db';
import { changeHeld, holder } from './heldSetting';
import { store } from '../state/store';
import { asPlace, catalogue, catalogueIn, catalogueSameAs, regionLabel, visitNote, visitWalk } from './catalogue';
import { Closer, beenNear } from './closer';
import { ClosedInfo, closureFor } from './closures';
import { arrivalFor, asCuratedPlace, curatedDestinations, curatedFor, driveTo, plannerNote } from './curation';
import { seaLineFor } from './seaNote';
import { Discover, awayWords, discoverPicks, goodPhoto, tellPick } from './discoverPicks';
import { scenicPlaces } from './outings';
import { GalleryPhoto, fileKey, goodPhotos } from './placeGallery';
import { inSteps } from './pauses';
import type { FoundPlace } from './placeSearch';
import { boxAround } from './places';
import { loadReports } from './placeReports';
import { checkedVerdict, verdictFor } from './recommend';

/**
 * What stands on Discover's map: real, checked places near the person, or around any place in the world they looked for,
 * each with a photo when there is one worth showing. Everything is chosen on the phone from the places in the app.
 */
export type KindId = 'beach' | 'walk' | 'lookout' | 'dirt' | 'waterfall' | 'park' | 'garden' | 'old' | 'picnic';
const is = (k: PlaceKind) => (p: Place) => p.kind === k || !!p.also?.includes(k);
export const KINDS: readonly { id: KindId; title: string; fits: (p: Place) => boolean }[] = [
  { id: 'beach', title: 'Beaches', fits: is('beach') },
  { id: 'walk', title: 'Walks', fits: (p) => !!(curatedFor(p)?.curation.walk ?? visitWalk(p)) },
  { id: 'lookout', title: 'Lookouts', fits: is('lookout') },
  { id: 'dirt', title: 'Dirt roads', fits: (p) => p.route?.sealed === false },
  { id: 'waterfall', title: 'Waterfalls', fits: is('waterfall') },
  { id: 'park', title: 'Parks', fits: is('reserve') },
  { id: 'garden', title: 'Gardens', fits: is('garden') },
  { id: 'old', title: 'History', fits: is('heritage') },
  { id: 'picnic', title: 'Picnics', fits: is('picnic') },
];

/** One place on the map. `place` is null for somewhere they searched for that isn't one of ours: a town, an address. */
export interface Spot {
  id: string; name: string; lonlat: LonLat; place: Place | null; photo: GalleryPhoto | null;
  /** how far, or where in the world when we don't know where they are */
  how: string;
  /** one reason to go, or what to know about today */
  why: string;
  foot: boolean; shut: ClosedInfo | null;
  /** a road's own shape, when it isn't one of ours */ line?: LonLat[];
}
/** Where the map is looking: around them, or somewhere they searched for. */
export interface Area { name: string; lonlat: LonLat; bbox?: [number, number, number, number]; /** what they chose, when it is a place of its own and not a town or a region */ one?: FoundPlace; /** a spot they pressed on the map: everything is measured from it, the nearest first */ spot?: true }
/** The spot they pressed. (A map that has been drawn round the world goes on counting past 180.) */
export const spotArea = ([lon, lat]: LonLat): Area => ({ name: 'your spot', lonlat: [((((lon + 180) % 360) + 360) % 360) - 180, Math.max(-85, Math.min(85, lat))], spot: true });

const REGION = /^(town|city|village|suburb|hamlet|locality|state|country|county|region|province|district|state_district|municipality|administrative|island|archipelago|quarter|neighbourhood|borough|continent)$/;
/** A town, a state or a country is somewhere to look around; anything else is a place to go to. */
export const areaOf = (p: FoundPlace): Area => ({ name: p.name, lonlat: p.lonlat, ...(p.bbox ? { bbox: p.bbox } : {}), ...(!p.ours && (REGION.test(p.kind) || p.key === 'place' || p.key === 'boundary') ? {} : { one: p }) });

let pool: Place[] | null = null;
/** Every place somebody has checked, closed ones too, once. The same all session: reports and closures are asked each time. */
function* checked(): Steps<Place[]> {
  if (pool) return pool;
  const all = catalogue().places, out: Place[] = [];
  yield;
  for (const p of yield* mergeSteps([...curatedDestinations().map(asCuratedPlace), ...all.map(asPlace)].filter((p) => p.name && !p.route && !THEMED_KINDS.includes(p.kind)), haversine)) { yield; if (checkedVerdict(p) === 'verified') out.push(p); }
  return (pool = [...out, ...scenicPlaces()]);
}
/** Not somewhere to send anyone without a boat, or without the four-wheel drive they haven't said they have. */
function hard(p: Place): boolean {
  const cur = curatedFor(p), access = `${(cur ? plannerNote(cur).access : visitNote(p)) ?? ''} ${p.info.access ?? ''}`;
  return needsBoat(`${access} ${p.info.description ?? ''}`) || (!store.get().settings.allow4wd && needs4wd(access));
}
/** Every place they could be sent to, anywhere: checked, open, and no boat or four-wheel drive needed. For the page that finds somewhere to go. */
export async function everyPlace(stopped?: () => boolean): Promise<Place[] | null> {
  await loadReports().catch(() => []);
  return inSteps('map places', (function* () { const out: Place[] = []; for (const p of yield* checked()) { yield; if (!closureFor(p)?.hold && verdictFor(p) === 'verified' && !hard(p)) out.push(p); } return out; })(), stopped);
}
/** A place as it stands in a list, with what to say about how far it is. */
export function asSpot(p: Place, how: string, now = Date.now()): { spot: Spot; rank: number } {
  const pic = photoFor(p, now);
  return { rank: pic.rank, spot: { id: p.id, name: p.name!, lonlat: p.lonlat, place: p, photo: pic.photo, how, why: pic.why ?? firstLine(curatedFor(p)?.curation.why ?? p.info.description ?? whyGo(p), 85), foot: false, shut: null } };
}
/** The photo to show: one somebody chose, or one they looked at and passed. Never one nobody has looked at. */
function photoFor(p: Place, now: number): { photo: GalleryPhoto | null; why: string | null; rank: number } {
  const g = goodPhoto(p, now);
  if (g && !g.worth?.plain) return { photo: g.photo, why: g.worth?.why ?? null, rank: g.worth?.top ? 0 : 1 };
  const other = goodPhotos(p).find((x) => !x.unseen) ?? null;
  return { photo: other, why: null, rank: other ? 2 : 3 };
}

/** What is known around the person, worked out once for a visit: the day's places in the order they are dealt, with the drive to each. */
export interface Around { me: LonLat; list: Closer[]; night: Discover['night'] }
export async function around(me: LonLat, now = Date.now()): Promise<Around> {
  const d = await discoverPicks(me, now), seen = new Set<string>();
  return { me, night: d.night, list: [...d.deck, ...d.more, ...d.all, ...d.plain].filter((c) => !seen.has(c.place.id) && !!seen.add(c.place.id)) };
}

const HOUR_AND_A_HALF = 90, NEAR = 110_000, /** of somewhere they chose */ AROUND = 80_000;
const inside = (p: LonLat, [w, s, e, n]: [number, number, number, number]) => p[1] >= s && p[1] <= n && (w <= e ? p[0] >= w && p[0] <= e : p[0] >= w || p[0] <= e);

/** How far it is from them; from what they searched for; or, knowing neither, where in the world. */
function howFar(p: Place, me: LonLat | null, area: Area | null): string {
  if (area?.spot) { const m = haversine(area.lonlat, p.lonlat); return m < 100 ? 'Right by your spot' : `${fmtKm(m)} from your spot`; }
  if (me) { const min = legEstimate(me, driveTo(p)).min; if (min <= HOUR_AND_A_HALF && haversine(me, p.lonlat) < NEAR) return `${upToFive(min)} min away`; }
  if (area) { const m = haversine(area.lonlat, p.lonlat); if (m < 400_000) return m < 1000 ? `In ${area.name}` : `${fmtKm(m)} from ${area.name}`; }
  if (me) return awayWords(haversine(me, p.lonlat));
  const e = catalogueSameAs(p);
  return (e && regionLabel(e)) || curatedRegion(p) || '';
}
const curatedRegion = (p: Place) => { const near = catalogue().places.filter((e) => haversine(e.lonlat as LonLat, p.lonlat) < 40_000).sort((a, b) => haversine(a.lonlat as LonLat, p.lonlat) - haversine(b.lonlat as LonLat, p.lonlat))[0]; return near ? regionLabel(near) : ''; };

export interface Ask { near: Around | null; me: LonLat | null; area: Area | null; /** where the map is, when neither is known */ at?: LonLat | null; /** only what is in view: they moved the map by hand */ view?: { box: [number, number, number, number]; zoom: number; /** the one that is open: it stays open while it is in view */ keep?: string }; /** what is on the page already: it stays, the first of them first, and the map stays where it is (`seen`) */ stay?: string[]; seen?: ReturnType<typeof viewFor>; kind: KindId | null; size: { width: number; height: number }; now?: number }
/** The most that stand on the map at once: enough to choose from, few enough to tell apart. */
export const MOST = 7;

/** The places to show, the one to open with first. Empty only when they moved the map to where there are none. */
export const spotsFor = async (ask: Ask, stopped?: () => boolean): Promise<Spot[]> => (await boardFor(ask, stopped)).spots;
/**
 * The map and the list under it, from the same places. `spots` stand on the map, never a crowd. `list` is all of them but the
 * one that opens the page: the near ones first (those with a photo, then the rest, each nearest first), closed ones with
 * why, and somewhere further off only when next to nothing is near.
 */
export async function boardFor(ask: Ask, stopped?: () => boolean): Promise<{ spots: Spot[]; list: Listing | null }> {
  const { near, area, me, at } = ask, r = await inSteps('map places', ranking(ask), stopped);
  if (!r) return { spots: [], list: null };
  const listed = [...r.rows].sort((a, b) => a.order - b.order).slice(0, MOST_LISTED), some = [...new Set([...r.ranked, ...listed])];
  // somewhere on their own map is no discovery, unless they asked for it by name. A drive has been driven when they have been along it, not past its start
  const been = await beenNear(area?.lonlat ?? me ?? at ?? near?.me ?? [0, 0], some.map(({ p }) => (p.route ? { ...p, lonlat: p.route.via[0] ?? p.route.to } : p)));
  if (stopped?.()) return { spots: [], list: null };
  const spots = (await inSteps('map places', standing(ask, r, been), stopped)) ?? [], shown = new Set<string>();
  const rows = listed.filter((x) => x.p.id !== spots[0]?.id && !been(x.p)).map((x) => { const k = x.pic.photo && fileKey(x.pic.photo.key), again = !!k && (shown.has(k) || k === (spots[0]?.photo && fileKey(spots[0].photo.key))); if (k) shown.add(k); return again ? { ...x, pic: { ...x.pic, photo: null } } : x; });
  // somewhere we have nothing about: only the place itself is on the map, so there is no list of others
  if (area && !area.one && spots[0] && !spots[0].place) return { spots, list: null };
  const open = listed.filter((x) => !x.far && !x.shut && !been(x.p)).length;
  return { spots, list: { ask, rows, near: r.rows.length > MOST_LISTED ? null : open, far: rows.findIndex((x) => x.far) } };
}
/** The list under the map, worked out but not yet said: ask for a few at a time (`listed`). */
export interface Listing { ask: Ask; rows: Row[]; /** how many open ones are near, the one the page opens with too; null: more than were counted */ near: number | null; /** where the ones further off start, or -1 */ far: number }
export const MOST_LISTED = 100;
/** The next few of the list, ready to show. */
export async function listed(l: Listing, from: number, count: number, stopped?: () => boolean): Promise<Spot[]> {
  return (await inSteps('map places', (function* () { const out: Spot[] = []; for (const x of l.rows.slice(from, from + count)) { yield; out.push(spotOf(x, l.ask)); } return out; })(), stopped)) ?? [];
}
type Row = { p: Place; pic: ReturnType<typeof photoFor>; shut: ClosedInfo | null; own?: { c: Closer; i: number }; key: number; /** its place in the list */ order: number; far: boolean };
function* ranking({ near, me, area, at, view, stay, kind, now = Date.now() }: Ask): Steps<{ ranked: Row[]; rows: Row[]; close: number; all: Place[] }> {
  const keep = view?.keep, all = yield* checked(), cand: { p: Place; m: number }[] = [];
  const fits = KINDS.find((k) => k.id === kind)?.fits ?? (() => true), from = area?.lonlat ?? me ?? at ?? null;
  const mine = new Map((near?.list ?? []).map((c, i) => [c.place.id, { c, i }])), dealt = !area && !view, spot = !!area?.spot;
  for (const p of all) {
    yield;
    if ((!view || inside(p.lonlat, view.box)) && fits(p) && (!near || spot /* whether they'd get there before it shuts is about the way from home */ || mine.has(p.id) || /* `around` only keeps the drives with a photo */ !!p.route || !!closureFor(p)?.hold || !handy(near.me, p))) cand.push({ p, m: from ? haversine(from, p.lonlat) : 0 });
  }
  cand.sort((a, b) => a.m - b.m);
  // what is close, or inside the state or country they named; when that is next to nothing, the nearest there are, however far
  const box = area?.bbox, close = view || !from ? cand : cand.filter((x) => x.m < (area ? AROUND : NEAR) || (box && inside(x.p.lonlat, box)));
  const wide = close.filter((x) => !closureFor(x.p)?.hold).length >= 3 || view ? close : [...close, ...cand.filter((x) => !close.includes(x)).slice(0, spot ? 60 : 25)];
  const rows: Row[] = [];
  for (const { p, m } of wide) {
    yield;
    const shut = closureFor(p), held = !!shut?.hold, own = mine.get(p.id), pic = photoFor(p, now), far = m > (spot ? AROUND : NEAR) && !box, near1st = (far ? 1e6 : held ? 1e5 : pic.photo || spot ? 0 : 1e4) + m / 1000;
    if (!held && (verdictFor(p) !== 'verified' || (!own && hard(p)))) continue;
    const was = held ? -1 : stay?.indexOf(p.id) ?? -1;
    // closed ones come last; then the day's own order; then the best photos, a far one after a near one
    rows.push({ p, pic, shut: held ? shut : null, own, far, order: near1st, key: spot ? near1st : was >= 0 ? was - 100 : p.id === keep ? -1 : (held ? 1e6 : 0) + (far ? 1e4 + (pic.photo ? 0 : 5000) + m / 1000 : dealt && !kind && own ? own.i : 100 + pic.rank * 100 + Math.min(99, m / 2000)) });
  }
  return { ranked: rows.sort((a, b) => a.key - b.key).slice(0, 80), rows, close: close.length, all };
}
/** What is said about one of them. */
function spotOf(x: Row, { near, me, area }: Pick<Ask, 'near' | 'me' | 'area'>): Spot {
  const min = x.own?.c.foot, today = near?.night ? null : x.own?.c && 'today' in x.own.c ? (x.own.c as { today: string | null }).today : null;
  return { id: x.p.id, name: x.p.name!, lonlat: x.p.lonlat, place: x.own?.c.place ?? x.p, photo: x.pic.photo, foot: !!min, shut: x.shut,
    how: `${min && !area?.spot ? `${min} min walk` : howFar(x.p, me, area?.one?.id === x.p.id ? null : area)}${x.p.route ? `, ${fmtKm(x.p.route.km * 1000, 0)} long` : ''}${near?.night && x.own && !area ? `. Sun’s up at ${near.night.up}` : ''}`,
    // the sunset, or that it would be dark, matters more today than the reason to go
    why: x.shut ? [x.shut.reason, x.shut.when].filter(Boolean).join(' ') : today && /^(Sunset|It’ll be dark)/.test(today) ? today : x.pic.why ?? firstLine(curatedFor(x.p)?.curation.why ?? x.p.info.description ?? whyGo(x.p), 85) };
}
/** Round a spot they pressed: the nearest, in that order, with a photo or without. Only when there are none near it, the nearest few there are. */
function* nearSpot(ask: Ask, ranked: Row[], been: (p: Place) => boolean): Steps<Spot[]> {
  const open = ranked.filter((x) => !been(x.p) && !x.shut), near = open.filter((x) => !x.far), out: Spot[] = [], used = new Set<string>();
  for (const x of near.length ? near.slice(0, MOST) : open.slice(0, FEW_FAR)) {
    yield;
    const k = x.pic.photo && fileKey(x.pic.photo.key), again = !!k && used.has(k); if (k) used.add(k);
    out.push(spotOf(again ? { ...x, pic: { ...x.pic, photo: null } } : x, ask));
  }
  return out;
}
const FEW_FAR = 3;
function* standing(ask: Ask, { ranked, close, all }: { ranked: Row[]; close: number; all: Place[] }, been: (p: Place) => boolean): Steps<Spot[]> {
  if (ask.area?.spot) return yield* nearSpot(ask, ranked, been);
  const { me, area, view, stay, seen, kind, size } = ask, used = new Set<string>(), keep = view?.keep, list: Spot[] = [], rows = ranked.filter((x) => !been(x.p) || area?.one?.id === x.p.id || x.p.id === keep).filter((x) => { const k = x.pic.photo && fileKey(x.pic.photo.key); return !k || (!used.has(k) && !!used.add(k)); });
  for (const x of rows) { yield; list.push(spotOf(x, ask)); }
  const lead = view ? null : area?.one && !kind ? chosen(area.one, list, me, all) : area && !close && !kind ? itself(area, me) : null;
  if (lead) return lead.place ? spread([lead, ...list.filter((s) => s.id !== lead.id)], size, MOST, undefined, 0, me) : spread([lead, ...list.filter((s) => haversine(s.lonlat, lead.lonlat) < NEAR)], size, MOST, undefined, 0, me);
  // the first of them is still there: the map doesn't move, they all stay, and others stand where there is room
  if (seen && stay?.length && list[0]?.id === stay[0]) { const clear = clearIn(seen, size), old = list.filter((s) => stay.includes(s.id)); return spread([...old, ...list.filter((s) => !old.includes(s) && clear(s))], size, MOST, seen.zoom, old.length); }
  return spread(list, size, MOST, view?.zoom, 0, me);
}
/** Close enough that `around` has already said yes or no to it: been there, shut by the time they'd arrive, across the water. */
const handy = (me: LonLat, p: Place) => haversine(me, p.lonlat) < NEAR && legEstimate(me, driveTo(p)).min <= (p.route ? 75 : HOUR_AND_A_HALF);

/** The place they searched for by name: ours, with its photo, or just where it is. */
function chosen(f: FoundPlace, list: Spot[], me: LonLat | null, all: Place[]): Spot {
  const own = all.find((p) => idsOf(p).includes(f.id) || (p.name === f.name && haversine(p.lonlat, f.lonlat) < 3000)) ?? (f.ours ? catalogue().places.map(asPlace).find((p) => p.id === f.id) : undefined);
  if (!own) return itself({ name: f.name, lonlat: f.lonlat }, me, f.detail);
  const had = list.find((s) => s.id === own.id);
  if (had) return { ...had, how: had.foot ? had.how : howFar(own, me, null) };
  const shut = closureFor(own), pic = photoFor(own, Date.now());
  return { id: own.id, name: own.name ?? f.name, lonlat: own.lonlat, place: own, photo: pic.photo, how: howFar(own, me, null), why: shut?.hold ? shut.reason : pic.why ?? firstLine(own.info.description ?? '', 85), foot: false, shut: shut?.hold ? shut : null };
}
/** Tells the place's own page what this one said, before it opens. */
export function openedFrom(s: Spot) {
  if (!s.place) return;
  const cur = curatedFor(s.place), access = cur ? plannerNote(cur).access : visitNote(s.place), way = arrivalFor(s.place);
  tellPick({ place: s.place, min: 999, when: s.how, line: s.why, why: s.shut ? firstLine(cur?.curation.why ?? s.place.info.description ?? '') : s.why, photo: s.photo, notes: s.shut ? [] : [access, seaLineFor(s.place)].filter((x): x is string => !!x), arrival: way?.label ?? null, foot: null, easy: [], today: null });
}
const itself = (a: Pick<Area, 'name' | 'lonlat'>, me: LonLat | null, detail = ''): Spot => {
  const min = me ? legEstimate(me, a.lonlat).min : null;
  return { id: `searched:${a.lonlat.map((x) => x.toFixed(4)).join(',')}`, name: a.name, lonlat: a.lonlat, place: null, photo: null, how: me && min != null ? (min <= HOUR_AND_A_HALF ? `${upToFive(min)} min away` : awayWords(haversine(me, a.lonlat))) : detail, why: 'We don’t have photos here yet.', foot: false, shut: null };
};

/** The room each mark has on the map, in points, with its place in the middle: what a finger can press. The mark drawn in it is smaller. */
export const MARK = 48;
/** Marks closer together than this would sit on each other. */
const APART = 36;
/** The strip along the foot of the map where the map's makers are named: no place stands in it. */
export const CREDIT_ROOM = 26;
const PAD = 34, /** above the highest mark and under the lowest */ EDGE = 18;
type Standing = Pick<Spot, 'lonlat'>;
/** How far apart two places are on the map, across and down, in points; the shorter way round the world. */
function between(a: LonLat, b: LonLat, zoom: number): [number, number] {
  const [ax, ay] = xy(a, zoom), [bx, by] = xy(b, zoom), off = Math.abs(ax - bx);
  return [Math.min(off, 512 * 2 ** zoom - off), Math.abs(ay - by)];
}
const touching = (a: LonLat, b: LonLat, zoom: number, apart = APART) => { const [x, y] = between(a, b, zoom); return x < apart && y < apart; };
/** Which mark is under a finger, or none: the map hears every touch, so that it can be moved from anywhere on it. The nearest, where two are. */
export function pickAt(spots: Pick<Spot, 'id' | 'lonlat'>[], zoom: number, finger: LonLat): string | null {
  let best: string | null = null, far = Infinity;
  for (const s of spots) { const [x, y] = between(finger, s.lonlat, zoom), d = Math.hypot(x, y); if (x <= MARK / 2 && y <= MARK / 2 && d < far) { best = s.id; far = d; } }
  return best;
}
/** Those that can be drawn with the map this far out, so that none is ever on top of another: the open one always, then in their order. */
export function thinned<S extends Pick<Spot, 'id' | 'lonlat'>>(spots: S[], open: string | null, zoom: number): S[] {
  const on: S[] = [];
  for (const s of [...spots].sort((a, b) => Number(b.id === open) - Number(a.id === open))) if (!on.some((o) => touching(s.lonlat, o.lonlat, zoom))) on.push(s);
  return spots.filter((s) => on.includes(s));
}
/** The view that shows all of them: under the map's top, above where its makers are named. `y`: how far down the map the middle of the places is. `top`: covered by something else. */
export function viewFor(at: Standing[], size: { width: number; height: number }, top = 0): { center: LonLat; zoom: number; y: number } | null {
  const foot = size.height - CREDIT_ROOM, edge = size.height < 140 ? 10 : EDGE, room = Math.max(4, foot - top - 2 * edge), pts = at.map((s) => s.lonlat);
  const v = viewOf(pts, { width: size.width, height: room + 2 * PAD }, PAD, 12.5);
  // it won't fit things into less than 40 points by itself
  const low = v && room < 40 ? (viewOf(pts, { width: 1e6, height: 40 + 2 * PAD }, PAD, 99)?.zoom ?? 99) + Math.log2(room / 40) : 99;
  return v && { center: v.center, zoom: Math.min(v.zoom, low), y: foot - edge - room / 2 };
}
/** They can all be seen on the map as it is, and not from so far away that they are one heap: there is no need to move it. */
export function inSight(at: Standing[], seen: { center: LonLat; zoom: number }, size: { width: number; /** all of it */ height: number; /** how much of its foot is covered */ foot: number }, top: number): boolean {
  const c = xy(seen.center, seen.zoom), fit = viewFor(at, { width: size.width, height: size.height - size.foot }, top);
  return !!fit && fit.zoom - seen.zoom < 1.5 && at.every((s) => { const [x] = between(s.lonlat, seen.center, seen.zoom), y = size.height / 2 + xy(s.lonlat, seen.zoom)[1] - c[1]; return x < size.width / 2 - EDGE && y > top + EDGE && y < size.height - size.foot - CREDIT_ROOM; });
}
/**
 * The best of them that can stand side by side: no mark covers another, and the first always stays. Closer in
 * there is room between neighbours, further out there are more places, so it tries a few and keeps the fullest map.
 */
export function spread(list: Spot[], size: { width: number; height: number }, most: number, /** how close the map is, when it won't move to fit them */ zoom?: number, /** this many are there already */ there = 0, /** where they are: no mark stands on it, but for the first */ me?: LonLat | null): Spot[] {
  const photos = list.filter((s) => s.photo && !s.shut).length, from = list.filter((s, i) => i <= there - 1 || !i || s.photo || photos < 3).slice(0, 60);
  const fit = (l: Spot[]) => viewFor(l, size)?.zoom ?? 0;
  const at = (z: number) => {
    const on: Spot[] = [];
    for (const s of from) {
      if (on.length < there) { on.push(s); continue; }
      if (on.length >= most) break;
      if (s.shut && on.some((x) => x.shut)) continue;
      if (me && on.length && touching(me, s.lonlat, z)) continue;
      if (on.some((o) => touching(s.lonlat, o.lonlat, z)) || (zoom === undefined && fit([...on, s]) < z - 0.01)) continue;
      on.push(s);
    }
    return on;
  };
  if (zoom !== undefined) return at(zoom);
  let best: Spot[] = [];
  for (let z = fit(from.slice(0, 1)), far = fit(from); z > far - 0.2 && best.length < most; z -= 0.2) { const on = at(Math.max(z, far)); if (on.length > best.length) best = on; }
  return best;
}
/** It would stand clear of the edges and of the makers' names, on the map as it is. */
function clearIn({ center, zoom, y }: { center: LonLat; zoom: number; y: number }, { width, height }: { width: number; height: number }): (s: Spot) => boolean {
  const c = xy(center, zoom);
  return (s) => { const a = xy(s.lonlat, zoom), down = y + a[1] - c[1]; return Math.abs(a[0] - c[0]) < width / 2 - EDGE && down <= height - CREDIT_ROOM - EDGE / 2 && down >= EDGE; };
}
const xy = ([lon, lat]: LonLat, zoom: number): [number, number] => { const world = 512 * 2 ** zoom; return [((lon + 180) / 360) * world, (0.5 - Math.log(Math.tan(Math.PI / 4 + (Math.max(-85, Math.min(85, lat)) * Math.PI) / 360)) / (2 * Math.PI)) * world]; };

/**
 * What is on the page before anything has been worked out or looked up: what it showed last, or, the first time, the nearest
 * good photos among the places in the app. No waiting for the phone to find itself, for a signal, or for their own trips.
 */
interface Kept { from: LonLat; day: number; spots: Spot[] }
const KEPT = 'discover:last', SAME = 20_000;
export async function keepSpots(from: LonLat, spots: Spot[], now = Date.now()): Promise<void> {
  // today's sunset and "sun's up at" are only true today, and a place carries its whole record with it
  const list = spots.filter((s) => s.place && !s.shut).map((s) => { const { cat: _c, ...place } = s.place as Place & { cat?: unknown }; return { ...s, place, how: s.how.replace(/\. Sun’s up.*/, ''), why: /^(Sunset|It’ll be dark)/.test(s.why) ? firstLine(place.info.description ?? whyGo(place), 85) : s.why }; });
  await changeHeld<Kept | null>(holder(), KEPT, () => (list.length ? { from, day: dayOf(now), spots: list } : null));
}
/** `stay`: which of them stay when the rest is known. A new day has new places, after the one it opened with. */
export async function openWith(from: LonLat | null, size: { width: number; height: number }, now = Date.now()): Promise<{ spots: Spot[]; stay: string[] }> {
  // what they reported comes first: nothing is offered without it, from the saved list or any other
  await loadReports().catch(() => []);
  // the database can be busy with a trip: the saved list isn't waited for
  const had = await Promise.race([kvGet<Kept | null>(KEPT, null).catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 250))]);
  // it was right when it was saved: since then one may have been reported, or closed, or need the four-wheel drive they've said they don't have
  const fit = had?.spots?.length && (!from || haversine(from, had.from) < SAME) ? had.spots.filter((s) => s.place && verdictFor(s.place) === 'verified' && !hard(s.place)) : [];
  if (had && fit.length) {
    if (had.day === dayOf(now)) return { spots: fit, stay: fit.map((s) => s.id) };
    const spots = [...fit.slice(1), fit[0]];
    return { spots, stay: [spots[0].id] };
  }
  const spots = (await inSteps('map places', firstOnes(from, size, now))) ?? [];
  return { spots, stay: spots.map((s) => s.id) };
}
function* firstOnes(from: LonLat | null, size: { width: number; height: number }, now: number): Steps<Spot[]> {
  const out: (Spot & { rank: number })[] = [], used = new Set<string>(), all = from ? catalogueIn(boxAround(from, 110)) : catalogue().places;
  yield;
  const list = [...curatedDestinations().map(asCuratedPlace), ...all.map(asPlace)].filter((p) => p.name && !THEMED_KINDS.includes(p.kind)).map((p) => ({ p, m: from ? haversine(from, p.lonlat) : 0 })).sort((a, b) => a.m - b.m);
  for (const { p, m } of list) {
    yield;
    if (out.length >= 12 || (m > NEAR && out.length > 2)) break;
    const pic = photoFor(p, now), k = pic.photo && pic.rank < (from ? 2 : 3) ? fileKey(pic.photo.key) : null;
    if (!from && out.some((s) => haversine(s.lonlat, p.lonlat) < 1_500_000)) continue; // knowing nowhere: one here and there around the world
    if (!k || used.has(k) || verdictFor(p) !== 'verified' || hard(p) || (from && m < 500)) continue;
    used.add(k);
    out.push({ id: p.id, name: p.name!, lonlat: p.lonlat, place: p, photo: pic.photo, how: howFar(p, from, null), why: pic.why ?? firstLine(curatedFor(p)?.curation.why ?? p.info.description ?? whyGo(p), 85), foot: false, shut: null, rank: pic.rank });
  }
  // the finest photo of the nearest ones leads
  return spread(out.sort((a, b) => a.rank - b.rank).map(({ rank: _r, ...s }) => s), size, MOST);
}
