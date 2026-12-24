import { useColorScheme } from 'react-native';
import { useApp } from './state/store';

/** Free OpenStreetMap vector maps from OpenFreeMap (no key, worldwide coverage). */
export const MAP_STYLES = {
  light: 'https://tiles.openfreemap.org/styles/liberty',
  dark: 'https://tiles.openfreemap.org/styles/dark',
} as const;
export const MAP_STYLE_FALLBACK = 'https://tiles.openfreemap.org/styles/positron';

/** Road colours people can pick from: bright, distinct, readable on light and dark maps. */
export const ROAD_COLORS = [
  '#FF5A5F', '#FF9F1C', '#FFD23F', '#3BCEAC', '#00A6FB', '#3A86FF',
  '#8338EC', '#C77DFF', '#FF006E', '#FB5607', '#06D6A0', '#E76F51',
];

export const PROFILE_EMOJI = ['🚗', '🚙', '🛻', '🚐', '🏍️', '🦘', '🐨', '🌵', '🌊', '⛰️', '🌻', '🦋', '🐬', '🦉', '🌈', '⭐'];

export const UNEXPLORED_GREEN = '#22C55E';
/** Wander mode: roads you've never driven, in a warm amber that reads well on both map styles. */
export const WANDER_AMBER = '#E8902A';

export interface Theme {
  dark: boolean;
  bg: string;
  card: string;
  cardAlt: string;
  text: string;
  muted: string;
  /** Unselected tab icons/labels: stronger than `muted` so they're easy to see. */
  tabInactive: string;
  border: string;
  primary: string;
  primaryText: string;
  accent: string;
  danger: string;
  record: string;
  overlay: string;
  shadow: string;
  /** Warm map-paper tone for headers and illustrated panels */
  paper: string;
  /** Contour lines and engraved details on paper */
  contour: string;
  /** Brand header band (deep forest) and the text on it */
  header: string;
  headerText: string;
  headerMuted: string;
  /** Golden amber call to action ("Explore", "Find an adventure") and its text */
  cta: string;
  ctaText: string;
  /** Amber dark enough for small text on ivory */
  accentText: string;
  /** Sage supporting tone */
  sage: string;
}

/** Founder-approved brand palette (docs/brand). Independent of the road colours people choose. */
export const BRAND = { forest: '#173B31', ivory: '#F5F0E6', charcoal: '#25332D', sage: '#A5B197', amber: '#D68A35' } as const;

const light: Theme = {
  dark: false,
  bg: BRAND.ivory,
  card: '#FFFDF8',
  cardAlt: '#ECE6D8',
  text: BRAND.charcoal,
  muted: '#5E6962',
  tabInactive: '#3E4A44',
  border: '#E1D9C8',
  primary: BRAND.forest,
  primaryText: BRAND.ivory,
  accent: BRAND.amber,
  danger: '#C8423B',
  record: '#E5484D',
  overlay: 'rgba(255,253,248,0.95)',
  shadow: '#1B241F',
  paper: '#EAE3D3',
  contour: '#8C8670',
  header: BRAND.forest,
  headerText: BRAND.ivory,
  headerMuted: '#C9D0BE',
  cta: BRAND.amber,
  ctaText: BRAND.charcoal,
  accentText: '#9A5A16',
  sage: BRAND.sage,
};

const dark: Theme = {
  dark: true,
  bg: '#0F1A16',
  card: '#172520',
  cardAlt: '#20302A',
  text: '#EEF0EA',
  muted: '#9AA89F',
  tabInactive: '#C9D4CD',
  border: '#28392F',
  primary: BRAND.sage,
  primaryText: '#10231D',
  accent: '#E39A4B',
  danger: '#F26D6D',
  record: '#FF6369',
  overlay: 'rgba(23,37,32,0.95)',
  shadow: '#000000',
  paper: '#10231D',
  contour: '#6F8A78',
  header: '#10231D',
  headerText: BRAND.ivory,
  headerMuted: '#A9B5A6',
  cta: '#E39A4B',
  ctaText: '#10231D',
  accentText: '#E9A75E',
  sage: BRAND.sage,
};

export function useTheme(): Theme {
  const pref = useApp((s) => s.themePref);
  const sys = useColorScheme();
  const isDark = pref === 'dark' || (pref === 'system' && sys === 'dark');
  return isDark ? dark : light;
}

export const radius = { sm: 10, md: 16, lg: 22, pill: 999 };
export const space = (n: number) => n * 4;

export function cardShadow(t: Theme) {
  return {
    shadowColor: t.shadow,
    shadowOpacity: t.dark ? 0.5 : 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  };
}

export type UnitPref = 'auto' | 'km' | 'mi';
/** Countries whose road signs use miles. */
const MILES_REGIONS = new Set(['US', 'GB', 'LR', 'MM', 'PR', 'VI', 'GU', 'AS', 'MP', 'IM', 'JE', 'GG', 'FK']);

/** The phone's locale, e.g. "en-AU" (undefined lets Intl pick the device default). */
export function deviceLocale(): string | undefined {
  try {
    return Intl.NumberFormat().resolvedOptions().locale;
  } catch {
    return undefined;
  }
}

function localeUsesMiles(): boolean {
  const region = (deviceLocale() ?? '').split(/[-_]/).find((part, i) => i > 0 && /^[A-Z]{2}$/.test(part));
  return !!region && MILES_REGIONS.has(region);
}

let unitPref: UnitPref = 'auto';
let useMiles = localeUsesMiles();
/** Called at start-up and whenever the user changes the setting. */
export function setUnits(pref: UnitPref) {
  unitPref = pref;
  useMiles = pref === 'mi' || (pref === 'auto' && localeUsesMiles());
}
export const unitsAreMiles = () => useMiles;
export const unitLabel = () => (useMiles ? 'mi' : 'km');
export const currentUnitPref = () => unitPref;

const M_PER_MI = 1609.344;

/** Format a distance in metres in the user's units (km or miles). The name is historical. */
export function fmtKm(m: number, digits?: number): string {
  const v = m / (useMiles ? M_PER_MI : 1000);
  const d = digits ?? (v < 10 ? 1 : 0);
  return `${v.toLocaleString(deviceLocale(), { minimumFractionDigits: d, maximumFractionDigits: d })} ${useMiles ? 'mi' : 'km'}`;
}

export function fmtDuration(ms: number): string {
  const mins = Math.round(ms / 60000);
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  return `${h} h ${mins % 60} min`;
}

export function fmtClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}

export function fmtDate(ms: number, withTime = false): string {
  const d = new Date(ms);
  const date = d.toLocaleDateString(deviceLocale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  return withTime ? `${date}, ${d.toLocaleTimeString(deviceLocale(), { hour: 'numeric', minute: '2-digit' })}` : date;
}
