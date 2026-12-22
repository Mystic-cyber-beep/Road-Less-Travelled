/**
 * Why a journey happened. Kara's direction: Work and Everyday trips still count towards your
 * map, but Adventure is the heart of the app, and work trips stay private.
 */
export type Purpose = 'adventure' | 'everyday' | 'work';

export const PURPOSES: Record<Purpose, { label: string; color: string; icon: string; blurb: string }> = {
  adventure: { label: 'Adventure', color: '#D9622B', icon: 'compass', blurb: 'Out to explore' },
  everyday: { label: 'Everyday', color: '#3F7FA6', icon: 'cafe', blurb: 'Errands, school, visits' },
  work: { label: 'Work', color: '#6E7391', icon: 'briefcase', blurb: 'Commutes and work trips (always private)' },
};
export const PURPOSE_ORDER: Purpose[] = ['adventure', 'everyday', 'work'];

export const isPurpose = (v: unknown): v is Purpose => v === 'adventure' || v === 'everyday' || v === 'work';

/**
 * A gentle guess for journeys nobody has tagged: lots of new road reads as an adventure,
 * anything else as everyday. Work is never guessed (it would be presumptuous, and private).
 */
export function guessPurpose(distanceM: number, newM: number): Purpose {
  if (distanceM >= 3000 && newM / distanceM >= 0.3) return 'adventure';
  if (newM >= 5000) return 'adventure';
  return 'everyday';
}

export function effectivePurpose(j: { purpose: string | null; distance_m: number; new_m: number }): { purpose: Purpose; guessed: boolean } {
  return isPurpose(j.purpose) ? { purpose: j.purpose, guessed: false } : { purpose: guessPurpose(j.distance_m, j.new_m), guessed: true };
}
