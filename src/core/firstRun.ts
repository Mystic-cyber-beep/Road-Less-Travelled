import type { MapLook, MarkerId } from './vehicleMarkers';

/** The first minute, in order. One thing to do on each. */
export const FIRST_STEPS = ['welcome', 'person', 'wheels', 'food', 'start'] as const;
export type FirstStep = (typeof FIRST_STEPS)[number];
export const stepAfter = (s: FirstStep): FirstStep => FIRST_STEPS[Math.min(FIRST_STEPS.length - 1, FIRST_STEPS.indexOf(s) + 1)];
export const stepBefore = (s: FirstStep): FirstStep | null => FIRST_STEPS[FIRST_STEPS.indexOf(s) - 1] ?? null;

/** "No wheels, just me": you are always shown on foot when nothing is recording. Choosing a vehicle goes back to automatic. */
export const NO_WHEELS = 'none';
export type Wheels = Exclude<MarkerId, 'dot'> | typeof NO_WHEELS;
export const wheelsLook = (w: Wheels): Partial<MapLook> => (w === NO_WHEELS ? { rest: 'walk' } : { drive: w, rest: 'auto' });
export const wheelsOf = (l: MapLook): Wheels | null => (l.rest === 'walk' ? NO_WHEELS : l.drive === 'dot' ? null : (l.drive as Wheels));

/** One honest line before the phone's own questions at Start, or null when it has nothing left to ask. */
export function willAsk(p: { foreground: boolean; notifications: boolean }, os: string, bellOnly = false): string | null {
  const where = 'your location, to draw the road you take', bell = 'notifications, so you can see it’s recording';
  if (!p.foreground) return os === 'android' && !p.notifications ? `Your phone will ask for ${where}, and ${bell}.` : `Your phone will ask for ${where}.`;
  return bellOnly ? `Your phone will ask about ${bell}.` : null;
}

/**
 * What an empty page says. Never that there is nothing here: one small thing to do instead, that suits
 * somebody who hasn't been past the front gate today as well as somebody planning a year away.
 */
export const EMPTY = {
  journeys: { title: 'Your first road is right outside', text: 'Walk to the corner and back. That stretch lights up here, and it stays lit.', action: 'Take a little walk' },
  pins: { title: 'Where would you love to go?', text: 'Keep one place here. It can wait as long as you like.', action: 'Show me somewhere close' },
  board: { title: 'Start with one place', text: 'Somewhere you’ve heard about, or somewhere you miss.', action: 'Find a place' },
  discoveries: { title: 'What made you stop?', text: 'A view, a café, a good tree. Save the next one here, with a photo if you like.', action: 'Save a place' },
  trips: { title: 'Where to next?', text: 'A name is enough to begin. Dates and flights can wait.', action: '' },
  trip: { title: 'Start with one thing', text: 'A flight you’ve booked, or a journey you’ve already made. Both are just below.', action: '' },
  photos: { title: 'Be the one who shows us', text: 'We only show photos we know are of this place. When you go, take one for yourself.', action: '' },
} as const;
export type EmptyPage = keyof typeof EMPTY;
