import { lookAtTiles } from './mapTiles';
import { mendStored } from './photoMend';
import { PurposePrefs, applyPurposePrefs } from '../core/purpose';
import NetInfo from '@react-native-community/netinfo';
import { AppState as RNAppState } from 'react-native';
import { bounded } from '../core/bounded';
import { settleOwnerless } from '../data/accountThings';
import { getDb, inTransaction, kvGet, kvSet, onlyNew, retryOpening } from '../data/db';
import { deletionLeft, deletionWaiting, photosGone } from '../data/deleting';
import { AppState, bumpData, DEFAULT_ME, Me, Member, store, toast } from '../state/store';
import { NEW_PALETTE, setUnits } from '../theme';
import { openingView } from '../state/mapState';
import { initCloud } from './cloud';
import { askOwnerlessSoon } from './ownerless';
import { processPending } from './processing';
import { KEEP_ONLINE } from '../config/release';
import { fullSync } from './sync';
import { hydrateRecording, repairStrandedJourneys, reviveRecording, refreshLive } from './tracking';
import { asMapPref } from './mapStyle';
import { resumeRegionProgress } from './offline';
import { ensureAutoTrack, loadAutoTrack, walksForEarlier } from './autoTrack';
import { updateWidgetsSoon } from './widgets';
import { faultKind, note } from './incidents';
import { notePhase, startTrace } from './diagnostics';

let opening: Promise<void> | null = null;
let served = false;

const phase = (name: string) => {
  notePhase(name);
  if (!store.get().ready) store.set({ boot: { ...store.get().boot, phase: name } });
};

/** Everything asked over the network goes through `onlyNew` (data/db.ts). */
let asking = false;
/**
 * Open the app. Only what is stored on the phone is needed to show it; the location service, the
 * network, maps and repairs all follow afterwards and can't hold it up. If the storage itself fails
 * or doesn't answer, `store.boot.error` is set and the opening screen offers to try again: nothing
 * is ever reset or replaced with an empty start.
 */
export function bootstrap(): Promise<void> {
  if (store.get().ready) return Promise.resolve();
  if (!asking && typeof globalThis.fetch === 'function') { asking = true; globalThis.fetch = onlyNew(globalThis.fetch.bind(globalThis)) as typeof fetch; }
  opening ??= (async () => {
    startTrace();
    store.set({ boot: { phase: 'opening', error: null } });
    sayDeleting();
    const r = await bounded(hydrate, 12_000);
    if (r.state === 'done') return;
    const why = r.state === 'late' ? 'took too long' : String((r.error as any)?.message ?? r.error).slice(0, 160);
    notePhase(`opening failed: ${r.state === 'late' ? 'late' : 'error'}`);
    note('open-failed', { d: r.state === 'late' ? 'took too long' : faultKind(r.error) });
    await sayDeleting();
    // it may still finish by itself (hydrate then opens the app); meanwhile, say so
    if (!store.get().ready) store.set({ boot: { ...store.get().boot, error: why } });
  })().finally(() => { opening = null; });
  return opening;
}

/** The opening screen says "your journeys are safe", which isn't so while "Delete everything" is still to be finished. */
async function sayDeleting() {
  const r = await bounded(deletionWaiting, 1000);
  if (!store.get().ready) store.set({ boot: { ...store.get().boot, deleting: r.state === 'done' && r.value } });
}

export function retryBootstrap(): Promise<void> {
  retryOpening();
  return bootstrap();
}

/**
 * The colours to open in. Never chosen: Forest for anyone who already had the app (it is what they know), Gulf for
 * somebody brand new, and written down at once, so finishing the first pages doesn't change it.
 */
export async function startingPalette(onboarded: boolean): Promise<AppState['palette']> {
  const chosen = await kvGet<AppState['palette'] | null>('palette', null);
  if (chosen || onboarded) return chosen ?? 'forest';
  await kvSet('palette', NEW_PALETTE).catch(() => {});
  return NEW_PALETTE;
}

/**
 * Light or dark, as chosen. Never chosen: light, whatever the phone does (it used to follow the phone). Somebody who chose Light
 * before maps had their own night keeps the day map that came with it, until they choose again.
 */
export async function startingTheme(): Promise<Pick<AppState, 'themePref' | 'nightMap'>> {
  const chosen = await kvGet<AppState['themePref'] | null>('theme', null);
  return { themePref: chosen ?? 'light', nightMap: chosen !== 'light' || await kvGet<boolean>('theme:nightMap', false) };
}

