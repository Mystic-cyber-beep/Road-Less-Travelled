import * as FileSystem from 'expo-file-system/legacy';
import { onAccountChange } from '../state/accountChange';
import type { ViewMode } from '../state/store';

/**
 * Their own roads, handed to the map on the car's screen (plugins/car/RLTCarScene.swift), which may come up with none of the phone's pages
 * started. One file in the app's own folder, on this phone only, and only in a build with the car in it (CAR in config/release.ts). It is
 * what the phone's map last showed of their own, never anybody else's. Roads changed while somebody else's were being looked at: it goes, and comes
 * back with their own view, so that nothing they deleted is ever still on the car.
 */
export const FILE = 'car-roads.json';
const at = () => `${FileSystem.documentDirectory}${FILE}`;
let last: string | null = null, seen: number | null = null, line: Promise<unknown> = Promise.resolve();
// one after another: an older, slower write never lands on top of a newer one
const next = (f: () => Promise<unknown>) => (line = line.then(f, f).catch((e) => { last = null; console.warn('[car] roads', String(e)); }));

export const forgetCarRoads = () => { last = null; return next(() => FileSystem.deleteAsync(at(), { idempotent: true })); };
/** What the map has just made (services/roadLayer.ts), and after which change to their roads. */
export function carRoads(mode: ViewMode, data: string, version: number) {
  const changed = seen !== null && seen !== version;
  seen = version;
  if (mode.kind !== 'me') return changed ? forgetCarRoads() : line;
  if (data === last) return line;
  last = data;
  return next(() => FileSystem.writeAsStringAsync(at(), data));
}
onAccountChange(forgetCarRoads);
