import { Look, LookId, RED_NIGHT, mix } from './posterMap';

/**
 * The main map at dusk: a bit darker everywhere, and bright again along the roads somebody has been down. It is the poster map in other
 * colours, so it costs a phone nothing more to draw, and the light is the same road lines the map already had.
 *
 * LIT is the one number for how strong it is: 0 is the poster map as it is by day, 1 the darkest it may be.
 */
export const STRENGTHS = { A: 0.34, B: 0.67, C: 1 } as const;
export const LIT = STRENGTHS.B;

type Ground = Pick<Look, 'land' | 'urban' | 'wood' | 'park' | 'sand' | 'building' | 'sea' | 'minor' | 'major' | 'motorway' | 'rail' | 'border' | 'text' | 'halo' | 'waterText' | 'edge' | 'toExplore'>;
const GROUND = ['land', 'urban', 'wood', 'park', 'sand', 'building', 'sea', 'minor', 'major', 'motorway', 'rail', 'border', 'toExplore'] as const;
interface Dusk { a: Partial<Ground>; b: Partial<Ground>; c: Partial<Ground>; /** its names turn pale from here */ pale: number; sky: readonly [string, string, string] }

/** Three grounds for each look, light to dark. In all of them the streets are paler than the land, so they can always be followed. */
const DUSK: Record<LookId | 'red-night', Dusk> = {
  gulf: {
    a: { land: '#84A4B0', urban: '#7E9EAA', wood: '#66A094', park: '#639C90', sand: '#92AFB5', building: '#6A8B99', sea: '#0B5F78', minor: '#D2E3E8', major: '#E6EAD9', motorway: '#F0E3BC', rail: '#547686', border: '#3D6072', toExplore: '#E0EFE6' },
    b: { land: '#3F526E', urban: '#3A4C67', wood: '#23614B', park: '#2A6B52', sand: '#77706F', building: '#31425C', sea: '#07568A', minor: '#8A9DB9', major: '#B5C0D0', motorway: '#D8CBB9', rail: '#2B3A53', border: '#BAC3DB', toExplore: '#9BD0C0' },
    c: { land: '#1D3D56', urban: '#1A374F', wood: '#184249', park: '#174046', sand: '#294A61', building: '#152F45', sea: '#052336', minor: '#527389', major: '#758FA0', motorway: '#9AA59F', rail: '#10273A', border: '#728EA0', toExplore: '#68A99A' },
    pale: 0.5, sky: ['#123559', '#4C5D84', '#C98A72'],
  },
  red: {
    a: { land: '#A63D2B', urban: '#A8432F', wood: '#913322', park: '#8C301F', sand: '#AB4531', building: '#8E3424', sea: '#0D3542', minor: '#CF6C4C', major: '#E29675', motorway: '#EDB08F' },
    b: { land: '#7A3129', urban: '#7D372C', wood: '#6A2A21', park: '#66281F', sand: '#833C30', building: '#652A22', sea: '#0B2D39', minor: '#B06A53', major: '#CB8C70', motorway: '#DBA587' },
    c: { land: '#552623', urban: '#582B26', wood: '#48201D', park: '#451F1C', sand: '#5E302A', building: '#43201E', sea: '#092530', minor: '#8D5746', major: '#AE765F', motorway: '#C39277' },
    pale: 0, sky: ['#0B2A33', '#4C454A', '#A3523A'],
  },
  dark: {
    a: { land: '#2C5147', urban: '#31584D', wood: '#25483F', park: '#264B42', sand: '#38604F', building: '#254A40', sea: '#12607F', minor: '#6E9A8B', major: '#8BB5A4', motorway: '#A4C8B5' },
    b: { land: '#1F4238', urban: '#234A3F', wood: '#193830', park: '#1A3B33', sand: '#2A5043', building: '#1A3C33', sea: '#0F5575', minor: '#568173', major: '#719C8B', motorway: '#8AB09F' },
    c: { land: '#16362D', urban: '#1B3E35', wood: '#112D27', park: '#12322A', sand: '#20443A', building: '#123028', sea: '#0E4F6E', minor: '#416F61', major: '#5C8C7B', motorway: '#77A693' },
    pale: 0, sky: ['#03121A', '#0F2F2C', '#3D7762'],
  },
  'red-night': {
    a: { land: '#5A2E22', urban: '#633426', wood: '#4C261C', park: '#4A241B', sand: '#6A3A2B', building: '#4B271D', sea: '#0D3340', minor: '#A2684E', major: '#C4825F', motorway: '#DDA07C' },
    b: { land: '#4A251B', urban: '#532B1F', wood: '#3E1E16', park: '#3B1C14', sand: '#593022', building: '#3D1F17', sea: '#0B2D39', minor: '#8D5740', major: '#B47253', motorway: '#D3916C' },
    c: { land: '#3E1D14', urban: '#472318', wood: '#33170F', park: '#30150E', sand: '#4D281B', building: '#321810', sea: '#0A2630', minor: '#7A4733', major: '#A5603F', motorway: '#C98059' },
    pale: 0, sky: ['#08161C', '#2E1E20', '#6B3424'],
  },
};
/** A look at dusk, `k` strong. 0 gives the look itself. */
export function duskOf(l: Look, k: number = LIT): Look {
  if (k <= 0) return l;
  const d = DUSK[l === RED_NIGHT ? 'red-night' : l.id], { A, B } = STRENGTHS, day = l as Ground;
  const [from, to, f] = k <= A ? [day, { ...day, ...d.a }, k / A] : k <= B ? [{ ...day, ...d.a }, { ...day, ...d.b }, (k - A) / (B - A)] : [{ ...day, ...d.b }, { ...day, ...d.c }, Math.min(1, (k - B) / (1 - B))];
  const out = { ...l } as Look;
  for (const g of GROUND) out[g] = mix(from[g], to[g], f as number);
  // pale names on a darkened ground; on the lightest day ones they stay dark
  if (l.night || k >= d.pale) Object.assign(out, l.night ? { halo: mix(out.land, '#000000', 0.5) } : { night: true, text: '#FFF8E9', halo: mix(out.land, '#04141C', 0.62), waterText: '#D5ECEE', edge: '#0B2230', skyText: '#FFF8E9', sun: '#FFE2A6', sky: d.sky });
  else Object.assign(out, { halo: mix(out.land, '#FFFFFF', 0.45), sky: ['#4E93A8', '#86AEB9', '#B9CDD0'] });
  return out;
}

