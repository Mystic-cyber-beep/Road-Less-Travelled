import { A_FEW, Steps } from './bySteps';
import type { LonLat } from './geo';
import { SHAPE } from './lamp';

/** The still maps: a place, a day or everywhere somebody has been, in a few flat colours. services/placeMaps.ts draws and keeps them. */

/** Said on, or right under, every one of them: everybody the licences ask to be named. */
export const PICTURE_CREDIT = '© OpenStreetMap contributors, OpenMapTiles, OpenFreeMap';
/** The corner those words stand in, `bottom` up from the foot of a picture `w` wide, where no name may be written: left, top, right, bottom. */
export const creditBox = (w: number, h: number, bottom = 0): [number, number, number, number] => [Math.max(0, w - 204), h - bottom - 40, w, h - bottom];

/** The flat colours of these maps: the same three looks as the poster maps. */
export const SPOT_LOOKS = {
  gulf: { land: '#F3E2BD', wood: '#ABCFA8', sea: '#0B7F8C', minor: '#FFFAEE', major: '#E0AC58' },
  red: { land: '#BF4128', wood: '#A93720', sea: '#0F3B47', minor: '#D9704E', major: '#F7B795' },
  redNight: { land: '#3A1A12', wood: '#30150E', sea: '#0A2630', minor: '#74402C', major: '#C98059' },
  /** The last light after sunset, as on the big map (core/litMap.ts): blue sea, green hills, and land unlike either, so it can be seen where you are */
  dark: { land: '#3F526E', wood: '#23614B', sea: '#07568A', minor: '#8A9DB9', major: '#B5C0D0' },
} as const;
/** Beaches, on the dusk map. */
export const SAND = '#77706F';
export type SpotLook = keyof typeof SPOT_LOOKS;
/** What the names on the night map are written in. The edge round them is darker than any ground, so they can be read over a road too. */
export const NIGHT_NAMES = { place: '#FFF8E9', road: '#E6EBF3', water: '#C9E6F7', edge: '#1A2B3B', waterEdge: '#05304F' } as const;

/** Where the names on a still map must not be (their road, its lamps, the edges of the picture), and how much bigger than usual they are written. */
export interface SpotNames { clear: LonLat[]; big: number; /** south and north: only places between them are named, so one near the seam of two strips is never named on both */ from?: number; to?: number; }
/** Something every name keeps away from is this wide on the picture, in dots. */
export const CLEAR_BOX = 14;

type XY = [number, number];
export interface SpotFrame { center: LonLat; zoom: number }
/** `back`: which place a spot on the picture is. */
export interface Placed extends SpotFrame { back: (p: XY) => LonLat }
export interface Strip extends SpotFrame { /** the size it is drawn */ width: number; height: number; /** where it lies on the picture */ left: number; top: number; w: number; h: number }
/**
 * How a picture is really drawn. The free map only has its side streets from a whole step closer, so it is drawn from that step and laid
 * down smaller: the same places, far more streets. That can be four times the dots, and the phone writes each picture down in one go,
 * so a big one is drawn in a few strips, none of them more than the newest day's map always was. They share a dot, so no line shows between them.
 */
