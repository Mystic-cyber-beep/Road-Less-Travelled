import { useColorScheme } from 'react-native';
import { Look, contrast, skyLook } from './core/posterMap';
import { useApp } from './state/store';

/** Free OpenStreetMap vector maps from OpenFreeMap (no key, worldwide coverage). */
export const MAP_STYLE_DAY = 'https://tiles.openfreemap.org/styles/liberty';
export const MAP_STYLE_FALLBACK = 'https://tiles.openfreemap.org/styles/positron';

/** Road colours people can pick from: bright, distinct, readable on light and dark maps. */
export const ROAD_COLORS = [
  '#FF5A5F', '#FF9F1C', '#FFD23F', '#3BCEAC', '#00A6FB', '#3A86FF',
  '#8338EC', '#C77DFF', '#FF006E', '#FB5607', '#06D6A0', '#E76F51',
];

/** What a screen reader says for each colour, instead of its code. */
const COLOR_NAMES: Record<string, string> = {
  '#FF5A5F': 'coral red',
  '#FF9F1C': 'orange',
  '#FFD23F': 'yellow',
  '#3BCEAC': 'sea green',
  '#00A6FB': 'sky blue',
  '#3A86FF': 'blue',
  '#8338EC': 'purple',
  '#C77DFF': 'lilac',
  '#FF006E': 'hot pink',
  '#FB5607': 'deep orange',
  '#06D6A0': 'bright green',
  '#E76F51': 'terracotta',
};
export const colorName = (hex: string) => COLOR_NAMES[hex.toUpperCase()] ?? 'another colour';

/** Spoken names for the profile pictures below. */
export const EMOJI_NAMES: Record<string, string> = {
  '🚗': 'Car', '🚙': 'Four-wheel drive', '🛻': 'Ute', '🚐': 'Van', '🏍️': 'Motorbike', '🦘': 'Kangaroo', '🐨': 'Koala', '🌵': 'Cactus',
  '🌊': 'Wave', '⛰️': 'Mountain', '🌻': 'Sunflower', '🦋': 'Butterfly', '🐬': 'Dolphin', '🦉': 'Owl', '🌈': 'Rainbow', '⭐': 'Star',
};
export const PROFILE_EMOJI = ['🚗', '🚙', '🛻', '🚐', '🏍️', '🦘', '🐨', '🌵', '🌊', '⛰️', '🌻', '🦋', '🐬', '🦉', '🌈', '⭐'];

export const UNEXPLORED_GREEN = '#22C55E';
/** A warm amber, for the little stars beside discoveries kept for offline. */
export const STAR_AMBER = '#E8902A';
/** Wander: roads you've never driven, in the pink of the sky after sunset. Your own are gold, so never anything near gold; the pages say "pink". */
export const WANDER = { /** on a dark map */ night: '#FF7EA8', /** on a light one, and under white words */ day: '#C2255C' } as const;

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
  /** The chosen tab in the floating bar, and its picture */
  tabOn: string;
  tabOnText: string;
  /** the main button where it sits on a coloured band: the usual one, unless that would be lost there (red on red). A pale line round it keeps its edge plain */
  onBand: string;
  onBandText: string;
}

/** Founder-approved brand palette (docs/brand). Independent of the road colours people choose. */
export const BRAND = { forest: '#173B31', ivory: '#F5F0E6', charcoal: '#25332D', sage: '#A5B197', amber: '#D68A35' } as const;

/**
 * Words and buttons that sit on a photo. The same in every palette, light or dark, because the photo is behind them,
 * not the page: white words on a soft dark shade, and solid light buttons with dark ink.
 */
export const ON_PHOTO = {
  text: '#FFFFFF', soft: '#F1EDE3', ink: '#16211D', paper: '#FFF3DF',
  shade: (a: number) => `rgba(12,26,21,${a})`,
  glass: 'rgba(12,26,21,0.55)', edge: 'rgba(245,240,230,0.28)',
} as const;

type Tokens = Omit<Theme, 'tabOn' | 'tabOnText' | 'onBand' | 'onBandText'>;
/** Two colours nobody would tell apart at a glance. */
const alike = (a: string, b: string) => Math.hypot(...[1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16))) < 90;
const light: Tokens = {
  dark: false,
  bg: BRAND.ivory,
  card: '#FFFDF8',
  cardAlt: '#ECE6D8',
  text: BRAND.charcoal,
  muted: '#5C6760',
  tabInactive: '#3E4A44',
  border: '#E1D9C8',
  primary: BRAND.forest,
  primaryText: BRAND.ivory,
  accent: BRAND.amber,
  danger: '#BC3932',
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
  accentText: '#925412',
  sage: BRAND.sage,
};

