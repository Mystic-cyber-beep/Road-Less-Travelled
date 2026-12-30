import { useLiveStrip } from '../services/liveUi';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * The tab bar: one plain strip across the bottom, down to the screen's edge, with the phone's own buttons (or the
 * iPhone's line) in the space below the tabs. Screens draw behind it, so anything at the bottom of a tab screen uses
 * tabBarTop or useTabClearance to stay clear of it.
 */
export const TAB_BAR = { height: 62, /** space each side of the sharing strip above the bar */ side: 12, /** thickness of the line over the chosen tab */ mark: 5 } as const;

/** Distance from the screen's bottom edge to the bar's top edge. */
export const tabBarTop = (insetBottom: number) => insetBottom + TAB_BAR.height;

/** The live-sharing strip that sits on top of the bar while something is being shared. */
export const LIVE_STRIP = 54;

/** Where a panel that runs across the screen ends: right on the bar, or on the sharing strip while there is one. */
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
