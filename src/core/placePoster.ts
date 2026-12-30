import { LonLat } from './geo';
import { LOOKS, Look, LookId, luminance, posterStyle } from './posterMap';
import { PlaceKind } from './places';

/**
 * A picture for a place nobody has photographed for us yet: the map of that very spot, leaning back, in one of the
 * poster looks (core/posterMap.ts). This says how it is framed; services/placePosters.ts makes it and keeps it.
 */
/** Goes up when the framing or the colours change, so older pictures are made again. */
export const POSTER_VERSION = 1;
/** One size for every card, in the map's own points; cards show the part around the place. */
export const STILL = { width: 480, height: 640 };
/** How far down the picture the place is: high up, so there is room for its name underneath. */
export const SPOT = 0.36;
const PITCH = 48;
/** How close: a café is a street corner, a park or a coast is seen from further out. */
const ZOOM: Partial<Record<PlaceKind, number>> = { cafe: 15.4, thrift: 15.4, market: 15, garden: 14.9, heritage: 14.8, picnic: 14.4, farm: 14, beach: 13.7, waterfall: 13.7, lookout: 13.3, camp: 13.3, reserve: 13, scenic: 12.4 };

/** Steady for a place, different from its neighbours in a list. */
export function hashOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
/** Night only suits streets, where the roads glow: hills and parks go murky in it. */
const TOWN: readonly PlaceKind[] = ['cafe', 'market', 'thrift', 'heritage'];
export const lookFor = (id: string, kind: PlaceKind): LookId => { const ls = LOOKS.filter((l) => l.id !== (TOWN.includes(kind) ? 'gulf' : 'dark')); return ls[hashOf(id) % ls.length].id; };
/** The deepest colour of a look, behind words. White reads on every one of them. */
export const deepOf = (l: Look) => (luminance(l.edge) < 0.05 ? l.edge : l.travelEdge);

export interface Shot { look: LookId; mapStyle: string; center: LonLat; zoom: number; pitch: number; bearing: number; width: number; height: number }
export function posterShot(id: string, kind: PlaceKind, at: LonLat): Shot {
  const look = lookFor(id, kind), zoom = ZOOM[kind] ?? 14, bearing = ((hashOf(`${id}~`) % 49) - 24 + 360) % 360;
  // the middle of the picture is nearer to us than the place: how much nearer, along the ground, for it to sit at SPOT
  const up = (0.5 - SPOT) * STILL.height, eye = 1.5 * STILL.height, p = (PITCH * Math.PI) / 180;
  const ground = (up * eye) / (eye * Math.cos(p) - up * Math.sin(p));
  const m = (ground * 78271.517 * Math.cos((at[1] * Math.PI) / 180)) / 2 ** zoom, b = (bearing * Math.PI) / 180;
  const center: LonLat = [at[0] - (m * Math.sin(b)) / (111_320 * Math.max(0.05, Math.cos((at[1] * Math.PI) / 180))), at[1] - (m * Math.cos(b)) / 111_320];
  return { look, mapStyle: wordless(look), center, zoom, pitch: PITCH, bearing, width: STILL.width, height: STILL.height };
}

const quiet = new Map<LookId, string>();
/** The poster look without its words: the place's own name is the only one on the picture. No lettering is asked for either. */
function wordless(id: LookId): string {
  let s = quiet.get(id);
  if (!s) {
    const { glyphs, ...style } = JSON.parse(posterStyle(id));
    s = JSON.stringify({ ...style, layers: style.layers.filter((l: any) => l.type !== 'symbol') });
    quiet.set(id, s);
  }
  return s;
}

/** Where to put the still in a card of any shape: it covers the card, and the place stays above the words where there's room. */
export function placeStill(width: number, height: number, spot = SPOT) {
  const k = Math.max(width / STILL.width, height / STILL.height), w = STILL.width * k, h = STILL.height * k;
  const top = Math.max(height - h, Math.min(0, height * spot - h * SPOT));
  return { left: (width - w) / 2, top, width: w, height: h, spotX: width / 2, spotY: top + h * SPOT };
}

export type Scene = 'coast' | 'hills' | 'water' | 'green' | 'town';
/** For the plain drawn picture, before the map's one is ready. It is a sign for the kind of place, not a map of it. */
export const sceneOf = (k: PlaceKind): Scene => (k === 'beach' ? 'coast' : k === 'waterfall' ? 'water' : k === 'lookout' || k === 'camp' || k === 'scenic' ? 'hills' : k === 'reserve' || k === 'garden' || k === 'picnic' || k === 'farm' ? 'green' : 'town');
