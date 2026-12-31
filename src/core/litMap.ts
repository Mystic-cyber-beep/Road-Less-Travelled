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
    a: { land: '#879CA2', urban: '#7F959C', wood: '#749A8F', park: '#70978B', sand: '#96A8AA', building: '#73898F', sea: '#0D5F72', minor: '#D3DEDD', major: '#E3E3D2', motorway: '#ECE0BC', rail: '#5F7278', border: '#4A6068', toExplore: '#DDEBDD' },
    b: { land: '#5C7480', urban: '#566E7A', wood: '#46696A', park: '#436766', sand: '#6B7F86', building: '#4B636F', sea: '#0B4358', minor: '#8FA3AB', major: '#A9B4B0', motorway: '#BDBCA6', rail: '#40545F', border: '#A9B5B8', toExplore: '#9AD3B0' },
    c: { land: '#33485A', urban: '#2F4354', wood: '#28444B', park: '#264247', sand: '#3D505F', building: '#283B4B', sea: '#0A2A40', minor: '#5F7787', major: '#7B8E98', motorway: '#979F98', rail: '#22323F', border: '#7F929D', toExplore: '#6FB48F' },
    pale: 0.5, sky: ['#123B52', '#3E6474', '#8FA3AB'],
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
  if (l.night || k >= d.pale) Object.assign(out, l.night ? { halo: mix(out.land, '#000000', 0.5) } : { night: true, text: '#FFF8E9', halo: mix(out.land, '#04141C', 0.62), waterText: '#D5ECEE', edge: '#0B2230', skyText: '#FFF8E9', sky: d.sky });
  else out.halo = mix(out.land, '#FFFFFF', 0.45);
  return out;
}

/**
 * The light itself, the same gold as the page that lights up after a trip (components/UnlitScene.tsx): the way in gold, pale down its
 * middle. Where it was driven, a dashed line down the middle like the paint on a road, in the person's own colour with a thin dark
 * edge, so that yellow shows on gold too. Where it was walked, footprints.
 */
export const GOLD = { road: '#FFC24A', middle: '#FFF3CC', glow: '#FFB637', edge: '#3A2606' };
/**
 * The dashes. They double in size with every step closer, as the ground does, so they stay where they are on the road while the map is
 * zoomed instead of crawling along it. Lengths are in widths of the line (the map's own way of saying it), without the round ends.
 * The dark edge is the same dashes drawn wider: the same length on the ground, and round ends that stick out evenly all round.
 */
export const DASH = { from: 15, full: 15.8, /** width at zoom 16 */ width: 3, edge: 1.55, on: 2.4, off: 3.9 };
