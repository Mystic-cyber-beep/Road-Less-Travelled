import { Platform } from 'react-native';

/**
 * `distanceInterval` for anything that has to go on hearing while nobody moves: a red light, a parked car. On an iPhone that is
 * Apple's own "no filter", -1; with 0 it is only told of a move, and silence looks like a lost signal. Android's is 0.
 */
export const EVERY = Platform.OS === 'ios' ? -1 : 0;
