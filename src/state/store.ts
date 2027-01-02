import type { MapFocus } from '../core/mapSpot';
import { useSyncExternalStore } from 'react';
import type { Eats } from '../core/eat';
import type { PurposeKey, PurposePrefs } from '../core/purpose';

export interface Me {
  id: string; // 'local' until signed in to the cloud
  name: string;
  color: string;
  emoji: string;
  shareHistory: boolean;
}

export interface Member {
  userId: string;
  name: string;
  color: string;
  emoji: string | null;
  sharing: boolean;
}

export type RecordingState = {
  journeyId: string;
  state: 'recording' | 'paused';
  seg: number;
  startedAt: number;
  role: 'driver' | 'passenger';
  /** a walk (absent: a drive) */
  activity?: 'walk';
  /** set while recording was started automatically (drive detection state) */
  auto?: import('../core/driveDetect').DetectState;
  /** when it was paused (while paused): finishing then ends the journey here, not hours later */
  pausedAt?: number;
  /** started by hand: has the person stopped? (core/stopWatch.ts) */
  stop?: import('../core/stopWatch').StopWatch;
  /** earlier pauses, so steps taken during them aren't counted */
  breaks?: { from: number; to: number }[];
};

/** Automatic recording: on/off, and an optional privacy pause. */
/** enabled = drives are recorded automatically; walks = walks too (their own opt-in) */
export type AutoTrackState = { enabled: boolean; pausedUntil: number | null; /** undefined: never asked. false: switched off by hand, and it stays off */ walks?: boolean; /** walks are on because drives were switched on, not by their own switch */ walksCame?: boolean };

export type ViewMode = { kind: 'me' } | { kind: 'family' } | { kind: 'member'; userId: string } | { kind: 'none' }
  /** your own roads coloured by why you drove them */
  | { kind: 'purpose'; show: PurposeKey[] };

export interface CloudState {
  configured: boolean;
  signedIn: boolean;
  email: string | null;
  syncing: boolean;
  lastSync: number | null;
  error: string | null;
  familyId: string | null;
  familyName: string | null;
  inviteCode: string | null;
  isFamilyOwner: boolean;
  /** what is on this phone and how much of it is waiting to be backed up */
  backup: BackupSummary | null;
}

export interface Away { drives: number; places: number; walks: number; notes: number; pins: number; boards: number; other: number; photos: number }
export interface BackupSummary { journeys: number; roads: number; discoveries: number; photos: number; waiting: number; /** photos that can't be sent without where they were taken */ stuck: number; /** photos and videos the backup has no place for */ onlyHere: number; /** kept on this phone, because the backup has no room for them yet */ kept?: { walks: number; notes: number; pins: number; other?: number }; /** deleted from the backup by another phone, and still on this one: nowhere else */ away?: Away; /** photos of trips, walks and pins, once those have a place online (services/keepOnline.ts): still to go, still to come, without room, and saved a little smaller */ online?: { going: number; coming: number; noRoom: number; smaller: number}; /** drives whose roads only they see, because nobody here knows (any more) what the drive was for: how many, and the newest */ unsaid?: { n: number; first: string } }

export interface AppState {
  ready: boolean;
  /** opening the app: what it is doing, and what went wrong (shown with a retry, never a blank screen) */
  boot: { phase: string; error: string | null; /** "Delete everything" was pressed, and is still to be finished: nothing is "safe" */ deleting?: boolean };
  onboarded: boolean;
  me: Me;
  members: Member[];
  recording: RecordingState | null;
  autoTrack: AutoTrackState;
  live: { distance: number; fixes: number; lastFixAt: number | null; speed: number | null; /** when it last really moved fast (core/moving.ts) */ fastAt: number | null; track: [number, number][] };
  processing: { journeyId: string; message: string } | null;
  dataVersion: number;
  themePref: import('../theme').ThemePref;
  /** matching maps go dark when the phone does, even with a light app (theme.ts useMapsDark) */
  nightMap: boolean;
  /** Colour palette (theme.ts PALETTES); a new person starts on Gulf; before that it was Forest. */
  palette: import('../theme').PaletteId;
  /** Maps for day or night, apart from the app's own appearance (services/mapStyle.ts); follows the app unless chosen. */
  mapPref: import('../services/mapStyle').MapPref;
  viewMode: ViewMode;
  /** The live map's time filter (core/mapRange.ts): all time, or one day / period. Not stored. */
  mapRange: import('../core/mapRange').MapRange;
  showUnexplored: boolean;
  /** Test builds only: every Wanderer feature without buying it */
  wandererPreview: boolean;
  /** the last answer from whoever sells Wanderer (services/wanderer.ts); null until known */
  entitlement: import('../core/entitlement').Entitlement | null;
  purposePrefs: PurposePrefs;
  /** your recorded walks on the Explore map */
  showWalks: boolean;
  cloud: CloudState;
  toast: { id: number; text: string; icon?: string; /** an achievement, a finished adventure */ news?: boolean } | null;
  /** good news kept for the page that has asked for it (`holdNews`); null when no page has */
  news: { text: string; icon?: string }[] | null;
  settings: { allowUnsealed: boolean; allow4wd: boolean; maxDetour: number; defaultRole: 'driver' | 'passenger'; units: 'auto' | 'km' | 'mi' };
  /** A place chosen in search, shown on the Explore map. */
  destination: { name: string; detail: string; lonlat: [number, number]; bbox?: [number, number, number, number]; /** somewhere to eat: what the map has of it (services/placeSearch.ts) */ eat?: { id: string; eats: Eats } } | null;
  /** Ask the Explore map to fly somewhere (e.g. "show on map" from a discovery). */
  focus: MapFocus | null;
  /** Ask the Home tab to show the live map (set by openLiveMap). */
  mapRequest: number;
  /** "See the map" from a live share: frame everyone, once */
  mapEveryone: number;
}

