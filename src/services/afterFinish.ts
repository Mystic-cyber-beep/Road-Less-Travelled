import type { LonLat } from '../core/geo';
import { toast } from '../state/store';
import { processJourney } from './processing';
import { finishedWithDrive } from './tracking';
import { lightNow } from './tripLight';

/**
 * Finish has saved a trip: says so, and has its roads worked out. True when its light-up page should open now.
 * Finished after parking and walking off, it was two trips: that is said in words, and they are lit as one outing once it is over
 * (services/tripLight.ts, lightDue), not now. The line on the map is both of them, and they may well be on their way back to the car.
 * `map`: what the map showed as Finish was pressed; without it nothing opens (a shortcut).
 */
export function afterFinish(id: string, map?: { line: LonLat[]; walk: boolean }): boolean {
  const two = finishedWithDrive(id), lights = !two && !!map && lightNow(id, map.line, map.walk);
  if (two) toast('Two trips saved: your drive to where you parked, and your walk from there.', 'checkmark-circle');
  else if (!map) toast('Journey saved', 'checkmark-circle');
  processJourney(id, { told: lights, quiet: two }).catch(() => toast('Saved. Its roads light up once you have reception.', 'time'));
  return lights;
}