export const MOST_DOTS = 125_000;
export function stripsOf(f: Placed, w: number, h: number): { up: number; strips: Strip[] } {
  // just short of a whole step the next one along has hardly any more names or streets than the picture needs: one more
  const zoom = Math.ceil(f.zoom + 0.25 - 0.001), up = 2 ** (zoom - f.zoom), n = Math.max(1, Math.ceil((w * h * up * up) / Math.max(MOST_DOTS, w * h * 1.03))), width = Math.ceil(w * up), height = Math.ceil((h * up) / n) + (n > 1 ? 2 : 0);
  return { up, strips: Array.from({ length: n }, (_, i) => {
    const y = (h * (i + 0.5)) / n;
    return { center: f.back([w / 2, y]), zoom, width, height, left: (w - width / up) / 2, top: y - height / up / 2, w: width / up, h: height / up };
  }) };
}
/** Everything on the picture that no name may be written on. `id` is another one when anything has moved. */
export interface Room { clear: LonLat[]; id: string; /** what it was called before the whole credit stood on it: the picture kept under that name does until the new one is drawn */ was?: string }
export function* roomSteps(f: Placed, w: number, h: number, { lines, lamps, lampH, covered, credit }: { /** where the credit is, when more of it is covered than it used to be */ credit?: [number, number, number, number]; lines: XY[][]; lamps: { x: number; y: number; lean: 1 | -1 }[]; lampH: number; /** left, top, right, bottom: what lies over the picture */ covered: [number, number, number, number][] }): Steps<Room> {
  const S = 9, had = new Set<number>(), clear: LonLat[] = []; let id = 7, done = 0;
  const add = (x: number, y: number) => {
    if (x < 0 || y < 0 || x > w || y > h) return;
    const k = Math.round(x / S) * 10_000 + Math.round(y / S);
    if (had.has(k)) return;
    had.add(k); id = (Math.imul(id, 31) + k) | 0;
    const [lon, lat] = f.back([x, y]); clear.push([Math.round(lon * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5]);
  };
  for (const l of lines) for (let i = 1; i < l.length; i++) {
    const [a, b] = [l[i - 1], l[i]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / S));
    for (let k = 0; k <= n; k++) { add(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n); if (!(++done % A_FEW)) yield; }
  }
  for (const l of lamps) { // its foot, its pole, and the light round its head
    const x = l.x + l.lean * lampH * SHAPE.onMap.arm, y = l.y - lampH * SHAPE.onMap.light;
    for (const [p, q] of [[l.x, l.y], [l.x, l.y - lampH / 2], [x, y], [x - S, y], [x + S, y], [x, y - S], [x, y + S]]) add(p, q);
  }
  yield;
  // the edges, and where one strip meets the next: a name is whole or isn't there
  const across = [2, h - 2, ...stripsOf(f, w, h).strips.slice(1).map((s) => s.top + 1)];
  for (let x = 0; x <= w; x += S) for (const y of across) add(x, y);
  for (let y = 0; y <= h; y += S) { add(2, y); add(w - 2, y); }
  const name = () => (id >>> 0).toString(36), cover = function* ([x0, y0, x1, y1]: [number, number, number, number]) { for (let y = y0; y <= y1; y += S) { for (let x = x0; x <= x1; x += S) add(x, y); yield; } };
  for (const c of covered) yield* cover(c);
  const was = name();
  if (credit) yield* cover(credit);
  return { clear, id: name(), ...(credit ? { was } : {}) };
}
/** Only the ones that matter to a strip. */
export const clearOf = (clear: LonLat[], f: Placed, s: Strip): LonLat[] => { const up = f.back([0, s.top - 20])[1], down = f.back([0, s.top + s.h + 20])[1]; return clear.filter((p) => p[1] <= up && p[1] >= down); };

const z = (...a: number[]) => ['interpolate', ['exponential', 1.5], ['zoom'], ...a];
const cls = (...kinds: string[]) => ['match', ['get', 'class'], kinds, true, false];
const of = (id: string, type: string, layer: string, paint: object, more: object = {}) => ({ id, type, source: 'openmaptiles', 'source-layer': layer, paint, ...more });
const LINE = ['==', ['geometry-type'], 'LineString'];
const road = (id: string, color: string, width: unknown, ...kinds: string[]) => of(id, 'line', 'transportation', { 'line-color': color, 'line-width': width }, { filter: ['all', LINE, cls(...kinds)], layout: { 'line-cap': 'round', 'line-join': 'round' } });

/**
 * A poster of a place: land, trees, water and roads in a few flat colours. With `names` it also says where it is: towns, suburbs and
 * main roads, wherever there is room. Only a map nobody else sees is given names; anything that can be shared has none.
 */
export function spotStyle(look: SpotLook, names?: SpotNames): string {
  const night = look === 'dark', c = SPOT_LOOKS[look];
  const roads = night ? [
    road('path', c.minor, z(12, 0.4, 15, 1.2), 'path', 'track', 'service'),
    road('small', c.minor, z(11, 0.7, 13, 1.3, 15, 3.4), 'minor', 'busway'),
    road('middle', c.minor, z(9, 0.7, 12, 1.7, 14, 3.6), 'tertiary'),
    road('big', c.major, z(7, 0.9, 10, 1.7, 12, 2.4, 14, 4.6), 'secondary', 'primary'),
    road('fast', c.major, z(6, 1.5, 10, 2.8, 12, 3.4, 14, 6), 'trunk', 'motorway'),
  ] : [
    road('path', c.minor, z(12, 0.6, 15, 1.4), 'path', 'track', 'service'),
    road('small', c.minor, z(11, 0.6, 14, 2.6), 'minor', 'tertiary'),
    road('big', c.major, z(8, 1, 12, 2.6, 14, 5), 'secondary', 'primary', 'trunk', 'motorway'),
  ];
  return JSON.stringify({
    version: 8, name: 'A place',
    ...(names ? { glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf' } : {}),
    sources: {
      openmaptiles: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
      ...(names ? { clear: { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'MultiPoint', coordinates: names.clear } } } } : {}),
    },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': c.land } },
      of('trees', 'fill', 'landcover', { 'fill-color': c.wood, 'fill-antialias': false }, { filter: cls('wood', 'grass', 'wetland') }),
      of('park', 'fill', 'park', { 'fill-color': c.wood, 'fill-antialias': false }),
      ...(night ? [of('sand', 'fill', 'landcover', { 'fill-color': SAND, 'fill-antialias': false }, { filter: cls('sand') })] : []),
      of('stream', 'line', 'waterway', { 'line-color': c.sea, 'line-width': z(8, 0.6, 13, 1.8, 16, 5) }),
      of('sea', 'fill', 'water', { 'fill-color': c.sea, 'fill-antialias': false }, { filter: ['!=', ['get', 'brunnel'], 'tunnel'] }),
      ...roads,
      ...(names ? written(names) : []),
    ],
  });
}

