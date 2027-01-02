import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { KEEP_ONLINE } from '../config/release';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { Alert, AppState as RNAppState } from 'react-native';
import { bounded } from '../core/bounded';
import { getDb, kvGet, kvSet, inTransaction, newStart } from '../data/db';
import { STILL_DELETING, isDeleting } from '../data/deleting';
import { bringBack, removeFamilyRoads, setAside } from '../data/otherAccounts';
import { adoptWaiting } from '../data/waitingDeletes';
import { BUILT_IN_SERVER } from '../config/server';
import { AUTH_URL, INVITE_URL } from '../config/links';
import { clearPendingInvite, getPendingInvite } from './invite';
import { bumpData, DEFAULT_ME, Me, Member, setCloud, store, toast } from '../state/store';
import { forgetWhere } from '../state/forget';
import { PurposePrefs, applyPurposePrefs } from '../core/purpose';
import { changeHands, comeBack, hasKept, leave, sameAgain, settleOwnerless, stopsToTrips } from '../data/accountThings';
import { OWNED } from '../data/pinOwner';
import { orderPins } from './comingBack';
import { accountChanged } from '../state/accountChange';
import { mapState, openingView } from '../state/mapState';

/**
 * Cloud backup + private family sharing on Supabase (free tier). The server address and
 * public "anon" key can be baked in at build time or entered in the app (or arrive inside
 * a family invite link), so no rebuild is needed to switch it on.
 */
export interface CloudConfig {
  url: string;
  anonKey: string;
}

export const BUILT_IN: CloudConfig | null =
  BUILT_IN_SERVER ??
  (process.env.EXPO_PUBLIC_SUPABASE_URL && process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY
    ? { url: process.env.EXPO_PUBLIC_SUPABASE_URL, anonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY }
    : null);

let client: SupabaseClient | null = null;
let clientKey = '';

export async function getCloudConfig(): Promise<CloudConfig | null> {
  return (await kvGet<CloudConfig | null>('cloudConfig', null)) ?? BUILT_IN;
}

export async function setCloudConfig(cfg: CloudConfig | null) {
  // choosing the built-in server again just clears the override
  await kvSet('cloudConfig', cfg && BUILT_IN && cfg.url.replace(/\/+$/, '') === BUILT_IN.url.replace(/\/+$/, '') ? null : cfg);
  client = null;
  clientKey = '';
  await initCloud();
}

export async function cloud(): Promise<SupabaseClient | null> {
  const cfg = await getCloudConfig();
  if (!cfg) return null;
  const key = cfg.url + cfg.anonKey;
  if (!client || key !== clientKey) {
    client = createClient(cfg.url, cfg.anonKey, {
      auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
      global: { fetch: timedFetch },
    });
    clientKey = key;
  }
  return client;
}

/** A stuck connection must not hold up every later backup: requests give up (photos get longer) and are tried again. */
export const REQUEST_LIMIT = { ms: 30_000, photo: 180_000 };
/** Said when somebody pressed Stop: nothing went wrong. */
export const STOPPED = 'Stopped';
let entering: AbortController | null = null;
/** Give up on signing in now. Whatever is still on its way comes to nothing, and nobody is signed in. */
export const stopSigningIn = () => entering?.abort();
/** Everything asked meanwhile stops with it, tidying up included, so that takes no time either. */
async function stoppable<T>(f: () => Promise<T>): Promise<T> {
  const mine = entering = new AbortController();
  try { return await f(); } catch (e) { throw mine.signal.aborted ? new Error(STOPPED) : e; } finally { if (entering === mine) entering = null; }
}
const timedFetch: typeof fetch = async (input, init) => {
  const stop = new AbortController(), enter = entering?.signal;
  const url = typeof input === 'string' ? input : (input as any).url ?? String(input);
  const timer = setTimeout(() => stop.abort(), url.includes('/storage/v1/') ? REQUEST_LIMIT.photo : REQUEST_LIMIT.ms);
  const theirs = init?.signal;
  const pass = () => stop.abort();
  // stopped is stopped, also where the phone's own fetch is slow to let go: a late answer is never listened to
  const given = new Promise<never>((_, no) => stop.signal.addEventListener('abort', () => no(Object.assign(new Error('Aborted'), { name: 'AbortError' }))));
  if (theirs?.aborted || enter?.aborted) stop.abort(); else { theirs?.addEventListener('abort', pass); enter?.addEventListener('abort', pass); }
  try { return await Promise.race([given, fetch(input, { ...init, signal: stop.signal })]); }
  finally { clearTimeout(timer); theirs?.removeEventListener('abort', pass); enter?.removeEventListener('abort', pass); }
};

