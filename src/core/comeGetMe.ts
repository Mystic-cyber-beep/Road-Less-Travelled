import { LonLat, bearing, haversine } from './geo';
import { LiveMember, LiveSession, MIN, ago, clock } from './live';
import { fmtKm, fmtShort } from './units';

/**
 * "Come and get me": one press, and whoever comes sees you standing at your spot and is brought to you.
 * It is a pick-up between two people who know each other, on the live sharing that already exists.
 * What it must do better than a pin: wait for a good fix, keep improving it, and always say how exact
 * and how old it is. It never says "exactly here": no phone knows that.
 */
export const COME = 'Come and get me';
export const COME_MIN = 60; // ends by itself after this long, whatever happens
/** Known by its title: older versions simply show an ordinary pick-up. */
export const isCome = (s: Pick<LiveSession, 'kind' | 'pickup' | 'mutual' | 'title'>) => s.kind === 'meet' && s.pickup === 'host_rides' && !s.mutual && s.title === COME;

// ───────────────────────── the best spot so far
export interface Fix { t: number; lat: number; lon: number; acc: number; speed?: number | null }
const at = (f: { lat: number; lon: number }): LonLat => [f.lon, f.lat];
/** The surest fix of where you stand now. Readings that agree with it keep it fresh; one clearly somewhere else means you walked. */
export function betterSpot(best: Fix | null, f: Fix): Fix {
  if (!best || f.t < best.t) return best ?? f;
  const apart = haversine(at(best), at(f));
  if (apart > best.acc + f.acc + 15) return f.acc <= 100 || f.acc <= best.acc * 2 ? f : best; // moved, unless the new one is just poor
  if (f.acc < best.acc * 0.85) return f;
  // it agrees: still there, as sure as before. Its own time moves on only for a reading good enough to vouch for it
  return f.acc <= Math.max(best.acc * 1.5, best.acc + 8) ? { ...best, t: f.t } : best;
}
export const GOOD = 15, FAIR = 35, WAIT_GOOD = 8_000, WAIT_ANY = 20_000;
/** Is it time to send? A good fix goes at once, a fair one after 8 s, and after 20 s the best there is. A flat battery doesn't wait. */
export function readyToSend(best: Fix | null, waited: number, low: boolean): boolean {
  if (!best) return false;
  return low || best.acc <= GOOD || (best.acc <= FAIR && waited >= WAIT_GOOD) || waited >= WAIT_ANY;
}
/** Once sent: again when it is clearly better or somewhere else, and every half minute so they know the phone is still there. */
export function sendAgain(sent: { fix: Fix; at: number } | null, best: Fix, now: number): boolean {
  if (!sent) return true;
  const since = now - sent.at;
  if (since < 5_000) return false;
  return since >= 30_000 || best.acc <= sent.fix.acc * 0.75 || haversine(at(sent.fix), at(best)) > Math.max(10, best.acc);
}

// ───────────────────────── how exact, in plain words
/** Rounded up, and never under 5 m: phones are often a little too sure of themselves. */
export const about = (acc: number) => (acc <= 20 ? Math.max(5, Math.ceil(acc)) : acc <= 100 ? Math.ceil(acc / 5) * 5 : Math.ceil(acc / 50) * 50);
export function howExact(acc: number | null | undefined): { words: string; level: 'good' | 'fair' | 'rough'; tip: string | null } {
  if (acc == null) return { words: 'We don’t know how exact this is', level: 'rough', tip: 'Look around when you’re close, or ring them.' };
  const n = `within about ${fmtShort(about(acc))}`;
  if (acc <= GOOD) return { words: `W${n.slice(1)}`, level: 'good', tip: null };
  if (acc <= FAIR) return { words: `W${n.slice(1)}`, level: 'fair', tip: 'A photo or a few words will help.' };
  return { words: `Only a rough spot, ${n}`, level: 'rough', tip: 'GPS is weak under bridges and beside buildings. A photo and a few words help most.' };
}

