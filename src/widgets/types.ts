/** What both home-screen widgets show. Built by `services/widgets.ts`, same on Android and iPhone. */
export type RoadWidgetProps = {
  mode: 'recording' | 'checking' | 'paused' | 'auto' | 'idle';
  /** big line: distance so far, or total explored */
  headline: string;
  /** one or two words: "Ready", "Recording", "Auto on" */
  status: string;
  /** small line under the headline */
  sub: string;
  action: string;
  actionUrl: string;
  /** second button on the larger widget (pause/resume automatic recording); '' for none */
  secondary: string;
  secondaryUrl: string;
  /** iPhone: the road badge image in the shared folder (Android has it built in) */
  badge: string | null;
  /** total explored, e.g. "128.4 km" */
  explored: string;
  /** file:// PNGs of the mini map: wide (≈2:1) and square, light and dark (null until first drawn) */
  mapLight: string | null;
  mapDark: string | null;
  mapLightSquare: string | null;
  mapDarkSquare: string | null;
  /** large widget, "Where to next?": an idea (adventure step, saved place, nearby place) */
  idea: string;
  ideaSub: string;
  ideaUrl: string;
  /** automatic recording in a few words: "Auto on · ready", "Auto paused until 3 pm", '' when off */
  autoLine: string;
};

export const EMPTY_WIDGET: RoadWidgetProps = {
  mode: 'idle',
  headline: '0 km',
  status: 'Ready',
  sub: 'explored',
  action: 'Start',
  actionUrl: 'roadlesstravelled://track?action=start',
  secondary: '',
  secondaryUrl: 'roadlesstravelled://',
  badge: null,
  explored: '0 km',
  mapLight: null,
  mapDark: null,
  mapLightSquare: null,
  mapDarkSquare: null,
  idea: 'Drive a new road',
  ideaSub: 'Wander shows them in amber',
  ideaUrl: 'roadlesstravelled://',
  autoLine: '',
};

/**
 * iPhone keeps a widget's values in the phone's settings store, which refuses "nothing here" (null) with
 * an error. So values that aren't there are left out; the widgets treat missing and null the same.
 */
export const storable = (p: RoadWidgetProps): RoadWidgetProps =>
  Object.fromEntries(Object.entries(p).filter(([, v]) => v != null)) as RoadWidgetProps;