/**
 * Who is signed in on this phone, from storage alone. A sign-in is renewed with the server every hour; with
 * no reception that can't happen, and the library then answers "nobody", though it keeps the sign-in and
 * only deletes it when the server refuses it. So what is stored decides, not that answer.
 */
async function keptSignIn(sb: SupabaseClient): Promise<{ id: string; email: string | null } | null> {
  try {
    const s = JSON.parse((await AsyncStorage.getItem((sb.auth as unknown as { storageKey: string }).storageKey)) ?? 'null');
    return s?.refresh_token && s.user?.id ? { id: s.user.id, email: s.user.email ?? null } : null;
  } catch { return null; }
}

/** Signed in on this phone, whether or not that can be renewed right now. False once signed out, or once the server has refused it. */
export const signInKept = async (): Promise<boolean> => { const sb = store.get().cloud.signedIn ? await cloud() : null; return !!sb && !!(await keptSignIn(sb)); };

let appStateSub: { remove(): void } | null = null;

export async function initCloud() {
  const sb = await cloud();
  if (!sb) {
    setCloud({ configured: false, signedIn: false, email: null });
    return;
  }
  // at once from the phone: renewing out of reception takes up to half a minute to give up
  const kept = await keptSignIn(sb), here = (id: string) => store.get().me.id === id;
  if (kept && here(kept.id)) setCloud({ configured: true, signedIn: true, email: kept.email });
  const { data } = await sb.auth.getSession().catch(() => ({ data: { session: null } }));
  const who = data.session ? { id: data.session.user.id, email: data.session.user.email ?? null } : await keptSignIn(sb);
  setCloud({ configured: true, signedIn: !!who && here(who.id), email: who?.email ?? null, lastSync: await kvGet<number | null>('lastSync', null) });
  if (!who) await hasLeft().catch(() => {});
  else if (here(who.id)) await backAgain(who.id).catch(() => {});
  // the app was closed halfway through signing in: finished now, or not at all. Never as whoever was here before
  else await settleIn(who.id, who.email).catch(async (e) => { await bounded(hasLeft, 5000); setCloud({ signedIn: false, email: null, error: e?.message ?? String(e) }); });
  appStateSub?.remove();
  appStateSub = RNAppState.addEventListener('change', (s) => {
    if (s === 'active') sb.auth.startAutoRefresh();
    else sb.auth.stopAutoRefresh();
  });
}

/**
 * Data recorded before signing in belongs to 'local'. When an account is first used on this
 * phone, that data is moved to the account so it is backed up.
 */
let arrivals = 0;
/** They had signed out, and nobody else has been here since: what was put away of theirs is back. */
async function backAgain(uid: string) {
  let again = false;
  await inTransaction(async () => { again = await sameAgain(await getDb(), uid); });
  if (!again) return;
  store.set({ members: await familyHere() });
  await (require('./feedScope') as typeof import('./feedScope')).feedScopeAgain();
  bumpData();
}
/**
 * `asThem`: who they are, from who they were on this phone; `other`: the one before, when they never were here. Answers whether the
 * phone was somebody else's, or theirs from before: then everything has to be read again.
 */
