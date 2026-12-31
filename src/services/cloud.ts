import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { AppState as RNAppState } from 'react-native';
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
const timedFetch: typeof fetch = async (input, init) => {
  const stop = new AbortController();
  const url = typeof input === 'string' ? input : (input as any).url ?? String(input);
  const timer = setTimeout(() => stop.abort(), url.includes('/storage/v1/') ? REQUEST_LIMIT.photo : REQUEST_LIMIT.ms);
  const theirs = init?.signal;
  const pass = () => stop.abort();
  if (theirs?.aborted) stop.abort(); else theirs?.addEventListener('abort', pass);
  try { return await fetch(input, { ...init, signal: stop.signal }); }
  finally { clearTimeout(timer); theirs?.removeEventListener('abort', pass); }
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

export async function signUp(email: string, password: string): Promise<{ needsConfirm: boolean }> {
  if (isDeleting()) throw new Error(STILL_DELETING);
  const sb = await cloud();
  if (!sb) throw new Error('Cloud backup is not set up yet.');
  // the confirmation email (if the server sends one) opens the app via the family web page
  const { data, error } = await sb.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: AUTH_URL } });
  if (error) throw error;
  if (data.session) await afterSignIn(data.session.user.id, data.session.user.email ?? email, 'Your account is made, but signing in couldn’t finish: the server didn’t answer. Sign in with your email and password in a little while.');
  return { needsConfirm: !data.session };
}

export async function signIn(email: string, password: string) {
  if (isDeleting()) throw new Error(STILL_DELETING);
  const sb = await cloud();
  if (!sb) throw new Error('Cloud backup is not set up yet.');
  const { data, error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw error;
  await afterSignIn(data.user.id, data.user.email ?? email);
}

/** Email a 6-digit code to someone who forgot their password. Says the same whether or not the account exists. */
export async function sendResetCode(email: string) {
  const sb = await cloud();
  if (!sb) throw new Error('Cloud backup is not set up yet.');
  const { error } = await sb.auth.resetPasswordForEmail(email.trim());
  if (error) throw error;
}

/** The code and a new password: signs in. A wrong or old code changes nothing. */
export async function resetPassword(email: string, code: string, password: string) {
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
type Profile = { display_name: string; color: string; emoji: string | null; share_history: boolean };
/** The profile on the server, or null for a new account. No answer is an error, never "a new account": its name and sharing would be written over. */
async function readProfile(uid: string): Promise<Profile | null> {
  const { data, error } = await (await cloud())!.from('profiles').select('*').eq('id', uid).maybeSingle();
  if (error) throw error;
  if (!data && (await currentUserId()) !== uid) throw new Error('Not signed in any more'); // asked as somebody else, there is nothing either
  return data;
}

/**
 * Sharing never turns itself on. Off on the server or on this phone means off, unless it was turned on by hand here and not
 * sent yet: AGREED is what this phone and the server last had in common, so "on" here with false there is a choice made since.
 */
const AGREED = (uid: string) => `profile:agreed:${uid}`;
const sharing = (agreed: boolean | null, there: boolean, here: boolean) => here && (there || agreed === false);
/** Turned on by hand, on this phone. */
export const sharingTurnedOn = (uid: string) => kvSet(AGREED(uid), false);

/** Makes this phone theirs. Everything is asked first, so when there is no answer nothing has changed. */
async function settleIn(uid: string, email: string | null) {
  let prof: Profile | null = null;
  for (let i = 0, began = Date.now(); ; i++) {
    try { prof = await readProfile(uid); break; } catch {
      if (i >= PROFILE_WAITS.length || Date.now() - began > 40_000) throw new Error('Signing in couldn’t finish: the server didn’t answer. Nothing was changed. Try again in a little while.');
      await new Promise((r) => setTimeout(r, PROFILE_WAITS[i]));
    }
  }
  const agreed = await kvGet<boolean | null>(AGREED(uid), null);
  const whose = await adoptUser(uid, (here, other) => {
    // a new account on a phone somebody else's was used on: it doesn't start with their name
    if (!prof) return { ...here, id: uid, shareHistory: here.shareHistory && (other?.shareHistory ?? true) };
    // 'Explorer' is no name: one typed here just before counts
    const { name, color, emoji } = prof.display_name === 'Explorer' && here.name && !other ? here : { name: prof.display_name, color: prof.color, emoji: prof.emoji ?? '🚗' };
    return { id: uid, name, color, emoji, shareHistory: sharing(agreed, prof.share_history, other ? agreed ?? true : here.shareHistory) };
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
    await joinFamily(code);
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

export async function pushProfile() {
  const sb = await cloud();
  const uid = await currentUserId();
  if (!sb || !uid) return;
  if (store.get().me.id !== uid) return; // just signed in, and the name here is still the one before's
  const had = await readProfile(uid), there = had?.share_history;
  if (had && !store.get().me.name && had.display_name !== 'Explorer' && store.get().me.id === uid) { // named on another phone: that isn't written over with no name
    const named: Me = { ...store.get().me, name: had.display_name, color: had.color, emoji: had.emoji ?? store.get().me.emoji };
    store.set({ me: named }); await kvSet('me', named);
  }
  const share = there === undefined ? store.get().me.shareHistory : sharing(await kvGet<boolean | null>(AGREED(uid), null), there, store.get().me.shareHistory);
  let me = store.get().me;
  if (me.id !== uid) return;
  if (me.shareHistory && !share) { me = { ...me, shareHistory: false }; store.set({ me }); await kvSet('me', me); } // turned off on another phone
  const { data, error } = await sb.from('profiles').upsert({
    id: uid, display_name: me.name || 'Explorer', color: me.color, emoji: me.emoji, updated_at: 'now',
    ...(me.shareHistory === there ? {} : { share_history: me.shareHistory }),
  }).select('updated_at').single();
  if (error) throw error;
  await metServer(uid, data.updated_at);
  await kvSet(AGREED(uid), me.shareHistory);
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

export async function createFamily(name: string) {
  const sb = await cloud();
  if (!sb) throw new Error('Sign in first');
  const { error } = await sb.rpc('create_family', { family_name: name });
  if (error) {
    // pressed again after it was made and the answer was lost: it is there
    await loadFamily().catch(() => {});
    if (!store.get().cloud.familyId) throw error;
  } else await loadFamily().catch(() => (require('./sync') as typeof import('./sync')).requestBackup()); // made: a sync fetches it, and keeps trying
}

export async function joinFamily(code: string) {
  const sb = await cloud();
  if (!sb) throw new Error('Sign in first');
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

export async function deleteAccountRemote() {
  const sb = await cloud();
  if (!sb) return;
  const { data: u } = await sb.auth.getUser();
  if (u.user) await removeAllPhotos(sb, u.user.id);
  const { error } = await sb.rpc('delete_my_account');
  if (error) throw error;
  await endSession(sb).catch(() => {});
}

/** Remove every photo under photos/<uid>/<discoveryId>/ via the Storage API. */
async function removeAllPhotos(sb: NonNullable<Awaited<ReturnType<typeof cloud>>>, uid: string) {
  const bucket = sb.storage.from('photos');
  const { data: folders, error } = await bucket.list(uid, { limit: 1000 });
  if (error || !folders) return;
  for (const f of folders) {
    const { data: files } = await bucket.list(`${uid}/${f.name}`, { limit: 1000 });
    const paths = (files ?? []).map((x) => `${uid}/${f.name}/${x.name}`);
    if (paths.length) await bucket.remove(paths);
  }
}
