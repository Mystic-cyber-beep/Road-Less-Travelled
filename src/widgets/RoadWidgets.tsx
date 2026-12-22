// Must stay .tsx: Metro tries every .ts file before any .tsx file, so a RoadWidgets.ts here would
// be picked instead of RoadWidgets.android.tsx / RoadWidgets.ios.tsx and the widgets would never update.
import type { RoadWidgetProps } from './types';

/** Platforms without home-screen widgets (and tests): nothing to update. */
export function updateRoadWidgets(_props: RoadWidgetProps) {}
export const widgetsDirectory: string | null = null;
