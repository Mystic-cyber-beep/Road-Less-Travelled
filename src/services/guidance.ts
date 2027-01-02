import { useSyncExternalStore } from 'react';
import { LonLat, bearing, bearingDiff, haversine } from '../core/geo';
import { Watch, movingUntil, newWatch, stepWatch } from '../core/moving';
import { Beside, besideIt, hearBeside, newBeside } from '../core/parkedBy';
import { Again, Heard, firstWords, heardNothing, nextWords } from '../core/navVoice';
import { setOnFoot } from './voice';
import type { Place } from '../core/places';
import { NavFix, NavState, NavView, RoutePlan, asked, awayWords, THERE, newNav, planOf, rerouted, stepNav, trueHeading, trueSpeed, unanswered, viewNav, wantsRoute } from '../core/navigation';
import { Route } from '../core/navigation';
import { Via, viaLeft } from '../core/joinRoutes';
import { NoRoute, RoutePrefs, RouteProvider, getRoute, routeInTime, routeProvider } from './routing';
import { TRACING } from './trace';
import { onForget } from '../state/forget';
import { onAccountChange } from '../state/accountChange';
import { kvGet, kvSet } from '../data/db';
import { EVERY } from './everyReading';

/**
 * One trip being followed, while its screen is open. It listens to the phone's position by itself, and
 * never starts, stops or changes a recording. But a phone gives an app nothing to listen to while it is locked
 * or another app is in front, unless it is recording: so when a trip is being recorded, the readings kept for
 * that are heard here too, and the voice carries on with the screen off. The route stays on the phone
 * whatever happens to the signal, and is forgotten when guidance ends. Until then it is also written down there, so that
 * an app that was closed on the way can go on (`unfinished`).
 */
export interface Trip { name: string; /** a checked car park or entrance, or the place itself */ to: LonLat; /** what the arrival point is, when it was checked */ arrival?: string; walk?: boolean; /** by way of these, in order */ via?: Via[]; /** the place's own page of photos, to be met by when they arrive */ place?: Place; /** what they'd like the way to be, for new routes too */ prefs?: RoutePrefs; /** somebody being met or picked up, not a place */ person?: boolean; /** said before leaving: a passenger has the phone, so a few buttons stay while the car moves */ helper?: boolean }
export interface Guidance {
  trip: Trip; plan: RoutePlan; nav: NavState; view: NavView;
  /** the car is moving: nothing on the screen can be pressed */
  moving: boolean;
  /** what happened to the last new route asked for */
  again: Again;
  /** the last new route failed for want of a connection */
  offline: boolean;
  /** the person said yes, before leaving, to a new route being looked for by itself */
  auto: boolean;
  /** what a voice would have said last, and how many things it has said */
  line: string | null; lines: number;
  problem: string | null;
  /** the last reading, for drawing where they are */
  fix: NavFix | null;
  /** standing close to the place, but it isn't sure they have parked: asked quietly (`imHere`) */
  beside: boolean;
}
/**
 * Time that only ever goes forward. A phone's own clock can be put back (a new time zone, a correction from
 * the network): every reading would then look older than the last and be ignored, and a new route or the
 * arrival would wait an hour. So the clock is read once, and a reading is given by how old it is.
 */
const began = Date.now() - performance.now();
export const clock = (): number => began + performance.now();
const readAt = (stamp: number): number => { const age = Date.now() - stamp; return clock() - (age > 0 && age < 60_000 ? age : 0); };
let g: Guidance | null = null, watch: Watch = newWatch(), last: NavFix | null = null, stopWatching: (() => void) | null = null;
/** The way the car pointed when it last moved: stopped in a queue it still points there, and a divided road has to know which side it's on. */
let faced: { t: number; heading: number } | null = null;
let heard: Heard = heardNothing();
let near: Beside = newBeside();
/** Taken to have parked close by: how it was before, in case it was only a very long queue and they drive on towards it. */
let guessed: { at: number; nav: NavState; away: number; kept: Kept | null } | null = null;
let asking: AbortController | null = null, by: RouteProvider | null = null;
const subs = new Set<() => void>();
const set = (x: Guidance | null) => { g = x; subs.forEach((f) => f()); };
export const guidance = () => g;
export const subscribeGuidance = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useGuidance = () => useSyncExternalStore(subscribeGuidance, guidance, guidance);

