import { useSyncExternalStore } from 'react';
import { Linking, Platform } from 'react-native';
import { LonLat } from '../core/geo';
import { NAV_NAME, NavApp, NavPhone, NavTrip, navChoices, navUrl, realPlace, wazeUrl } from '../core/navApps';
import type { Via } from '../core/joinRoutes';
import { NAVIGATION } from '../config/release';
import { kvGet, kvSet } from '../data/db';
import { toast } from '../state/store';
import { askClosed, closedByName, wayToOpenPart } from './closedAsk';
import { onForget } from '../state/forget';

/**
 * "Take me there": the maps app this person likes. Asked once, then remembered, and changed any
 * time in Profile. In a build with directions in the app those come first, unless they chose another app since; its page
 * has every other maps app one press away. Only ever called by a tap. Opening another app doesn't touch a recording.
 */
export type NavPref = { drive?: NavApp; walk?: NavApp; /** in a build with directions in the app: they'd rather have the app above */ away?: boolean };
export interface NavAsk {
  trip: NavTrip; choices: NavApp[];
  /** Waze takes one place at a time: the list of stops, and how many have been opened */
  legs: number | null;
  /** the app chosen isn't on this phone */
  missing: NavApp | null;
  /** this app can show the way itself (test builds only, config/release.ts) */
  own?: boolean;
}
const KEY = 'nav:app';
let ask: NavAsk | null = null, pref: NavPref = {}, loaded: Promise<void> | null = null;
const subs = new Set<() => void>();
const tell = () => subs.forEach((f) => f());
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const load = () => (loaded ??= kvGet<NavPref>(KEY, {}).then((p) => { pref = p ?? {}; tell(); }).catch(() => { loaded = null; }));
export const phone = (): NavPhone => ({ os: Platform.OS, version: parseFloat(String(Platform.Version)) || 0 });

export const useNavAsk = () => useSyncExternalStore(sub, () => ask, () => ask);
export function useNavPref(): NavPref { load(); return useSyncExternalStore(sub, () => pref, () => pref); }
export const navAsk = () => ask;
export function closeNav() { ask = null; tell(); }
onForget(closeNav);
/** null: ask next time. */
export async function setNavApp(app: NavApp | null) { await load(); pref = app ? { ...pref, ...(NAVIGATION ? { away: true } : {}), drive: app, ...(app === 'waze' ? {} : { walk: app }) } : {}; tell(); await kvSet(KEY, pref); }

/** Directions inside the app, by way of any stops. Only a trip planned from somewhere else goes to a maps app. */
export async function takeMeInApp(remember: boolean): Promise<void> {
  const a = ask;
  closeNav();
  if (!a?.own) return;
  if (remember) { pref = { ...pref, away: false }; tell(); await kvSet(KEY, pref).catch(() => {}); }
  inApp(a.trip);
}
/** Stops for the page's address: one with a name of its own is a place to stop, the others only say which road. */
const viaParam = (stops: LonLat[], names: string[] = []) => JSON.stringify(stops.map(([x, y], i): Via => ({ at: [Number(x.toFixed(6)), Number(y.toFixed(6))], ...(names[i] && !/^Along the road/.test(names[i]) ? { name: names[i] } : {}) })));
export function viaFromParam(v: string | undefined): Via[] {
  try { const l = v ? JSON.parse(v) : []; return Array.isArray(l) ? l.filter((x) => Array.isArray(x?.at) && realPlace(x.at)).slice(0, 25).map((x) => ({ at: [x.at[0], x.at[1]], ...(typeof x.name === 'string' && x.name ? { name: x.name } : {}) })) : []; } catch { return []; }
}
function inApp(t: NavTrip) {
  const stops = t.waypoints ?? [];
  (require('expo-router') as typeof import('expo-router')).router.push({ pathname: '/nav/preview', params: { lon: String(t.to[0]), lat: String(t.to[1]), name: t.names?.[stops.length] ?? '', ...(stops.length ? { via: viaParam(stops, t.names) } : {}), ...(t.person ? { person: '1' } : {}), ...(t.walk ? { walk: '1' } : {}), ...(t.arrival ? { arrival: t.arrival } : {}), ...(t.place ? { place: t.place } : {}) } });
}

/**
 * `ask`: choose again this time, even with a remembered app. `elsewhere`: another app, not this one.
 * `told`: they have been told it is closed, or it is a person, not a place. Otherwise somewhere closed says so first,
 * and a closed stop on the way is left out.
 */
