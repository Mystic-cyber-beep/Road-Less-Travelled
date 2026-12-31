import { awayOf } from '../data/accountThings';
import { getDb, inTransaction } from '../data/db';
import { store } from '../state/store';

/** Who a save is for: whoever the app shows now. */
export const holder = () => store.get().me.id;

/**
 * Change one of a person's settings, by what it is at that moment. It is theirs from its beginning: if somebody else signs in
 * before it is written, it goes to where theirs is kept (data/accountThings.ts), not to the next person. If everything was
 * deleted meanwhile, it is refused (db.ts, alone). Never inside a transaction.
 */
export async function changeHeld<T>(who: string, key: string, change: (was: T | null) => T): Promise<void> {
  const db = await getDb(); // the storage as it was when they pressed
  await inTransaction(async () => {
    const read = async (k: string) => { const r = await db.getFirstAsync<{ v: string }>('SELECT v FROM kv WHERE k = ?', k); try { return r ? JSON.parse(r.v) : null; } catch { return null; } };
    // made with nobody signed in, it is the next account's, like everything made then
    const now = (await read('me'))?.id ?? 'local', k = who === now || who === 'local' || now === 'local' ? key : awayOf(who) + key;
    await db.runAsync('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', k, JSON.stringify(change(await read(k))));
  });
}
