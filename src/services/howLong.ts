import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { firstLine, footMin, needsBoat, waterBetween } from '../core/closer';
import { LonLat, haversine } from '../core/geo';
import { UNROUTED_PAD } from '../core/gemFit';
import { PlaceKind } from '../core/places';
import { daylightOnly, headBackAt, sunsetAfter } from '../core/headBack';
import { BUDGET_STEPS, MAX_BUDGET, legEstimate } from '../core/outings';
import { clock } from '../core/live';
import { kvGet, kvSet } from '../data/db';
import { store } from '../state/store';
import { beenNear } from './closer';
import { photoTaste } from './catalogue';
import { listDiscoveries } from './discoveries';
import { Gem, gemsNear } from './gemFinder';
import { GalleryPhoto, fileKey, goodPhotos, photoName } from './placeGallery';
import { onAccountChange } from '../state/accountChange';

/**
 * "How long have you got?": what truly fits, there and back, from where someone is now. The time is worked out by the
 * finder that was already here (gemFinder and gemFit); this keeps only places somebody has read up on that
 * aren't on this person's map yet, photos first, and says when to turn for home.
 */
export interface Fits { gem: Gem; photo: GalleryPhoto | null; line: string; notes: string[]; homeMin: number; /** it would be dark for some of it */ dark: boolean; /** when daylight ends there today */ sunset: number | null;
  /** the way there: standing in it, a short walk, or a drive */ way: 'here' | 'foot' | 'drive'; /** already on their map: only offered when nothing new fits */ been: boolean; /** worth it with less time there than usual */ quick: boolean }
export interface FitsAnswer {
  /** everything that fits, best first */ list: Fits[];
  /** nothing fits: what the next length of time that fits something would give, and how long that is */ next: { minutes: number; list: Fits[] } | null;
  /** some were left out because it would be dark */ dark: boolean;
}
/** Places you can enjoy in ten minutes, and big enough to be standing in when the pin is a way off. */
const WIDE = new Set<PlaceKind>(['beach', 'lookout', 'reserve', 'picnic', 'garden']);
/** What a quick look keeps spare, beside the padded way there and back. */
const SPARE = 2;
/**
 * This place in this much time, or null. The usual time there if it fits. Close by with an hour and a half or less, a
 * shorter look counts: never under five minutes, and never less than the way there takes.
 */
export function inTime(f: Fits, minutes: number): Fits | null {
  const { fit } = f.gem, { drive, stay } = fit.parts;
  if (fit.totalMin <= minutes) return f;
  if (!f.quick || minutes > 90) return null;
  const look = Math.min(stay, Math.floor((minutes - drive - SPARE) / 5) * 5);
  if (look < Math.max(5, drive / 2)) return null;
  return { ...f, gem: { ...f.gem, fit: { ...fit, fits: true, totalMin: drive + look + SPARE, parts: { drive, walk: 0, stay: look, buffer: SPARE } } } };
}

/** Everything checked in reach of one spot, the quickest first, setting off at `at`. Working this out takes a moment; choosing from it (fitsIn) doesn't. */
export interface Reach { here: LonLat; at: number; all: Fits[]; dark: boolean }

