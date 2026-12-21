/** What both home-screen widgets show. Built by `services/widgets.ts`, same on Android and iPhone. */
export type RoadWidgetProps = {
  mode: 'recording' | 'checking' | 'paused' | 'auto' | 'idle';
  /** big line: distance so far, or total explored */
  headline: string;
  /** e.g. "Recording your drive", "Auto-recording on" */
  status: string;
  /** small line under the headline */
  sub: string;
  action: string;
  actionUrl: string;
  /** second button on the larger widget (pause/resume automatic recording); '' for none */
  secondary: string;
  secondaryUrl: string;
  /** file:// PNG of the mini map, light and dark versions (null until first drawn) */
  mapLight: string | null;
  mapDark: string | null;
};

export const EMPTY_WIDGET: RoadWidgetProps = {
  mode: 'idle',
  headline: 'Ready',
  status: 'Road Less Travelled',
  sub: 'Tap Start when you set off',
  action: 'Start',
  actionUrl: 'roadlesstravelled://track?action=start',
  secondary: '',
  secondaryUrl: 'roadlesstravelled://',
  mapLight: null,
  mapDark: null,
};
