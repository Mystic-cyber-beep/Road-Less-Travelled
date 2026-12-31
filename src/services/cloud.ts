import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { Alert, AppState as RNAppState } from 'react-native';
import { getDb, kvGet, kvSet, inTransaction } from '../data/db';
import { bringBack, removeFamilyRoads, setAside } from '../data/otherAccounts';
import { adoptWaiting } from '../data/waitingDeletes';
import { BUILT_IN_SERVER } from '../config/server';
import { AUTH_URL, INVITE_URL } from '../config/links';
import { clearPendingInvite, getPendingInvite } from './invite';
import { forgetWhere } from '../state/forget';
import { DEFAULT_ME, Me, setCloud, store, toast } from '../state/store';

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
  // the app was closed halfway through signing in: finished now, or not at all. Never as whoever was here before
  if (who && !here(who.id)) await settleIn(who.id, who.email).catch((e) => setCloud({ signedIn: false, email: null, error: e?.message ?? String(e) }));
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
async function adoptUser(uid: string, next: Me) {
  const me = store.get().me;
  if (me.id === uid) { store.set({ me: next }); await kvSet('me', next); return; }
  if (me.id !== 'local') await kvSet(WAS(me.id), me.shareHistory);
  const db = await getDb();
  await inTransaction(async () => {
    if (me.id !== 'local') {
      // what the one before saw of this account, as family, is only a copy: left lit, it would undo what was deleted here and not sent
      await setAside(db, me.id);
      const copies = await db.runAsync('DELETE FROM explored WHERE user_id = ?', uid);
      // an older version may have kept only the copies: everything of this account's is fetched again, even if the first try fails
      if (copies.changes) await db.runAsync('DELETE FROM kv WHERE k = ?', `restored:${uid}`);
    }
    for (const t of ['journeys', 'discoveries']) await db.runAsync(`UPDATE ${t} SET user_id = ?, synced = 0 WHERE user_id = 'local'`, uid);
    await db.runAsync(`UPDATE OR REPLACE explored SET user_id = ?, synced = 0 WHERE user_id = 'local'`, uid);
    await db.runAsync(`UPDATE OR REPLACE place_visits SET user_id = ?, synced = 0 WHERE user_id = 'local'`, uid);
    await adoptWaiting(db, uid);
    await bringBack(db, uid);
    await setAside(db, uid); // whoever used the app here before: theirs, and not for this account to see
  });
  const ach = await kvGet<Record<string, number>>('achievements:local', {});
  if (Object.keys(ach).length) await kvSet(`achievements:${uid}`, { ...(await kvGet(`achievements:${uid}`, {})), ...ach });
  store.set({ me: next }); // all of it at once: closed in between, the one before's name would be sent as theirs
  if (me.id !== 'local') forgetWhere(); // a phone used without an account until now is still the same person's
  await kvSet('me', next);
}

export async function signUp(email: string, password: string): Promise<{ needsConfirm: boolean }> {
  const sb = await cloud();
  if (!sb) throw new Error('Cloud backup is not set up yet.');
  // the confirmation email (if the server sends one) opens the app via the family web page
  const { data, error } = await sb.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: AUTH_URL } });
  if (error) throw error;
  if (data.session) await afterSignIn(data.session.user.id, data.session.user.email ?? email, 'Your account is made, but signing in couldn’t finish: the server didn’t answer. Sign in with your email and password in a little while.');
  return { needsConfirm: !data.session };
}

export async function signIn(email: string, password: string) {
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
const AGREED = (uid: string) => `profile:agreed:${uid}`, WAS = (uid: string) => `profile:was:${uid}`;
const sharing = async (uid: string, there: boolean, here: boolean) => here && (there || (await kvGet<boolean | null>(AGREED(uid), null)) === false);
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
  const me = store.get().me, same = me.id === uid || me.id === 'local';
  const here = same ? me.shareHistory : await kvGet<boolean>(WAS(uid), true);
  const next: Me = prof
    ? { id: uid, name: prof.display_name, color: prof.color, emoji: prof.emoji ?? '🚗', shareHistory: await sharing(uid, prof.share_history, here) }
    // a new account on a phone somebody else's was used on: it doesn't start with their name
    : same ? { ...me, id: uid } : { ...DEFAULT_ME, id: uid, shareHistory: me.shareHistory && DEFAULT_ME.shareHistory };
  await adoptUser(uid, next);
  if (prof) { store.set({ onboarded: true }); await kvSet('onboarded', true); }
  setCloud({ signedIn: true, email, error: null });
}

