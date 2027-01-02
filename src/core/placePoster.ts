import { LonLat } from './geo';
import { Look, LookId, luminance, mix, posterStyle } from './posterMap';
import { PlaceKind } from './places';

/**
 * A picture for a place nobody has photographed for us yet: the map of that very spot, leaning back, in one of the
 * poster looks (core/posterMap.ts). This says how it is framed; services/placePosters.ts makes it and keeps it.
 */
/** Goes up when the framing or the colours change, so older pictures are made again. */
export const POSTER_VERSION = 3; // 3: without the credits the map library wrote into them
/** One size for every card, in the map's own points; cards show the part around the place. */
export const STILL = { width: 480, height: 640 };
/** How far down the picture the place is. The land above it runs back to the horizon, where the card's own sky begins. */
export const SPOT = 0.42;
const PITCH = 58;
/** How close: a café is a street corner, a park or a coast is seen from further out. */
const ZOOM: Partial<Record<PlaceKind, number>> = { cafe: 15.4, thrift: 15.4, market: 15, garden: 14.9, heritage: 14.8, picnic: 14.4, farm: 14, beach: 13.7, waterfall: 13.7, lookout: 13.3, camp: 13.3, reserve: 13, scenic: 12.4 };

/** Steady for a place, different from its neighbours in a list. */
export function hashOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
/** Gulf by day, the last light after sunset at night; After dark for people who chose those colours. */
export type ArtLook = LookId | 'night';
export const artLook = (night: boolean | 'afterdark'): ArtLook => (night === 'afterdark' ? 'dark' : night ? 'night' : 'gulf');
/** The deepest colour of a look, behind words. White reads on every one of them. */
export const deepOf = (l: Look) => (luminance(l.edge) < 0.05 ? l.edge : l.travelEdge);

export interface Shot { look: ArtLook; mapStyle: string; center: LonLat; zoom: number; pitch: number; bearing: number; width: number; height: number }
export function posterShot(id: string, kind: PlaceKind, at: LonLat, look: ArtLook): Shot {
  const zoom = ZOOM[kind] ?? 14, bearing = ((hashOf(`${id}~`) % 49) - 24 + 360) % 360;
  // the middle of the picture is nearer to us than the place: how much nearer, along the ground, for it to sit at SPOT
  const up = (0.5 - SPOT) * STILL.height, eye = 1.5 * STILL.height, p = (PITCH * Math.PI) / 180;
  const ground = (up * eye) / (eye * Math.cos(p) - up * Math.sin(p));
  const m = (ground * 78271.517 * Math.cos((at[1] * Math.PI) / 180)) / 2 ** zoom, b = (bearing * Math.PI) / 180;
  const center: LonLat = [at[0] - (m * Math.sin(b)) / (111_320 * Math.max(0.05, Math.cos((at[1] * Math.PI) / 180))), at[1] - (m * Math.cos(b)) / 111_320];
  return { look, mapStyle: wordless(look), center, zoom, pitch: PITCH, bearing, width: STILL.width, height: STILL.height };
}

const quiet = new Map<ArtLook, string>();
/**
 * The poster look, made for a wall: no words (the place's own name is the only one, and no lettering is asked for),
 * bolder roads and water, and after dark the roads that glow.
 */
function wordless(id: ArtLook): string {
  let s = quiet.get(id);
  if (!s) {
    const { glyphs, ...style } = JSON.parse(posterStyle(id)), night = id === 'dark' || id === 'night', green = id === 'dark';
    const layers = style.layers.filter((l: any) => l.type !== 'symbol' && l.id !== 'poster-rail').map((l: any) => {
      const big = /tertiary|secondary|primary|motorway/.test(l.id), paint = { ...l.paint };
      if (paint['line-width'] && Array.isArray(paint['line-width'])) paint['line-width'] = paint['line-width'].map((v: any, i: number) => (i > 3 && i % 2 === 0 && typeof v === 'number' ? v * (big ? 1.7 : 1.25) : v));
      if (night && big) paint['line-color'] = /tertiary/.test(l.id) ? (green ? '#8B7A45' : '#B59A63') : /secondary/.test(l.id) ? (green ? '#C79A45' : '#DDAA4E') : '#FFC24A';
      if (green && paint['fill-color'] && /sea/.test(l.id)) paint['fill-color'] = '#0B4157';
      if (green && paint['line-color'] && /stream/.test(l.id)) paint['line-color'] = '#1C6E8C';
      if (green && paint['fill-color'] && /wood|park/.test(l.id)) paint['fill-color'] = mix(paint['fill-color'], '#2F7A5A', 0.3);
      return { ...l, paint };
    });
    s = JSON.stringify({ ...style, layers });
    quiet.set(id, s);
  }
  return s;
}

/**
 * Where the still goes in a card of any shape: the place `spot` of the way down, the land filling everything below the
 * horizon. Above that is sky, so the still needn't reach the top.
 */
export function placeStill(width: number, height: number, spot = SPOT) {
  const k = Math.max(width / STILL.width, (height * (1 - spot)) / (STILL.height * (1 - SPOT))), w = STILL.width * k, h = STILL.height * k;
  const spotY = height * spot, top = spotY - h * SPOT;
  // the sky is solid down to the horizon and gone a little way in front of it
  const horizon = Math.max(top + h * 0.04, spotY - Math.min(h * 0.3, height * 0.26, spotY * 0.56)), clear = horizon + (spotY - horizon) * 0.7;
  return { left: (width - w) / 2, top, width: w, height: h, spotX: width / 2, spotY, horizon, clear };
}

export type Scene = 'coast' | 'hills' | 'water' | 'green' | 'town';
/** For the plain drawn picture, before the map's one is ready. It is a sign for the kind of place, not a map of it. */
export const sceneOf = (k: PlaceKind): Scene => (k === 'beach' ? 'coast' : k === 'waterfall' ? 'water' : k === 'lookout' || k === 'camp' || k === 'scenic' ? 'hills' : k === 'reserve' || k === 'garden' || k === 'picnic' || k === 'farm' ? 'green' : 'town');

/** Where the place goes in a picture with the screen's own words over its foot: clear of the words, with sky above. */
export const spotAbove = (height: number, words: number) => Math.max(0.16, Math.min(0.5, ((height - words) / Math.max(1, height)) * 0.84));