/** The names, least important first: where there isn't room for all of them the map keeps the last ones. */
function written({ big, from = -90, to = 90 }: SpotNames): object[] {
  const here = ['within', { type: 'Polygon', coordinates: [[[-180, from], [180, from], [180, to], [-180, to], [-180, from]]] }];
  const n = NIGHT_NAMES, size = (...a: number[]) => ['interpolate', ['linear'], ['zoom'], ...a.map((x, i) => (i % 2 ? Math.round(x * big * 10) / 10 : x))];
  const name = (id: string, layer: string, filter: unknown, px: unknown, { font = 'Bold', color = n.place as string, edge = n.edge as string, minzoom, ...layout }: { font?: string; color?: string; edge?: string; minzoom?: number; [k: string]: unknown } = {}) =>
    of(id, 'symbol', layer, { 'text-color': color, 'text-halo-color': edge, 'text-halo-width': 1.5 }, { filter, ...(minzoom ? { minzoom } : {}),
      layout: { 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']], 'text-font': [`Noto Sans ${font}`], 'text-size': px, 'text-max-width': 7, ...layout } });
  // a place's name may step aside from what is in its way before it is left out
  const place = (id: string, px: unknown, minzoom: number, room: number, ...kinds: string[]) => name(id, 'place', ['all', cls(...kinds), here], px, { minzoom, 'text-padding': room * big, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99], 'text-variable-anchor': ['center', 'top', 'bottom', 'left', 'right', 'top-left', 'top-right', 'bottom-left', 'bottom-right'], 'text-radial-offset': id === 'city' ? 1.9 : 1.3, 'text-justify': 'auto' });
  const along = { 'symbol-placement': 'line', 'symbol-spacing': Math.round(180 * big), 'text-max-angle': 30, 'text-padding': 4 * big, font: 'Regular', color: n.road };
  return [
    name('street-name', 'transportation_name', ['all', LINE, cls('minor', 'tertiary')], size(13, 11, 16, 13), { ...along, minzoom: 13 }),
    name('road-name', 'transportation_name', ['all', LINE, cls('secondary', 'primary', 'trunk', 'motorway')], size(10, 11, 14, 12.5), { ...along, minzoom: 10 }),
    name('water-name', 'water_name', ['all', ['==', ['geometry-type'], 'Point'], here], size(6, 11.5, 12, 13), { font: 'Italic', color: n.water, edge: n.waterEdge, 'text-padding': 6 * big }),
    name('river-name', 'waterway', ['all', LINE, ['==', ['get', 'class'], 'river']], size(11, 11, 15, 13), { ...along, font: 'Italic', color: n.water, edge: n.waterEdge, minzoom: 11 }),
    place('village', size(9, 11.5, 14, 14), 8.5, 3, 'village'),
    place('suburb', size(10.5, 11.5, 14, 14.5), 10.5, 3, 'suburb'),
    place('town', size(7, 12, 13, 16), 6.5, 3, 'town'),
    place('city', size(4, 13, 12, 19), 4, 3, 'city'),
    // nothing anybody can see: it only holds its ground, so no name is ever written there
    { id: 'clear', type: 'symbol', source: 'clear', paint: { 'text-color': n.edge, 'text-opacity': 0.01 }, layout: { 'text-field': '.', 'text-font': ['Noto Sans Regular'], 'text-size': 6, 'text-padding': (CLEAR_BOX / 2) * big, 'text-allow-overlap': true } },
  ];
}