export async function reachNear(here: LonLat, at = Date.now()): Promise<Reach> {
  const visited = (await listDiscoveries().catch(() => [])).filter((d) => !d.wish).map((d): LonLat => [d.lon, d.lat]);
  const r = await gemsNear(here, MAX_BUDGET, { ids: new Set(), visited: [], hereToo: true }, store.get().settings.allow4wd ? '4wd' : '2wd', at);
  const been = await beenNear(here, r.all.filter((g) => !g.place.route).map((g) => g.place));
  const seen = new Set<string>();
  let tooDark = false;
  const good = (g: Gem): Fits | null => {
    const p = g.place, photo = goodPhotos(p)[0] ?? null;
    if (g.verdict !== 'verified' || waterBetween(here, p.lonlat) || needsBoat(`${g.access ?? ''} ${p.info.description ?? ''}`)) return null;
    // close enough to walk: no car, and no way to the car. A beach is long, so standing near its pin is being there
    const metres = p.route ? Infinity : haversine(here, g.arrival?.lonlat ?? p.lonlat), foot = footMin(metres), at0 = Math.min(metres, haversine(here, p.lonlat)) < (WIDE.has(p.kind) ? 400 : 150);
    const way: Fits['way'] = p.route ? 'drive' : at0 ? 'here' : foot != null && foot <= 8 ? 'foot' : 'drive';
    if (way !== 'drive') {
      const { walk, stay } = g.fit.parts, drive = at0 ? 0 : 2 * foot!, buffer = Math.max(2, Math.round((drive + walk + stay) * 0.1));
      g = { ...g, driveMin: at0 ? 0 : foot!, fit: { ...g.fit, totalMin: drive + walk + stay + buffer, parts: { drive, walk, stay, buffer } } };
    }
    const home = way === 'drive' ? legEstimate(p.route?.to ?? g.arrival?.lonlat ?? p.lonlat, here).min : g.driveMin / UNROUTED_PAD; // headBackAt pads it again
    // there when they'd arrive, and still light when they'd have seen it, going straight away
    const sunset = sunsetAfter(p.lonlat, at + g.driveMin * 60_000), dark = sunset === null || (sunset !== undefined && sunset < at + (g.fit.totalMin - home) * 60_000);
    if (dark && daylightOnly(p.kind, g.fit.parts.walk)) { tooDark = true; return null; }
    if (photo) {
      const k = fileKey(photo.key);
      if (seen.has(k)) return null;
      seen.add(k);
    }
    return { gem: g, photo, line: firstLine(g.why), notes: [g.access, g.walk && `The walk: ${g.walk}`, ...g.cautions].filter((x): x is string => !!x), homeMin: home, dark, sunset: sunset ?? null, way,
      been: been(p) || visited.some((v) => haversine(v, p.lonlat) < 250), quick: WIDE.has(p.kind) && !g.fit.parts.walk && g.fit.parts.stay <= 45 };
  };
  return { here, at, all: r.all.map(good).filter((x): x is Fits => !!x), dark: tooDark };
}

/**
 * What fits this many minutes, out of what's in reach. Photos first; then the ones that make good use of the time (about two
 * thirds of it, up to a day's worth), so more time shows places further out and not the same ones again; no kind three
 * times before the others have had a turn. Quick enough to ask at every step of the slider.
 */
export function fitsIn(r: Pick<Reach, 'all' | 'dark'>, minutes: number): FitsAnswer {
  const taste = (f: Fits) => (!f.photo ? 3 : photoTaste(photoName(f.photo)) === 'best' ? 0 : f.photo.unseen ? 2 : 1);
  const at = (m: number, been: boolean) => {
    const good = Math.min(m, 420) * 0.66, rest = r.all.filter((f) => f.been === been).map((f) => inTime(f, m)).filter((f): f is Fits => !!f)
      .sort((a, b) => taste(a) - taste(b) || Math.abs(a.gem.fit.totalMin - good) - Math.abs(b.gem.fit.totalMin - good));
    const out: Fits[] = [];
    for (const k of [0, 1, 2, 3]) {
      let left = rest.filter((f) => taste(f) === k);
      while (left.length) { // two of a kind a round
        const n = new Map<string, number>(), round = left.filter((f) => { const k = f.gem.place.kind, x = (n.get(k) ?? 0) + 1; n.set(k, x); return x <= 2; });
        out.push(...round); left = left.filter((f) => !round.includes(f));
      }
    }
    return out;
  };
  // somewhere they already know beats "nothing", when nothing new is close enough
  const best = (m: number) => { const fresh = at(m, false); return fresh.length ? fresh : at(m, true); };
  const list = best(minutes), step = list.length ? undefined : BUDGET_STEPS.find((m) => m > minutes && r.all.some((f) => inTime(f, m)));
  return { list, next: !list.length && step ? { minutes: step, list: best(step) } : null, dark: r.dark };
}
export const fitsNear = async (here: LonLat, minutes: number, at = Date.now()): Promise<FitsAnswer> => fitsIn(await reachNear(here, at), minutes);
export const headBack = (f: Fits, deadline: number) => (f.gem.fit.parts.buffer <= SPARE
  ? Math.floor(deadline / 60_000 - f.gem.fit.parts.drive / 2 - SPARE) * 60_000 // a quick look: to the minute, or there'd be no look left
  : headBackAt(deadline, f.homeMin, f.gem.fit.parts.buffer));
/** Still possible with this many minutes left? The list gets shorter as time goes by; it never bends. */
export const stillFits = (f: Fits, minutes: number) => !!inTime(f, minutes);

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