async function afterSignIn(uid: string, email: string, unfinished?: string) {
  try { await settleIn(uid, email); } catch (e) {
    await endSession((await cloud())!).catch(() => {});
    if (store.get().cloud.signedIn) forgetWhere(); // a link opened while somebody was signed in
    setCloud({ signedIn: false, email: null });
    throw unfinished ? new Error(unfinished) : e;
  }
  const { fullSync } = require('./sync');
  await fullSync({ restore: true }); // sends the profile first
  await joinPendingInvite();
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
    if (!e?.code) return null; // no answer: tried again when the app is next opened or signed in to
    // a wrong or replaced code: drop it so it doesn't fail on every sign-in; the Family screen
    // still lets them type a new one
    await clearPendingInvite();
    setCloud({ error: `Couldn’t join the family: ${e?.message ?? e}` });
    return null;
  }
}

/** Sign-in from the link in a confirmation or password email (tokens arrive in the link's #fragment). */
export async function signInFromEmailLink(p: Record<string, string>): Promise<'signed-in' | 'error'> {
  const sb = await cloud();
  if (!sb || !p.access_token || !p.refresh_token) return 'error';
  const { data, error } = await sb.auth.setSession({ access_token: p.access_token, refresh_token: p.refresh_token });
  if (error || !data.session) return 'error';
  await afterSignIn(data.session.user.id, data.session.user.email ?? '');
  return 'signed-in';
}

export async function signOut() {
  forgetWhere();
  // nobody is left able to see you after you sign out
  await (require('./live') as typeof import('./live')).stopAll().catch(() => {});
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
  const there = (await readProfile(uid))?.share_history;
  const share = there === undefined ? store.get().me.shareHistory : await sharing(uid, there, store.get().me.shareHistory);
  let me = store.get().me;
  if (me.id !== uid) return;
  if (me.shareHistory && !share) { me = { ...me, shareHistory: false }; store.set({ me }); await kvSet('me', me); } // turned off on another phone
  const { error } = await sb.from('profiles').upsert({
    id: uid, display_name: me.name || 'Explorer', color: me.color, emoji: me.emoji, updated_at: new Date().toISOString(),
    ...(me.shareHistory === there ? {} : { share_history: me.shareHistory }),
  });
  if (error) throw error;
  await kvSet(AGREED(uid), me.shareHistory);
}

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
  store.set({ me });
  await kvSet('me', me);
  await pushProfile();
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

export async function deleteAccountRemote() {
  const sb = await cloud();
  if (!sb) return;
  // from this phone, not asked of the server: if an earlier try worked and only its answer was lost, the account is gone
  const uid = await currentUserId();
  if (!uid) throw new Error('Nothing was deleted. Sign in again first, so we know it’s your account.');
  try {
    await removeAllPhotos(sb, uid);
  } catch {
    throw new Error('Your account hasn’t been deleted. We couldn’t remove all your photos from our server, so we stopped there. Some may already be gone from your backup; nothing more was deleted, and everything on this phone is still here.\n\nCheck your connection and try again. It carries on where it stopped.');
  }
  const { error } = await sb.rpc('delete_my_account').then((r) => r, (e) => ({ error: e }));
  if (error) throw new Error('We couldn’t finish deleting your account. Your photos are gone from our server; everything on this phone is still here.\n\nCheck your connection and try again. It carries on where it stopped.');
  await endSession(sb).catch(() => {});
}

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
  // looked at again until none is left: a file the server didn't remove, or a backup that was still sending one
  for (let before = Infinity; ;) {
    const left = await inside(uid);
    if (!left.length) return;
    if (left.length >= before) throw new Error('photos left');
    before = left.length;
    for (let i = 0; i < left.length; i += 200) {
      const { error } = await bucket.remove(left.slice(i, i + 200));
      if (error) throw error;
    }
  }
}