export async function openDirections(to: LonLat, o: Omit<NavTrip, 'to'> & { ask?: boolean; elsewhere?: boolean; told?: boolean } = {}): Promise<void> {
  if (!realPlace(to)) { toast('That place has no position to go to', 'alert-circle'); return; }
  if (!o.told) {
    const stops = o.waypoints ?? [], names = o.names ?? [], end = closedByName(names[stops.length], to);
    if (end) { askClosed({ ...end, ...(!wayToOpenPart(end.place, end.info) ? {} : { go: () => { openDirections(to, { ...o, told: true }); } }) }); return; }
    const shut = stops.map((s, i) => !!closedByName(names[i], s)?.info.hold);
    if (shut.some(Boolean)) {
      toast(`${names[shut.indexOf(true)]} is closed for now, so the way leaves it out`, 'time-outline');
      return openDirections(to, { ...o, told: true, waypoints: stops.filter((_, i) => !shut[i]), names: names.filter((_, i) => !shut[i]) });
    }
  }
  await load();
  const { ask: again, elsewhere, told: _told, ...rest } = o, trip: NavTrip = { ...rest, to, waypoints: rest.waypoints?.filter(realPlace) };
  const choices = navChoices(trip, phone()), liked = trip.walk ? pref.walk : pref.drive;
  const own = NAVIGATION && !elsewhere && !trip.origin;
  if (own && !again && !pref.away) { inApp(trip); return; }
  if (own && again) { ask = { trip, choices, legs: null, missing: null, own }; tell(); return; }
  if (!again && liked && choices.includes(liked)) { await go(liked, trip, choices); return; }
  if (choices.length === 1) { // on foot on Android: say why it isn't the app they chose
    if (trip.walk && pref.drive === 'waze') toast(`Waze is for driving only, so ${NAV_NAME[choices[0]]} has the walk`, 'walk');
    await go(choices[0], trip, choices); return;
  }
  ask = { trip, choices, legs: null, missing: null }; tell();
}
/** Straight to one maps app with this place filled in, for a page that has its own buttons. Nothing is remembered. True: it opened. */
export const mapsAppsFor = (to: LonLat, walk?: boolean, via?: Via[]): NavApp[] => navChoices({ to, walk, waypoints: via?.map((v) => v.at) }, phone());
export async function openIn(app: NavApp, to: LonLat, o: { walk?: boolean; name?: string; via?: Via[] } = {}): Promise<boolean> {
  if (!realPlace(to)) { toast('That place has no position to go to', 'alert-circle'); return false; }
  const trip: NavTrip = { to, walk: o.walk, ...(o.via?.length ? { waypoints: o.via.map((v) => v.at), names: [...o.via.map((v) => v.name ?? 'Along the road'), o.name ?? ''] } : { names: o.name ? [o.name] : undefined }) };
  return go(app, trip, navChoices(trip, phone()));
}
export async function chooseNav(app: NavApp, remember: boolean): Promise<void> {
  const a = ask;
  if (!a) return;
  closeNav();
  if (!(await go(app, a.trip, a.choices, false, a.own)) || !remember) return; // an app that isn't here is never remembered
  // Google and Apple do walks too, so one answer covers both; Waze says nothing about walking
  if (a.own) pref = { ...pref, away: true };
  pref = a.trip.walk ? { ...pref, walk: app } : { ...pref, drive: app, ...(app === 'waze' || pref.walk ? {} : { walk: app }) };
  tell();
  await kvSet(KEY, pref).catch(() => {});
}
/** One stop of a longer trip, in Waze. The list stays open for the next. */
export async function openLeg(to: LonLat, i: number): Promise<void> {
  if (ask) { ask = { ...ask, legs: i + 1 }; tell(); }
  await open(wazeUrl(to));
}
/** Waze isn't installed (as far as the phone says): its own web page, only if they ask for it. */
export async function openAnyway(app: NavApp): Promise<void> {
  const a = ask; closeNav();
  if (a) await go(app, a.trip, a.choices, true);
}

/** `own`: directions in this app were on the list too, so whatever is remembered is instead of them. */
async function go(app: NavApp, trip: NavTrip, choices: NavApp[], sure = false, own?: boolean): Promise<boolean> {
  // Google's and Apple's links always lead to a working map, even without the app. Waze's web page doesn't give directions on a phone.
  if (app === 'waze' && !sure && !(await Linking.canOpenURL('waze://').catch(() => false))) {
    ask = { trip, choices: choices.filter((c) => c !== app), legs: null, missing: app, own }; tell(); return false;
  }
  const url = navUrl(app, trip, phone());
  if (!url) { ask = { trip, choices, legs: 0, missing: null }; tell(); return true; }
  await open(url);
  return true;
}
async function open(url: string): Promise<void> {
  try { await Linking.openURL(url); } catch { toast('Couldn’t open the maps app', 'alert-circle'); }
}
