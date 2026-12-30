import { AppState, RecordingState, useApp } from './store';

/**
 * The parts of a trip that change what a whole screen shows. The trip itself changes with every position; a
 * screen as big as the map must not be drawn again each time (it held up presses on Finish).
 */
export type TripShape = Pick<RecordingState, 'journeyId' | 'state' | 'role' | 'activity'> & { phase?: string };
let last: { key: string; trip: TripShape } | null = null;
export function tripShape(s: Pick<AppState, 'recording'>): TripShape | null {
  const r = s.recording;
  if (!r) return null;
  const key = [r.journeyId, r.state, r.role, r.activity ?? '', r.auto?.phase ?? ''].join('|');
  if (last?.key !== key) last = { key, trip: { journeyId: r.journeyId, state: r.state, role: r.role, activity: r.activity, phase: r.auto?.phase } };
  return last.trip;
}
export const useTripShape = () => useApp(tripShape);