async function hydrate() {
  phase('opening your saved data');
  await getDb();
  await require('./photoHome').followPhotos().catch(() => {}); // before anything reads a saved photo's address
  phase('loading settings');
  const me = await kvGet<Me>('me', DEFAULT_ME);
  const onboarded = await kvGet<boolean>('onboarded', false);
  const { themePref, nightMap } = await startingTheme();
  const palette = await startingPalette(onboarded);
  const mapPref = asMapPref(await kvGet<unknown>('mapPref', 'auto'));
  const settings = { ...store.get().settings, ...(await kvGet<Partial<AppState['settings']>>('settings', {})) };
  const showUnexplored = await kvGet<boolean>('showUnexplored', true);
  const wandererPreview = await kvGet<boolean>('wanderer:preview', false);
  await require('./wanderer').loadEntitlement().catch(() => {}); // never a reason not to open
  await require('./mapTiles').loadTilesAt().catch(() => {}); // before a map opens, and never after
  await require('./posterMap').loadPoster().catch(() => {}); // before a map opens, so it never changes looks as it does (nothing at all with the switch off)
  const kept: PurposePrefs = { workPrivate: true, ...(await kvGet<PurposePrefs>('purpose:prefs', {})) };
  const purposePrefs = await (require('./journal') as typeof import('./journal')).settleWork(kept).catch(() => kept);
  applyPurposePrefs(purposePrefs);
  const db = await getDb();
  const members = (await db.getAllAsync<any>('SELECT * FROM members')).map(
    (m): Member => ({ userId: m.user_id, name: m.name, color: m.color, emoji: m.emoji, sharing: !!m.sharing }),
  );
  setUnits(settings.units ?? 'auto');
  await openingView(me.id);
  if (store.get().ready) return; // an earlier, slower attempt got there first
  store.set({ me, onboarded, themePref, nightMap, palette, mapPref, settings, members, showUnexplored, wandererPreview, purposePrefs });
  await loadAutoTrack();
  phase('checking for a trip in progress');
  await hydrateRecording();
  (require('./autoTrack') as typeof import('./autoTrack')).watchFromOpening(); // not waited for: nothing here depends on it
  if (store.get().ready) return;
  store.set({ ready: true, boot: { phase: 'ready', error: null } });
  notePhase('ready (tabs shown)');
  note('opened');
  if (deletionLeft()) toast('Your things weren’t deleted, because the app has been used since. If you still want to, press Delete again in Privacy.', 'alert-circle');
  else if (photosGone()) toast('The photos that were still to be deleted are gone now.', 'trash');
  if (served) return;
  served = true;
  startServices(me, db).catch((e) => console.warn('[start]', String(e)));
}

/** Everything that isn't needed to show the app. */
async function startServices(me: Me, db: Awaited<ReturnType<typeof getDb>>) {
  // when the app comes back to the front (first, so nothing below can keep these from being set up)
  listen();
  await bounded(reviveRecording, 15_000);
  notePhase('recording restored');
  await repairStrandedJourneys().catch(() => {});
  // once, in the background: journeys whose times don't cover their own fixes ("15 km in 0 min"),
  // widened to the fixes with the originals kept (reversible). Never blocks start-up.
  setTimeout(() => {
    (async () => {
      const { kvGet: get, kvSet: set } = require('../data/db') as typeof import('../data/db');
      if (await get<boolean>('repair:journeyTimes:v1', false)) return;
      const r = await require('./tracking').repairJourneyTimes();
      await set('repair:journeyTimes:v1', true);
      if (r.fixed || r.overlapping) await require('./autoTrack').logAuto('repaired', `${r.fixed} journey times fixed from their own fixes · ${r.overlapping} overlapping pairs kept as they are`).catch(() => {});
      if (r.fixed) require('../state/store').bumpData();
    })().catch(() => {});
  }, 8000);
  // driving time for journeys from before it was measured, worked out from their own fixes
  // (and, once, for trips whose paused time had been counted as driving or stopped)
  setTimeout(() => {
    (async () => {
      const times = require('./driveTimes') as typeof import('./driveTimes');
      for (const work of [times.backfillDriveTimes, times.recountPausedTimes]) work().then((n) => { if (n) require('../state/store').bumpData(); }).catch(() => {});
    })().catch(() => {});
  }, 10_000);
  setTimeout(() => lookAtTiles(), 20_000); // the opening has the network first
  // journeys recorded in the background before the account had loaded belong to this phone's account
  await ownWaiting(db, me.id);
  askOwnerlessSoon();
  // My Pins: its tables, and the Want to go list brought into the "Want to go" board (once per entry)
  require('./pins').initPins().catch((e: unknown) => console.warn('[pins] init', String(e)));
  if (KEEP_ONLINE) (require('./keepOnline') as typeof import('./keepOnline')).watchKept();
  ensureAutoTrack().then(walksForEarlier).catch(() => {});
  require('./stepDays').syncStepDays();
  // widgets refresh a little after opening, so the first screens and taps come first
  updateWidgetsSoon(4000);

  initCloud()
    .then(() => afterConnect())
    .catch(() => {})
    // after the account is known, so a purchase is never first looked up under the wrong one
    .then(() => (require('./wanderer') as typeof import('./wanderer')).startWanderer())
    .catch(() => {});
  // When reception returns: process journeys recorded offline, then back up.
  NetInfo.addEventListener((s) => {
    if (s.isConnected && s.isInternetReachable !== false) afterConnect();
  });
  require('./dataExport').clearOldExports(86400_000).catch(() => {}); // export files hold private places and photos
  require('./workReport').clearCopies(); // and a work report can name clients. Also after "Delete everything" was cut short
  resumeRegionProgress().catch(() => {});
  setTimeout(() => mendStored().catch(() => {}), 15_000); // off until Kara agrees: then it does nothing (photoMend.ts)
  // emulator screenshot builds only (no-op everywhere else; see sampleData.ts)
  if (process.env.EXPO_PUBLIC_SAMPLE_DATA === '1' && process.env.EXPO_PUBLIC_STORE !== '1') require('./sampleData').seedSampleData().catch(() => {});
}

