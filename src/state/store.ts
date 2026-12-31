import { useSyncExternalStore } from 'react';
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
export type AutoTrackState = { enabled: boolean; pausedUntil: number | null; walks?: boolean };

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

export interface BackupSummary { journeys: number; roads: number; discoveries: number; photos: number; waiting: number; /** photos that can't be sent without where they were taken */ stuck: number; /** photos and videos the backup has no place for */ onlyHere: number }

export interface AppState {
  ready: boolean;
  /** opening the app: what it is doing, and what went wrong (shown with a retry, never a blank screen) */
  boot: { phase: string; error: string | null };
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
  toast: { id: number; text: string; icon?: string } | null;
  settings: { allowUnsealed: boolean; allow4wd: boolean; maxDetour: number; defaultRole: 'driver' | 'passenger'; units: 'auto' | 'km' | 'mi' };
  /** A place chosen in search, shown on the Explore map. */
  destination: { name: string; detail: string; lonlat: [number, number]; bbox?: [number, number, number, number] } | null;
  /** Ask the Explore map to fly somewhere (e.g. "show on map" from a discovery). */
  focus: { lonlat: [number, number]; zoom?: number; at: number } | null;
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
export function toast(text: string, icon?: string) {
  const id = ++toastSeq;
  store.set({ toast: { id, text, icon } });
  setTimeout(() => {
    if (store.get().toast?.id === id) store.set({ toast: null });
  }, 3500);
}

export function setCloud(patch: Partial<CloudState>) {
  store.set((s) => ({ cloud: { ...s.cloud, ...patch } }));
}
