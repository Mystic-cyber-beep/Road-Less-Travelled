import type { LonLat } from '../core/geo';
import { kvGet, kvSet } from '../data/db';

/** Home and work, for "take me home". Only on this phone: not sent, not in My Pins, and not in anything shared. Deleting all data deletes them. */
export interface OwnPlace { lonlat: LonLat; detail: string }
export type OwnPlaces = Partial<Record<'home' | 'work', OwnPlace>>;
export const OWN_KEY = 'own:places';
export const ownPlaces = (): Promise<OwnPlaces> => kvGet<OwnPlaces>(OWN_KEY, {}).then((x) => x ?? {}).catch(() => ({}));
/** null: forget it. */
export async function setOwnPlace(which: 'home' | 'work', p: OwnPlace | null): Promise<OwnPlaces> {
  const { [which]: _, ...rest } = await kvGet<OwnPlaces>(OWN_KEY, {}), now: OwnPlaces = p ? { ...rest, [which]: p } : rest;
  await kvSet(OWN_KEY, now);
  return now;
}
