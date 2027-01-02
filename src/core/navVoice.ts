import { NavView, RouteStep, turnWords } from './navigation';
import { deviceLocale, unitsAreMiles } from './units';

/**
 * What directions would say aloud, and when: each thing once, early enough to act on, and nothing else.
 * Pure text: services/voice.ts says it, or the phone's screen reader when that's on.
 */
export interface Heard {
  /** the turn last spoken about, by its place on the route, and how close it was: 1 a long way off, 2 coming up, 3 now */
  step: number | null; stage: number;
  phase: NavView['phase']; lost: boolean; again: Again;
}
export type Again = 'no' | 'asking' | 'failed' | 'new';
export const heardNothing = (): Heard => ({ step: null, stage: 0, phase: 'waiting', lost: false, again: 'no' });

/** "300 metres", "1.5 kilometres", in whole words because a voice reads "m" as a letter. */
export function spokenAway(m: number): string {
  const n = (v: number, d: number) => v.toLocaleString(deviceLocale(), { maximumFractionDigits: d });
  const of = (v: number, one: string, many: string, d = 0) => { const t = Number(v.toFixed(d)); return `${n(t, d)} ${t === 1 ? one : many}`; };
  if (unitsAreMiles()) return m < 300 ? of(Math.max(50, Math.round((m * 3.281) / 50) * 50), 'foot', 'feet') : of(m / 1609.344, 'mile', 'miles', 1);
  return m < 950 ? of(Math.max(50, Math.round(m / 50) * 50), 'metre', 'metres') : of(Math.round(m / 500) / 2, 'kilometre', 'kilometres', 1);
}
const low = (s: string) => s[0].toLowerCase() + s.slice(1);
const say = (s: RouteStep) => turnWords({ ...s, road: s.road?.split(/[;/]/)[0].trim() });

/** How far before a turn each warning comes, in metres: sooner the faster the car goes. */
export function warnAt(speed: number, walk = false): { far: number; near: number; now: number } {
  if (walk) return { far: 0, near: 60, now: 20 };
  const v = Math.max(0, speed);
  return { far: v >= 17 ? 2000 : v >= 10 ? 800 : 0, near: Math.min(700, Math.max(150, v * 22)), now: Math.min(180, Math.max(35, v * 6)) };
}

export function nextWords(v: NavView, speed: number | null, h: Heard, o: { again: Again; there: string; /** a new way will be looked for by itself */ auto: boolean; /** the last try had no connection */ offline: boolean; walk?: boolean; /** the phone works routes out itself */ onPhone?: boolean }): { heard: Heard; text: string | null } {
  const was = h, heard: Heard = { ...h, phase: v.phase, again: o.again };
  const out = (text: string | null) => ({ heard, text });
  if (v.phase === 'arrived') return out(was.phase === 'arrived' ? null : o.there);
  if (v.phase === 'off') {
    heard.step = null; heard.stage = 0;
    if (o.again === 'failed' && was.again !== 'failed') return out(o.offline ? o.onPhone ? 'The road map for here isn’t on the phone, so no new route yet. The one you had is still on the map.' : 'No reception, so no new route yet. The one you had is still on the map.' : 'No new route was found. The one you had is still on the map.');
    if (was.phase !== 'off') return out(`You’re off the route.${o.auto ? ' Looking for a new way.' : ' It’s still on the map.'}`);
    // the same failure twice, or a second try, is not news
    if (o.again === 'asking' && was.again === 'failed') heard.again = 'failed';
    return out(null);
  }
  const lost = v.gps === 'stale' || v.gps === 'poor';
  if (lost) { heard.lost = true; return out(was.lost ? null : 'The GPS signal is weak. Follow the road and its signs.'); }
  heard.lost = false;
  const back = was.lost ? 'GPS is back.' : was.phase === 'off' ? (o.again === 'new' ? 'New route.' : 'Back on the route.') : o.again === 'new' && was.again !== 'new' ? 'New route.' : '';
  if ((v.phase !== 'following' && !(v.next?.turn === 'u-turn' && v.next.at === 0)) || !v.next || v.toNext == null) return out(back || null);
  const w = warnAt(speed ?? 0, o.walk), stage = v.toNext <= w.now ? 3 : v.toNext <= w.near ? 2 : v.toNext <= w.far ? 1 : 0;
  const fresh = was.step !== v.next.at;
  heard.step = v.next.at; heard.stage = fresh ? stage : Math.max(was.stage, stage);
  if (!stage || (!fresh && stage <= was.stage)) return out(back || null);
  // the place itself is announced on arriving, not as a turn to make
  const next = v.next.turn === 'arrive' ? 'you arrive' : low(say(v.next));
  if ((stage === 3 || (stage === 1 && v.toNext < 1000)) && v.next.turn === 'arrive') return out(back || null);
  const line = stage === 3 ? say(v.next) : `In ${spokenAway(v.toNext)}, ${next}`;
  const then = stage > 1 && v.then && v.then.turn !== 'arrive' ? `, then ${low(say(v.then))}` : '';
  return out([back, `${line}${then}.`].filter(Boolean).join(' '));
}

/** Said the moment directions start, before the first turn is anywhere near: somebody who hears nothing then knows it at once. */
export function firstWords(route: { steps: RouteStep[] }, again = false): string {
  const s = route.steps[0], go = again ? 'Carrying on.' : 'Starting.';
  return again || !s || s.turn === 'arrive' ? `${go} Follow the line on the map.` : `${go} ${say(s)}.`;
}
