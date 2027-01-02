import type { RecordingState } from '../state/store';
import { store } from '../state/store';
import { afterFinish } from './afterFinish';
import { finishJourney } from './tracking';

/**
 * Finish, pressed where directions end: the very same finish as on the map (app/(tabs)/index.tsx), so a trip is never left
 * recording behind a page that says "You made it". Nothing here finishes one by itself, and none is ever thrown away.
 */
/** What there is to finish: one started by hand, by itself or for work; not one still being checked, which may not be a trip at all. */
export const toFinish = (r: Pick<RecordingState, 'activity' | 'auto'> | null): 'trip' | 'walk' | null => (!r || r.auto?.phase === 'checking' ? null : r.activity === 'walk' ? 'walk' : 'trip');
/** The trip, when its roads light up now. Throws if it couldn't be saved: it is then still recording, with everything it has. */
export async function finishHere(): Promise<string | null> {
  const s = store.get(), line = s.live.track, walk = s.recording?.activity === 'walk';
  const id = await finishJourney();
  store.set({ focus: null });
  return id && afterFinish(id, { line, walk }) ? id : null;
}
