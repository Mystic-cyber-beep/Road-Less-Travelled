import { Diet, dietList } from '../core/eat';
import { kvGet, kvSet } from '../data/db';

/**
 * What somebody can eat, asked once when setting up and changed in Profile. It can say something about their health or their
 * faith, so it never leaves the phone by itself: not in the backup, not in a search (services/nearby.ts asks for the same places
 * whatever is set here, and the phone chooses), not in anything shared. It is in their own saved copy, and deleted with everything else.
 */
export const FOOD_KEY = 'food:needs';
/** Nothing set, or it can't be read: no needs. */
export const foodNeeds = (): Promise<Diet[]> => kvGet<unknown>(FOOD_KEY, []).then(dietList).catch(() => []);
export const setFoodNeeds = (l: Diet[]): Promise<void> => kvSet(FOOD_KEY, dietList(l));
/** From a saved copy: only where this phone has none set. */
export async function restoreFoodNeeds(x: unknown): Promise<void> {
  const l = dietList(x);
  if (l.length && !(await foodNeeds()).length) await setFoodNeeds(l);
}
