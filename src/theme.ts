import { useColorScheme } from 'react-native';
import { useApp } from './state/store';

/** Free OpenStreetMap vector maps from OpenFreeMap (no key, no usage limits, all of Australia). */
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
}

const light: Theme = {
  dark: false,
  bg: '#F6F3EC',
  card: '#FFFFFF',
  cardAlt: '#EFEBE1',
  text: '#1C2620',
  muted: '#66756C',
  tabInactive: '#3D4A42',
  border: '#E3DDD0',
  primary: '#2F6B4F',
  primaryText: '#FFFFFF',
  accent: '#E07A3F',
  danger: '#D64545',
  record: '#E5484D',
  overlay: 'rgba(255,255,255,0.94)',
  shadow: '#2B2418',
};

const dark: Theme = {
  dark: true,
  bg: '#0E1411',
  card: '#18211C',
  cardAlt: '#212C26',
  text: '#EEF3EF',
  muted: '#93A39A',
  tabInactive: '#C9D4CD',
  border: '#2A372F',
  primary: '#5FB38A',
  primaryText: '#08130D',
  accent: '#F09A5B',
  danger: '#F26D6D',
  record: '#FF6369',
  overlay: 'rgba(24,33,28,0.95)',
  shadow: '#000000',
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

export function fmtKm(m: number, digits?: number): string {
  const km = m / 1000;
  const d = digits ?? (km < 10 ? 1 : 0);
  return `${km.toLocaleString('en-AU', { minimumFractionDigits: d, maximumFractionDigits: d })} km`;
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
  const date = d.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  return withTime ? `${date}, ${d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}` : date;
}
