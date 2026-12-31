import { fmtKm } from './units';

/**
 * How much of a trip was new road, in metres: the one figure every page, message and postcard says.
 * Colouring counts each stretch of street up to its next corner, so what is stored can come to a little more than was
 * driven. Nobody can drive more new road than they drove, so it is never said to be more than the trip itself.
 */
export const newMetres = (j: { new_m: number; distance_m: number }): number => Math.min(j.new_m, j.distance_m);
/** How new road is written, everywhere: one rounding, so two pages with the same figure can't say it differently. All of somebody's is services/stats.ts, newRoadM. */
export const newRoadWords = (m: number): string => fmtKm(m);
