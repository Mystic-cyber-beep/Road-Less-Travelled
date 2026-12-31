/**
 * How much of a trip was new road, in metres: the one figure every page, message and postcard says.
 * Colouring counts each stretch of street up to its next corner, so what is stored can come to a little more than was
 * driven. Nobody can drive more new road than they drove, so it is never said to be more than the trip itself.
 */
export const newMetres = (j: { new_m: number; distance_m: number }): number => Math.min(j.new_m, j.distance_m);
