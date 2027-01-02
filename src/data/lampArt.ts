/** The pictures of a street lantern (assets/lamps, made by tools/lamps). */
interface Art { /** by itself, unlit and lit, without its glow: for a map's sizes, for a few centimetres, and close up */ small: Four; mid: Four; big: Four; /** on a map: off, lit with its glow, lit without it, and the glow alone */ map: Record<Time, { off: number; lit: number; on: number; glow: number }> }
type Time = 'night' | 'day'; type Four = Record<Time, { off: number; lit: number }>;
export const LANTERN: Art = {
  small: { night: { off: require('../../assets/lamps/heritage/small-night-off.png') as number, lit: require('../../assets/lamps/heritage/small-night-lit.png') as number }, day: { off: require('../../assets/lamps/heritage/small-day-off.png') as number, lit: require('../../assets/lamps/heritage/small-day-lit.png') as number } },
  mid: { night: { off: require('../../assets/lamps/heritage/mid-night-off.png') as number, lit: require('../../assets/lamps/heritage/mid-night-lit.png') as number }, day: { off: require('../../assets/lamps/heritage/mid-day-off.png') as number, lit: require('../../assets/lamps/heritage/mid-day-lit.png') as number } },
  big: { night: { off: require('../../assets/lamps/heritage/big-night-off.png') as number, lit: require('../../assets/lamps/heritage/big-night-lit.png') as number }, day: { off: require('../../assets/lamps/heritage/big-day-off.png') as number, lit: require('../../assets/lamps/heritage/big-day-lit.png') as number } },
  map: {
    night: { off: require('../../assets/lamps/heritage/map-night-off.png') as number, lit: require('../../assets/lamps/heritage/map-night-lit.png') as number, on: require('../../assets/lamps/heritage/map-night-on.png') as number, glow: require('../../assets/lamps/heritage/glow-night.png') as number },
    day: { off: require('../../assets/lamps/heritage/map-day-off.png') as number, lit: require('../../assets/lamps/heritage/map-day-lit.png') as number, on: require('../../assets/lamps/heritage/map-day-on.png') as number, glow: require('../../assets/lamps/heritage/glow-day.png') as number },
  },
};
/** The light round it, and under it, big: one soft picture by night, one by day. */
export const HALO = { night: require('../../assets/lamps/halo-night.png') as number, day: require('../../assets/lamps/halo-day.png') as number };
/** How much room is round a lamp in its picture, in parts of its height: how wide the picture is, and how far it goes over its tip and under its foot (SIZES in tools/lamps/pack.py). */
export const FRAME = { small: { w: 0.44, over: 0.02, under: 0.02 }, mid: { w: 0.32, over: 0.02, under: 0.02 }, big: { w: 0.32, over: 0.02, under: 0.02 } };

// it is the same from both sides, so left and right are one picture
const both = <N extends string>(name: (time: Time) => N, pic: (m: Art['map'][Time]) => number) => Object.fromEntries((['night', 'day'] as const).flatMap((t) => (['l', 'r'] as const).map((s) => [`rlt-${name(t)}-${s}`, pic(LANTERN.map[t])]))) as Record<`rlt-${N}-${'l' | 'r'}`, number>;
/** The one street lamp of the app, as the map and the film draw it: by night and by day, off and lit, the road on its left and on its right. */
export const LAMP_PICS = { ...both((t) => `lamp-${t}-off` as const, (m) => m.off), ...both((t) => `lamp-${t}-lit` as const, (m) => m.lit) };
/** In a trip watched again: the same lamp without its light around it, and that light by itself, which goes beneath the trail. */
export const REPLAY_LAMP_PICS = { ...both((t) => `lampon-${t}` as const, (m) => m.on), ...both((t) => `lampglow-${t}` as const, (m) => m.glow) };
