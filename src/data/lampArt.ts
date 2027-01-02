import { LAMP_STYLE, LampStyle } from '../core/lamp';

/** The pictures of one street lantern (assets/lamps, made by tools/lamps). Only the chosen one's are drawn; once Kara has picked, the others' lines and folders go. */
interface Art { /** by itself, unlit and lit, without its glow: for a map's sizes, for a few centimetres, and close up */ small: Four; mid: Four; big: Four; /** on a map: off, lit with its glow, lit without it, and the glow alone */ map: Record<Time, { off: number; lit: number; on: number; glow: number }> }
type Time = 'night' | 'day'; type Four = Record<Time, { off: number; lit: number }>;
const ART: Record<Exclude<LampStyle, 'arm'>, Art> = {
  heritage: {
    small: { night: { off: require('../../assets/lamps/heritage/small-night-off.png') as number, lit: require('../../assets/lamps/heritage/small-night-lit.png') as number }, day: { off: require('../../assets/lamps/heritage/small-day-off.png') as number, lit: require('../../assets/lamps/heritage/small-day-lit.png') as number } },
    mid: { night: { off: require('../../assets/lamps/heritage/mid-night-off.png') as number, lit: require('../../assets/lamps/heritage/mid-night-lit.png') as number }, day: { off: require('../../assets/lamps/heritage/mid-day-off.png') as number, lit: require('../../assets/lamps/heritage/mid-day-lit.png') as number } },
    big: { night: { off: require('../../assets/lamps/heritage/big-night-off.png') as number, lit: require('../../assets/lamps/heritage/big-night-lit.png') as number }, day: { off: require('../../assets/lamps/heritage/big-day-off.png') as number, lit: require('../../assets/lamps/heritage/big-day-lit.png') as number } },
    map: {
      night: { off: require('../../assets/lamps/heritage/map-night-off.png') as number, lit: require('../../assets/lamps/heritage/map-night-lit.png') as number, on: require('../../assets/lamps/heritage/map-night-on.png') as number, glow: require('../../assets/lamps/heritage/glow-night.png') as number },
      day: { off: require('../../assets/lamps/heritage/map-day-off.png') as number, lit: require('../../assets/lamps/heritage/map-day-lit.png') as number, on: require('../../assets/lamps/heritage/map-day-on.png') as number, glow: require('../../assets/lamps/heritage/glow-day.png') as number },
    },
  },
  crown: {
    small: { night: { off: require('../../assets/lamps/crown/small-night-off.png') as number, lit: require('../../assets/lamps/crown/small-night-lit.png') as number }, day: { off: require('../../assets/lamps/crown/small-day-off.png') as number, lit: require('../../assets/lamps/crown/small-day-lit.png') as number } },
    mid: { night: { off: require('../../assets/lamps/crown/mid-night-off.png') as number, lit: require('../../assets/lamps/crown/mid-night-lit.png') as number }, day: { off: require('../../assets/lamps/crown/mid-day-off.png') as number, lit: require('../../assets/lamps/crown/mid-day-lit.png') as number } },
    big: { night: { off: require('../../assets/lamps/crown/big-night-off.png') as number, lit: require('../../assets/lamps/crown/big-night-lit.png') as number }, day: { off: require('../../assets/lamps/crown/big-day-off.png') as number, lit: require('../../assets/lamps/crown/big-day-lit.png') as number } },
    map: {
      night: { off: require('../../assets/lamps/crown/map-night-off.png') as number, lit: require('../../assets/lamps/crown/map-night-lit.png') as number, on: require('../../assets/lamps/crown/map-night-on.png') as number, glow: require('../../assets/lamps/crown/glow-night.png') as number },
      day: { off: require('../../assets/lamps/crown/map-day-off.png') as number, lit: require('../../assets/lamps/crown/map-day-lit.png') as number, on: require('../../assets/lamps/crown/map-day-on.png') as number, glow: require('../../assets/lamps/crown/glow-day.png') as number },
    },
  },
  harbour: {
    small: { night: { off: require('../../assets/lamps/harbour/small-night-off.png') as number, lit: require('../../assets/lamps/harbour/small-night-lit.png') as number }, day: { off: require('../../assets/lamps/harbour/small-day-off.png') as number, lit: require('../../assets/lamps/harbour/small-day-lit.png') as number } },
    mid: { night: { off: require('../../assets/lamps/harbour/mid-night-off.png') as number, lit: require('../../assets/lamps/harbour/mid-night-lit.png') as number }, day: { off: require('../../assets/lamps/harbour/mid-day-off.png') as number, lit: require('../../assets/lamps/harbour/mid-day-lit.png') as number } },
    big: { night: { off: require('../../assets/lamps/harbour/big-night-off.png') as number, lit: require('../../assets/lamps/harbour/big-night-lit.png') as number }, day: { off: require('../../assets/lamps/harbour/big-day-off.png') as number, lit: require('../../assets/lamps/harbour/big-day-lit.png') as number } },
    map: {
      night: { off: require('../../assets/lamps/harbour/map-night-off.png') as number, lit: require('../../assets/lamps/harbour/map-night-lit.png') as number, on: require('../../assets/lamps/harbour/map-night-on.png') as number, glow: require('../../assets/lamps/harbour/glow-night.png') as number },
      day: { off: require('../../assets/lamps/harbour/map-day-off.png') as number, lit: require('../../assets/lamps/harbour/map-day-lit.png') as number, on: require('../../assets/lamps/harbour/map-day-on.png') as number, glow: require('../../assets/lamps/harbour/glow-day.png') as number },
    },
  },
};
/** The chosen lantern; null while the plain lamp is (it is drawn from shapes). */
export const LANTERN: Art | null = LAMP_STYLE === 'arm' ? null : ART[LAMP_STYLE];
/** The light round it, and under it, big: one soft picture for all of them. */
export const HALO = { night: require('../../assets/lamps/halo-night.png') as number, day: require('../../assets/lamps/halo-day.png') as number };
/** How much room is round a lamp in its picture, in parts of its height: how wide the picture is, and how far it goes over its tip and under its foot (SIZES in tools/lamps/pack.py). */
export const FRAME = { small: { w: 0.44, over: 0.02, under: 0.02 }, mid: { w: 0.32, over: 0.02, under: 0.02 }, big: { w: 0.32, over: 0.02, under: 0.02 } };

