/** Distances in the units the person uses: their phone's region, or their own choice in Profile. */
export type UnitPref = 'auto' | 'km' | 'mi';
/** Countries whose road signs use miles. */
const MILES_REGIONS = new Set(['US', 'GB', 'LR', 'MM', 'PR', 'VI', 'GU', 'AS', 'MP', 'IM', 'JE', 'GG', 'FK']);

/**
 * Asking a phone how it writes dates and numbers is slow (a few milliseconds each time on Android), and a list of
 * trips asks thousands of times. So the answers are kept for a minute, and dropped at once when the time zone
 * changes: a new language, region or time zone still shows without closing the app.
 */
let kept: { at: number; zone: number; locale: string | undefined; ways: Map<string, Intl.DateTimeFormat | Intl.NumberFormat> } | null = null;
function phone() {
  const now = new Date(), at = now.getTime(), zone = now.getTimezoneOffset();
  if (!kept || kept.zone !== zone || Math.abs(at - kept.at) > 60_000) {
    let locale: string | undefined;
    try { locale = Intl.NumberFormat().resolvedOptions().locale; } catch {}
    kept = { at, zone, locale, ways: new Map() };
  }
  return kept;
}
function way<F extends Intl.DateTimeFormat | Intl.NumberFormat>(key: string, make: (locale: string | undefined) => F): F {
  const p = phone();
  let f = p.ways.get(key) as F | undefined;
  if (!f) p.ways.set(key, (f = make(p.locale)));
  return f;
}
/** The phone's locale, e.g. "en-AU" (undefined lets Intl pick the device default). */
export const deviceLocale = (): string | undefined => phone().locale;
/** A date in the phone's own words. The same as `toLocaleDateString`, for lists: quick however often it is asked. */
export const dateWords = (at: number, o: Intl.DateTimeFormatOptions): string => way(JSON.stringify(o), (l) => new Intl.DateTimeFormat(l, o)).format(at);
/** What a list was worded for. When this changes, everything in it has to be worded again. */
export const wordedFor = (): string => `${new Date().toDateString()} ${new Date().getTimezoneOffset()} ${deviceLocale()} ${useMiles}`;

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
  return `${way(`n${d}`, (l) => new Intl.NumberFormat(l, { minimumFractionDigits: d, maximumFractionDigits: d })).format(v)} ${useMiles ? 'mi' : 'km'}`;
}

/** A count, the way the phone writes numbers: 10,599. The one place for it, so no page shows 10599 beside another's 10,599. */
export const fmtCount = (n: number): string => way('n0', (l) => new Intl.NumberFormat(l, { minimumFractionDigits: 0, maximumFractionDigits: 0 })).format(n);

/** A few metres, or the same in feet for people who use miles. */
export const fmtShort = (m: number) => (useMiles ? `${Math.round((m * 3.281) / 5) * 5} ft` : `${Math.round(m)} m`);
