import { Steps, straight } from './bySteps';
import { LonLat, simplifySteps } from './geo';
import { PURPOSE_COLOR_CHOICES } from './purpose';
import { splitAtDateLine } from './tripStory';

/**
 * The poster maps: three bold looks drawn from the same free OpenStreetMap tiles as the everyday map
 * (OpenFreeMap: same tiles, same lettering, so an area saved for offline covers them too). Each is one
 * small style of about 35 layers, where the everyday style has over 100: less for a phone to draw.
 */
export type LookId = 'red' | 'gulf' | 'dark';
export interface Look {
  id: LookId; name: string; blurb: string; night: boolean;
  land: string; urban: string; wood: string; park: string; sand: string; building: string; sea: string;
  minor: string; major: string; motorway: string; rail: string; border: string;
  text: string; halo: string; waterText: string;
  /** around every road somebody has driven, so each person's own colour stays clear of the ground */
  edge: string;
  /** roads still to explore: the poster's own road colour, a little stronger */
  toExplore: string;
  sky: readonly [string, string, string]; sun: string; skyText: string;
  /** a played journey, by how it was travelled */
  travel: { driving: string; passenger: string; walking: string; cycling: string; flying: string };
  travelEdge: string;
}

/** Gulf first: the one Kara chose for everyone to see first. */
export const LOOKS: readonly Look[] = [
  {
    id: 'gulf', name: 'Gulf', blurb: 'Warm sand and bright blue-green water', night: false,
    land: '#F3E2BD', urban: '#EDD8AC', wood: '#ABCFA8', park: '#A3CCA6', sand: '#FBEBC0', building: '#DDC391', sea: '#0B7F8C',
    minor: '#FFFAEE', major: '#E0AC58', motorway: '#CF9038', rail: '#A98F62', border: '#8A6D3B',
    text: '#0E3438', halo: '#FBF1D9', waterText: '#F2FFFC', edge: '#0B2F34', toExplore: '#3E8F6A',
    sky: ['#5FBDBE', '#A9D9CE', '#FFEFC9'], sun: '#FFFFFF', skyText: '#0B2F34',
    travel: { driving: '#C4260A', passenger: '#1B4FA8', walking: '#8E1F6B', cycling: '#4B2E8C', flying: '#0B2F34' }, travelEdge: '#FFFFFF',
  },
  {
    id: 'red', name: 'Red Earth', blurb: 'Ochre land, deep gulf, cream roads', night: true,
    land: '#BF4128', urban: '#C1472D', wood: '#A93720', park: '#A3351F', sand: '#C2492F', building: '#A83A23', sea: '#0F3B47',
    minor: '#D9704E', major: '#EE9E7C', motorway: '#F7B795', rail: '#8F2C18', border: '#F0B08F',
    text: '#FFF6E6', halo: '#8E2B17', waterText: '#A9DDE0', edge: '#FFF3D9', toExplore: '#F2A683',
    sky: ['#0F3B47', '#6E5F5B', '#F5B183'], sun: '#FFEBC4', skyText: '#FFF3DE',
    travel: { driving: '#FFF3D9', passenger: '#8FE8E4', walking: '#FFD23F', cycling: '#E3CCFF', flying: '#FFFFFF' }, travelEdge: '#5A1508',
  },
  {
    id: 'dark', name: 'After dark', blurb: 'Night forest with glowing roads', night: true,
    land: '#14332B', urban: '#193C33', wood: '#0F2A24', park: '#103028', sand: '#1F4238', building: '#214A3F', sea: '#0E4F6E',
    minor: '#2F5B4E', major: '#4E7F6F', motorway: '#6A9C89', rail: '#0A211B', border: '#6F9384',
    text: '#EAF4E6', halo: '#0A1F19', waterText: '#8FC4CF', edge: '#04120F', toExplore: '#6FA18E',
    sky: ['#03121A', '#0F2F2C', '#3D7762'], sun: '#F6EBC8', skyText: '#F1F6EA',
    travel: { driving: '#FFC24A', passenger: '#6FD3FF', walking: '#8DF5B4', cycling: '#D9B3FF', flying: '#F1F6EA' }, travelEdge: '#04120F',
  },
];
/** What a person picked: a look, the everyday map, or "match my colours". */
export type MapChoice = LookId | 'plain' | 'auto';
const FOR_COLOURS: Record<string, LookId> = { earth: 'red', afterdark: 'dark' };
/**
 * Which poster map to show; null is the everyday one. What somebody picked always wins, the everyday map too. Never picked: it matches
 * the app's colours, Red Earth and After dark with their own, the rest with Gulf by day and the one night after that. A Day or Night saved
 * by a version from before there were these maps says only how the everyday map looks, so it keeps nobody from the map everyone else has.
 */
