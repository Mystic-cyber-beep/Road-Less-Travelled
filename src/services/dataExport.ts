import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { decodePolyline } from '../core/geo';
import { getDb, inTransaction, kvGet, wipePersonalData } from '../data/db';
import { DEFAULT_ME, bumpData, store } from '../state/store';
import { deleteAccountRemote, signOut } from './cloud';
import { discardJourney } from './tracking';

/**
 * Everything that's yours, as one JSON object. `format` 2 added journeyPieces, savedOutings,
 * settings and purposePrefs, later unfinishedTrips; Profile › Privacy › Restore reads both 1 and 2 (dataImport.ts).
 */
export async function exportData() {
  const db = await getDb();
  const me = store.get().me;
  const journeys = await db.getAllAsync<any>('SELECT * FROM journeys WHERE user_id = ? ORDER BY started_at', me.id);
  const explored = await db.getAllAsync<any>('SELECT * FROM explored WHERE user_id = ?', me.id);
  const discoveries = await db.getAllAsync<any>('SELECT * FROM discoveries WHERE user_id = ?', me.id);
  const places = await db.getAllAsync<any>('SELECT * FROM place_visits WHERE user_id = ?', me.id);
  const data = {
    app: 'Road Less Travelled',
    format: 2,
    exportedAt: new Date().toISOString(),
    profile: { name: me.name, color: me.color, emoji: me.emoji, shareHistory: me.shareHistory },
    journeys: journeys.map((j) => ({ ...j, places: j.places ? JSON.parse(j.places) : [], route: j.route ? JSON.parse(j.route) : [], photos: JSON.parse(j.photos || '[]') })),
    exploredRoadPieces: explored,
    // trips not measured or matched to roads yet (saved without reception, say) are nothing but their points
    unfinishedTrips: await Promise.all(journeys.filter((j) => j.status !== 'complete').map(async (j) => ({
      journey_id: j.id as string,
      points: (await db.getAllAsync<any>('SELECT seg, t, lat, lon, acc, speed, heading FROM points WHERE journey_id = ? ORDER BY t', j.id)).map((p) => [p.seg, p.t, p.lat, p.lon, p.acc, p.speed, p.heading]),
    }))),
    discoveries: discoveries.map((d) => ({ ...d, photos: JSON.parse(d.photos || '[]') })),
    places,
    challenges: (await db.getAllAsync<any>('SELECT * FROM challenges WHERE user_id = ?', me.id)).map((c) => ({ ...c, spec: JSON.parse(c.spec) })),
    placeStops: await db.getAllAsync<any>('SELECT * FROM place_stops WHERE user_id = ?', me.id),
    hiddenGemSuggestions: await kvGet<any[]>('gems:test', []),
    placePhotoContributions: (await kvGet<any[]>('contrib:test', [])).map(({ local, ...rest }: any) => rest),
    journeyPieces: await db.getAllAsync<{ journey_id: string; piece_id: string }>(
      'SELECT jp.journey_id, jp.piece_id FROM journey_pieces jp JOIN journeys j ON j.id = jp.journey_id WHERE j.user_id = ?', me.id),
    savedOutings: await kvGet<any[]>('outings:saved', []),
    settings: await kvGet<Record<string, unknown> | null>('settings', null),
    purposePrefs: await kvGet<Record<string, unknown> | null>('purpose:prefs', null),
    workReport: await kvGet<Record<string, unknown> | null>('work:report', null), // notes and choices typed for work reports
    // My Pins: boards, pins, which board each pin is on, itinerary days
    // links each pin was saved from (kept privately), and shared posts still waiting for a place
    pinSourceLinks: await kvGet<Record<string, unknown>>('pins:links', {}),
    pinsToFind: await kvGet<unknown[]>('pins:pending', []),
    pinOwnCovers: await kvGet<Record<string, unknown>>('pins:covers', {}),
    pins: await (async () => { const { boards, pins, entries, days } = await require('./pins').loadPins(true); return { boards, pins, boardPins: entries, days }; })().catch(() => null),
    // trip stories: links to the journeys above, stops, typed-in legs, and which photo goes where (not the photos)
    tripStories: await (require('./tripStories') as typeof import('./tripStories')).exportStories().catch(() => null),
  };
  return { data, journeyIds: journeys.map((j) => j.id as string) };
}