/** The plain lamp, by night and by day, leaning left and right. */
const ARM_PICS = {
  'rlt-lamp-night-off-l': require('../../assets/markers/lamp-night-off-l.png') as number, 'rlt-lamp-night-off-r': require('../../assets/markers/lamp-night-off-r.png') as number,
  'rlt-lamp-night-lit-l': require('../../assets/markers/lamp-night-lit-l.png') as number, 'rlt-lamp-night-lit-r': require('../../assets/markers/lamp-night-lit-r.png') as number,
  'rlt-lamp-day-off-l': require('../../assets/markers/lamp-day-off-l.png') as number, 'rlt-lamp-day-off-r': require('../../assets/markers/lamp-day-off-r.png') as number,
  'rlt-lamp-day-lit-l': require('../../assets/markers/lamp-day-lit-l.png') as number, 'rlt-lamp-day-lit-r': require('../../assets/markers/lamp-day-lit-r.png') as number,
};
const ARM_REPLAY = {
  'rlt-lampon-night-l': require('../../assets/markers/lampon-night-l.png') as number, 'rlt-lampon-night-r': require('../../assets/markers/lampon-night-r.png') as number,
  'rlt-lampon-day-l': require('../../assets/markers/lampon-day-l.png') as number, 'rlt-lampon-day-r': require('../../assets/markers/lampon-day-r.png') as number,
  'rlt-lampglow-night-l': require('../../assets/markers/lampglow-night-l.png') as number, 'rlt-lampglow-night-r': require('../../assets/markers/lampglow-night-r.png') as number,
  'rlt-lampglow-day-l': require('../../assets/markers/lampglow-day-l.png') as number, 'rlt-lampglow-day-r': require('../../assets/markers/lampglow-day-r.png') as number,
};
// a lantern is the same from both sides, so left and right are one picture
const both = (name: (time: Time) => string, pic: (m: Art['map'][Time]) => number) => Object.fromEntries((['night', 'day'] as const).flatMap((t) => (['l', 'r'] as const).map((s) => [`rlt-${name(t)}-${s}`, pic(LANTERN!.map[t])])));
/** The one street lamp of the app, as the map and the film draw it: by night and by day, off and lit, leaning left and right. */
export const LAMP_PICS = (LANTERN ? { ...both((t) => `lamp-${t}-off`, (m) => m.off), ...both((t) => `lamp-${t}-lit`, (m) => m.lit) } : ARM_PICS) as typeof ARM_PICS;
/** In a trip watched again: the same lamp without its light around it, and that light by itself, which goes beneath the trail. */
export const REPLAY_LAMP_PICS = (LANTERN ? { ...both((t) => `lampon-${t}`, (m) => m.on), ...both((t) => `lampglow-${t}`, (m) => m.glow) } : ARM_REPLAY) as typeof ARM_REPLAY;