export const lookFor = (picked: MapChoice | null, colours: string, atNight: boolean): LookId | 'night' | null =>
  (picked === 'plain' ? null : picked && picked !== 'auto' ? picked : FOR_COLOURS[colours] ?? (atNight ? 'night' : 'gulf'));
/**
 * The look of a drawn sky or a picture map: by night when the app is dark, and always with the After dark colours. A postcard and its
 * stamp leave `atNight` out: a card is a thing in the hand, and keeps the look of when the trip was.
 */
export const printLook = (colours: string | undefined, atNight = false): LookId => (colours === 'earth' ? 'red' : colours === 'afterdark' || atNight ? 'dark' : 'gulf');
export const lookOf = (id: LookId): Look => LOOKS.find((l) => l.id === id) ?? LOOKS[0];
/** Red Earth's dusk, later: with the app dark its sky stops short of peach, so pale words can be read all the way down it. */
export const RED_LATE = ['#0B2A33', '#4C454A', '#A3523A'] as const;
const redLate: Look = { ...lookOf('red'), sky: RED_LATE };
/** Red Earth after dark: the same country with the sun gone. Deep red-brown ground, a dark sky, and its own warm lamps and cream road. By day, and on postcards, it is never used. */
export const RED_NIGHT: Look = {
  ...lookOf('red'), land: '#3A1A12', urban: '#442016', wood: '#30150E', park: '#2D130D', sand: '#4A2518', building: '#54301F', sea: '#0A2630',
  minor: '#74402C', major: '#A5603F', motorway: '#C98059', rail: '#1E0B07', border: '#B57A5E', text: '#FFF1DC', halo: '#1F0C07', waterText: '#8FC4CF', toExplore: '#C27D58',
  sky: ['#08161C', '#2E1E20', '#6B3424'], travelEdge: '#1C0804',
};
/**
 * The one night, for everyone who hasn't picked another: the last light after sunset, as on the main map in the evening. Its ground is
 * `duskOf` Gulf's (core/litMap.ts; a test keeps them the same), its sky deep blue to a little rose, stopping where pale words can still be
 * read on it, and its journeys are in colours made for the dark. After dark, the green one, is for people who chose it.
 */
export const NIGHT: Look = {
  ...lookOf('dark'), name: 'After sunset', land: '#3F526E', urban: '#3A4C67', wood: '#23614B', park: '#2A6B52', sand: '#77706F', building: '#31425C', sea: '#07568A',
  minor: '#8A9DB9', major: '#B5C0D0', motorway: '#D8CBB9', rail: '#2B3A53', border: '#BAC3DB', text: '#FFF8E9', halo: '#1A3240', waterText: '#D5ECEE', edge: '#0B2230', toExplore: '#9BD0C0',
  sky: ['#123559', '#4C5D84', '#A15F6A'], sun: '#FFE2A6', skyText: '#FFF8E9', travelEdge: '#0B2230',
};
/** The last of the sun on the horizon, as on the map after sunset: for a sky whose words all stand higher up, in the blue. */
export const SUNDOWN = '#C98A72';
/** A look by its name, with the two nights that can't be picked by name. */
export const lookAs = (id: LookId | 'night', night = false): Look => (id === 'night' ? NIGHT : night && id === 'red' ? RED_NIGHT : lookOf(id));
/** The look of a page's drawn sky. */
export const skyLook = (colours: string | undefined, atNight: boolean): Look => (atNight && colours !== 'afterdark' ? (colours === 'earth' ? RED_NIGHT : NIGHT) : lookOf(printLook(colours)));
/** The same for the sky over a map, whose look has been chosen already: somebody who picked the Red Earth map by name keeps its ground at night, under a later sky. */
export function lateSky(l: Look, atNight: boolean): Look { return atNight && l.id === 'red' && l !== RED_NIGHT ? redLate : l; }

