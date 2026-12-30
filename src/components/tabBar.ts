import { useLiveStrip } from '../services/liveUi';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * The floating tab bar: a rounded capsule with a clear gap each side of it and above the phone's own buttons (Samsung's
 * row or gesture line, the iPhone's line). Screens draw behind it, so anything at the bottom of a tab screen uses
 * tabBarTop or useTabClearance to stay clear of it.
 */
export const TAB_BAR = { height: 68, side: 12, gap: 10, /** a full half-circle at each end */ radius: 34 } as const;
/** Every tab the same width, starting far enough in that the first and last chosen shapes sit wholly inside the round ends. */
export function tabSizes(width: number): { pad: number; cell: number; chosen: { width: number; height: number; top: number } } {
  const pad = width < 350 ? 7 : 10, cell = (width - TAB_BAR.side * 2 - pad * 2) / 6;
  return { pad, cell, chosen: { width: Math.min(54, Math.floor(cell - 6)), height: 32, top: 9 } };
}

/** Distance from the screen's bottom edge to the bar's top edge. */
export const tabBarTop = (insetBottom: number) => insetBottom + TAB_BAR.gap + TAB_BAR.height;

/** The live-sharing strip that sits on top of the bar while something is being shared. */
export const LIVE_STRIP = 54;

/** Where a panel that runs across the screen ends: just above the bar, or on the sharing strip while there is one. */
export function usePanelBottom(): number {
  const insets = useSafeAreaInsets();
  const live = useLiveStrip();
  return tabBarTop(insets.bottom) + (live ? LIVE_STRIP + 16 : 0);
}

/** Bottom space a tab screen keeps free: its last card or control sits 14 px above the bar. */
export function useTabClearance(): number {
  const insets = useSafeAreaInsets();
  const live = useLiveStrip();
  return tabBarTop(insets.bottom) + 14 + (live ? LIVE_STRIP + 8 : 0);
}
