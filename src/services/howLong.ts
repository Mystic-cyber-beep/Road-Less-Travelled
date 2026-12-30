import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { firstLine, needsBoat, waterBetween } from '../core/closer';
import { LonLat } from '../core/geo';
import { daylightOnly, headBackAt, sunsetAfter } from '../core/headBack';
import { BUDGET_STEPS, MAX_BUDGET, legEstimate } from '../core/outings';
import { clock } from '../core/live';
import { kvGet, kvSet } from '../data/db';
import { store } from '../state/store';
import { beenNear, photoOf } from './closer';
import { listDiscoveries } from './discoveries';
import { Gem, gemsNear } from './gemFinder';
import { GalleryPhoto, drivePhotos, fileKey } from './placeGallery';

/**
 * "How long have you got?": what truly fits, there and back, from where someone is now. The time is worked out by the
 * finder that was already here (gemFinder and gemFit); this keeps only places somebody has read up on that
 * aren't on this person's map yet, photos first, and says when to turn for home.
 */
export interface Fits { gem: Gem; photo: GalleryPhoto | null; line: string; notes: string[]; homeMin: number; /** it would be dark for some of it */ dark: boolean; /** when daylight ends there today */ sunset: number | null }
export interface FitsAnswer {
  /** everything that fits, best first */ list: Fits[];
  /** nothing fits: what the next length of time that fits something would give, and how long that is */ next: { minutes: number; list: Fits[] } | null;
  /** some were left out because it would be dark */ dark: boolean;
}
/** Everything checked in reach of one spot, the quickest first, setting off at `at`. Working this out takes a moment; choosing from it (fitsIn) doesn't. */
export interface Reach { here: LonLat; at: number; all: Fits[]; dark: boolean }

export async function reachNear(here: LonLat, at = Date.now()): Promise<Reach> {
  const visited = (await listDiscoveries().catch(() => [])).filter((d) => !d.wish).map((d): LonLat => [d.lon, d.lat]);
  const r = await gemsNear(here, MAX_BUDGET, { ids: new Set(), visited }, store.get().settings.allow4wd ? '4wd' : '2wd', at);
  const been = await beenNear(here, r.all.filter((g) => !g.place.route).map((g) => g.place));
  const seen = new Set<string>();
  let tooDark = false;
  const good = (g: Gem): Fits | null => {
    const p = g.place, photo = p.route ? drivePhotos(p.id)[0] ?? null : photoOf(p);
    if (g.verdict !== 'verified' || (p.route && !photo) || been(p) || waterBetween(here, p.lonlat) || needsBoat(`${g.access ?? ''} ${p.info.description ?? ''}`)) return null;
    const home = legEstimate(p.route?.to ?? g.arrival?.lonlat ?? p.lonlat, here).min;
    // there when they'd arrive, and still light when they'd have seen it, going straight away
    const sunset = sunsetAfter(p.lonlat, at + g.driveMin * 60_000), dark = sunset === null || (sunset !== undefined && sunset < at + (g.fit.totalMin - home) * 60_000);
    if (dark && daylightOnly(p.kind, g.fit.parts.walk)) { tooDark = true; return null; }
    if (photo) {
      const k = fileKey(photo.key);
      if (seen.has(k)) return null;
      seen.add(k);
    }
    return { gem: g, photo, line: firstLine(g.why), notes: [g.access, g.walk && `The walk: ${g.walk}`, ...g.cautions].filter((x): x is string => !!x), homeMin: home, dark, sunset: sunset ?? null };
  };
  return { here, at, all: r.all.map(good).filter((x): x is Fits => !!x), dark: tooDark };
}

/**
 * What fits this many minutes, out of what's in reach. Photos first; then the ones that make good use of the time (about two
 * thirds of it, up to a day's worth), so more time shows places further out and not the same ones again; no kind three
 * times before the others have had a turn. Quick enough to ask at every step of the slider.
 */
