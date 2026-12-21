/** Fake expo-location: permissions granted, updates tracked, no real GPS. */
const g = globalThis as any;
g.__loc ??= { started: false, starts: 0, options: null as any, background: true };
export const Accuracy = { Lowest: 1, Low: 2, Balanced: 3, High: 4, Highest: 5, BestForNavigation: 6 };
export const LocationActivityType = { Other: 1, AutomotiveNavigation: 2, Fitness: 3, OtherNavigation: 4, Airborne: 5 };
const perm = (granted: boolean) => ({ granted, status: granted ? 'granted' : 'denied', canAskAgain: true, expires: 'never' });
export const getForegroundPermissionsAsync = async () => perm(true);
export const requestForegroundPermissionsAsync = async () => perm(true);
export const getBackgroundPermissionsAsync = async () => perm(g.__loc.background);
export const requestBackgroundPermissionsAsync = async () => perm(g.__loc.background);
export const hasServicesEnabledAsync = async () => true;
export const startLocationUpdatesAsync = async (_task: string, options: any) => { g.__loc.started = true; g.__loc.starts++; g.__loc.options = options; };
export const stopLocationUpdatesAsync = async () => { g.__loc.started = false; };
export const hasStartedLocationUpdatesAsync = async () => g.__loc.started;
export const getLastKnownPositionAsync = async () => null;
export const getCurrentPositionAsync = async () => ({ coords: { latitude: -34.92, longitude: 138.6 } });
export type LocationObject = { timestamp: number; coords: { latitude: number; longitude: number; accuracy: number | null; speed: number | null; heading: number | null } };