/**
 * The light itself, the same gold as the page that lights up after a trip (components/UnlitScene.tsx): the way in gold, pale down its
 * middle. Where it was driven, a dashed line down the middle like the paint on a road, in the person's own colour with a thin dark
 * edge, so that yellow shows on gold too. Where it was walked, footprints.
 */
export const GOLD = { road: '#FFC24A', middle: '#FFF3CC', glow: '#FFB637', edge: '#3A2606', /** a footprint, as in assets/markers/prints */ foot: '#4A3208' };
/**
 * The dashes. They double in size with every step closer, as the ground does, so they stay where they are on the road while the map is
 * zoomed instead of crawling along it. Lengths are in widths of the line (the map's own way of saying it), without the round ends.
 * The dark edge is the same dashes drawn wider: the same length on the ground, and round ends that stick out evenly all round.
 */
export const DASH = { from: 15, full: 15.8, /** width at zoom 16 */ width: 3, edge: 1.55, on: 2.4, off: 3.9 };

// ───────────────────────── how the map draws them, for every line on the lit map: roads, walks, a chosen day, and the trip being recorded
const z = (...stops: any[]) => ['interpolate', ['linear'], ['zoom'], ...stops] as any;
/** The width at zoom 16, doubling with every step closer: what is painted on the ground grows as the ground does. */
export const painted = (at16: number, by?: any) => ['interpolate', ['exponential', 2], ['zoom'], ...[14, 19].flatMap((q) => [q, by ? ['*', by, at16 * 2 ** (q - 16)] : at16 * 2 ** (q - 16)])] as any;
/** The way itself. `n`: a share of its width; `k`: bolder from far off, for somebody with only a few roads. */
export const wayWidth = (n = 1, k = 1) => z(2, 1.1 * n, 4, 1.6 * n, 6, Math.max(1.6, 1.4 * k) * n, 10, Math.max(1.8, 2 * k) * n, 12, 2.6 * n, 14, 5.4 * n, 16, 13 * n, 18, 34 * n, 19, 54 * n);
export const GLOW_BLUR = z(4, 3, 10, 7, 13, 9, 15, 18, 16, 26, 18, 60), GLOW_WIDTH = z(4, 6, 10, 11, 13, 16, 15, 30, 16, 45, 18, 106);
/** Pale and warm down the middle, with a clear golden edge each side: from far off, where nobody could see it, nothing is drawn. */
export const wayMiddle = (width: any) => ({ 'line-color': GOLD.middle, 'line-opacity': z(10, 0, 12, 0.65, 13, 0.7, 15, 0.85), 'line-blur': z(6, 0.3, 14, 0.7, 16, 1.2, 18, 3), 'line-width': width }) as any;
export const MIDDLE = 0.58;
/** Dashes and footprints come in together, once they are big enough to read. */
export const paintIn = (to: any = 1) => z(DASH.from, 0, DASH.full, to);
export const DASHES = [DASH.on, DASH.off], DASHES_EDGE = DASHES.map((x) => x / DASH.edge), SOLID = [1, 0];
/** Footprints along a line whose features say their picture and strength (`icon`, `o`): see components/MapPeople.tsx on why they do. */
export const PRINTS = {
  layout: { 'symbol-placement': 'line', 'symbol-spacing': 32, 'icon-image': ['get', 'icon'], 'icon-size': z(15, 0.6, 16, 1.05, 17, 1.6, 18, 2.4), 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-padding': [0], 'icon-ignore-placement': true },
  paint: { 'icon-opacity': paintIn(['get', 'o']) },
} as any;
/** Gold by day, on the pale map: deeper than at night, with a thin warm brown edge. */
export const GOLD_DAY = { road: '#FFB92E', edge: '#7A4E12' };
export const goldDayWidth = (n = 1, more = 0) => z(2, 1.7 * n + more * 0.5, 6, 2.3 * n + more * 0.7, 10, 3 * n + more, 12, 3.8 * n + more, 14, 5.6 * n + more, 16, 13 * n + more * 1.3, 18, 34 * n + more * 2, 19, 54 * n + more * 2);
/** A walk on the main map by day: the same, a little slimmer. */
const goldDayWalk = (width: any[]) => ['interpolate', ['linear'], ['zoom'], ...width] as any;
export const WALK_GOLD_DAY = {
  edge: { 'line-color': GOLD_DAY.edge, 'line-opacity': 0.95, 'line-blur': 0, 'line-width': goldDayWalk([11, 3.6, 14, 6.4, 16, 12.5, 18, 31, 19, 50]) },
  way: { 'line-color': GOLD_DAY.road, 'line-opacity': 1, 'line-width': goldDayWalk([11, 2, 14, 4.6, 16, 10, 18, 27, 19, 45]), 'line-dasharray': SOLID },
} as any;
/**
 * One walk on a page of its own, which is mostly seen from far enough off that the whole of it fits: bolder than on the main map, with its
 * footprints from there too. `ahead`: the part not walked again yet, while it is watched. By day a thin brown edge holds the gold on pale ground.
 */
const WALKED = [12, 8, 15, 12, 16, 15, 17, 27, 18, 36, 19, 54], walked = (n: number, more = 0) => z(...WALKED.map((v, i) => (i % 2 ? v * n + more : v)));
export const walkPaint = (night: boolean) => ({
  light: { 'line-color': GOLD.glow, 'line-opacity': night ? 0.5 : 0.34, 'line-blur': walked(0.9), 'line-width': walked(2.7) },
  ahead: { 'line-color': GOLD.road, 'line-opacity': night ? 0.34 : 0.5, 'line-width': walked(0.8) },
  edge: { 'line-color': '#7A4E12', 'line-opacity': night ? 0 : 0.95, 'line-width': walked(1, 2) },
  gold: { 'line-color': GOLD.road, 'line-width': walked(1) },
  middle: { 'line-color': GOLD.middle, 'line-opacity': 0.8, 'line-blur': 1, 'line-width': walked(MIDDLE) },
  prints: { 'icon-opacity': 0.9 },
}) as any;
export const WALK_PRINTS = { ...PRINTS.layout, 'icon-image': 'rlt-m-steps', 'symbol-spacing': 26, 'icon-size': z(12, 0.85, 15, 1.1, 16, 1.25, 17, 1.8, 18, 2.4), 'icon-allow-overlap': true } as any;
/** The trip being recorded, lit behind them as they go. */
export const trackPaint = (color: string, walk: boolean) => ({
  light: { 'line-color': GOLD.glow, 'line-opacity': 0.34, 'line-blur': GLOW_BLUR, 'line-width': GLOW_WIDTH },
  gold: { 'line-color': GOLD.road, 'line-blur': z(10, 0.4, 16, 0.8), 'line-width': wayWidth() },
  middle: wayMiddle(wayWidth(MIDDLE)),
  dashes: { 'line-color': color, 'line-opacity': walk ? 0 : paintIn(), 'line-width': painted(DASH.width), 'line-dasharray': DASHES },
}) as any;
/** A chosen day or time: lit just the same. */
export const RANGE = {
  light: { 'line-color': GOLD.glow, 'line-opacity': 0.34, 'line-blur': GLOW_BLUR, 'line-width': GLOW_WIDTH },
  gold: { 'line-color': GOLD.road, 'line-opacity': 1, 'line-blur': z(10, 0.4, 16, 0.8), 'line-width': wayWidth() },
  middle: wayMiddle(wayWidth(MIDDLE)),
  edge: { 'line-color': GOLD.edge, 'line-opacity': paintIn(), 'line-width': painted(DASH.width * DASH.edge), 'line-dasharray': DASHES_EDGE },
  drive: { 'line-opacity': paintIn(), 'line-width': painted(DASH.width), 'line-dasharray': DASHES },
} as any;
/**
 * The same street when one drive is looked at by itself (a trip watched again, a drive passed on): never so thin from far out that the way is
 * lost, and its paint seen from a little further up, because most of them are looked at from about 14, where the big map's would be a hair.
 * A drive passed on is golden by day too (Kara, 2 January 2027), with a dark kerb that lifts it off the pale ground, and its line, gap, line
 * from every height (`kerb`, `far`). A trip watched again by day keeps `day`: line, gap, line in their own colour on a strip, as the main map.
 */
export const ONE = {
  marks: 13.4,
  street: (k = 1, more = 0) => z(...[4, 2.6, 10, 4.4, 13, 6.4, 14, 8, 16, 13, 18, 34, 19, 54].map((v, i) => (i % 2 ? v * k + more : v))),
  paint: (k = 1) => ['interpolate', ['exponential', 2], ['zoom'], 14, 1.9 * k, 16, DASH.width * k, 19, DASH.width * k * 8] as any,
  glow: { 'line-color': GOLD.glow, 'line-opacity': 0.32, 'line-blur': z(4, 5, 13, 11, 15, 18, 16, 26, 18, 60), 'line-width': z(4, 9, 13, 21, 15, 32, 16, 45, 18, 106) },
  middle: { 'line-color': GOLD.middle, 'line-opacity': z(4, 0.6, 13, 0.7, 15, 0.85), 'line-blur': z(6, 0.3, 14, 0.7, 16, 1.2, 18, 3) },
  /** by day on a drive passed on: how much wider its thin kerb is, and its dashes from too far off for the paint on the road. Thin and far apart, so the street is gold first */
  kerb: 2, far: { width: z(4, 0.9, 10, 1.4, 13, 2, 14, 2.5), dashes: [3, 4] },
  /** by day: how wide at each height, the strip that much wider, and its dashes */
  day: [6, 3.2, 10, 4.2, 14, 5.6, 16, 7, 18, 10], strip: 3.4, dashes: [1.9, 2],
};
/** The pool of light under a lit lamp. `from`: how close lamps are first shown, where it comes in from nothing. On the map far off, the lamp's own light is enough. */
export const poolPaint = (from: number) => ({
  'circle-color': GOLD.glow, 'circle-pitch-alignment': 'map', 'circle-blur': 1,
  'circle-opacity': from < 13 ? z(11.5, 0, 13, 0.3, 15, 0.5) : z(from, 0, from + 1, 0.5),
  'circle-radius': ['interpolate', ['exponential', 1.6], ['zoom'], 11, 9, 14, 22, 16, 42, 18, 100],
}) as any;