// ───────────────────────── what the person coming goes to
export interface Spot { p: LonLat; acc: number | null; /** when the phone was last there */ at: number; /** when the phone was last heard from */ heard: number; note: string | null; low: boolean }
/** The spot they sent and keep improving; their live position only if that hasn't come. */
export function spotOf(m: LiveMember, now: number): Spot | null {
  const a = m.access, p = m.sharing && m.pos && (m.until == null || m.until > now) ? m.pos : null;
  if (a) return { p: [a.lon, a.lat], acc: a.acc ?? p?.acc ?? null, at: a.at - (a.age ?? 0) * 1000, heard: Math.max(a.at, p?.at ?? 0), note: a.note, low: !!a.low || !!p?.low };
  return p ? { p: [p.lon, p.lat], acc: p.acc, at: p.at, heard: p.at, note: null, low: !!p.low } : null;
}
export const QUIET = 90_000;
/** "Heard from 20 sec ago", or that it has gone quiet and what that may mean. */
export function heard(s: Spot, name: string, now: number): { words: string; quiet: boolean } {
  const quiet = now - s.heard > QUIET;
  const when = ago(s.heard, now), said = /ago|just now/.test(when) ? when : `at ${when}`;
  if (quiet) return { quiet, words: `Last heard from ${name}’s phone ${said}. ${s.low ? 'Its battery was low.' : 'No signal, or a flat battery.'} This is their last spot.` };
  return { quiet, words: s.heard - s.at > 2 * MIN ? `${name}’s phone is still there. It last had a good spot at ${clock(s.at)}.` : `${name}’s phone was heard from ${said}` };
}

/** From 200 m the map gives way to direction and distance; inside what the phones can tell apart, only eyes help. */
export type Stage = 'far' | 'close' | 'here';
export const CLOSE_M = 200;
export function stage(m: number, mine: number | null, theirs: number | null): Stage {
  return m <= Math.max(12, Math.min(60, (mine ?? 15) + (theirs ?? 30))) ? 'here' : m <= CLOSE_M ? 'close' : 'far';
}
const ROSE = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** Which way, from how you're facing if the phone knows, or by the compass if it doesn't. `turn` is for the arrow (null: it would only mislead). */
export function whichWay(from: LonLat, to: LonLat, heading: number | null): { words: string; turn: number | null } {
  const b = bearing(from, to);
  if (heading == null) return { words: `to the ${ROSE[Math.round(b / 45) % 8]}`, turn: null };
  const d = ((b - heading + 540) % 360) - 180, side = d > 0 ? 'right' : 'left', a = Math.abs(d);
  return { turn: d, words: a <= 25 ? 'straight ahead' : a <= 65 ? `ahead, to your ${side}` : a <= 115 ? `to your ${side}` : a <= 155 ? `behind you, to your ${side}` : 'behind you' };
}
/** Steps of 5 m close up: a number that flickers looks more exact than it is. */
export const howFarTo = (m: number) => (m < 950 ? fmtShort(m < 30 ? Math.max(5, Math.round(m / 5) * 5) : Math.round(m / 10) * 10) : fmtKm(m));

// ───────────────────────── it ends by itself
export interface Together { since: number | null; at: LonLat | null }
export const APART: Together = { since: null, at: null };
/**
 * In the car together: both phones moving, side by side, for a while and some distance. Standing close
 * isn't enough to end it by itself: one could be on the bridge and the other under it. Then we ask.
 */
export function stepTogether(s: Together, me: { p: LonLat; moving: boolean; at: number } | null, them: { p: LonLat; moving: boolean; at: number } | null, now: number): Together {
  if (!me || !them || now - me.at > 40_000 || now - them.at > 40_000 || !me.moving || !them.moving || haversine(me.p, them.p) > 150) return APART;
  return s.since == null ? { since: now, at: me.p } : s;
}
export const metInCar = (s: Together, here: LonLat, now: number) => s.since != null && now - s.since >= 60_000 && haversine(s.at!, here) >= 400;

// ───────────────────────── no signal: a plain text message
export function textFor(f: Fix, note: string, now: number): string {
  const place = `${f.lat.toFixed(5)}, ${f.lon.toFixed(5)}`, old = now - f.t > MIN ? ` at ${clock(f.t)}` : '';
  return `Come and get me. I’m at ${place} (within about ${fmtShort(about(f.acc))}${old}).${note.trim() ? ` ${note.trim().replace(/[.!]?$/, '.')}` : ''} Paste those numbers into any map.`;
}
export const smsUrl = (body: string, os: string) => `sms:${os === 'ios' ? '&' : '?'}body=${encodeURIComponent(body)}`;

/** A circle on the ground, for "somewhere in here". */
export function circle(c: LonLat, r: number, n = 48): LonLat[] {
  const k = Math.cos((c[1] * Math.PI) / 180);
  return Array.from({ length: n + 1 }, (_, i): LonLat => { const a = (i / n) * 2 * Math.PI; return [c[0] + (r * Math.sin(a)) / (111_320 * k), c[1] + (r * Math.cos(a)) / 110_574]; });
}