export function fitsIn(r: Pick<Reach, 'all' | 'dark'>, minutes: number): FitsAnswer {
  const best = (m: number) => {
    const good = Math.min(m, 420) * 0.66, rest = r.all.filter((f) => stillFits(f, m))
      .sort((a, b) => Number(!!b.photo) - Number(!!a.photo) || Math.abs(a.gem.fit.totalMin - good) - Math.abs(b.gem.fit.totalMin - good));
    const out: Fits[] = [];
    for (const photo of [true, false]) {
      let left = rest.filter((f) => !!f.photo === photo);
      while (left.length) { // two of a kind a round
        const n = new Map<string, number>(), round = left.filter((f) => { const k = f.gem.place.kind, x = (n.get(k) ?? 0) + 1; n.set(k, x); return x <= 2; });
        out.push(...round); left = left.filter((f) => !round.includes(f));
      }
    }
    return out;
  };
  const list = best(minutes), first = r.all.find((f) => !stillFits(f, minutes)), step = first && BUDGET_STEPS.find((m) => stillFits(first, m));
  return { list, next: !list.length && step ? { minutes: step, list: best(step) } : null, dark: r.dark };
}
export const fitsNear = async (here: LonLat, minutes: number, at = Date.now()): Promise<FitsAnswer> => fitsIn(await reachNear(here, at), minutes);
export const headBack = (f: Fits, deadline: number) => headBackAt(deadline, f.homeMin, f.gem.fit.parts.buffer);
/** Still possible with this many minutes left? The list gets shorter as time goes by; it never bends. */
export const stillFits = (f: Fits, minutes: number) => f.gem.fit.totalMin <= minutes;

// ——— "Head back by 2:10": one reminder, only when switched on, gone when switched off
export interface HeadBack { id: string; name: string; /** when to turn for home */ at: number }
const KEY = 'headback', NOTE = 'head-back', CHANNEL = 'head-back';
/** It comes a little before the time, so there's time to walk back to the car. */
export const EARLY = 5 * 60_000;
let now: HeadBack | null = null, loaded = false;
const subs = new Set<() => void>(), tell = () => subs.forEach((f) => f());
const load = async () => {
  if (loaded) return;
  loaded = true;
  const x = await kvGet<HeadBack | null>(KEY, null).catch(() => null);
  if (x && x.at > Date.now() && !now) { now = x; showInApp(); tell(); }
};
export function useHeadBack(): HeadBack | null {
  load();
  const x = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => now, () => now);
  return x && x.at > Date.now() ? x : null;
}
/** With the app open the phone keeps notifications quiet; this one is let through. */
function showInApp() {
  const N = require('expo-notifications');
  N.setNotificationHandler?.({ handleNotification: async (n: any) => { const ours = n?.request?.identifier === NOTE; return { shouldShowBanner: ours, shouldShowList: ours, shouldPlaySound: ours, shouldSetBadge: false }; } });
}
/** False when the phone won't allow it, or the time has all but come. Nothing about the place is in it but its name. */
export async function remindMe(h: HeadBack): Promise<boolean> {
  const N = require('expo-notifications');
  if (h.at - EARLY <= Date.now() + 30_000) return false;
  try {
    if (Platform.OS === 'android') await N.setNotificationChannelAsync(CHANNEL, { name: 'Head back reminder', importance: N.AndroidImportance.HIGH });
    if (!(await N.requestPermissionsAsync())?.granted) return false;
    showInApp();
    await N.scheduleNotificationAsync({
      identifier: NOTE,
      content: { title: `Head back by ${clock(h.at)}`, body: `Time to say goodbye to ${h.name}. Leave when it’s safe, and take your time.`, sound: true },
      trigger: { type: 'date', date: new Date(h.at - EARLY), ...(Platform.OS === 'android' ? { channelId: CHANNEL } : {}) },
    });
  } catch { return false; }
  loaded = true; now = h; tell();
  await kvSet(KEY, h).catch(() => {});
  return true;
}
export async function forgetReminder(): Promise<void> {
  loaded = true; now = null; tell();
  await kvSet(KEY, null).catch(() => {});
  await require('expo-notifications').cancelScheduledNotificationAsync?.(NOTE).catch(() => {});
}