async function adoptUser(uid: string, asThem: (here: Me, other?: Me) => Me): Promise<'theirs' | 'before' | 'others'> {
  arrivals++;
  const me = store.get().me;
  if (me.id === uid) { const next = asThem(me); store.set({ me: next }); await kvSet('me', next); await backAgain(uid); return 'theirs'; }
  newStart(uid); // what is saved from here on is theirs
  const db = await getDb(), other = me.id !== 'local'; // somebody else was signed in here before
  let known = false; // nobody was, but this person's things were kept from before that
  const read = async <T>(k: string) => { const r = await db.getFirstAsync<{ v: string }>('SELECT v FROM kv WHERE k = ?', k); try { return r && (JSON.parse(r.v) as T); } catch { return null; } };
  const write = (k: string, v: unknown) => db.runAsync('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', k, JSON.stringify(v));
  let next: Me = asThem(me);
  await inTransaction(async () => {
    // what an older version left without an owner: the one before's, or nobody's, never this one's because they came next
    if (other) await settleOwnerless(db, me.id); else await stopsToTrips(db);
    if (other) {
      await write('me', me); // as the app has it, also what couldn't be written down before
      await changeHands(db, me.id, uid);
    } else if ((known = await hasKept(db, uid))) await comeBack(db, uid);
    if (other || known) { const had = await read<Me>('me'); next = asThem({ ...DEFAULT_ME, ...had }, had ? undefined : me); }
    await write('me', next);
    const ach = other ? null : await read<Record<string, number>>('achievements:local'); // the first account's, never the next one's too
    if (ach && Object.keys(ach).length) await write(`achievements:${uid}`, { ...(await read<Record<string, number>>(`achievements:${uid}`)), ...ach });
    if (other) {
      // what the one before saw of this account, as family, is only a copy: left lit, it would undo what was deleted here and not sent
      await setAside(db, me.id);
      const copies = await db.runAsync('DELETE FROM explored WHERE user_id = ?', uid);
      // an older version may have kept only the copies: everything of this account's is fetched again, even if the first try fails
      if (copies.changes) await db.runAsync('DELETE FROM kv WHERE k = ?', `restored:${uid}`);
    }
    await (require('./unsureDrives') as typeof import('./unsureDrives')).takeLocal(db, uid);
    for (const t of ['journeys', 'discoveries']) await db.runAsync(`UPDATE ${t} SET user_id = ?, synced = 0 WHERE user_id = 'local'`, uid);
    await db.runAsync(`UPDATE OR REPLACE explored SET user_id = ?, synced = 0 WHERE user_id = 'local'`, uid);
    // never over an earlier visit of theirs
    await db.runAsync(`UPDATE place_visits SET first_at = MIN(first_at, (SELECT l.first_at FROM place_visits l WHERE l.user_id = 'local' AND l.place = place_visits.place)), synced = 0 WHERE user_id = ? AND place IN (SELECT place FROM place_visits WHERE user_id = 'local')`, uid);
    await db.runAsync(`UPDATE OR IGNORE place_visits SET user_id = ?, synced = 0 WHERE user_id = 'local'`, uid);
    for (const t of ['challenges', 'place_stops']) await db.runAsync(`UPDATE OR IGNORE ${t} SET user_id = ? WHERE user_id = 'local'`, uid);
    for (const t of ['place_visits', 'place_stops']) await db.runAsync(`DELETE FROM ${t} WHERE user_id = 'local'`); // theirs has it already
    for (const t of OWNED) await db.runAsync(`UPDATE ${t} SET user_id = ? WHERE user_id = 'local'`, uid); // saved places and boards (data/pinOwner.ts)
    if (known) await orderPins(db);
    await adoptWaiting(db, uid);
    await bringBack(db, uid);
    await setAside(db, uid); // whoever used the app here before: theirs, and not for this account to see
  });
  if (!other && !known) { store.set({ me: next }); return 'theirs'; } // a phone used without an account until now is still the same person's
  const kept: PurposePrefs = { workPrivate: true, ...(await kvGet<PurposePrefs>('purpose:prefs', {})) };
  const purposePrefs = await (require('./journal') as typeof import('./journal')).settleWork(kept).catch(() => kept);
  applyPurposePrefs(purposePrefs);
  const members = await familyHere(), lastSync = await kvGet<number | null>('lastSync', null);
  Object.assign(mapState, { center: [10, 25], zoom: 1.2, bounds: null });
  await openingView(uid);
  store.set({ me: next });
  forgetWhere();
  store.set({ members, purposePrefs, viewMode: { kind: 'me' } });
  setCloud({ backup: null, lastSync });
  return other ? 'others' : 'before';
}

export const signUp = (email: string, password: string) => stoppable(() => signUpNow(email, password));
async function signUpNow(email: string, password: string): Promise<{ needsConfirm: boolean }> {
  if (isDeleting()) throw new Error(STILL_DELETING);
  const sb = await cloud();
  if (!sb) throw new Error('Cloud backup is not set up yet.');
  // the confirmation email (if the server sends one) opens the app via the family web page
  const { data, error } = await sb.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: AUTH_URL } });
  if (error) throw error;
  if (data.session) await afterSignIn(data.session.user.id, data.session.user.email ?? email, 'Your account is made, but signing in couldn’t finish: the server didn’t answer. Sign in with your email and password in a little while.');
  return { needsConfirm: !data.session };
}

