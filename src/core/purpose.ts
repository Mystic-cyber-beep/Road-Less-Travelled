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

// ───────────────────────────── the purpose-coloured map

/** Roads from trips nobody tagged are "unclassified" on the map (guesses are only suggestions). */
export type PurposeKey = Purpose | 'unclassified';
export const PURPOSE_KEYS: PurposeKey[] = ['adventure', 'everyday', 'work', 'unclassified'];
export const UNCLASSIFIED = { label: 'Unclassified', color: '#9A9384' };

/** Colours people can choose from for each purpose (kept apart from amber "never driven" roads). */
export const PURPOSE_COLOR_CHOICES = ['#D9622B', '#C2410C', '#B5485F', '#3F7FA6', '#2A9D8F', '#4C9A2A', '#6E7391', '#7A5C99', '#8D6E4E', '#1F6F5C'];
/** What a screen reader says for each choice, instead of its code. */
export const PURPOSE_COLOR_NAMES: Record<string, string> = {
  '#D9622B': 'orange', '#C2410C': 'rust', '#B5485F': 'rose', '#3F7FA6': 'blue', '#2A9D8F': 'teal',
  '#4C9A2A': 'green', '#6E7391': 'slate', '#7A5C99': 'purple', '#8D6E4E': 'brown', '#1F6F5C': 'dark green',
};

export interface PurposePrefs {
  colors?: Partial<Record<Purpose, string>>;
  /** tag new journeys with this purpose automatically (null: leave untagged) */
  defaultPurpose?: Purpose | null;
  /** roads driven only on Work trips are never shown to family (default on) */
  workPrivate?: boolean;
}
const DEFAULT_COLORS: Record<Purpose, string> = { adventure: '#D9622B', everyday: '#3F7FA6', work: '#6E7391' };

/** Applies chosen colours everywhere PURPOSES is read. */
export function applyPurposePrefs(p: PurposePrefs | null | undefined) {
  for (const k of PURPOSE_ORDER) PURPOSES[k].color = p?.colors?.[k] ?? DEFAULT_COLORS[k];
}
export const purposeColor = (k: PurposeKey) => (k === 'unclassified' ? UNCLASSIFIED.color : PURPOSES[k].color);
export const purposeLabel = (k: PurposeKey) => (k === 'unclassified' ? UNCLASSIFIED.label : PURPOSES[k].label);

/**
 * Which purposes each road piece was driven for, from (piece, journey purpose) pairs.
 * A piece with no journey on this phone (restored from an older backup) is unclassified.
 */
export function piecePurposes(rows: { piece_id: string; purpose: string | null }[]): Map<string, Set<PurposeKey>> {
  const m = new Map<string, Set<PurposeKey>>();
  for (const r of rows) {
    let s = m.get(r.piece_id);
    if (!s) m.set(r.piece_id, (s = new Set()));
    s.add(isPurpose(r.purpose) ? r.purpose : 'unclassified');
  }
  return m;
}

/** The colour a road gets when it was driven for several purposes: the most adventurous one. */
export function dominantPurpose(s: Set<PurposeKey> | undefined): PurposeKey {
  if (!s || !s.size) return 'unclassified';
  for (const k of PURPOSE_KEYS) if (s.has(k)) return k;
  return 'unclassified';
}

/** Driven only on trips tagged Work: never shared with family while work privacy is on. */
export const isWorkOnly = (s: Set<PurposeKey> | undefined) => !!s && s.size === 1 && s.has('work');