/**
 * `auto`: asking for a new route tells the route service where the car is. So it only happens by itself
 * when the person has agreed to that before setting out; otherwise it waits for `askAgain`, a button.
 * A route the phone works out tells nobody, so then it just happens.
 */
export function startGuidance(trip: Trip, route: Route, o: { by?: RouteProvider | null; auto?: boolean; now?: number; /** the same trip, after the app was closed on the way */ again?: boolean } = {}): void {
  const now = o.now ?? clock();
  endGuidance();
  const plan = planOf(route, trip.to), nav = newNav();
  by = o.by === undefined ? routeProvider() : o.by; heard = heardNothing(); watch = newWatch(); last = null; faced = null; near = { ...newBeside(), far: haversine(plan.route.line[0], trip.to) }; guessed = null;
  set({ trip, plan, nav, view: viewNav(plan, nav, now), moving: false, again: 'no', offline: false, auto: !!by && (!!o.auto || !!by.onPhone), line: firstWords(route, !!o.again), lines: 1, problem: null, fix: null, beside: false });
  write({ trip, route, auto: !!o.auto, at: Date.now() });
  setOnFoot(!!trip.walk);
  listen();
}
export function endGuidance(): void {
  stopWatching?.(); stopWatching = null;
  asking?.abort(); asking = null; setOnFoot(false);
  if (g) { write(null); set(null); }
}
const forget = () => { endGuidance(); write(null); };
onForget(forget); onAccountChange(forget);

/** The trip being followed, as it is kept in case the app is closed on the way: one at a time, on this phone only, gone once they arrive or end it. */
interface Kept { trip: Trip; route: Route; auto: boolean; /** when this way was worked out, by the clock on the wall */ at: number }
/** Nobody is still on the way this long after they should have been there. */
const KEPT = 'nav:going', LATE_MS = 2 * 3_600_000;
let writing: Promise<unknown> = Promise.resolve(), going: Kept | null = null;
const write = (k: Kept | null) => { going = k; writing = writing.then(() => kvSet(KEPT, k)).catch(() => {}); };
/** What they were being guided to when the app was closed, if they can still be on the way. */
export async function unfinished(): Promise<Kept | null> {
  await writing;
  if (g) return null;
  const k = await kvGet<Kept | null>(KEPT, null), age = k ? Date.now() - k.at : 0;
  if (!k || g) return null;
  if (!(k.route?.line?.length > 1) || !k.trip?.to || !(age >= -3_600_000 && age < k.route.duration * 1000 + LATE_MS)) { write(null); return null; }
  return k;
}
/** Carry on with it: from wherever they are now, as anybody off the route would be. */
export function carryOn(k: Kept): void { startGuidance(k.trip, k.route, { auto: k.auto, again: true }); }
export const leaveIt = (): void => { if (!g) write(null); };
/** For tests: the app closed by the phone, with no chance to say goodbye. */
export const closedByPhone = (): Promise<unknown> => { stopWatching?.(); stopWatching = null; asking?.abort(); asking = null; g = null; return writing; };

/** Walkthrough builds only: what the map is drawing, so the same look is checked on every phone. */
export const mapShown = (lean: boolean, lamps: number): void => {
  if (TRACING) (require('./driveCheck') as typeof import('./driveCheck')).guideShown(lean, lamps);
};

