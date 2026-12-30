import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';

/** The screen stays on while someone is being guided, and only then. */
const TAG = 'rlt-directions';
export const stayAwake = () => { try { activateKeepAwakeAsync(TAG).catch(() => {}); } catch { /* the phone's own setting decides */ } };
export const sleepAgain = () => { try { Promise.resolve(deactivateKeepAwake(TAG)).catch(() => {}); } catch { /* it wasn't on */ } };
