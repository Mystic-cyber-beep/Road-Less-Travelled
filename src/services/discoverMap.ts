import { firstLine, needsBoat } from '../core/closer';
import { upToFive } from '../core/driveEstimate';
import { needs4wd } from '../core/gemFit';
import { LonLat, haversine } from '../core/geo';
import { legEstimate } from '../core/outings';
import { Place, PlaceKind, THEMED_KINDS, mergeSamePlaces, whyGo } from '../core/places';
import { viewOf } from '../core/tripStory';
import { fmtKm } from '../core/units';
import { idsOf } from '../core/canonical';
import { store } from '../state/store';
import { asPlace, catalogue, catalogueSameAs, regionLabel, visitNote, visitWalk } from './catalogue';
import { Closer, beenNear } from './closer';
import { ClosedInfo, closureFor } from './closures';
import { arrivalFor, asCuratedPlace, curatedDestinations, curatedFor, driveTo, plannerNote } from './curation';
import { Discover, awayWords, discoverPicks, goodPhoto, tellPick } from './discoverPicks';
import { scenicPlaces } from './outings';
import { GalleryPhoto, fileKey, goodPhotos } from './placeGallery';
import type { FoundPlace } from './placeSearch';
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
}
/** Where the map is looking: around them, or somewhere they searched for. */
export interface Area { name: string; lonlat: LonLat; bbox?: [number, number, number, number]; /** what they chose, when it is a place of its own and not a town or a region */ one?: FoundPlace }

const REGION = /^(town|city|village|suburb|hamlet|locality|state|country|county|region|province|district|state_district|municipality|administrative|island|archipelago|quarter|neighbourhood|borough|continent)$/;
/** A town, a state or a country is somewhere to look around; anything else is a place to go to. */
export const areaOf = (p: FoundPlace): Area => ({ name: p.name, lonlat: p.lonlat, ...(p.bbox ? { bbox: p.bbox } : {}), ...(!p.ours && (REGION.test(p.kind) || p.key === 'place' || p.key === 'boundary') ? {} : { one: p }) });

