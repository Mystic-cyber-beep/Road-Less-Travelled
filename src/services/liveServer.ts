import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { LIVE_TEST } from '../config/liveTest';
import { kvGet, kvSet } from '../data/db';
import { store } from '../state/store';
import { cloud } from './cloud';

/**
 * Which server live sharing talks to. Normally the family's own (cloud.ts). In a private live-test build it
 * is a separate one, with its own connection, its own test sign-in and its own stored key. The two never
 * mix: sharing never falls back to the family's server, and this connection refuses anything that isn't
 * sharing, so a journey, account or backup has no way through it.
 */
const TOKEN = 'rlt-live-test-auth', WHO = 'live:tester';
const ALLOWED = /^\/(rest\/v1\/rpc\/live_[a-z_]+|auth\/v1\/(token|user|logout))$/;

let client: SupabaseClient | null = null;
let tester: string | null = null;

const onlySharing: typeof fetch = async (input, init) => {
  const u = new URL(typeof input === 'string' ? input : (input as any).url ?? String(input));
  if (`${u.protocol}//${u.host}` !== LIVE_TEST!.url || !ALLOWED.test(u.pathname)) throw new Error('live_not_allowed');
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 12_000);
  try { return await fetch(input, { ...init, signal: stop.signal }); } finally { clearTimeout(timer); }
};
function testClient(): SupabaseClient {
  return (client ??= createClient(LIVE_TEST!.url, LIVE_TEST!.key, {
    auth: { storage: AsyncStorage, storageKey: TOKEN, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
    global: { fetch: onlySharing },
  }));
}

/** The connection live sharing uses, or null when nobody is signed in to it. */
export async function liveClient(): Promise<SupabaseClient | null> {
  if (!LIVE_TEST) return cloud();
  return tester ? testClient() : null;
}
/** Once at the start: who is the tester on this phone? A phone back on a normal build forgets it. */
export async function loadTester(): Promise<string | null> {
  if (LIVE_TEST) tester = await kvGet<string | null>(WHO, null);
  else if (await kvGet<string | null>(WHO, null)) { await AsyncStorage.removeItem(TOKEN); await kvSet(WHO, null); }
  return tester;
}
const DEVICE = 'rlt-live-phone';
let device: Promise<string> | null = null;
/**
 * This phone, to the sharing server: a random value, so that a share belongs to the phone it was started on and not to
 * everybody signed in to the account. Kept where the phone keeps its secrets (not in a backup, never on another phone), never
 * shown and never sent anywhere else. If it can't be kept, nothing is shared.
 */
export function thisPhone(): Promise<string> {
  return (device ??= (async () => {
    const S = require('expo-secure-store') as typeof import('expo-secure-store'), C = require('expo-crypto') as typeof import('expo-crypto');
    const had = await S.getItemAsync(DEVICE);
    if (had && /^[0-9a-f]{64}$/.test(had)) return had;
    const made = Array.from(C.getRandomBytes(32), (b) => b.toString(16).padStart(2, '0')).join('');
    await S.setItemAsync(DEVICE, made, { keychainAccessible: S.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
    return made;
  })().catch(() => { device = null; throw new Error('live_device'); }));
}
export const testerName = () => tester;
export const liveSignedIn = () => (LIVE_TEST ? !!tester : store.get().cloud.signedIn);

/** Test accounts are made by hand on the test server: a made-up name and a password. Nothing is emailed, and nobody can sign up. */
export async function testerSignIn(name: string, password: string): Promise<void> {
  if (!LIVE_TEST) throw new Error('live_off');
  const id = name.trim().toLowerCase().replace(/@.*$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const { error } = await testClient().auth.signInWithPassword({ email: `${id}@example.com`, password: password.trim() });
  if (error) throw new Error(/invalid/i.test(error.message) ? 'live_wrong_sign_in' : error.message);
  const words = id.replace(/-/g, ' ');
  tester = words.charAt(0).toUpperCase() + words.slice(1);
  await kvSet(WHO, tester);
}
export async function testerSignOut(): Promise<void> {
  if (!LIVE_TEST) return;
  await testClient().auth.signOut().catch(() => {});
  await AsyncStorage.removeItem(TOKEN);
  tester = null;
  await kvSet(WHO, null);
}