type Listener = () => void;

class Store<T extends object> {
  private state: T;
  private listeners = new Set<Listener>();
  constructor(initial: T) {
    this.state = initial;
  }
  get = () => this.state;
  set = (patch: Partial<T> | ((s: T) => Partial<T>)) => {
    const p = typeof patch === 'function' ? patch(this.state) : patch;
    this.state = { ...this.state, ...p };
    this.listeners.forEach((l) => l());
  };
  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
}

export const DEFAULT_ME: Me = { id: 'local', name: '', color: '#FF5A5F', emoji: '🚗', shareHistory: true };

export const store = new Store<AppState>({
  ready: false,
  boot: { phase: 'opening', error: null },
  onboarded: false,
  me: DEFAULT_ME,
  members: [],
  recording: null,
  live: { distance: 0, fixes: 0, lastFixAt: null, speed: null, fastAt: null, track: [] },
  processing: null,
  dataVersion: 0,
  themePref: 'light',
  nightMap: true,
  palette: 'forest',
  mapPref: 'auto',
  wandererPreview: false,
  entitlement: null,
  purposePrefs: { workPrivate: true },
  showWalks: true,
  viewMode: { kind: 'me' },
  mapRange: { kind: 'all' },
  showUnexplored: true,
  cloud: { configured: false, signedIn: false, email: null, syncing: false, lastSync: null, error: null, familyId: null, familyName: null, inviteCode: null, isFamilyOwner: false, backup: null },
  toast: null,
  news: null,
  autoTrack: { enabled: false, pausedUntil: null },
  settings: { allowUnsealed: true, allow4wd: false, maxDetour: 0.5, defaultRole: 'driver', units: 'auto' },
  destination: null,
  focus: null,
  mapRequest: 0,
  mapEveryone: 0,
});

export function useApp<S>(selector: (s: AppState) => S): S {
  return useSyncExternalStore(store.subscribe, () => selector(store.get()));
}

export function bumpData() {
  store.set((s) => ({ dataVersion: s.dataVersion + 1 }));
}

let toastSeq = 0;
export function toast(text: string, icon?: string, news?: boolean, ms = 3500) {
  const id = ++toastSeq;
  store.set({ toast: { id, text, icon, ...(news ? { news } : {}) } });
  setTimeout(() => {
    if (store.get().toast?.id === id) store.set({ toast: null });
  }, ms);
}

/** Good news about a trip: a page showing that trip says it in its own place (`holdNews`); otherwise it drops in at the top like the rest. */
export function news(text: string, icon?: string) {
  if (store.get().news) store.set((s) => ({ news: [...(s.news ?? []), { text, icon }] })); else toast(text, icon, true);
}
let holding = 0;
/** This page will say the good news itself, one that has only just dropped in too. Call what it gives back on leaving: whatever wasn't seen drops in after all. */
export function holdNews(): (seen: boolean) => void {
  const me = ++holding, t = store.get().toast;
  store.set({ news: [...(store.get().news ?? []), ...(t?.news ? [{ text: t.text, icon: t.icon }] : [])], ...(t?.news ? { toast: null } : {}) });
  return (seen) => {
    if (me !== holding) return; // another page has taken over
    const left = store.get().news ?? []; store.set({ news: null });
    if (!seen && left.length) toast(left.map((n) => n.text).join('\n'), left[0].icon, true);
  };
}

export function setCloud(patch: Partial<CloudState>) {
  store.set((s) => ({ cloud: { ...s.cloud, ...patch } }));
}
