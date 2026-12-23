import { kvGet } from '../data/db';
import { PurposePrefs } from '../core/purpose';
import { AppState, DEFAULT_ME, Me, store } from '../state/store';

let loading: Promise<void> | null = null;

/**
 * Android can run the app's background tasks in a process that never showed a screen (after a
 * phone restart, an app update, or when it closed the app). The settings the app normally loads
 * on start are then missing, and automatic recording would look switched off: it would drop the
 * drive, stop watching and save journeys under a placeholder account. Every background task
 * calls this first; it does nothing once the app has started normally.
 */
export function ensureStoredState(): Promise<void> {
  if (store.get().ready) return Promise.resolve();
  if (!loading) {
    loading = (async () => {
      const me = await kvGet<Me>('me', DEFAULT_ME);
      const settings = { ...store.get().settings, ...(await kvGet<Partial<AppState['settings']>>('settings', {})) };
      const purposePrefs = { workPrivate: true, ...(await kvGet<PurposePrefs>('purpose:prefs', {})) };
      if (store.get().ready) return; // the app started meanwhile and loaded everything itself
      store.set({ me, settings, purposePrefs });
      await require('./autoTrack').loadAutoTrack();
    })().catch((e) => {
      loading = null; // try again with the next task
      throw e;
    });
  }
  return loading;
}