let pool: Place[] | null = null;
/** Every place somebody has checked, closed ones too, once. The same all session: reports and closures are asked each time. */
function checked(): Place[] {
  return (pool ??= [...mergeSamePlaces([...curatedDestinations().map(asCuratedPlace), ...catalogue().places.map(asPlace)].filter((p) => p.name && !p.route && !THEMED_KINDS.includes(p.kind)), haversine).filter((p) => checkedVerdict(p) === 'verified'), ...scenicPlaces()]);
}
/** Not somewhere to send anyone without a boat, or without the four-wheel drive they haven't said they have. */
function hard(p: Place): boolean {
  const cur = curatedFor(p), access = `${(cur ? plannerNote(cur).access : visitNote(p)) ?? ''} ${p.info.access ?? ''}`;
  return needsBoat(`${access} ${p.info.description ?? ''}`) || (!store.get().settings.allow4wd && needs4wd(access));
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

const HOUR_AND_A_HALF = 90, NEAR = 110_000;
const inside = (p: LonLat, [w, s, e, n]: [number, number, number, number]) => p[1] >= s && p[1] <= n && (w <= e ? p[0] >= w && p[0] <= e : p[0] >= w || p[0] <= e);

/** How far it is from them; from what they searched for; or, knowing neither, where in the world. */
function howFar(p: Place, me: LonLat | null, area: Area | null): string {
  if (me) { const min = legEstimate(me, driveTo(p)).min; if (min <= HOUR_AND_A_HALF && haversine(me, p.lonlat) < NEAR) return `${upToFive(min)} min drive`; }
  if (area) { const m = haversine(area.lonlat, p.lonlat); if (m < 400_000) return m < 1000 ? `In ${area.name}` : `${fmtKm(m)} from ${area.name}`; }
  if (me) return awayWords(haversine(me, p.lonlat));
  const e = catalogueSameAs(p);
  return (e && regionLabel(e)) || curatedRegion(p) || '';
}
const curatedRegion = (p: Place) => { const near = catalogue().places.filter((e) => haversine(e.lonlat as LonLat, p.lonlat) < 40_000).sort((a, b) => haversine(a.lonlat as LonLat, p.lonlat) - haversine(b.lonlat as LonLat, p.lonlat))[0]; return near ? regionLabel(near) : ''; };

export interface Ask { near: Around | null; me: LonLat | null; area: Area | null; /** where the map is, when neither is known */ at?: LonLat | null; /** only what is in view: they moved the map by hand */ view?: { box: [number, number, number, number]; zoom: number; /** the one that is open: it stays open while it is in view */ keep?: string }; kind: KindId | null; size: { width: number; height: number }; now?: number }
/** The most that stand on the map at once: enough to choose from, few enough to see each photo. */
export const MOST = 7;

/** The places to show, the one to open with first. Empty only when they moved the map to where there are none. */
export async function spotsFor({ near, me, area, at, view, kind, size, now = Date.now() }: Ask): Promise<Spot[]> {
  const keep = view?.keep;
  const fits = KINDS.find((k) => k.id === kind)?.fits ?? (() => true), from = area?.lonlat ?? me ?? at ?? null;
  const mine = new Map((near?.list ?? []).map((c, i) => [c.place.id, { c, i }])), dealt = !area && !view;
  const cand = checked().filter((p) => fits(p) && (!view || inside(p.lonlat, view.box)) && (!near || mine.has(p.id) || !!closureFor(p)?.hold || !handy(near.me, p)))
    .map((p) => ({ p, m: from ? haversine(from, p.lonlat) : 0 })).sort((a, b) => a.m - b.m);
  // what is close, or inside the state or country they named; when that is next to nothing, the nearest there are, however far
  const box = area?.bbox, close = view || !from ? cand : cand.filter((x) => x.m < (area ? 80_000 : NEAR) || (box && inside(x.p.lonlat, box)));
  const wide = close.filter((x) => !closureFor(x.p)?.hold).length >= 3 || view ? close : [...close, ...cand.filter((x) => !close.includes(x)).slice(0, 25)];
  const used = new Set<string>();
  const ranked = wide.map(({ p, m }) => {
    const shut = closureFor(p), held = !!shut?.hold, own = mine.get(p.id), pic = photoFor(p, now), far = m > NEAR && !box;
    if (!held && (verdictFor(p) !== 'verified' || (!own && hard(p)))) return null;
    // closed ones come last; then the day's own order; then the best photos, a far one after a near one
    return { p, pic, shut: held ? shut : null, own, key: p.id === keep ? -1 : (held ? 1e6 : 0) + (far ? 1e4 + (pic.photo ? 0 : 5000) + m / 1000 : dealt && !kind && own ? own.i : 100 + pic.rank * 100 + Math.min(99, m / 2000)) };
  }).filter((x): x is NonNullable<typeof x> => !!x).sort((a, b) => a.key - b.key).slice(0, 80);
  // somewhere on their own map is no discovery, unless they asked for it by name
  const been = await beenNear(from ?? [0, 0], ranked.map((x) => x.p)), rows = ranked.filter((x) => !been(x.p) || area?.one?.id === x.p.id || x.p.id === keep).filter((x) => { const k = x.pic.photo && fileKey(x.pic.photo.key); return !k || (!used.has(k) && !!used.add(k)); });
  const list = rows.map((x): Spot => {
    const min = x.own?.c.foot, today = near?.night ? null : x.own?.c && 'today' in x.own.c ? (x.own.c as { today: string | null }).today : null;
    return { id: x.p.id, name: x.p.name!, lonlat: x.p.lonlat, place: x.own?.c.place ?? x.p, photo: x.pic.photo, foot: !!min, shut: x.shut,
      how: `${min ? `${min} min walk` : howFar(x.p, me, area?.one?.id === x.p.id ? null : area)}${near?.night && x.own && !area ? `. Sun’s up at ${near.night.up}` : ''}`,
      // the sunset, or that it would be dark, matters more today than the reason to go
      why: x.shut ? [x.shut.reason, x.shut.when].filter(Boolean).join(' ') : today && /^(Sunset|It’ll be dark)/.test(today) ? today : x.pic.why ?? firstLine(curatedFor(x.p)?.curation.why ?? x.p.info.description ?? whyGo(x.p), 85) };
  });
  const lead = view ? null : area?.one && !kind ? chosen(area.one, list, me) : area && !close.length && !kind ? itself(area, me) : null;
  if (lead) return lead.place ? spread([lead, ...list.filter((s) => s.id !== lead.id)], size, MOST) : spread([lead, ...list.filter((s) => haversine(s.lonlat, lead.lonlat) < NEAR)], size, MOST);
  return spread(list, size, MOST, view?.zoom);
}
/** Close enough that `around` has already said yes or no to it: been there, shut by the time they'd arrive, across the water. */
const handy = (me: LonLat, p: Place) => haversine(me, p.lonlat) < NEAR && legEstimate(me, driveTo(p)).min <= (p.route ? 75 : HOUR_AND_A_HALF);

/** The place they searched for by name: ours, with its photo, or just where it is. */
function chosen(f: FoundPlace, list: Spot[], me: LonLat | null): Spot {
  const own = checked().find((p) => idsOf(p).includes(f.id) || (p.name === f.name && haversine(p.lonlat, f.lonlat) < 3000)) ?? (f.ours ? catalogue().places.map(asPlace).find((p) => p.id === f.id) : undefined);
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
  tellPick({ place: s.place, min: 999, when: s.how, line: s.why, why: s.shut ? firstLine(cur?.curation.why ?? s.place.info.description ?? '') : s.why, photo: s.photo, notes: access && !s.shut ? [access] : [], arrival: way?.label ?? null, foot: null, easy: [], today: null });
}
const itself = (a: Pick<Area, 'name' | 'lonlat'>, me: LonLat | null, detail = ''): Spot => {
  const min = me ? legEstimate(me, a.lonlat).min : null;
  return { id: `searched:${a.lonlat.map((x) => x.toFixed(4)).join(',')}`, name: a.name, lonlat: a.lonlat, place: null, photo: null, how: me && min != null ? (min <= HOUR_AND_A_HALF ? `${upToFive(min)} min drive` : awayWords(haversine(me, a.lonlat))) : detail, why: 'We don’t have photos here yet.', foot: false, shut: null };
};

/** How much room a postcard on the map takes, in points: its photo stands above the place, on its point. */
export const CARD = { w: 78, h: 90 } as const;
const PAD = 54;
/** The view that shows all of them, and so where each postcard lands. */
export const viewFor = (at: LonLat[], size: { width: number; height: number }) => viewOf(at, { width: size.width, height: Math.max(90, size.height - CARD.h) }, PAD, 12.5);
/**
 * The best of them that can stand side by side: no photo on the map covers another, and the first always stays. Closer in
 * there is room between neighbours, further out there are more places, so it tries a few and keeps the fullest map.
 */
export function spread(list: Spot[], size: { width: number; height: number }, most: number, /** how close the map is, when it won't move to fit them */ zoom?: number): Spot[] {
  const photos = list.filter((s) => s.photo && !s.shut).length, from = list.filter((s, i) => !i || s.photo || photos < 3).slice(0, 60);
  const fit = (l: Spot[]) => viewFor(l.map((s) => s.lonlat), size)?.zoom ?? 0;
  const at = (z: number) => {
    const on: Spot[] = [], put: [number, number][] = [];
    for (const s of from) {
      if (on.length >= most) break;
      if (s.shut && on.some((x) => x.shut)) continue;
      const a = xy(s.lonlat, z);
      if (put.some((b) => Math.abs(a[0] - b[0]) < CARD.w && Math.abs(a[1] - b[1]) < CARD.h) || (zoom === undefined && fit([...on, s]) < z - 0.01)) continue;
      on.push(s); put.push(a);
    }
    return on;
  };
  if (zoom !== undefined) return at(zoom);
  let best: Spot[] = [];
  for (let z = fit(from.slice(0, 1)), far = fit(from); z > far - 0.4 && best.length < most; z -= 0.4) { const on = at(Math.max(z, far)); if (on.length > best.length) best = on; }
  return best;
}
const xy = ([lon, lat]: LonLat, zoom: number): [number, number] => { const world = 512 * 2 ** zoom; return [((lon + 180) / 360) * world, (0.5 - Math.log(Math.tan(Math.PI / 4 + (Math.max(-85, Math.min(85, lat)) * Math.PI) / 360)) / (2 * Math.PI)) * world]; };
