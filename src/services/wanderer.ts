import { Platform } from 'react-native';
import { BILLING, BillingProvider, providerFor } from '../config/billing';
import { STORE } from '../config/release';
import { BuyResult, Entitlement, NO_WANDERER, Plan, PlanId, hasWanderer } from '../core/entitlement';
import { kvGet, kvSet } from '../data/db';
import { store, useApp } from '../state/store';
import { practice } from './billing/practice';
import type { Seller } from './billing/types';

/**
 * Wanderer, the paid plan: who has it, and buying it. Who sells it depends on the build
 * (config/billing.ts). Nothing is on sale yet: no build carries a store key.
 *
 * The last known answer is kept on the phone, so opening the app never waits for a shop and the
 * features work out of reception. A shop that fails to answer never takes anything away.
 */
const KEY = 'wanderer:entitlement';

export const provider = (): BillingProvider => providerFor(Platform.OS);
const seller = (): Seller | null => {
  const p = provider();
  return p === 'revenuecat' ? (require('./billing/revenuecat') as typeof import('./billing/revenuecat')).revenuecat
    : p === 'practice' ? practice : null;
};
/** Can Wanderer be bought in this build? If not, it isn't named: its parts are simply in the app. */
export const forSale = () => provider() !== 'none';
export const storeName = () => (provider() === 'practice' ? 'the practice store' : Platform.OS === 'ios' ? 'the App Store' : 'Google Play');

type Who = { wandererPreview: boolean; entitlement: Entitlement | null; me: { id: string }; cloud: { signedIn: boolean } };
export const accountOf = (s: Pick<Who, 'me' | 'cloud'>) => (s.cloud.signedIn && s.me.id !== 'local' ? s.me.id : null);

/** Open to everyone when this build has no shop: never lock something nobody can buy. */
export function wandererOn(s: Who, now = Date.now(), p = provider()): boolean {
  if (p === 'none') return true;
  return (!STORE && s.wandererPreview) || hasWanderer(s.entitlement, now, accountOf(s));
}

export const useWanderer = (): boolean => useApp((s) => wandererOn(s));
export const useEntitlement = (): Entitlement => useApp((s) => s.entitlement) ?? NO_WANDERER;

/** Test builds only: every Wanderer feature without the practice store. */
export async function setWandererPreview(on: boolean) {
  store.set({ wandererPreview: on });
  await kvSet('wanderer:preview', on);
}

/** The stored answer; part of opening the app, so no network. */
export async function loadEntitlement() {
  store.set({ entitlement: await kvGet<Entitlement | null>(KEY, null) });
}

const keep = (e: Entitlement) => { store.set({ entitlement: e }); kvSet(KEY, e).catch(() => {}); };

let running: Promise<void> | null = null;
let known: string | null = null;
let following = false;

/** Start the shop in the background and follow sign-in and sign-out. Safe to call again (after a failure, or on resume). */
export function startWanderer(): Promise<void> {
  const s = seller();
  if (!s) return Promise.resolve();
  if (!following) {
    following = true;
    store.subscribe(() => { if (running && accountOf(store.get()) !== known) follow(s); });
  }
  known = accountOf(store.get());
  running ??= s.start(known, keep).catch((e) => { running = null; throw e; });
  return running.catch(() => {});
}

function follow(s: Seller) {
  const a = accountOf(store.get());
  known = a;
  running = (running ?? Promise.resolve()).then(() => s.setAccount(a)).then((e) => { if (known === a) keep(e); }).catch(() => {});
}

export async function plans(): Promise<Plan[]> {
  const s = seller();
  if (!s) return [];
  await startWanderer();
  return s.plans();
}

let buying = false;
/** One purchase at a time, however often the button is pressed. */
export async function buyWanderer(plan: PlanId): Promise<BuyResult> {
  const s = seller();
  if (!s) return { kind: 'failed', reason: 'Wanderer isn’t on sale in this version.' };
  if (buying) return { kind: 'cancelled' };
  buying = true;
  try {
    await startWanderer();
    const now = store.get();
    const has = hasWanderer(now.entitlement, Date.now(), accountOf(now)) ? now.entitlement!.plan : null;
    const r = await s.buy(plan, has);
    if (r.kind === 'bought') keep(r.entitlement);
    return r;
  } catch { return { kind: 'failed', reason: 'The store didn’t answer. If you were charged, tap Restore purchases.' }; } finally { buying = false; }
}

/** true = this person has Wanderer after asking. Throws when the store can't be reached. */
export async function restoreWanderer(): Promise<boolean> {
  const s = seller();
  if (!s) return false;
  await startWanderer();
  const e = await s.restore();
  keep(e);
  return hasWanderer(e, Date.now(), accountOf(store.get()));
}

/** On coming back to the app: renewals, cancellations and refunds made elsewhere. */
export async function refreshWanderer(): Promise<void> {
  const s = seller();
  if (!s) return;
  await startWanderer();
  await s.refresh().then(keep).catch(() => {});
}

export interface WandererFeature { icon: string; title: string; text: string; route: string }

/** What Wanderer adds. Only things that work today: nothing planned is listed as a reason to pay. */
export const WANDERER_FEATURES: WandererFeature[] = [
  { icon: 'sparkles', title: 'Adventure Planner', text: 'Say how long you have and what you feel like: coast, lookouts, waterfalls, bush, a picnic. It plans a loop of real places at the right distance, favouring roads you’ve never driven.', route: '/plan' },
  { icon: 'analytics', title: 'Exploration insights', text: 'New road against familiar road, month by month, your favourite day to explore and the towns you know best.', route: '/insights' },
  { icon: 'images', title: 'Story recaps', text: 'Each month and year told back as an illustrated story, with your biggest trip, your photos and your stamps.', route: '/memories' },
  { icon: 'trophy', title: 'Custom challenges', text: 'Make your own: stop at three waterfalls, walk 20 km, explore 30 new streets. Name it and set a time limit.', route: '/challenge-new' },
  { icon: 'cloud-download', title: 'Offline discovery packs', text: 'Offline areas also save the places worth exploring there, so Nearby works without reception.', route: '/offline' },
];

/** Test builds only: ideas that aren't built. */
export const PLANNED_FEATURES = ['Map themes and trip colours', 'More photo backup'];

/** Free forever: the core of the app is never behind the paywall. */
export const FREE_FEATURES = [
  'Recording, manual and automatic',
  'Your explored-roads map and full history',
  'Wander mode and unfamiliar roads',
  'Nearby places, scenic drives and Want to go',
  'Discoveries with photos and notes, and My Pins',
  'Adventure Passport stamps and starter challenges',
  'Trip tags, so you can see what your trips were for',
  'Family sharing and both widgets',
  'Export and delete your data, always',
];
export { BILLING };
