import { useLiveStrip } from '../services/liveUi';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * The floating tab bar: a rounded capsule inset from the screen edges, floating above the
 * system navigation (Samsung buttons or gesture bar, the iPhone Home indicator). Screens draw
 * behind it, so anything at the bottom of a tab screen uses tabClearance to stay clear of it.
 */
export const TAB_BAR = { height: 70, side: 12, gap: 8, radius: 35, /** from the bar's edge to the chosen tab's shape */ inset: 5 } as const;

/** Distance from the screen's bottom edge to the bar's top edge. */
export const tabBarTop = (insetBottom: number) => insetBottom + TAB_BAR.gap + TAB_BAR.height;

/** The live-sharing strip that sits on top of the bar while something is being shared. */
export const LIVE_STRIP = 54;

/** Bottom space a tab screen keeps free: its last card or control sits 14 px above the bar. */
export function useTabClearance(): number {
  const insets = useSafeAreaInsets();
  const live = useLiveStrip();
  return tabBarTop(insets.bottom) + 14 + (live ? LIVE_STRIP + 8 : 0);
}