export const signIn = (email: string, password: string) => stoppable(() => signInNow(email, password));
async function signInNow(email: string, password: string): Promise<void> {
  if (isDeleting()) throw new Error(STILL_DELETING);
  const sb = await cloud();
  if (!sb) throw new Error('Cloud backup is not set up yet.');
  const { data, error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw error;
  await afterSignIn(data.user.id, data.user.email ?? email);
}

/** Email a 6-digit code to someone who forgot their password. Says the same whether or not the account exists. */
export const sendResetCode = (email: string) => stoppable(() => sendResetCodeNow(email));
async function sendResetCodeNow(email: string): Promise<void> {
  const sb = await cloud();
  if (!sb) throw new Error('Cloud backup is not set up yet.');
  const { error } = await sb.auth.resetPasswordForEmail(email.trim());
  if (error) throw error;
}

/** The code and a new password: signs in. A wrong or old code changes nothing. */
export const resetPassword = (email: string, code: string, password: string) => stoppable(() => resetPasswordNow(email, code, password));
async function resetPasswordNow(email: string, code: string, password: string): Promise<void> {
  if (isDeleting()) throw new Error(STILL_DELETING);
  const sb = await cloud();
  if (!sb) throw new Error('Cloud backup is not set up yet.');
  const { data, error } = await sb.auth.verifyOtp({ email: email.trim(), token: code.replace(/\D/g, ''), type: 'recovery' });
  if (error || !data.user) throw new Error('That code is wrong or too old. Ask for a new one.');
  const { error: refused } = await sb.auth.updateUser({ password });
  if (refused) { await endSession(sb).catch(() => {}); throw new Error(`The password wasn’t changed: ${refused.message}. Ask for a new code to try again.`); }
  await afterSignIn(data.user.id, data.user.email ?? email, 'Your new password is saved, but signing in couldn’t finish: the server didn’t answer. Sign in with it in a little while.');
}

/** Between tries at reading who somebody is, as they sign in. */
export const PROFILE_WAITS = [500, 1500, 4000];
type Profile = { display_name: string; color: string; emoji: string | null; share_history: boolean; updated_at?: string };
/** The profile on the server, or null for a new account. No answer is an error, never "a new account": its name and sharing would be written over. */
async function readProfile(uid: string): Promise<Profile | null> {
  const { data, error } = await (await cloud())!.from('profiles').select('*').eq('id', uid).maybeSingle();
  if (error) throw error;
  if (!data && (await currentUserId()) !== uid) throw new Error('Not signed in any more'); // asked as somebody else, there is nothing either
  return data;
}

/**
 * Which choice is the newest. AGREED is what this phone and the server last had in common, so whatever differs from it here
 * was chosen since and not sent; CHOSEN says when. The profile's own `updated_at` says when somebody last chose something on
 * the server, always later than what was there before it (`push`), so two phones' clocks needn't agree.
 *  - changed only here: ours. Changed only there: theirs. Changed in both: the later one.
 *  - sharing never turns itself on: off on either side means off, unless it was turned on by hand here since the server was last written to.
 */
type Field = 'name' | 'color' | 'emoji' | 'shareHistory';
type Agreed = Partial<Pick<Me, Field>> & { /** the server's `updated_at` then */ stamp?: string; /** the server's time as it was when something was sent that had no answer: until that moves on, it may still arrive */ open?: string };
type Times = Partial<Record<Field, number>>;
const AGREED = (uid: string) => `profile:agreed:${uid}`, CHOSEN = (uid: string) => `profile:chosen:${uid}`;
const agreedOf = async (uid: string): Promise<Agreed> => { const a = await kvGet<Agreed | boolean | null>(AGREED(uid), null); return typeof a === 'boolean' ? { shareHistory: a } : a ?? {}; };
const newest = new Map<string, { times: Times; stamp: number }>(); // also here: a choice counts from the moment it is made, not once it is stored
const heard = (uid: string, stamp?: string) => { const m = newest.get(uid) ?? { times: {}, stamp: 0 }; m.stamp = Math.max(m.stamp, Date.parse(stamp ?? '') || 0); newest.set(uid, m); return m; };
/** The server's clock less this phone's, once it has answered: a phone whose clock is wrong doesn't win, or lose, by it. */
let ahead = 0;
/** Chosen by hand on this phone, just now. */
export function chosen(uid: string, fields: Field[]): Promise<void> {
  const m = heard(uid), at = Math.max(Date.now() + ahead, m.stamp + 1);
  for (const f of fields) m.times[f] = at;
  return (async () => { await kvSet(CHOSEN(uid), { ...(await kvGet<Times>(CHOSEN(uid), {})), ...m.times }); })();
}
const theirs = (p: Profile): Pick<Me, Field> => ({ name: p.display_name, color: p.color, emoji: p.emoji ?? '🚗', shareHistory: p.share_history });
/** `unknown`: whose it is when this phone never agreed anything with the server ('here': it was being sent at every backup). */
function newestOf<T extends Partial<Pick<Me, Field>>>(here: T, p: Profile, base: Agreed, times: Times, unknown: 'here' | 'there'): Pick<Me, Field> {
  const there = theirs(p), t = Date.parse(p.updated_at ?? '') || 0, out = { ...there };
  const byHand = (f: Field) => (times[f] ?? 0) > t, later = (f: Field) => (times[f] ?? 0) > t || (!!base.stamp && Date.parse(base.stamp) === t);
  for (const f of ['name', 'color', 'emoji'] as const) {
    const h = f === 'name' ? here.name || (base.name ?? 'Explorer') : here[f];
    if (h === undefined || h === there[f]) continue;
    const empty = f === 'name' && !here.name;
    // chosen by hand since the server was last written to counts, also when it is back to what both last agreed on
    if ((byHand(f) && !empty) || (base[f] === undefined ? unknown === 'here' && !empty : h !== base[f] && (base[f] === there[f] || later(f)))) out[f] = h;
  }
  out.shareHistory = here.shareHistory !== false && (there.shareHistory || (here.shareHistory === true && (byHand('shareHistory') || (base.shareHistory === false && later('shareHistory')))));
  return out;
}
const timesOf = async (uid: string): Promise<Times> => ({ ...(await kvGet<Times>(CHOSEN(uid), {})), ...newest.get(uid)?.times });
/** These reached the server: what is chosen from now on is newer. */
async function sent(uid: string, times: Times, at: string) {
  const m = heard(uid, at); ahead = Date.parse(at) - Date.now();
  for (const f of Object.keys(times) as Field[]) if ((m.times[f] ?? 0) <= times[f]!) delete m.times[f];
  await kvSet(CHOSEN(uid), { ...m.times });
}

/** Makes this phone theirs. Everything is asked first, so when there is no answer nothing has changed. */
async function settleIn(uid: string, email: string | null) {
  let prof: Profile | null = null;
  for (let i = 0, began = Date.now(); ; i++) {
    try { prof = await readProfile(uid); break; } catch {
      if (entering?.signal.aborted) throw new Error(STOPPED);
      if (i >= PROFILE_WAITS.length || Date.now() - began > 40_000) throw new Error('Signing in couldn’t finish: the server didn’t answer. Nothing was changed. Try again in a little while.');
      for (const end = Date.now() + PROFILE_WAITS[i]; Date.now() < end && !entering?.signal.aborted;) await new Promise((r) => setTimeout(r, Math.min(200, Math.max(1, end - Date.now()))));
    }
    if (entering?.signal.aborted) throw new Error(STOPPED);
  }
  if (entering?.signal.aborted) throw new Error(STOPPED);
  const base = await agreedOf(uid), times = await timesOf(uid);
  const whose = await adoptUser(uid, (here, other) => {
    // a new account on a phone somebody else's was used on: it doesn't start with their name
    if (!prof) return { ...here, id: uid, shareHistory: here.shareHistory && (other?.shareHistory ?? true) };
    // somebody else was here: only what this phone kept of theirs counts, and a "no" it last heard stays one
    const mine: Partial<Me> = here.id === uid ? here : other ? (base.shareHistory === false ? { shareHistory: false } : {}) : { shareHistory: here.shareHistory };
    const next: Me = { id: uid, ...newestOf(mine, prof, base, times, 'there') };
    // 'Explorer' is no name: one typed here just before counts
    return prof.display_name === 'Explorer' && here.name && !other ? { ...next, name: here.name, color: here.color, emoji: here.emoji } : next;
  });
  if (prof) { store.set({ onboarded: true }); await kvSet('onboarded', true); }
  setCloud({ signedIn: true, email, error: null });
  if (whose === 'theirs') return;
  require('./howLong'); // the one before mustn't be reminded on their watch, and it isn't always open yet
  await accountChanged();
  bumpData();
  if (whose === 'others') toast('What was saved here under another account stays with that account.', 'people');
}

async function afterSignIn(uid: string, email: string, unfinished?: string) {
  const before = store.get().me.id, changed = before !== 'local' && before !== uid;
  try { await settleIn(uid, email); } catch (e) {
    await endSession((await cloud())!).catch(() => {});
    if (store.get().cloud.signedIn) { forgetWhere(); await bounded(hasLeft, 5000); } // a link opened while somebody was signed in
    setCloud({ signedIn: false, email: null });
    throw unfinished ? new Error(unfinished) : e;
  }
  const { fullSync } = require('./sync');
  await fullSync({ restore: true }); // sends the profile first
  if (entering?.signal.aborted) return; // signed in, and they pressed Stop while their things were being fetched: the invitation keeps, and the next backup carries on
  await joinPendingInvite();
  // trips of theirs that were still to be worked through when somebody else signed in
  if (changed) (require('./processing') as typeof import('./processing')).processPending().catch(() => {});
}

/** Signed out on this phone, whether or not the server can be told. */
async function endSession(sb: SupabaseClient) {
  const { error } = await sb.auth.signOut();
  if (error) await sb.auth.signOut({ scope: 'local' });
}

/**
 * Join the family whose invitation was opened before this person had an account. Returns the
 * family's name when they joined.
 */
export async function joinPendingInvite(): Promise<string | null> {
  const code = await getPendingInvite();
  if (!code || !store.get().cloud.signedIn) return null;
  if (store.get().cloud.familyId) {
    await clearPendingInvite();
    return null;
  }
  try {
    await joinFamily(code, await askToShare());
    await clearPendingInvite();
    const name = store.get().cloud.familyName;
    toast(`You’ve joined ${name ?? 'the family'}`, 'people');
    return name;
  } catch (e: any) {
    if (e?.code !== 'P0001') return null; // no answer, or a server in trouble: kept, and tried again another time
    // a wrong or replaced code: drop it so it doesn't fail on every sign-in; the Family screen
    // still lets them type a new one
    await clearPendingInvite();
    setCloud({ error: `Couldn’t join the family: ${e?.message ?? e}` });
    return null;
  }
}

/** Sign-in from the link in a confirmation or password email (tokens arrive in the link's #fragment). */
export async function signInFromEmailLink(p: Record<string, string>): Promise<'signed-in' | 'error'> {
  if (isDeleting()) return 'error';
  const sb = await cloud();
  if (!sb || !p.access_token || !p.refresh_token) return 'error';
  const { data, error } = await sb.auth.setSession({ access_token: p.access_token, refresh_token: p.refresh_token });
  if (error || !data.session) return 'error';
  await afterSignIn(data.session.user.id, data.session.user.email ?? '');
  return 'signed-in';
}

const familyHere = async () => (await (await getDb()).getAllAsync<any>('SELECT * FROM members')).map((m): Member => ({ userId: m.user_id, name: m.name, color: m.color, emoji: m.emoji, sharing: !!m.sharing }));
/** Nobody is signed in any more: what names the last one's places and people is put away until they are back (data/accountThings.ts). */
export async function hasLeft() {
  let gone = false;
  const n = arrivals; // it had to wait, and somebody is signed in by now: nothing is put away
  await inTransaction(async () => { gone = n === arrivals && await leave(await getDb(), store.get().me.id); });
  if (gone && n === arrivals) { forgetWhere(); bumpData(); }
}

/** `deleting`: all of theirs is about to go, so nothing is put away first. */
export async function signOut(deleting = false) {
  forgetWhere();
  // nobody is left able to see you after you sign out
  await (require('./live') as typeof import('./live')).stopAll().catch(() => {});
  // before it: closed in between, they are still signed in. Storage that is stuck doesn't keep them in; then it is done when the app is next opened
  if (!deleting) await bounded(hasLeft, 5000);
  const sb = await cloud();
  if (sb) await endSession(sb);
  setCloud({ signedIn: false, email: null });
  forgetWhere(); // a backup still running can have put names back meanwhile; one that ends later puts its own away (sync.ts)
}

export async function currentUserId(): Promise<string | null> {
  const sb = await cloud();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session?.user.id ?? null;
}

let line: Promise<unknown> = Promise.resolve();
/**
 * One at a time, each with what is chosen when its turn comes: an answer that is slow can't land on a newer one.
 * `meet`: written to even if nothing was chosen, to have the server's own time now (metServer).
 */
export function pushProfile(meet = false): Promise<void> {
  const mine = line.catch(() => {}).then(() => push(meet));
  line = mine;
  return mine;
}
async function push(meet: boolean) {
  const sb = await cloud();
  const uid = await currentUserId();
  if (!sb || !uid) return;
  for (let i = 0; i < 4; i++) {
    if (store.get().me.id !== uid) return; // just signed in, and the name here is still the one before's
    const there = await readProfile(uid), base = await agreedOf(uid), times = await timesOf(uid);
    heard(uid, there?.updated_at);
    let me = store.get().me;
    if (me.id !== uid) return;
    const used = { ...times, ...newest.get(uid)?.times };
    const next: Pick<Me, Field> = there ? newestOf(me, there, base, used, 'here') : { name: me.name || 'Explorer', color: me.color, emoji: me.emoji, shareHistory: me.shareHistory };
    const mine = { ...me, ...next, name: me.name || next.name !== 'Explorer' ? next.name : '' };
    if ((Object.keys(next) as Field[]).some((f) => mine[f] !== me[f])) { me = mine; store.set({ me }); await kvSet('me', me); } // chosen on another phone
    const same = there && (Object.keys(next) as Field[]).every((f) => next[f] === theirs(there)[f]);
    // one of ours may still be on its way: the server is written to all the same, so that it finds another time there and does nothing
    const adrift = !!base.open && base.open === there?.updated_at;
    if (same && !adrift && !meet) { await kvSet(AGREED(uid), { ...next, stamp: there.updated_at }); return; }
    if (there) await kvSet(AGREED(uid), { ...base, open: there.updated_at });
    const row = { id: uid, display_name: next.name || 'Explorer', color: next.color, emoji: next.emoji, share_history: next.shareHistory, updated_at: 'now' }; // the server's own time
    // only if nobody has written since it was read
    const { data, error } = there
      ? await sb.from('profiles').update(row).eq('id', uid).eq('updated_at', there.updated_at!).select('updated_at')
      : await sb.from('profiles').insert(row).select('updated_at');
    if (error && !(error.code === '23505' && !there)) throw error;
    if (error || !data?.length) continue; // somebody has: looked at again
    await sent(uid, used, data[0].updated_at);
    await metServer(uid, data[0].updated_at);
    await kvSet(AGREED(uid), { ...next, stamp: data[0].updated_at });
    return;
  }
  throw new Error('Your profile keeps being changed somewhere else. It will be tried again.');
}

const metKey = (uid: string) => `server:met:${uid}`;
/** When this phone last reached the backup, by the backup's own clock ('now' is filled in there): each time is later than the one before. */
export const metServer = (uid: string, at: string) => kvSet(metKey(uid), at);
export const lastMet = (uid: string) => kvGet<string | null>(metKey(uid), null);

// ───────────── family
export const NO_FAMILY = { familyId: null, familyName: null, inviteCode: null, isFamilyOwner: false };

/** Which family, as the server says it. No answer is an error, never "none": that takes the family's roads off this phone. */
export async function loadFamily() {
  const sb = await cloud();
  const uid = await currentUserId();
  if (!sb || !uid) return;
  const { data: mine, error } = await sb.from('family_members').select('family_id, role').eq('user_id', uid).maybeSingle();
  if (error) throw error;
  if ((await currentUserId()) !== uid) return; // signed out while it was asked
  if (!mine) {
    setCloud(NO_FAMILY);
    return;
  }
  const { data: fam, error: gone } = await sb.from('families').select('id, name, invite_code').eq('id', mine.family_id).single();
  if (gone) throw gone;
  if ((await currentUserId()) !== uid) return;
  setCloud({ familyId: fam?.id ?? null, familyName: fam?.name ?? null, inviteCode: fam?.invite_code ?? null, isFamilyOwner: mine.role === 'owner' });
}

/** Asked each time somebody joins or starts a group. Only a yes shares anything. */
export const askToShare = () => new Promise<boolean>((done) => Alert.alert('Share your roads with the group?',
  'If you do, everyone in it can see the roads you’ve explored, and the places you’ve saved with their notes and photos, except ones you’ve set not to share.\n\nThey never see where you are now, or your list of trips. You can change this at any time in Profile, Family and sharing.',
  [{ text: 'Keep them private', onPress: () => done(false) }, { text: 'Share my roads', onPress: () => done(true) }], { cancelable: false, onDismiss: () => done(false) }));

/** The answer reaches the server before the group does. If it can't be sent, nobody joins. */
async function answerSharing(share: boolean) {
  const me: Me = { ...store.get().me, shareHistory: share };
  if (me.id !== (await currentUserId())) throw new Error('You’re still being signed in. Try again in a moment.');
  const plain = (e: any) => { throw new Error(e?.message ?? String(e)); }; // without the server's own code: it isn't the invitation that was refused, so it is kept (joinPendingInvite)
  heard(me.id, (await readProfile(me.id).catch(plain))?.updated_at);
  const noted = chosen(me.id, ['shareHistory']); // a yes given now beats an older "off" from another phone, whatever that phone's clock says
  store.set({ me });
  await noted;
  await kvSet('me', store.get().me);
  await pushProfile().catch(plain);
}

export async function createFamily(name: string, share: boolean) {
  const sb = await cloud();
  if (!sb) throw new Error('Sign in first');
  await answerSharing(share);
  const { error } = await sb.rpc('create_family', { family_name: name });
  if (error) {
    // pressed again after it was made and the answer was lost: it is there
    await loadFamily().catch(() => {});
    if (!store.get().cloud.familyId) throw error;
  } else await loadFamily().catch(() => (require('./sync') as typeof import('./sync')).requestBackup()); // made: a sync fetches it, and keeps trying
}

export async function joinFamily(code: string, share: boolean) {
  const sb = await cloud();
  if (!sb) throw new Error('Sign in first');
  await answerSharing(share);
  const { error } = await sb.rpc('join_family', { code });
  if (error) throw error;
  await clearPendingInvite();
  await loadFamily().catch(() => {}); // joined: the sync asks again, and keeps trying
  const { fullSync } = require('./sync');
  await fullSync();
}

export async function leaveFamily() {
  const sb = await cloud();
  const uid = await currentUserId();
  if (!sb || !uid) return;
  const { error } = await sb.from('family_members').delete().eq('user_id', uid);
  if (error) throw error;
  const db = await getDb();
  await inTransaction(async () => {
    await removeFamilyRoads(db, uid);
    await db.runAsync('DELETE FROM members');
  });
  store.set({ members: [] });
  setCloud(NO_FAMILY);
}

export async function regenerateInvite() {
  const sb = await cloud();
  if (!sb) return;
  const { error } = await sb.rpc('regenerate_invite');
  if (error) throw error;
  setCloud({ inviteCode: null }); // the old one no longer works, whether or not the new one can be fetched now
  await loadFamily();
}

export async function removeMember(userId: string) {
  const sb = await cloud();
  if (!sb) return;
  const { error } = await sb.rpc('remove_member', { member: userId });
  if (error) throw error;
  const { fullSync } = require('./sync');
  await fullSync();
}

/** Invite link: carries the server address + public key so a new phone needs no setup. */
export async function inviteLink(): Promise<string | null> {
  const cfg = await getCloudConfig();
  const code = store.get().cloud.inviteCode;
  if (!cfg || !code) return null;
  // a normal https link (clickable in Messenger, SMS, WhatsApp, email); the app already knows the server
  if (BUILT_IN && cfg.url === BUILT_IN.url) return `${INVITE_URL}#code=${code}`;
  // a self-hosted server: the link also carries its (public) address and key
  return `${INVITE_URL}#code=${code}&url=${encodeURIComponent(cfg.url)}&key=${encodeURIComponent(cfg.anonKey)}`;
}

export function parseInvite(text: string): { code: string; config: CloudConfig | null } | null {
  const t = text.trim();
  const m = t.match(/code=([A-Za-z0-9]{6,12})/);
  if (m) {
    const url = t.match(/[?&]url=([^&\s]+)/);
    const key = t.match(/[?&]key=([^&\s]+)/);
    return { code: m[1].toUpperCase(), config: url && key ? { url: decodeURIComponent(url[1]), anonKey: decodeURIComponent(key[1]) } : null };
  }
  if (/^[A-Za-z0-9]{6,12}$/.test(t)) return { code: t.toUpperCase(), config: null };
  return null;
}

/** No backup runs meanwhile: one still sending a photo would leave it on the server with nobody left who could remove it. */
export const deleteAccountRemote = () => (require('./sync') as typeof import('./sync')).withoutBackup(deleteAccountNow);
async function deleteAccountNow() {
  const sb = await cloud();
  if (!sb) return;
  // from this phone, not asked of the server: if an earlier try worked and only its answer was lost, the account is gone
  const uid = await currentUserId();
  if (!uid || store.get().me.id !== uid) throw new Error('Nothing was deleted. Sign out and in again first, so we know it’s your account.');
  try {
    if (KEEP_ONLINE) await (require('./keepOnline') as typeof import('./keepOnline')).removeKeptPhotos(uid, NOT_HOME);
    await removeAllPhotos(sb, uid);
  } catch (e) {
    if (e === NOT_HOME) throw new Error('Your account hasn’t been deleted. Some of your photos are only in your backup, and we couldn’t bring them to this phone first. We do that so none are lost if deleting stops halfway.\n\nCheck your connection and that your phone has space, then try again. Everything on this phone is still here.');
    throw new Error('Your account hasn’t been deleted. We couldn’t remove all your photos from our server, so we stopped there. Some may already be gone from your backup; nothing more was deleted, and everything on this phone is still here.\n\nCheck your connection and try again: it carries on where it stopped. If you keep your account, the photos are on this phone and are backed up again.');
  }
  const { error } = await sb.rpc('delete_my_account').then((r) => r, (e) => ({ error: e }));
  if (error) throw new Error('We couldn’t finish deleting your account. Your photos are gone from our server; everything on this phone is still here.\n\nCheck your connection and try again. It carries on where it stopped.');
  await endSession(sb).catch(() => {});
}

const NOT_HOME = new Error('photos only in the backup');
/** Remove every photo under photos/<uid>/ via the Storage API, or throw. Afterwards nobody could: the files belong to an account that no longer exists. */
async function removeAllPhotos(sb: NonNullable<Awaited<ReturnType<typeof cloud>>>, uid: string) {
  const bucket = sb.storage.from('photos'), PAGE = 1000;
  const inside = async (folder: string): Promise<string[]> => {
    const files: string[] = [];
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await bucket.list(folder, { limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } });
      if (error || !data) throw error ?? new Error('no list');
      for (const x of data) { const path = `${folder}/${x.name}`; if (x.id === null) files.push(...(await inside(path))); else files.push(path); }
      if (data.length < PAGE) return files;
    }
  };
  // looked at again until none is left: a file the server didn't remove, or another phone of theirs that was still sending one
  for (let before = Infinity; ;) {
    const left = await inside(uid);
    if (!left.length) return;
    if (left.length >= before) throw new Error('photos left');
    before = left.length;
    await (require('./sync') as typeof import('./sync')).bringPhotosHome(uid, left).catch(() => { throw NOT_HOME; });
    for (let i = 0; i < left.length; i += 200) {
      const some = left.slice(i, i + 200);
      // noted first, so it also holds if the app is closed or the answer is lost: a person who keeps their account gets them sent again
      await (require('./sync') as typeof import('./sync')).notBackedUp(uid, some);
      const { error } = await bucket.remove(some);
      if (error) throw error;
    }
  }
}