/** Export everything that's yours as JSON (all data) and GPX (journeys, for other apps). */
export async function exportAll(): Promise<void> {
  const { data, journeyIds } = await exportData();
  const stamp = new Date().toISOString().slice(0, 10);
  const dir = `${FileSystem.cacheDirectory}export-${stamp}/`;
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
  const jsonPath = `${dir}road-less-travelled-${stamp}.json`;
  await FileSystem.writeAsStringAsync(jsonPath, JSON.stringify(data, null, 1));
  const gpxPath = `${dir}road-less-travelled-journeys-${stamp}.gpx`;
  await FileSystem.writeAsStringAsync(gpxPath, await journeysGpx(journeyIds));
  await Sharing.shareAsync(jsonPath, { mimeType: 'application/json', dialogTitle: 'Export your Road Less Travelled data' });
  await Sharing.shareAsync(gpxPath, { mimeType: 'application/gpx+xml', dialogTitle: 'Export your journeys (GPX)' });
}

const esc = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!);

export async function journeysGpx(ids: string[]): Promise<string> {
  const db = await getDb();
  let out = '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Road Less Travelled" xmlns="http://www.topografix.com/GPX/1/1">\n';
  for (const id of ids) {
    const j = await db.getFirstAsync<any>('SELECT * FROM journeys WHERE id = ?', id);
    if (!j) continue;
    out += `<trk><name>${esc(j.title ?? 'Journey')}</name><time>${new Date(j.started_at).toISOString()}</time>\n`;
    const pts = await db.getAllAsync<any>('SELECT seg, t, lat, lon FROM points WHERE journey_id = ? ORDER BY t', id);
    if (pts.length) {
      let seg = -1;
      for (const p of pts) {
        if (p.seg !== seg) {
          if (seg !== -1) out += '</trkseg>\n';
          out += '<trkseg>\n';
          seg = p.seg;
        }
        out += `<trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}"><time>${new Date(p.t).toISOString()}</time></trkpt>\n`;
      }
      out += '</trkseg>\n';
    } else if (j.route) {
      // restored from backup: only the simplified route is available
      for (const enc of JSON.parse(j.route) as string[]) {
        out += '<trkseg>\n' + decodePolyline(enc).map(([lon, lat]) => `<trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"/>`).join('\n') + '\n</trkseg>\n';
      }
    }
    out += '</trk>\n';
  }
  return out + '</gpx>\n';
}

export async function shareJourneyGpx(id: string, title: string) {
  const path = `${FileSystem.cacheDirectory}${title.replace(/[^\w-]+/g, '_').slice(0, 40) || 'journey'}.gpx`;
  await FileSystem.writeAsStringAsync(path, await journeysGpx([id]));
  await Sharing.shareAsync(path, { mimeType: 'application/gpx+xml' });
}

/** Delete every journey and all exploration (keeps profile and discoveries). */
export async function deleteAllJourneys() {
  const db = await getDb();
  const me = store.get().me.id;
  await discardJourney();
  const js = await db.getAllAsync<{ id: string }>('SELECT id FROM journeys WHERE user_id = ?', me);
  const ps = await db.getAllAsync<{ piece_id: string }>('SELECT piece_id FROM explored WHERE user_id = ?', me);
  for (const j of js) { await require('./tripPhotos').forgetTripPhotos(j.id); await require('./tripStories').deleteTrip(`journey:${j.id}`); }
  await require('./workReport').forgetWorkNotes().catch(() => {});
  await inTransaction(async () => {
    for (const j of js) await db.runAsync("INSERT OR IGNORE INTO pending_deletes (kind, id) VALUES ('journey', ?)", j.id);
    for (const p of ps) await db.runAsync("INSERT OR IGNORE INTO pending_deletes (kind, id) VALUES ('piece', ?)", p.piece_id);
    await db.runAsync('DELETE FROM points WHERE journey_id IN (SELECT id FROM journeys WHERE user_id = ?)', me);
    await db.runAsync('DELETE FROM journey_pieces WHERE journey_id IN (SELECT id FROM journeys WHERE user_id = ?)', me);
    await db.runAsync('DELETE FROM journeys WHERE user_id = ?', me);
    await db.runAsync('DELETE FROM explored WHERE user_id = ?', me);
    await db.runAsync('DELETE FROM place_visits WHERE user_id = ?', me);
    await db.runAsync('DELETE FROM place_stops WHERE user_id = ?', me);
  });
  bumpData();
}

/** Permanently delete the account (cloud + this phone). */
export async function deleteEverything() {
  await discardJourney();
  if (store.get().cloud.signedIn) await deleteAccountRemote();
  else await signOut().catch(() => {});
  const dir = `${FileSystem.documentDirectory}photos/`;
  await FileSystem.deleteAsync(dir, { idempotent: true }).catch(() => {});
  await wipePersonalData();
  (require('./profilePicture') as typeof import('./profilePicture')).forgetPicture();
  store.set({ entitlement: null, wandererPreview: false, me: DEFAULT_ME, members: [], onboarded: false, recording: null });
  bumpData();
}
