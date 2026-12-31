/** Fake expo-location: permissions granted, updates tracked, no real GPS. */
const g = globalThis as any;
g.__loc ??= { started: false, starts: 0, options: null as any, background: true, geofence: null as any, failStart: false, foreground: true };
export const Accuracy = { Lowest: 1, Low: 2, Balanced: 3, High: 4, Highest: 5, BestForNavigation: 6 };
export const LocationActivityType = { Other: 1, AutomotiveNavigation: 2, Fitness: 3, OtherNavigation: 4, Airborne: 5 };
const perm = (granted: boolean) => ({ granted, status: granted ? 'granted' : 'denied', canAskAgain: true, expires: 'never' });
export const getForegroundPermissionsAsync = async () => perm(true);
export const requestForegroundPermissionsAsync = async () => perm(true);
export const getBackgroundPermissionsAsync = async () => perm(g.__loc.background);
export const requestBackgroundPermissionsAsync = async () => perm(g.__loc.background);
export const hasServicesEnabledAsync = async () => true;
export const startLocationUpdatesAsync = async (_task: string, options: any) => {
  // Android can refuse to start a foreground service from the background
  if (g.__loc.failStart) throw new Error('ForegroundServiceStartNotAllowedException');
  // as on Android (with the app's patch): from the background, only a running service can be changed
  // (the store version going to sleep starts no service, so it is always allowed; woken by the phone, `awake`, it has one)
  const service = g.__loc.started && g.__loc.options?.foregroundService && (g.__loc.options.asleep == null || g.__loc.awake);
  if (g.__loc.foreground === false && options.asleep == null && !service) throw new Error('ForegroundServiceStartNotAllowedException');
  g.__loc.started = true; g.__loc.starts++; g.__loc.options = options; g.__loc.awake = false;
};
export const GeofencingEventType = { Enter: 1, Exit: 2 };
export const startGeofencingAsync = async (task: string, regions: any[]) => { g.__loc.geofence = { task, regions }; };
export const stopGeofencingAsync = async () => { g.__loc.geofence = null; };
export const hasStartedGeofencingAsync = async () => !!g.__loc.geofence;
export type LocationRegion = { identifier?: string; latitude: number; longitude: number; radius: number };
export const stopLocationUpdatesAsync = async () => { g.__loc.started = false; };
export const hasStartedLocationUpdatesAsync = async () => g.__loc.started;
export const getLastKnownPositionAsync = async () => null;
export const getCurrentPositionAsync = async () => ({ coords: { latitude: -34.92, longitude: 138.6 } });
export type LocationObject = { timestamp: number; coords: { latitude: number; longitude: number; accuracy: number | null; speed: number | null; heading: number | null } };