function listen() {
  let over = false, sub: { remove(): void } | null = null;
  const timer = setInterval(() => tick(clock()), 1000);
  (timer as any).unref?.();
  const L = require('expo-location') as typeof import('expo-location');
  const hear = (l: import('expo-location').LocationObject) => {
    if (!over) onFix({ t: readAt(l.timestamp), lonlat: [l.coords.longitude, l.coords.latitude], acc: l.coords.accuracy ?? null, speed: l.coords.speed != null && l.coords.speed >= 0 ? l.coords.speed : null, heading: l.coords.heading != null && l.coords.heading >= 0 ? l.coords.heading : null });
  };
  // nothing that goes wrong here may reach the recording, which is saving these same readings
  const beside = (require('./tracking') as typeof import('./tracking')).onLiveFixes((ls) => { try { for (const l of ls) if (l.timestamp <= Date.now() + 1000 && readAt(l.timestamp) > (last?.t ?? 0) + 700) hear(l); } catch { /* the next one */ } });
  stopWatching = () => { over = true; clearInterval(timer); sub?.remove(); beside(); };
  if (TRACING) (require('./driveCheck') as typeof import('./driveCheck')).followAlong();
  L.watchPositionAsync({ accuracy: L.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: EVERY, mayShowUserSettingsDialog: false }, hear).then((x) => { if (over) x.remove(); else sub = x; }).catch(() => { if (!over && g) set({ ...g, problem: 'This phone isn’t giving the app its position. Check that location is on and allowed.' }); });
}

/** the last few seconds, to tell which way they really go */
let trail: NavFix[] = [];
export function onFix(x: NavFix, now = clock()): void {
  if (!g) return;
  trail = trail.filter((b) => b.t < x.t && x.t - b.t <= 6_000);
  const f = { ...x, heading: trueHeading(trail, x), speed: trueSpeed(trail, x) }; trail.push(x);
  watch = stepWatch(watch, { t: f.t, lat: f.lonlat[1], lon: f.lonlat[0], speed: f.speed, acc: f.acc });
  last = f;
  // a direction only counts once the car has really gone somewhere: one standing in a queue can be given any direction, and even a little speed
  const from = trail[0], went = from === x || (haversine(from.lonlat, x.lonlat) >= Math.min(30, Math.max(15, (f.acc ?? 20) * 1.5)) && bearingDiff(bearing(from.lonlat, x.lonlat), f.heading ?? 0) < 120);
  if (went && (f.speed ?? 0) > 3 && f.heading != null && f.heading >= 0) faced = { t: f.t, heading: f.heading };
  near = hearBeside(near, x, g.trip.to);
  if (guessed && g.nav.phase === 'arrived') {
    const on = (f.speed ?? 0) > 5 && f.acc != null && f.acc <= 25 && f.t - guessed.at < 600_000 && haversine(f.lonlat, g.trip.to) < guessed.away - 30;
    if (on) { const was = guessed; guessed = null; if (was.kept) write(was.kept); heard = { ...heard, phase: was.nav.phase }; g = { ...g, nav: was.nav }; near = { ...newBeside(), far: near.far }; }
  }
  const nav = stepNav(g.plan, g.nav, f);
  g = { ...g, nav, fix: f.acc != null && f.acc <= 50 ? f : g.fix, problem: null, again: (nav.phase === 'following' && g.again === 'failed') || (nav.phase === 'off' && g.nav.phase !== 'off') ? 'no' : g.again };
  tick(now);
}
/** Time passing with no reading is news too: the position shown gets old. */
export function tick(now: number): void {
  if (!g) return;
  const spot = besideIt(near, g.plan, g.nav, now, g.trip.walk), beside = spot.is === 'maybe';
  if (spot.is === 'there') parked(now, spot.away!);
  const view = viewNav(g.plan, g.nav, now), stood = spot.is !== 'no' || (!!guessed && !!last && haversine(last.lonlat, g.trip.to) < Math.max(200, guessed.away + 60));
  if (going && g.nav.phase === 'arrived') write(null);
  speak({ ...g, view, beside, /* a speed made up between walls isn't driving */ moving: !stood && now < movingUntil(watch.fastAt, last?.t ?? null) });
  if (!stood && g.auto && by && last && !asking && wantsRoute(g.nav, now, by.onPhone)) reroute(last, now);
}
/** They have got there, near enough, whatever the map makes of it. */
function parked(now: number, away: number): void {
  if (!g || g.nav.phase === 'arrived') return;
  guessed = { at: now, nav: g.nav, away, kept: going };
  asking?.abort(); asking = null;
  g = { ...g, again: 'no', nav: { ...g.nav, phase: 'arrived', along: g.plan.along[g.plan.along.length - 1], short: away > 150 ? away : 0 } };
}
/** "Yes" to "Are you there?" */
export function imHere(now = clock()): void { if (!g) return; parked(now, last ? haversine(last.lonlat, g.trip.to) : 0); tick(now); }
export const thereWords = (x: Pick<Guidance, 'nav' | 'trip'>): string => (x.nav.short ? `The road ends here. ${x.trip.name} is ${awayWords(x.nav.short)} from here` : `You’re at ${x.trip.arrival ?? x.trip.name}`);
/**
 * One thing worth doing on arrival, above a quiet Done. The road ended short of it: walk the rest. A place the app
 * knows: a postcard from it, in a build that has them. Anywhere else, a photo of their own to keep. Somebody
 * being met is company enough.
 */
