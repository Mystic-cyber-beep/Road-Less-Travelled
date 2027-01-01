import * as Location from 'expo-location';
import { useSyncExternalStore } from 'react';
import { bounded } from '../core/bounded';
import { Missed } from '../core/missed';
import { onAccountChange } from '../state/accountChange';
import { RecordingState, store } from '../state/store';
import { droveOnPaused, keptMissed, putAwayMissed } from './autoTrack';

/** What Home and the map have to say about recording, if anything: Location is off, a drive wasn't recorded, or one isn't being recorded now because the trip was left paused. */
export interface RecordingNote { off: boolean; missed: Missed | null; driving: boolean }
let note: RecordingNote = { off: false, missed: null, driving: false };
const listeners = new Set<() => void>();
const set = (n: Partial<RecordingNote>) => { note = { ...note, ...n }; listeners.forEach((l) => l()); };
export const recordingNote = () => note;
export const useRecordingNote = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, recordingNote);

/** Something worth calling a trip is being recorded. A check isn't one yet (it can be only the phone finding out where it is), so it hides nothing. */
export const onATrip = (r: RecordingState | null) => r?.state === 'recording' && r.auto?.phase !== 'checking';
export const showMissed = (missed: Missed) => set({ missed });
/** They are driving with the trip paused. Until Resume or Finish: the drive since is missing either way. */
export const showDriving = (driving: boolean) => { if (driving !== note.driving) set({ driving }); };
export async function putAway() { set({ missed: null }); await putAwayMissed(); }
// when somebody drove is theirs alone
onAccountChange(async () => { set({ missed: null, driving: false }); await lookAtRecording(); });

/** Asked when the app comes to the front. A phone that doesn't answer isn't said to be off. */
export async function lookAtRecording() {
  const on = await bounded(() => Location.hasServicesEnabledAsync(), 3000), off = on.state === 'done' && !on.value;
  const missed = note.missed ?? await keptMissed().catch(() => null), rec = store.get().recording;
  const driving = !!rec && (await droveOnPaused(rec).catch(() => false));
  if (off !== note.off || missed !== note.missed || driving !== note.driving) set({ off, missed, driving });
}
