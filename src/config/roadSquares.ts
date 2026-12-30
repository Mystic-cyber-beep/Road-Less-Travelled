import { TRACING } from '../services/trace';

/**
 * Our own ready-made squares of road map (core/roadSquares.ts, docs/ROAD_DATA_OPTIONS.md). Off: no place to keep
 * them has been chosen, because that is the owner's decision. To switch it on takes both of these, so a build
 * setting alone can never send the app anywhere new:
 *  1. the chosen host's name in ROAD_SQUARE_HOSTS, in this file, with its line in the privacy policy;
 *  2. EXPO_PUBLIC_ROAD_SQUARES=https://<that host>/<folder> when the app is built.
 */
export const ROAD_SQUARE_HOSTS: readonly string[] = [];

/** The base address to use, or null for off. Only https, only a host on the list, nothing else in the address. */
export function squaresBase(address: string | undefined, hosts: readonly string[] = ROAD_SQUARE_HOSTS, walkthrough = false): string | null {
  const m = /^(https?):\/\/([a-z0-9.-]+)(:\d+)?((?:\/[a-z0-9._-]+)*)\/?$/i.exec(address ?? '');
  if (!m || m[4].includes('..')) return null;
  const [, how, name, port = '', folder] = m, host = name.toLowerCase();
  // a walkthrough's own computer, never in a build people have
  if (walkthrough && how === 'http' && host === 'localhost') return `http://localhost${port}${folder}`;
  return how.toLowerCase() === 'https' && !port && hosts.includes(host) ? `https://${host}${folder}` : null;
}
export const ROAD_SQUARES = squaresBase(process.env.EXPO_PUBLIC_ROAD_SQUARES, ROAD_SQUARE_HOSTS, TRACING);