export type Offer = 'walk' | 'postcard' | 'photo';
export const offerAt = (x: Pick<Guidance, 'nav' | 'trip'>, postcards: boolean): Offer | null =>
  x.nav.short > THERE && !x.trip.walk ? (x.nav.short < 12_000 ? 'walk' : null) : x.trip.person ? null : postcards && x.trip.place ? 'postcard' : 'photo';
/** Everything shown goes through here, so what would be said always matches it. */
function speak(x: Guidance) {
  const r = nextWords(x.view, last?.speed ?? null, heard, { again: x.again, there: thereWords(x), auto: x.auto, offline: x.offline, walk: x.trip.walk, onPhone: !!by?.onPhone });
  heard = r.heard;
  set(r.text ? { ...x, line: r.text, lines: x.lines + 1 } : x);
}

/** Can a new route be asked for with the button: off the route, somewhere to ask, and a position that is current? */
export const canAsk = (x: Guidance, now = clock()): boolean => !!by && x.view.phase === 'off' && x.again !== 'asking' && !!last && now - last.t < 60_000;
export const onPhone = (): boolean => !!by?.onPhone;
export function askAgain(now = clock()): void { if (g && !asking && canAsk(g, now)) reroute(last!, now); }

/**
 * The place itself has moved: somebody being picked up has walked on ("Come and get me"). A new way there,
 * keeping the old one until it's ready. Says whether it took; ask again in a few seconds if not. A move of
 * less than 30 metres isn't worth a new route.
 */
export function moveTo(to: LonLat, now = clock()): boolean {
  if (!g || !by || !g.auto || !last || asking || g.nav.phase === 'arrived') return false;
  if (haversine(g.plan.to, to) < 30) return false;
  set({ ...g, trip: { ...g.trip, to } });
  reroute(last, now, true);
  return true;
}

/**
 * A stop they asked for on the way, and then on to where they were going: the end, and every stop still to come, are kept. They asked,
 * so it is looked for now whatever was agreed about new routes by themselves. False: no way was found, and the one they have stays.
 */
export async function addStop(v: Via, before = 0, now = clock()): Promise<boolean> {
  const from = g, f = last; if (!from || !by || !f || from.nav.phase === 'arrived') return false;
  asking?.abort(); const ctrl = (asking = new AbortController());
  try {
    const left = viaLeft(from.plan.route.stops, from.nav.along, f.lonlat, from.trip.to), via = [...left.slice(0, before), v, ...left.slice(before)];
    const route = await routeInTime({ from: f.lonlat, to: from.trip.to, via, walk: from.trip.walk, prefs: from.trip.prefs, heading: faced && f.t - faced.t < 120_000 ? faced.heading : (f.speed ?? 0) > 3 ? f.heading : null }, ctrl.signal, by, undefined, 30_000);
    if (ctrl.signal.aborted || !g || g.trip.to !== from.trip.to) return false;
    const plan = planOf(route, g.trip.to), at = last ?? f, nav = stepNav(plan, rerouted(g.nav, now), at), trip = { ...g.trip, via };
    write({ trip, route, auto: g.auto, at: Date.now() });
    heard = { ...heard, step: null, stage: 0 }; // another way, so its first turn is news
    speak({ ...g, trip, plan, nav, view: viewNav(plan, nav, at.t), again: 'no', offline: false });
    return true;
  } catch { return false; } finally { if (asking === ctrl) asking = null; }
}

