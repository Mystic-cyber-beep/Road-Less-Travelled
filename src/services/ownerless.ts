import { Alert, AppState } from 'react-native';
import { hasOwnerless, takeOwnerless } from '../data/accountThings';
import { getDb, inTransaction, kvGet } from '../data/db';
import { onAccountChange } from '../state/accountChange';
import { bumpData, store } from '../state/store';

/**
 * Adventures and stops an older version left without an owner, on a phone more than one person has used (accountThings.ts,
 * settleOwnerless). Whoever is signed in is asked once, without being shown any of it: it may be somebody else's.
 * Closed without an answer, it is asked again when the app is next opened.
 */
const ASKED = 'ownerless:asked', WAIT_MS = 20_000;
const canAsk = () => { const s = store.get(); return s.cloud.signedIn && s.onboarded && s.me.id !== 'local' && !s.recording && AppState.currentState === 'active' ? s.me.id : null; };

export async function askOwnerless(): Promise<void> {
  const who = canAsk();
  if (!who || (await kvGet<boolean>(ASKED, false)) || !(await hasOwnerless(await getDb())) || canAsk() !== who) return;
  const mine = await new Promise<boolean | null>((done) => Alert.alert('Are these yours?',
    'Some adventures, and places somebody stopped at, were saved on this phone before anyone signed in. More than one person has used it, so we can’t tell whose they are, and nobody is seeing them.\n\nIf some may be somebody else’s, choose “Not mine”. They stay on the phone.',
    [{ text: 'Not mine', onPress: () => done(false) }, { text: 'They’re mine', onPress: () => done(true) }], { cancelable: false, onDismiss: () => done(null) }));
  if (mine !== null) await answerOwnerless(who, mine);
}

/** Only while the one who was asked is still the one signed in. */
export async function answerOwnerless(who: string, mine: boolean) {
  const db = await getDb();
  await inTransaction(async () => {
    const r = await db.getFirstAsync<{ v: string }>("SELECT v FROM kv WHERE k = 'me'");
    if (!r || JSON.parse(r.v)?.id !== who) return;
    if (mine) await takeOwnerless(db, who);
    await db.runAsync('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', ASKED, 'true');
  });
  if (mine) bumpData();
}

let t: ReturnType<typeof setTimeout> | null = null;
/** A little after opening, or after somebody else signs in, when the first screens are there. */
export function askOwnerlessSoon() {
  if (t) clearTimeout(t);
  t = setTimeout(() => { askOwnerless().catch((e) => console.warn('[ownerless]', String(e))); }, WAIT_MS);
}
onAccountChange(askOwnerlessSoon);