const dark: Tokens = {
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
  danger: '#FF8A85',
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

/**
 * Optional colour palettes (Profile → Appearance, founder-approved 27 Dec; the four brighter ones and the three bold ones 30 Dec. The bold three match
 * the poster maps in core/posterMap.ts. The earlier Red Earth is now called Ochre and looks the same, so nobody's choice changed). New people start on
 * Gulf (NEW_PALETTE, Kara's choice); anyone who had the app before keeps what they had, which is Forest unless they chose. They all recolour the same semantic tokens (header band, buttons, calls to
 * action, paper tones) and nothing else: the logo, type, layout, map road and purpose colours, recording
 * red and real photos stay as they are. Each palette has a light and a dark set (contrast tested).
 */
export type PaletteId = 'forest' | 'coastal' | 'outback' | 'sunset' | 'rainforest' | 'reef' | 'redearth' | 'goldenhour' | 'earth' | 'gulf' | 'afterdark';
export const PALETTES: { id: PaletteId; name: string; blurb: string }[] = [
  { id: 'gulf', name: 'Gulf', blurb: 'Bold: blue-green, sand and red. Its map turns dark at night' },
  { id: 'forest', name: 'Forest', blurb: 'The original: forest, ivory and amber' },
  { id: 'earth', name: 'Red Earth', blurb: 'Bold: red ground and warm cream' },
  { id: 'afterdark', name: 'After dark', blurb: 'Bold: night forest and gold. Always dark' },
  { id: 'coastal', name: 'Coastal', blurb: 'Ocean blue and sand' },
  { id: 'outback', name: 'Outback', blurb: 'Terracotta and warm gold' },
  { id: 'sunset', name: 'Sunset', blurb: 'Plum and burnt orange' },
  { id: 'rainforest', name: 'Rainforest', blurb: 'Bright: fern green and gold' },
  { id: 'reef', name: 'Reef', blurb: 'Bright: turquoise and coral' },
  { id: 'redearth', name: 'Ochre', blurb: 'Bright: ochre and gold' },
  { id: 'goldenhour', name: 'Golden Hour', blurb: 'Bright: pink, violet and gold' },
];

/** What somebody opening the app for the very first time sees. */
export const NEW_PALETTE: PaletteId = 'gulf';

const AFTER_DARK: Partial<Theme> = { bg: '#0A1F19', card: '#123029', cardAlt: '#1C4237', text: '#F1F6EA', muted: '#A9C4B6', tabInactive: '#D5E5DA', border: '#275046',
  primary: '#FFC24A', primaryText: '#1C2B22', accent: '#FFC24A', paper: '#0F2A24', contour: '#5B8A78', header: '#14332B', headerText: '#F1F6EA', headerMuted: '#BCD3C5',
  cta: '#FFC24A', ctaText: '#1C2B22', accentText: '#FFD27A', sage: '#8DBFA6', overlay: 'rgba(18,48,41,0.96)' };
/** These are dark whatever the light or dark setting says. */
export const ALWAYS_DARK: readonly string[] = ['afterdark'];

const VARIANTS: Record<Exclude<PaletteId, 'forest'>, { light: Partial<Theme>; dark: Partial<Theme> }> = {
  earth: {
    light: { bg: '#FFF1DC', card: '#FFFAF1', cardAlt: '#F8E0C2', text: '#33120A', muted: '#71473A', tabInactive: '#5C3526', border: '#EBCFB0', primary: '#A5341A', primaryText: '#FFFFFF', accent: '#C9482C', paper: '#FBE6CB', contour: '#B98563', header: '#BF4128', headerText: '#FFF3DE', headerMuted: '#FFF0D8', cta: '#C2411F', ctaText: '#FFFFFF', accentText: '#9A3412', sage: '#F5B183', shadow: '#33120A' },
    dark: { bg: '#1E1512', card: '#2D201B', cardAlt: '#3D2C25', text: '#FFF1DC', muted: '#D9BFAF', tabInactive: '#F2DCC6', border: '#4F3A31', primary: '#FFA17C', primaryText: '#33120A', accent: '#FFB08A', paper: '#2D201B', contour: '#B4775A', header: '#A9361E', headerText: '#FFF3DE', headerMuted: '#FFEBD3', cta: '#FFF1DC', ctaText: '#8E2A14', accentText: '#FFC2A0', sage: '#F5B183', overlay: 'rgba(45,32,27,0.96)' },
  },
  gulf: {
    light: { bg: '#FFF8E8', card: '#FFFFFF', cardAlt: '#F1E6CB', text: '#0E3438', muted: '#42626A', tabInactive: '#2C4D52', border: '#E3D6B4', primary: '#0A6A75', primaryText: '#FFFFFF', accent: '#D43516', paper: '#F7ECCF', contour: '#7FA9A6', header: '#0A7A87', headerText: '#FFFFFF', headerMuted: '#F2FFFC', cta: '#FFC94D', ctaText: '#0E3438', accentText: '#A92C10', sage: '#BFE6E0', shadow: '#0E3438' },
    // the same teal bands and lamp-yellow button on a calm, deep blue-green ground. The map has its own night look (core/posterMap.ts)
    dark: { bg: '#10242A', card: '#19343B', cardAlt: '#22444C', text: '#FFF8E8', muted: '#B4C8C8', tabInactive: '#DCE8E4', border: '#2C525A', primary: '#74CDD3', primaryText: '#06262B', accent: '#FF8A6B', paper: '#17323A', contour: '#5E8F94',
      accentText: '#FFA88F', sage: '#8FCBC5', overlay: 'rgba(25,52,59,0.96)' },
  },
  afterdark: { light: AFTER_DARK, dark: AFTER_DARK },
  coastal: {
    light: { bg: '#F6F1E7', card: '#FFFDF8', cardAlt: '#E9E2D2', text: '#1F2D36', muted: '#56656E', tabInactive: '#38474F', border: '#DED6C4',
      primary: '#1E4E6B', primaryText: '#F6F1E7', accent: '#D9A441', paper: '#E8E0CD', contour: '#7F8A8C', header: '#1E4E6B', headerText: '#F6F1E7',
      headerMuted: '#C3D5DE', cta: '#D9A441', ctaText: '#1F2D36', accentText: '#7E5710', sage: '#9DB8C2', shadow: '#13222B' },
    dark: { bg: '#0E1820', card: '#15232D', cardAlt: '#1D2F3B', text: '#EDF1F2', muted: '#9AAAB2', tabInactive: '#CAD6DC', border: '#263845',
      primary: '#9DB8C2', primaryText: '#0E1E28', accent: '#E6B45E', paper: '#0E1E28', contour: '#5E7F8F', header: '#0E1E28', headerText: '#F6F1E7',
      headerMuted: '#A8BDC7', cta: '#E6B45E', ctaText: '#0E1E28', accentText: '#EDC074', sage: '#9DB8C2', overlay: 'rgba(21,35,45,0.95)' },
  },
  outback: {
    light: { bg: '#F7EFE3', card: '#FFFCF6', cardAlt: '#EEDFCB', text: '#2E2118', muted: '#6E5F54', tabInactive: '#4A3D34', border: '#E3D2BA',
      primary: '#7A3B22', primaryText: '#F7EFE3', accent: '#E0A33A', paper: '#EADBC4', contour: '#9A7E62', header: '#7A3B22', headerText: '#F7EFE3',
      headerMuted: '#E6C9B3', cta: '#E0A33A', ctaText: '#2E2118', accentText: '#86550C', sage: '#C9A27E', shadow: '#2A1A10' },
    dark: { bg: '#1A120D', card: '#241912', cardAlt: '#30221A', text: '#F1E9E0', muted: '#B3A190', tabInactive: '#E0D3C6', border: '#3B2A1F',
      primary: '#D9946A', primaryText: '#24140C', accent: '#E8B04E', paper: '#24140C', contour: '#8C6A52', header: '#24140C', headerText: '#F7EFE3',
      headerMuted: '#CDB2A0', cta: '#E8B04E', ctaText: '#24140C', accentText: '#F0BE63', sage: '#C9A27E', overlay: 'rgba(36,25,18,0.95)' },
  },
  sunset: {
    light: { bg: '#F7F0EC', card: '#FFFBF9', cardAlt: '#ECE0DD', text: '#2A1E27', muted: '#6B5C66', tabInactive: '#463A42', border: '#E3D3CE',
      primary: '#4A2340', primaryText: '#F7F0EC', accent: '#D9682B', paper: '#E9DCD7', contour: '#937E8B', header: '#4A2340', headerText: '#F7F0EC',
      headerMuted: '#D9C3D2', cta: '#D9682B', ctaText: '#2A1424', accentText: '#A04518', sage: '#B89AB0', shadow: '#22121E' },
    dark: { bg: '#160F15', card: '#21161F', cardAlt: '#2C1E29', text: '#F2EAF0', muted: '#B3A2AE', tabInactive: '#E2D5DE', border: '#382634',
      primary: '#C9A3C0', primaryText: '#21101C', accent: '#EC8048', paper: '#21101C', contour: '#7E6577', header: '#21101C', headerText: '#F7F0EC',
      headerMuted: '#C7B3C1', cta: '#EC8048', ctaText: '#21101C', accentText: '#F2955F', sage: '#B89AB0', overlay: 'rgba(33,22,31,0.95)' },
  },
  rainforest: {
    light: { bg: '#EFF7EA', card: '#FFFFFF', cardAlt: '#D5EBCB', text: '#143524', muted: '#3F6350', tabInactive: '#2C5240', border: '#C3DEB8', primary: '#0D7145', primaryText: '#FFFFFF', accent: '#FFC233', paper: '#DDF0D2', contour: '#5E9A78', header: '#0F7A4B', headerText: '#FFFFFF', headerMuted: '#EAF9E3', cta: '#FFC233', ctaText: '#2B1F00', accentText: '#7A5200', sage: '#8CCB9F', shadow: '#0C2A1C' },
    dark: { bg: '#131F19', card: '#1D2E25', cardAlt: '#294034', text: '#F0FAEC', muted: '#B5CBBE', tabInactive: '#DCF0E2', border: '#365143', primary: '#5FD394', primaryText: '#06251A', accent: '#FFC94D', paper: '#1D2E25', contour: '#5FA57F', header: '#0F6B43', headerText: '#FFFFFF', headerMuted: '#DDF3E4', cta: '#FFC94D', ctaText: '#2B1F00', accentText: '#FFD471', sage: '#8CCB9F', overlay: 'rgba(29,46,37,0.95)' },
  },
  reef: {
    light: { bg: '#EAF8F8', card: '#FFFFFF', cardAlt: '#C9ECEC', text: '#0B3440', muted: '#3A616B', tabInactive: '#28505B', border: '#B7DEDF', primary: '#006F7B', primaryText: '#FFFFFF', accent: '#FF7A59', paper: '#D6F0EC', contour: '#5A9DA6', header: '#007C89', headerText: '#FFFFFF', headerMuted: '#EFFCFC', cta: '#FF7A59', ctaText: '#33100A', accentText: '#A93A1C', sage: '#7FCFD3', shadow: '#06303B' },
    dark: { bg: '#112227', card: '#1A3238', cardAlt: '#24444C', text: '#EAFBFB', muted: '#B0CACE', tabInactive: '#D6F0F2', border: '#30545C', primary: '#5CDCE2', primaryText: '#04262E', accent: '#FF8C6E', paper: '#1A3238', contour: '#4E9DA9', header: '#00707C', headerText: '#FFFFFF', headerMuted: '#DDF6F7', cta: '#FF8C6E', ctaText: '#33100A', accentText: '#FFB7A2', sage: '#7FCFD3', overlay: 'rgba(26,50,56,0.95)' },
  },
  redearth: {
    light: { bg: '#FFF3E6', card: '#FFFFFF', cardAlt: '#FFDDBF', text: '#43200F', muted: '#77503B', tabInactive: '#5F3B28', border: '#F2CDAE', primary: '#B03B16', primaryText: '#FFFFFF', accent: '#FFC233', paper: '#FFE6CC', contour: '#B98563', header: '#C2441C', headerText: '#FFFFFF', headerMuted: '#FFF6EE', cta: '#FFC233', ctaText: '#3A1D00', accentText: '#8A5000', sage: '#F0B48A', shadow: '#3A190D' },
    dark: { bg: '#211713', card: '#31231C', cardAlt: '#433026', text: '#FFF1E4', muted: '#D8C0B1', tabInactive: '#F7E0D1', border: '#574034', primary: '#FF9A66', primaryText: '#371507', accent: '#FFC94D', paper: '#31231C', contour: '#B4775A', header: '#AE3B16', headerText: '#FFFFFF', headerMuted: '#FFEDE2', cta: '#FFC94D', ctaText: '#3A1D00', accentText: '#FFD471', sage: '#F0B48A', overlay: 'rgba(49,35,28,0.95)' },
  },
  goldenhour: {
    light: { bg: '#FDF0F4', card: '#FFFFFF', cardAlt: '#F7D5E3', text: '#3B1238', muted: '#6F4A67', tabInactive: '#573353', border: '#EFC6D7', primary: '#A32A6E', primaryText: '#FFFFFF', accent: '#FFB52E', paper: '#FBE1EA', contour: '#B27F9C', header: '#A32A6E', headerText: '#FFFFFF', headerMuted: '#FDE6F0', cta: '#FFB52E', ctaText: '#3A1D00', accentText: '#8F4B00', sage: '#E3A6C6', shadow: '#2F1238' },
    dark: { bg: '#1E1720', card: '#2D2330', cardAlt: '#3E3142', text: '#FDEFFA', muted: '#CDBBCD', tabInactive: '#F0DCEE', border: '#514055', primary: '#F58BC0', primaryText: '#33092A', accent: '#FFC04D', paper: '#2D2330', contour: '#A573AC', header: '#8F2461', headerText: '#FFFFFF', headerMuted: '#FBDCEB', cta: '#FFC04D', ctaText: '#3A1D00', accentText: '#FFCF78', sage: '#E3A6C6', overlay: 'rgba(45,35,48,0.95)' },
  },
};

/**
 * The full token set for a palette in light or dark (unknown ids fall back to Forest). Dark is the same app with the lights down:
 * the same bands and the same main button as by day, on a calm ground.
 */
export function themeFor(palette: PaletteId | string | undefined, isDark: boolean): Theme {
  const always = ALWAYS_DARK.includes(palette ?? ''), night = isDark || always;
  const v = VARIANTS[palette as Exclude<PaletteId, 'forest'>], day = { ...light, ...v?.light };
  const t: Tokens = !night ? day : { ...dark, ...v?.dark, ...(always ? null : { header: day.header, headerText: day.headerText, headerMuted: day.headerMuted, cta: day.cta, ctaText: day.ctaText }) };
  // the chosen tab wears the band's colour, unless that would be lost on a dark bar
  const lost = alike(t.cta, t.header), band = { onBand: lost ? t.headerText : t.cta, onBandText: lost ? t.header : t.ctaText };
  return { ...t, ...band, ...(night && contrast(t.header, t.card) < 1.9 ? { tabOn: t.cta, tabOnText: t.ctaText } : { tabOn: t.header, tabOnText: t.headerText }) };
}

/** Light or dark, as chosen. Never chosen is light: the app keeps its look when the phone goes dark. */
export type ThemePref = 'light' | 'dark' | 'system';
export const appIsDark = (pref: ThemePref, phoneDark: boolean) => pref === 'dark' || (pref === 'system' && phoneDark);

/**
 * The big lettering (Overpass 900, assets/fonts): headings, big numbers and buttons. It is already as heavy as it
 * goes: never give it a fontWeight as well, or Android draws it twice.
 */
export const BIG_FONT = 'Overpass_900Black';
/** Handwriting (Caveat, assets/fonts): the line on a postcard, and nowhere else. */
export const HAND_FONT = 'Caveat_700Bold';

/** The sky over every page, and the words that stand on it. */
export const useSky = (): Look => { const palette = useApp((s) => s.palette), dark = useTheme().dark; return skyLook(palette, dark); };

const cache = new Map<string, Theme>();
export function useTheme(): Theme {
  const pref = useApp((s) => s.themePref);
  const palette = useApp((s) => s.palette);
  const sys = useColorScheme();
  const isDark = appIsDark(pref, sys === 'dark');
  const key = `${palette}:${isDark}`;
  let th = cache.get(key);
  if (!th) { th = themeFor(palette, isDark); cache.set(key, th); }
  return th;
}

/**
 * Whether maps that match the app are drawn for night: with a dark app, and whenever the phone itself has gone dark, though the pages
 * around them stay light. Somebody who had chosen Light before the two came apart keeps the day map they had (nightMap false).
 */
export const mapsAreDark = (appDark: boolean, phoneDark: boolean, nightMap: boolean) => appDark || (phoneDark && nightMap);
export function useMapsDark(): boolean {
  const sys = useColorScheme(), nightMap = useApp((s) => s.nightMap);
  return mapsAreDark(useTheme().dark, sys === 'dark', nightMap);
}

/** `photo`: every photo and picture of a map that lies on a page. A print on paper keeps its paper corners. */
export const radius = { sm: 12, md: 16, lg: 22, pill: 999, photo: 18 };
/** Who took a photo, and who made a map: small, and the same on every page. */
export const CREDIT = { photo: { fontSize: 12, lineHeight: 16 }, map: { fontSize: 11, lineHeight: 14 } } as const;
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

import { deviceLocale } from './core/units';
export { currentUnitPref, dateWords, deviceLocale, fmtKm, fmtShort, setUnits, unitLabel, unitsAreMiles, wordedFor, type UnitPref } from './core/units';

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
