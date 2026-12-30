/** Distances in the units the person uses: their phone's region, or their own choice in Profile. */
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

/** A few metres, or the same in feet for people who use miles. */
export const fmtShort = (m: number) => (useMiles ? `${Math.round((m * 3.281) / 5) * 5} ft` : `${Math.round(m)} m`);