async function reroute(f: NavFix, now: number, moved = false) {
  const start = clock(), from = g!, ctrl = (asking = new AbortController());
  if (moved) set({ ...from, again: 'asking' }); else speak({ ...from, nav: asked(from.nav, now), again: 'asking' });
  try {
    const route = await getRoute({ from: f.lonlat, to: from.trip.to, via: viaLeft(from.plan.route.stops, from.nav.along, f.lonlat, from.trip.to), walk: from.trip.walk, prefs: from.trip.prefs, again: true, heading: faced && f.t - faced.t < 120_000 ? faced.heading : (f.speed ?? 0) > 3 ? f.heading : null }, ctrl.signal, by);
    if (ctrl.signal.aborted || !g) return;
    // back on the old route while waiting for the answer: keep it
    if (g.nav.phase !== 'off' && !moved) { speak({ ...g, again: 'no', offline: false }); return; }
    // the car has moved on since it asked: start from where it is now, not with "head to the route"
    const plan = planOf(route, g.trip.to), at = last ?? f, nav = stepNav(plan, rerouted(g.nav, now), at);
    if (going) write({ trip: g.trip, route, auto: g.auto, at: Date.now() });
    speak({ ...g, plan, nav, view: viewNav(plan, nav, at.t), again: 'new', offline: false });
  } catch (e) {
    if (ctrl.signal.aborted || !g) return;
    const offline = e instanceof NoRoute && e.why === 'offline';
    speak({ ...g, nav: offline || by?.onPhone ? /* and less and less often while there is none */ unanswered(g.nav, now + (clock() - start)) : g.nav, again: 'failed', offline }); // the route already here stays
  } finally { if (asking === ctrl) asking = null; }
}

/** What's kept for the next try, when it is worth saying. */
export const keptWords = (e: unknown): string | null => (e instanceof NoRoute && e.got > 0 && e.got < e.of ? `${e.got} of ${e.of} squares of road map are saved on your phone, so the next try has less to get.` : null);
/** For the walkthrough only: a person was told there's no route yet, and offered another way. */
export function toldNoRoute(e: unknown, waited: number, offered: string[]) {
  const n = e instanceof NoRoute ? e : null;
  if (TRACING) (require('./driveCheck') as typeof import('./driveCheck')).noRoute({ why: n?.why ?? 'unknown', got: n?.got ?? 0, of: n?.of ?? 0, waited, offered });
}

/** In plain words, for the preview. */
export const whyNoRoute = (e: unknown, by?: RouteProvider | null, walk?: boolean): string => {
  const why = e instanceof NoRoute ? e.why : 'offline';
  if (why === 'far') return `That’s further than the phone can work out by itself: up to ${(require('./phoneRoutes') as typeof import('./phoneRoutes')).phoneReach(walk)} ${walk ? 'on foot' : 'by car'} for now.`;
  if (why === 'slow') return by?.onPhone ? 'No route yet. The free road map is slow to answer right now.' : `No route yet. ${by?.name ?? 'The route service'} is slow to answer right now.`;
  if (why === 'offline' && by?.onPhone) return 'The road map for this trip isn’t on the phone yet, and there’s no answer from the internet. Check your reception.';
  return why === 'nobody' ? 'This build has no route service, so it can’t show you the way itself.'
    : why === 'none' ? `No ${walk ? 'walking' : 'driving'} route was found to this place.`
      : why === 'bad' ? 'The route service’s answer didn’t make sense, so it isn’t shown.'
        : 'The route service can’t be reached just now.';
};
