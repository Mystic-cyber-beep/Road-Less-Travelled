import { PurposePrefs, applyPurposePrefs } from '../core/purpose';
import NetInfo from '@react-native-community/netinfo';
import { AppState as RNAppState } from 'react-native';
import { getDb, kvGet, kvSet } from '../data/db';
import { AppState, bumpData, DEFAULT_ME, Me, Member, store } from '../state/store';
import { setUnits } from '../theme';
import { mapState } from '../state/mapState';
import { initCloud } from './cloud';
import { processPending } from './processing';
import { fullSync } from './sync';
import { repairStrandedJourneys, restoreRecording, refreshLive } from './tracking';
import { resumeRegionProgress } from './offline';
import { ensureAutoTrack, loadAutoTrack } from './autoTrack';
import { updateWidgetsSoon } from './widgets';
import { notePhase, startTrace, watchStalls } from './diagnostics';

let started = false;

/** Load persisted state, restore an in-progress recording, and start background sync. */
export async function bootstrap() {
  if (started) return;
  started = true;
  startTrace();
  notePhase('bootstrap start');
  const me = await kvGet<Me>('me', DEFAULT_ME);
  const onboarded = await kvGet<boolean>('onboarded', false);
  const themePref = await kvGet<AppState['themePref']>('theme', 'system');
  const palette = await kvGet<AppState['palette']>('palette', 'forest');
  const settings = { ...store.get().settings, ...(await kvGet<Partial<AppState['settings']>>('settings', {})) };
  const showUnexplored = await kvGet<boolean>('showUnexplored', true);
  const wandererPreview = await kvGet<boolean>('wanderer:preview', false);
  const purposePrefs = { workPrivate: true, ...(await kvGet<PurposePrefs>('purpose:prefs', {})) };
  applyPurposePrefs(purposePrefs);
  const db = await getDb();
  notePhase('settings loaded');
  const members = (await db.getAllAsync<any>('SELECT * FROM members')).map(
    (m): Member => ({ userId: m.user_id, name: m.name, color: m.color, emoji: m.emoji, sharing: !!m.sharing }),
  );
  setUnits(settings.units ?? 'auto');
  const view = await kvGet<{ center: [number, number]; zoom: number } | null>('mapView', null);
  if (view && view.zoom >= 5) Object.assign(mapState, view);
  else {
    // No saved view, or one zoomed out to a continent: start near the latest explored road.
    const last = await (await getDb()).getFirstAsync<{ lon1: number; lat1: number }>('SELECT lon1, lat1 FROM explored ORDER BY last_at DESC LIMIT 1').catch(() => null);
    if (last) Object.assign(mapState, { center: [last.lon1, last.lat1], zoom: 10.5 });
  }
  store.set({ me, onboarded, themePref, palette, settings, members, showUnexplored, wandererPreview, purposePrefs });
  await loadAutoTrack().catch(() => {});
  await restoreRecording().catch(() => {});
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
  setTimeout(() => { require('./driveTimes').backfillDriveTimes().then((n: number) => { if (n) require('../state/store').bumpData(); }).catch(() => {}); }, 10_000);
  // journeys recorded in the background before the account had loaded belong to this phone's account
  if (me.id !== 'local') {
    for (const t of ['journeys', 'discoveries']) await db.runAsync(`UPDATE ${t} SET user_id = ?, synced = 0 WHERE user_id = 'local'`, me.id).catch(() => {});
  }
  store.set({ ready: true });
  // My Pins: its tables, and the Want to go list brought into the "Want to go" board (once per entry)
  require('./pins').initPins().catch((e: unknown) => console.warn('[pins] init', String(e)));
  notePhase('ready (tabs shown)');
  ensureAutoTrack().catch(() => {});
  // widgets refresh a little after opening, so the first screens and taps come first
  updateWidgetsSoon(4000);

  initCloud()
    .then(() => afterConnect())
    .catch(() => {});
  resumeRegionProgress().catch(() => {});
  // emulator screenshot builds only (no-op everywhere else; see sampleData.ts)
  if (process.env.EXPO_PUBLIC_SAMPLE_DATA === '1') require('./sampleData').seedSampleData().catch(() => {});

  // When reception returns: process journeys recorded offline, then back up.
  NetInfo.addEventListener((s) => {
    if (s.isConnected && s.isInternetReachable !== false) afterConnect();
  });
  RNAppState.addEventListener('change', (s) => {
    if (s === 'active') {
      notePhase('resumed');
      watchStalls(60_000);
      refreshLive().catch(() => {});
      require('./autoTrack').checkAutoIdle().catch(() => {});
      // opening the app is the moment Android allows starting the watcher again, if it was closed
      require('./autoTrack').ensureAutoTrack().catch(() => {});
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

export async function savePrefs(patch: Partial<Pick<AppState, 'themePref' | 'palette' | 'settings' | 'showUnexplored'>>) {
  const unitsChanged = !!patch.settings && patch.settings.units !== store.get().settings.units;
  if (patch.settings) setUnits(patch.settings.units ?? 'auto');
  store.set(patch);
  if (unitsChanged) {
    bumpData(); // re-render every distance on screen
    updateWidgetsSoon(300);
  }
  if (patch.themePref) await kvSet('theme', patch.themePref);
  if (patch.palette) await kvSet('palette', patch.palette);
  if (patch.settings) await kvSet('settings', patch.settings);
  if (patch.showUnexplored !== undefined) await kvSet('showUnexplored', patch.showUnexplored);
}

export async function saveMe(patch: Partial<Me>) {
  const me = { ...store.get().me, ...patch };
  store.set({ me });
  await kvSet('me', me);
  // the widget map is drawn in your road colour
  if (patch.color) updateWidgetsSoon(500, true);
  if (store.get().cloud.signedIn) {
    const { pushProfile } = require('./cloud');
    pushProfile().catch(() => {});
  }
}
