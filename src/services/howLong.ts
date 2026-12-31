import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { firstLine, needsBoat, waterBetween } from '../core/closer';
import { LonLat } from '../core/geo';
import { daylightOnly, headBackAt, sunsetAfter } from '../core/headBack';
import { legEstimate } from '../core/outings';
import { clock } from '../core/live';
import { kvGet, kvSet } from '../data/db';
import { store } from '../state/store';
import { beenNear, photoOf } from './closer';
import { listDiscoveries } from './discoveries';
import { Gem, gemsNear } from './gemFinder';
import { GalleryPhoto, drivePhotos, fileKey } from './placeGallery';
import { onAccountChange } from '../state/accountChange';

/**
 * "How long have you got?": what truly fits, there and back, from where someone is now. The time is worked out by the
 * finder that was already here (gemFinder and gemFit); this keeps only places somebody has read up on that
 * aren't on this person's map yet, photos first, and says when to turn for home.
 */
export interface Fits { gem: Gem; photo: GalleryPhoto | null; line: string; notes: string[]; homeMin: number; /** it would be dark for some of it */ dark: boolean; /** when daylight ends there today */ sunset: number | null }
export interface FitsAnswer { list: Fits[]; /** the nearest that needs more time than there is */ next: Fits | null; /** some were left out because it would be dark */ dark: boolean }

/** A short list, not a catalogue. */
const SHORT = 6;
export async function fitsNear(here: LonLat, minutes: number, at = Date.now()): Promise<FitsAnswer> {
  const visited = (await listDiscoveries().catch(() => [])).filter((d) => !d.wish).map((d): LonLat => [d.lon, d.lat]);
  const r = await gemsNear(here, minutes, { ids: new Set(), visited }, store.get().settings.allow4wd ? '4wd' : '2wd');
  const all = [...r.gems, ...r.longer], been = await beenNear(here, all.filter((g) => !g.place.route).map((g) => g.place));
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
  const list = r.gems.map(good).filter((x): x is Fits => !!x).sort((a, b) => Number(!!b.photo) - Number(!!a.photo)).slice(0, SHORT);
  return { list, next: list.length ? null : r.longer.map(good).find((x) => !!x) ?? null, dark: tooDark };
}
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
/** The one before isn't reminded on somebody else's watch; theirs is set again when they are back, if its time hasn't come. */
onAccountChange(async () => {
  await require('expo-notifications').cancelScheduledNotificationAsync?.(NOTE).catch(() => {});
  loaded = true; now = null; tell();
  const x = await kvGet<HeadBack | null>(KEY, null);
  if (x && x.at > Date.now()) await remindMe(x);
});
export async function forgetReminder(): Promise<void> {
  loaded = true; now = null; tell();
  await kvSet(KEY, null).catch(() => {});
  await require('expo-notifications').cancelScheduledNotificationAsync?.(NOTE).catch(() => {});
}
