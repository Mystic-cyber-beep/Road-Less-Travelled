import { Alert, AppState } from 'react-native';
import { hasOwnerless, somebodyElses, takeOwnerless } from '../data/accountThings';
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
  await question(who);
}

async function question(who: string) {
  const mine = await new Promise<boolean | null>((done) => Alert.alert('Are these yours?',
    'Some adventures, and places somebody stopped at, were saved on this phone before anyone signed in. More than one account has been used on it, so we can’t tell whose they are, and nobody is seeing them.\n\nIf some may be somebody else’s, choose “Not mine”. They stay on the phone, and you can change your answer in Privacy.',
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

/** The line on the Privacy page, for as long as there is something; and what is said there before everything is deleted. */
export const OWNERLESS_LINE = 'Adventures from before anyone signed in';
export const OWNERLESS_STAYS = `Some adventures and stops stay on this phone, because we can’t tell whose they are. If they’re yours, cancel and tap “${OWNERLESS_LINE}” on this page first.`;
/** `stays`: also after `me` has deleted everything of theirs. By the only one who has used the phone, all of it goes. */
export async function ownerlessHere(me: string): Promise<{ here: boolean; stays: boolean }> {
  const db = await getDb(), here = await hasOwnerless(db);
  return { here, stays: here && (await somebodyElses(db, me)) };
}
/** Pressed there: asked again, whatever was answered before. */
export async function askOwnerlessAgain() {
  const s = store.get();
  if (!(await hasOwnerless(await getDb()))) return;
  if (!s.cloud.signedIn || s.me.id === 'local') return Alert.alert('Sign in first', 'Then, if they’re yours, they can be put in your account.');
  await question(s.me.id);
}

let t: ReturnType<typeof setTimeout> | null = null;
/** A little after opening, or after somebody else signs in, when the first screens are there. */
export function askOwnerlessSoon() {
  if (t) clearTimeout(t);
  t = setTimeout(() => { askOwnerless().catch((e) => console.warn('[ownerless]', String(e))); }, WAIT_MS);
}
onAccountChange(askOwnerlessSoon);
