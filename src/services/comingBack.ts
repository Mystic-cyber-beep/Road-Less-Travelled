import type { SQLiteDatabase } from 'expo-sqlite';

/**
 * What of the saved places is put in order when somebody comes back to this phone, in the step that brings their things back.
 * Apart from cloud.ts, which talks to the server and never touches a pin (pinsPrivate.test.ts): nothing here is sent, or handed back.
 */
export const orderPins = (db: SQLiteDatabase): Promise<void> => (require('./pins') as typeof import('./pins')).joinAfterReturn(db);
