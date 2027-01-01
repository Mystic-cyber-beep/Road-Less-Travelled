import * as Location from 'expo-location';
import { useSyncExternalStore } from 'react';
import { bounded } from '../core/bounded';
import { Missed } from '../core/missed';
import { keptMissed, putAwayMissed } from './autoTrack';

/** What Home and the map have to say about recording, if anything: Location is off, or a drive wasn't recorded. */
export interface RecordingNote { off: boolean; missed: Missed | null }
let note: RecordingNote = { off: false, missed: null };
const listeners = new Set<() => void>();
const set = (n: Partial<RecordingNote>) => { note = { ...note, ...n }; listeners.forEach((l) => l()); };
export const recordingNote = () => note;
export const useRecordingNote = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, recordingNote);

export const showMissed = (missed: Missed) => set({ missed });
export async function putAway() { set({ missed: null }); await putAwayMissed(); }

/** Asked when the app comes to the front. A phone that doesn't answer isn't said to be off. */
export async function lookAtRecording() {
  const on = await bounded(() => Location.hasServicesEnabledAsync(), 3000), off = on.state === 'done' && !on.value;
  const missed = note.missed ?? await keptMissed().catch(() => null);
  if (off !== note.off || missed !== note.missed) set({ off, missed });
}
