/**
 * Fake expo-location: permissions granted, updates tracked, no real GPS.
 * `started`: registered with the phone, which outlives the app. `running`: its service is really in front (rlt-motion's
 * `watching`). Left undefined they are the same thing, as tests before 1.0.170 took them to be. `services`: the phone's Location switch.
 */
const g = globalThis as any;
g.__loc ??= { started: false, starts: 0, options: null as any, background: true, geofence: null as any, failStart: false, foreground: true };
export const Accuracy = { Lowest: 1, Low: 2, Balanced: 3, High: 4, Highest: 5, BestForNavigation: 6 };
export const LocationActivityType = { Other: 1, AutomotiveNavigation: 2, Fitness: 3, OtherNavigation: 4, Airborne: 5 };
const perm = (granted: boolean) => ({ granted, status: granted ? 'granted' : 'denied', canAskAgain: true, expires: 'never' });
export const getForegroundPermissionsAsync = async () => perm(true);
export const requestForegroundPermissionsAsync = async () => perm(true);
export const getBackgroundPermissionsAsync = async () => perm(g.__loc.background);
export const requestBackgroundPermissionsAsync = async () => perm(g.__loc.background);
export const hasServicesEnabledAsync = async () => g.__loc.services !== false;
const up = () => (g.__loc.running ?? g.__loc.started) && !!g.__loc.options?.foregroundService;
export const startLocationUpdatesAsync = async (_task: string, options: any) => {
  // going back to the quiet watch is taken from the background too, service or not (patches/expo-location); it doesn't start one
  if (g.__loc.running === false && g.__loc.started && (g.__loc.foreground === false || g.__loc.failStart) && options.timeInterval >= 60_000) { g.__loc.options = options; return; }
  // Android can refuse to start a foreground service from the background
  if (g.__loc.failStart) throw new Error('ForegroundServiceStartNotAllowedException');
  // as on Android (with the app's patch): from the background, only a running service can be changed
  // (the store version going to sleep starts no service, so it is always allowed; woken by the phone, `awake`, it has one)
  const service = up() && (g.__loc.options.asleep == null || g.__loc.awake);
  if (g.__loc.foreground === false && options.asleep == null && !service) throw new Error('ForegroundServiceStartNotAllowedException');
  if (g.__loc.running !== undefined) g.__loc.running = options.asleep == null;
  g.__loc.started = true; g.__loc.starts++; g.__loc.options = options; g.__loc.awake = false;
};
export const GeofencingEventType = { Enter: 1, Exit: 2 };
export const startGeofencingAsync = async (task: string, regions: any[]) => { g.__loc.geofence = { task, regions }; };
export const stopGeofencingAsync = async () => { g.__loc.geofence = null; };
export const hasStartedGeofencingAsync = async () => !!g.__loc.geofence;
export type LocationRegion = { identifier?: string; latitude: number; longitude: number; radius: number };
export const stopLocationUpdatesAsync = async () => { g.__loc.started = false; if (g.__loc.running !== undefined) g.__loc.running = false; };
export const hasStartedLocationUpdatesAsync = async () => g.__loc.started;
export const getLastKnownPositionAsync = async () => null;
/** `__silent`: a phone that gives nothing when the app asks by itself (not for a press), so that only the recorder's readings count. `__heardAt`: what it gives is from then, not from now. */
export const getCurrentPositionAsync = async (o?: { mayShowUserSettingsDialog?: boolean }) => ((globalThis as any).__silent && o?.mayShowUserSettingsDialog === false ? null : { timestamp: (globalThis as any).__heardAt ?? Date.now(), coords: { latitude: -34.92, longitude: 138.6, accuracy: 8, ...(globalThis as any).__here } });
export type LocationObject = { timestamp: number; coords: { latitude: number; longitude: number; accuracy: number | null; speed: number | null; heading: number | null } };