// ───────────────────────── colour sums (the same ones the tests use)
const parts = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const luminance = (h: string) => {
  const [r, g, b] = parts(h).map((v) => v / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
export const mix = (a: string, b: string, k: number) => { const x = parts(a), y = parts(b); return `#${x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, '0')).join('')}`; };
/**
 * A colour as words and figures, on every ground it may stand on: itself where that reads (4.5 to 1), else the nearest
 * paler or deeper one that does. The colours of walks and purposes are made for lines on a map; on a dark card their words were lost.
 */
export function readable(hex: string, on: readonly string[]): string {
  const least = (c: string) => Math.min(...on.map((g) => contrast(c, g)));
  if (!/^#[0-9a-f]{6}$/i.test(hex) || least(hex) >= 4.5) return hex;
  const to = least('#FFFFFF') > least('#000000') ? '#FFFFFF' : '#000000';
  for (let k = 0.04; k < 1; k += 0.04) { const c = mix(hex, to, k); if (least(c) >= 4.5) return c; }
  return to;
}
/** Everything a road can run over. */
export const grounds = (l: Look) => [l.land, l.urban, l.wood, l.park, l.sand, l.building, iceOf(l)];
const iceOf = (l: Look) => (l.id === 'red' ? mix(l.land, l.sea, 0.16) : mix(l.land, '#FFFFFF', l.night ? 0.1 : 0.7));

/** The road colour everyone starts with (DEFAULT_ME). Until somebody picks another, their roads wear the look's own. */
export const UNPICKED = '#FF5A5F';
const isUnpicked = (hex: string) => hex.toUpperCase() === UNPICKED;
/** The edge of a driven road: the look's own beside its own colour, a strong dark or light one beside a colour somebody picked. */
export const roadEdge = (l: Look): any => ['match', ['get', 'color'], UNPICKED, l.travelEdge, l.edge];

/** How driven roads shine on each look: the light they throw on the ground, a stronger one round newer roads (last month, last few days), and their bright middle. */
export const glowOf = (l: Look): { light: string; halo: [number, number]; /** what colour that light is; none: their road's own */ tint?: string; core: string } =>
  l.id === 'gulf' ? { light: '#FFF4C4', halo: [0.2, 0.42], tint: '#FFB01F', core: '#FFE7A8' } : l.id === 'red' ? { light: '#FFC98F', halo: [0.3, 0.5], tint: '#FFD27A', core: '#FFFFFF' } : { light: l === NIGHT ? '#FFD9A0' : '#3D6B4F', halo: l === NIGHT ? [0.16, 0.34] : [0.32, 0.6], core: '#FFF6DA' };

/** Somebody's own colour, made lighter only as far as it takes to be seen after dark. In daylight looks the edge does that. */
export function roadColor(l: Look, hex: string): string {
  if (isUnpicked(hex)) return l.travel.driving; // nobody chose this one: each look has a better one
  if (l.id !== 'dark') return hex;
  const on = l === NIGHT ? [l.land, l.urban, l.wood, l.building] : grounds(l); // its sand and its parks are paler: there the dark edge does it, and the colour stays their own
  for (let k = 0; k < 1; k += 0.05) { const c = k ? mix(hex, '#FFFFFF', k) : hex; if (on.every((g) => contrast(c, g) >= 3)) return c; }
  return '#FFFFFF';
}
/** The same, as the map reads it: every colour that can be picked is looked up; any other is drawn as it is. */
export function roadExpression(l: Look, choices: readonly string[]): any {
  const pairs = [...new Set([...choices, ...PURPOSE_COLOR_CHOICES])].map((c) => [c, roadColor(l, c)]).filter(([a, b]) => a.toLowerCase() !== b.toLowerCase());
  return pairs.length ? ['match', ['get', 'color'], ...pairs.flat(), ['get', 'color']] : ['get', 'color'];
}

/** The same, softened into the ground (`k`: how far), so a road from another day is plainly there and quieter than the trip being recorded. */
export function quietRoads(l: Look, choices: readonly string[], k = 0.34): any {
  return ['match', ['get', 'color'], ...[...new Set([...choices, ...PURPOSE_COLOR_CHOICES])].flatMap((c) => [c, mix(roadColor(l, c), l.land, k)]), ['get', 'color']];
}

// ───────────────────────── the style
export const TILES = 'https://tiles.openfreemap.org/planet', GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
/** Whose map it is, in the words they ask for (their licences require it wherever the map is seen). */
export const CREDIT = 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap';
/** The first name layer. Lines the app draws go under it, so names stay readable. Same name as in the everyday style. */
export const FIRST_NAME = 'waterway_line_label';
/**
 * Where the names of places begin, by the same name in every style. The way somebody went goes over the road names, so its line is never broken,
 * and under the places; the street lamps beside it go here too, after it, so they stand in front of it.
 */
export const FIRST_PLACE = 'label_other';
/** The first road layer. Soft shapes on the ground (how sure a position is) go under it. */
export const FIRST_ROAD = 'poster-path';

const z = (...a: any[]) => ['interpolate', ['exponential', 1.5], ['zoom'], ...a], lin = (...a: any[]) => ['interpolate', ['linear'], ['zoom'], ...a];
const cls = (...c: string[]) => ['match', ['get', 'class'], c, true, false];
const NAME = ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']];

/** A place's name moves over when something stands on it (you, or a photo), instead of being covered. */
const ASIDE = { 'text-variable-anchor': ['center', 'top', 'bottom', 'left', 'right'], 'text-radial-offset': 0.9, 'text-justify': 'auto' };

function build(l: Look): object {
  const src = (id: string, type: string, layer: string, more: object) => ({ id, type, source: 'openmaptiles', 'source-layer': layer, ...more });
  const area = (id: string, layer: string, color: string, filter?: any, more: object = {}) => src(id, 'fill', layer, { ...(filter ? { filter } : {}), ...more, paint: { 'fill-color': color, 'fill-antialias': false } });
  const line = (id: string, filter: any, color: any, width: any, more: any = {}) => src(id, 'line', more.layer ?? 'transportation', {
    ...(more.minzoom ? { minzoom: more.minzoom } : {}), ...(filter ? { filter } : {}), layout: { 'line-cap': more.dash ? 'butt' : 'round', 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': width, ...(more.dash ? { 'line-dasharray': more.dash } : {}) },
  });
  const name = (id: string, layer: string, filter: any, size: any, more: any = {}) => src(id, 'symbol', layer, {
    ...(more.minzoom ? { minzoom: more.minzoom } : {}), ...(more.maxzoom ? { maxzoom: more.maxzoom } : {}), ...(filter ? { filter } : {}),
    layout: { 'text-field': more.field ?? NAME, 'text-font': [more.font ?? 'Noto Sans Bold'], 'text-size': size, 'text-max-width': more.wrap ?? 8, ...(layer === 'place' ? ASIDE : {}), ...more.layout },
    paint: { 'text-color': more.color ?? l.text, 'text-halo-color': more.halo ?? l.halo, 'text-halo-width': more.haloWidth ?? 1.6 },
  });
  const road = ['==', ['geometry-type'], 'LineString'];
  // side streets come up out of the ground as you get close, so a suburb seen from above isn't a net
  const near = (from: string, to: string) => lin(12, from, 15, to);
  const isWalk = ['all', road, cls('path')];
  return {
    version: 8, name: `Road Less Travelled: ${l.name}`, glyphs: GLYPHS,
    sources: { openmaptiles: { type: 'vector', url: TILES } },
    layers: [
      { id: 'poster-land', type: 'background', paint: { 'background-color': l.land } },
      area('poster-urban', 'landuse', l.urban, cls('residential', 'suburb', 'neighbourhood', 'commercial', 'industrial', 'retail')),
      area('poster-wood', 'landcover', l.wood, cls('wood', 'grass', 'wetland')),
      area('poster-park', 'park', l.park),
      area('poster-pitch', 'landuse', l.park, cls('pitch', 'cemetery', 'stadium'), { minzoom: 12 }),
      area('poster-sand', 'landcover', l.sand, cls('sand')),
      area('poster-ice', 'landcover', iceOf(l), cls('ice')),
      area('poster-runway-area', 'aeroway', l.building, ['==', ['geometry-type'], 'Polygon'], { minzoom: 11 }),
      line('poster-stream', null, l.sea, z(8, 0.6, 12, 1.4, 16, 5), { layer: 'waterway' }),
      area('poster-sea', 'water', l.sea, ['!=', ['get', 'brunnel'], 'tunnel']),
      src('poster-building', 'fill', 'building', { minzoom: 14, paint: { 'fill-color': l.building, 'fill-opacity': lin(14, 0, 15.2, 1) } }),
      line(FIRST_ROAD, isWalk, near(l.minor, mix(l.minor, l.major, 0.6)), z(13, 0.7, 16, 1.6, 19, 4), { minzoom: 13, dash: [2, 1.2] }),
      line('poster-rail', ['all', road, cls('rail', 'transit')], l.rail, z(9, 0.7, 14, 1.6, 18, 4), { minzoom: 9 }),
      line('poster-ferry', ['all', road, cls('ferry')], l.waterText, z(6, 0.7, 14, 1.8), { dash: [3, 2.4] }),
      line('poster-runway', ['==', ['geometry-type'], 'LineString'], l.minor, z(11, 1.5, 14, 8, 17, 40), { layer: 'aeroway', minzoom: 11 }),
      line('poster-service', ['all', road, cls('service', 'track')], near(l.urban, l.minor), z(12.5, 0.4, 15, 1.8, 19, 12), { minzoom: 12.5 }),
      line('poster-minor', ['all', road, cls('minor', 'busway', 'raceway')], near(l.minor, mix(l.minor, l.major, 0.35)), z(10.5, 0.35, 12, 0.9, 14, 3, 16, 8, 19, 30), { minzoom: 10.5 }),
      line('poster-tertiary', ['all', road, cls('tertiary')], near(l.minor, mix(l.minor, l.major, 0.65)), z(9, 0.5, 12, 1.4, 14, 4, 16, 11, 19, 38), { minzoom: 8.5 }),
      line('poster-secondary', ['all', road, cls('secondary')], l.major, z(7.5, 0.5, 12, 1.9, 14, 5, 16, 13, 19, 44), { minzoom: 7.5 }),
      line('poster-primary', ['all', road, cls('primary')], l.major, z(6, 0.5, 12, 2.4, 14, 6, 16, 15, 19, 50), { minzoom: 6 }),
      line('poster-motorway', ['all', road, cls('trunk', 'motorway')], l.motorway, z(4.5, 0.5, 8, 1.3, 12, 3.4, 14, 7, 16, 16, 19, 54), { minzoom: 4.5 }),
      line('poster-state', ['all', ['==', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]], l.border, z(3, 0.5, 8, 1.4), { layer: 'boundary', minzoom: 3, dash: [3, 2.5] }),
      line('poster-country', ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]], l.border, z(2, 0.7, 8, 2.4), { layer: 'boundary' }),

      // names, least important first: the map keeps the last ones when there isn't room for all
      name(FIRST_NAME, 'waterway', road, 12, { minzoom: 12, font: 'Noto Sans Italic', color: l.waterText, halo: l.sea, layout: { 'symbol-placement': 'line', 'symbol-spacing': 420 } }),
      name('poster-lane-name', 'transportation_name', ['all', road, cls('path', 'track', 'service')], 12, { minzoom: 16, font: 'Noto Sans Regular', layout: { 'symbol-placement': 'line', 'symbol-spacing': 300 } }),
      name('poster-street-name', 'transportation_name', ['all', road, cls('minor')], lin(14.5, 11.5, 17, 14.5, 19, 17), { minzoom: 14.5, layout: { 'symbol-placement': 'line', 'symbol-spacing': 280 } }),
      name('poster-road-name', 'transportation_name', ['all', road, cls('tertiary', 'secondary', 'primary', 'trunk', 'motorway')], lin(12.5, 11.5, 15, 13.5, 18, 17), { minzoom: 12.5, layout: { 'symbol-placement': 'line', 'symbol-spacing': 320 } }),
      // no road numbers (A3, B34): they were all over the map, and nobody looks for them here. Close by, roads have their names
      name(FIRST_PLACE, 'park', ['all', ['==', ['geometry-type'], 'Point'], ['<=', ['coalesce', ['get', 'rank'], 9], 3]], 12.5, { minzoom: 10, font: 'Noto Sans Italic' }),
      name('poster-peak-name', 'mountain_peak', ['<=', ['coalesce', ['get', 'rank'], 9], 2], 12.5, { minzoom: 10.5, field: ['concat', '▲ ', NAME] }),
      name('poster-water-name', 'water_name', ['==', ['geometry-type'], 'Point'], lin(3, 12, 10, 15), { font: 'Noto Sans Italic', color: l.waterText, halo: l.sea, layout: { 'text-letter-spacing': 0.08 } }),
      name('poster-water-line-name', 'water_name', road, 14, { font: 'Noto Sans Italic', color: l.waterText, halo: l.sea, layout: { 'symbol-placement': 'line' } }),
      name('poster-airport-name', 'aerodrome_label', ['has', 'iata'], 12.5, { minzoom: 10 }),
      name('poster-hamlet', 'place', cls('hamlet', 'isolated_dwelling', 'neighbourhood', 'quarter', 'island'), lin(11, 12, 16, 15), { minzoom: 11, maxzoom: 16.5 }),
      name('poster-suburb', 'place', cls('suburb'), lin(10.5, 12, 15, 17), { minzoom: 10.5, maxzoom: 16, layout: { 'text-padding': 8, 'symbol-sort-key': ['get', 'rank'] } }),
      name('poster-village', 'place', cls('village'), lin(8.5, 12, 13, 17), { minzoom: 8.5, layout: { 'text-padding': 8, 'symbol-sort-key': ['get', 'rank'] } }),
      name('poster-town', 'place', cls('town'), lin(6.5, 12.5, 10, 16, 14, 21), { minzoom: 6, layout: { 'text-padding': 10, 'symbol-sort-key': ['get', 'rank'] } }),
      name('poster-state-name', 'place', cls('state', 'province'), lin(4, 12, 7, 17), { minzoom: 4, maxzoom: 7.5, layout: { 'text-transform': 'uppercase', 'text-letter-spacing': 0.12 } }),
      name('poster-city', 'place', cls('city'), lin(3.5, 12.5, 8, 21, 12, 27), { minzoom: 3.5, maxzoom: 14.5, haloWidth: 2, layout: { 'text-padding': 12, 'symbol-sort-key': ['get', 'rank'] } }),
      name('poster-country-name', 'place', cls('country'), lin(1.5, 12, 5, 21), { maxzoom: 6.5, haloWidth: 2, layout: { 'text-transform': 'uppercase', 'symbol-sort-key': ['get', 'rank'] } }),
    ],
  };
}
/** A look as the map reads it. */
export const styleText = (l: Look) => JSON.stringify(build(l));
/** The same with the names of streets beside them from close by, for a map with something painted down the middle of its roads. */
export function namesBeside(l: Look): string {
  const s = build(l) as { layers: any[] };
  for (const n of s.layers) if (n['source-layer'] === 'transportation_name') n.layout['text-offset'] = lin(14.6, ['literal', [0, 0]], 15.4, ['literal', [0, 0.95]], 17, ['literal', [0, 1.35]], 19, ['literal', [0, 2]]);
  return JSON.stringify(s);
}
const made = new Map<string, string>();
/** Text, and the same text every time, so the map is never told to start again. */
export function posterStyle(id: LookId | 'night', night = false): string {
  const l = lookAs(id, night), key = l === RED_NIGHT ? 'red-night' : id;
  let s = made.get(key);
  if (!s) { s = styleText(l); made.set(key, s); }
  return s;
}

/** The names of towns, and how big their letters are drawn: the same sizes as the style above. */
export const TOWN_NAMES = [
  { layer: 'poster-hamlet', of: ['hamlet', 'isolated_dwelling', 'neighbourhood', 'quarter', 'island'], at: [11, 12, 16, 15] }, { layer: 'poster-suburb', of: ['suburb'], at: [10.5, 12, 15, 17] },
  { layer: 'poster-village', of: ['village'], at: [8.5, 12, 13, 17] }, { layer: 'poster-town', of: ['town'], at: [6.5, 12.5, 10, 16, 14, 21] }, { layer: 'poster-city', of: ['city'], at: [3.5, 12.5, 8, 21, 12, 27] },
] as const;
export function townSize(kind: string, zoom: number): number {
  const at: readonly number[] = (TOWN_NAMES.find((n) => (n.of as readonly string[]).includes(kind)) ?? TOWN_NAMES[4]).at;
  if (zoom <= at[0]) return at[1];
  for (let i = 2; i < at.length; i += 2) if (zoom <= at[i]) return at[i - 1] + ((at[i + 1] - at[i - 1]) * (zoom - at[i - 2])) / (at[i] - at[i - 2]);
  return at[at.length - 1];
}
/** From this close, a replay's map names everything again. */
export const NAMES_FROM = 13;
/** How far to each side a place still counts as one the road goes through, in metres. */
const THROUGH = 1500, MOST = 200;
/** The ground along everywhere that was travelled: one box for each straight piece. Null when there is none. */
export const wayAround = (lines: LonLat[][]): GeoJSON.MultiPolygon | null => straight(wayAroundSteps(lines));
/** The same with places to stop, for hours of driving. */
export function* wayAroundSteps(lines: LonLat[][]): Steps<GeoJSON.MultiPolygon | null> {
  const parts = lines.flatMap(splitAtDateLine);
  const piece = function* (tolerance: number): Steps<(readonly [LonLat, LonLat])[]> { const out: (readonly [LonLat, LonLat])[] = []; for (const l of parts) { const s = yield* simplifySteps(l, tolerance); for (let i = 1; i < s.length; i++) out.push([s[i - 1], s[i]]); } return out; };
  let t = 200, all = yield* piece(t);
  while (all.length > MOST && t < 50_000) all = yield* piece((t *= 1.6));
  const wide = THROUGH + t * 0.5, r5 = (x: number) => Math.round(x * 1e5) / 1e5, inside = (x: number) => r5(Math.max(-180, Math.min(180, x)));
  const boxes = all.slice(0, MOST).map(([a, b]) => {
    const ky = 1 / 111_320, kx = ky / Math.max(0.05, Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180)), dx = (b[0] - a[0]) / kx, dy = (b[1] - a[1]) / ky, m = Math.hypot(dx, dy) || 1, u = (dx / m) * wide, v = (dy / m) * wide;
    // anticlockwise from behind the start on the right, and a little past each end so corners are covered
    const at = (p: LonLat, x: number, y: number): LonLat => [inside(p[0] + x * kx), r5(p[1] + y * ky)], first = at(a, -u + v, -v - u);
    return [[first, at(b, u + v, v - u), at(b, u - v, v + u), at(a, -u - v, -v + u), first]];
  });
  return boxes.length ? { type: 'MultiPolygon', coordinates: boxes } : null;
}
/** The room a name keeps around itself from far out, so the few there are stand well apart. */
const APART: Record<string, number> = { 'poster-city': 22, 'poster-town': 46, 'poster-village': 34, 'poster-suburb': 34, 'poster-hamlet': 34 };
/** A map to watch a trip on. From far out it names cities, towns with room around them, and the smaller places the way goes through; the road and its lamps are what is seen. */
export function calmNames(style: string, way: GeoJSON.MultiPolygon | null): string {
  const s = JSON.parse(style), sea = ['poster-water-name', 'poster-state-name', 'poster-country-name', 'poster-city', 'poster-town'];
  for (const l of s.layers) {
    if (l.type !== 'symbol') continue;
    const apart = APART[l.id];
    if (apart) l.layout['text-padding'] = ['step', ['zoom'], apart, NAMES_FROM, l.layout['text-padding'] ?? 2];
    if (sea.includes(l.id) || (l.minzoom ?? 0) >= NAMES_FROM) continue;
    const far = apart && way ? ['all', l.filter, ['within', way]] : false;
    if (!far) l.minzoom = NAMES_FROM; else l.filter = ['step', ['zoom'], far, NAMES_FROM, l.filter];
    if (l.maxzoom != null && l.minzoom >= l.maxzoom) l.maxzoom = l.minzoom + 1;
  }
  return JSON.stringify(s);
}