/** What was made before the account was known, once it is. */
export async function ownWaiting(db: Awaited<ReturnType<typeof getDb>>, me: string) {
  if (me === 'local') return;
  for (const t of ['journeys', 'discoveries']) await db.runAsync(`UPDATE ${t} SET user_id = ?, synced = 0 WHERE user_id = 'local'`, me).catch(() => {});
  // an older version left adventures and stops made before signing in without an owner, and so unseen
  await inTransaction(() => settleOwnerless(db, me)).catch(() => {});
}

function listen() {
  RNAppState.addEventListener('change', (s) => {
    if (s === 'active') {
      notePhase('resumed');
      refreshLive().catch(() => {});
      require('./stepDays').syncStepDays();
      require('./autoTrack').checkAutoIdle().catch(() => {});
      require('./tracking').finishIfStopped().catch(() => {});
      // opening the app is the moment Android allows starting the watcher again, if it was closed
      ensureAutoTrack().then(walksForEarlier).catch(() => {});
      require('./wanderer').refreshWanderer().catch(() => {});
      afterConnect();
    }
    // leaving the app (usually to the home screen): bring the widgets up to date, with a fresh
    // map if the last one is more than 15 minutes old (roads may have loaded since)
    if (s === 'background') require('./widgets').refreshWidgetsOnLeave();
  });
}

let lastConnect = 0;
async function afterConnect() {
  if (Date.now() - lastConnect < 30_000) return;
  lastConnect = Date.now();
  const net = await NetInfo.fetch();
  if (!net.isConnected) return;
  await processPending().catch(() => {});
  if (store.get().cloud.signedIn) await fullSync().catch(() => {});
}

export async function savePrefs(patch: Partial<Pick<AppState, 'themePref' | 'palette' | 'mapPref' | 'settings' | 'showUnexplored'>>) {
  const unitsChanged = !!patch.settings && patch.settings.units !== store.get().settings.units;
  if (patch.settings) setUnits(patch.settings.units ?? 'auto');
  store.set(patch.themePref ? { ...patch, nightMap: true } : patch);
  if (unitsChanged) {
    bumpData(); // re-render every distance on screen
    updateWidgetsSoon(300);
  }
  if (patch.themePref) { await kvSet('theme:nightMap', true); await kvSet('theme', patch.themePref); }
  if (patch.palette) await kvSet('palette', patch.palette);
  if (patch.mapPref) {
    await kvSet('mapPref', patch.mapPref);
    updateWidgetsSoon(300); // their little map follows the same choice
  }
  if (patch.settings) await kvSet('settings', patch.settings);
  if (patch.showUnexplored !== undefined) await kvSet('showUnexplored', patch.showUnexplored);
}

export async function saveMe(patch: Partial<Me>) {
  const was = store.get().me, me = { ...was, ...patch };
  const fields = (['name', 'color', 'emoji', 'shareHistory'] as const).filter((f) => f in patch && patch[f] !== was[f]);
  const noted = me.id !== 'local' && fields.length ? (require('./cloud') as typeof import('./cloud')).chosen(me.id, fields) : null;
  store.set({ me });
  await noted;
  await kvSet('me', store.get().me); // as it is now: pressed twice quickly, the first must not be stored last
  // the widget map is drawn in your road colour
  if (patch.color) updateWidgetsSoon(500, true);
  if (store.get().cloud.signedIn) {
    const { pushProfile } = require('./cloud');
    pushProfile().catch(() => {});
  }
}
