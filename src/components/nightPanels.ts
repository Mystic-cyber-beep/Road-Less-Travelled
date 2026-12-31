import { ALWAYS_DARK, Theme, useTheme } from '../theme';
import { useApp } from '../state/store';

/**
 * Night skies everywhere: with the app dark, a big coloured panel is the night's own ground, not the day's bright band, which would be
 * the brightest thing on the page. The main button keeps its colour. Light is not touched, nor a colour set that is always dark.
 */
export const atNight = (t: Theme): Theme => ({ ...t, header: t.card, headerText: t.text, headerMuted: t.muted, onBand: t.cta, onBandText: t.ctaText /* the day's band may hide the main button; this ground never does */ });
const made = new WeakMap<Theme, Theme>();
/** `useTheme`, for pages and pieces that draw on the header colour. */
export function usePanelTheme(): Theme {
  const t = useTheme(), palette = useApp((s) => s.palette);
  if (!t.dark || ALWAYS_DARK.includes(palette ?? '')) return t;
  let n = made.get(t);
  if (!n) made.set(t, (n = atNight(t)));
  return n;
}
