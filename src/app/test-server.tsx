import { Redirect, router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { T } from '../components/ui';
import { setCloudConfig, signUp } from '../services/cloud';
import { checkLive } from '../services/live';
import { getDb } from '../data/db';
import { takeTrace } from '../services/trace';
import { LonLat, encodePolyline } from '../core/geo';
import { bumpData, store } from '../state/store';

/** Emulator walkthrough only (EXPO_PUBLIC_SAMPLE_DATA): use the throwaway test server and a made-up account. */
const TEST_BUILD = process.env.EXPO_PUBLIC_SAMPLE_DATA === '1';
export default function TestServer() {
  const p = useLocalSearchParams<{ url?: string; key?: string; email?: string; history?: string; maps?: string; report?: string; trip?: string }>();
  const [said, setSaid] = useState('Connecting…');
  useEffect(() => {
    if (!TEST_BUILD || !p.url || !p.key || !p.email) return;
    (async () => {
      await setCloudConfig({ url: p.url!, anonKey: p.key! });
      await signUp(p.email!, 'correct-horse-1');
      setSaid(`Test server ready: ${await checkLive(true)}`);
    })().catch((e) => setSaid(`Test server failed: ${String(e?.message ?? e)}`));
  }, [p.url, p.key, p.email]);
  // years of heavy use, to time the buttons against (made up; the same size as largeHistory.test.ts)
  useEffect(() => { if (TEST_BUILD && p.history) seedHistory().then(() => setSaid('History ready'), (e) => setSaid(`History failed: ${String(e?.message ?? e)}`)); }, [p.history]);
  // one finished drive with a stop in it, to put in a trip (My Trips)
  useEffect(() => { if (TEST_BUILD && p.trip) seedDrive().then(() => setSaid('Sample drive ready'), (e) => setSaid(`Sample drive failed: ${String(e?.message ?? e)}`)); }, [p.trip]);
  // the fault up to 1.0.119, on purpose: that many extra copies of the map on top of each other
  useEffect(() => { if (TEST_BUILD && p.maps) for (let i = 0; i < Number(p.maps); i++) setTimeout(() => router.push('/'), i * 400); }, [p.maps]);
  useEffect(() => { if (TEST_BUILD && p.report) setSaid(`Timings ${takeTrace().filter((l) => /^(start|stall|work|map|press|locked|touch)/.test(l)).slice(-90).join(' ; ')}`); }, [p.report]);
  if (!TEST_BUILD) return <Redirect href="/" />;
  return <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}><T center>{said}</T></View>;
}

/** Made up: ten minutes, a twelve-minute stop, fifteen minutes more. 22.5 km as the driver, ending now. */
async function seedDrive() {
  const db = await getDb(), id = 'sample-drive', end = Date.now(), t0 = end - 37 * 60_000;
  const at = (s: number): LonLat => [138.7, -35.05 + ((Math.min(s, 600) + Math.max(0, s - 1320)) * 15) / 111_195];
  const all = Array.from({ length: 445 }, (_, i) => i * 5);
  await db.runAsync('DELETE FROM points WHERE journey_id = ?', id);
  await db.runAsync(`INSERT OR REPLACE INTO journeys (id, user_id, title, started_at, ended_at, status, role, distance_m, repeat_m, updated_at, route, synced) VALUES (?, ?, 'Sample hills run', ?, ?, 'complete', 'driver', 22500, 22500, ?, ?, 1)`,
    id, store.get().me.id, t0, end, end, JSON.stringify([encodePolyline(all.filter((s) => s % 60 === 0).map(at))]));
  for (let i = 0; i < all.length; i += 60) {
    const some = all.slice(i, i + 60);
    await db.runAsync(`INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES ${some.map(() => '(?, 0, ?, ?, ?, 8, ?)').join(', ')}`, ...some.flatMap((s) => [id, t0 + s * 1000, at(s)[1], at(s)[0], s > 600 && s < 1320 ? 0 : 15]));
  }
  bumpData();
}

async function seedHistory() {
  const db = await getDb(), me = store.get().me.id, from = Date.now() - 5 * 365 * 86_400_000, route = JSON.stringify(['a'.repeat(900)]);
  const n = (k: number) => `WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < ${k - 1})`;
  await db.runAsync(`${n(3000)} INSERT OR IGNORE INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, new_m, updated_at, route, places, synced) SELECT 'big' || i, ?, ? + i * 50400000, ? + i * 50400000 + 1600000, 'complete', 'driver', 12000, 300, 0, ?, '["Here","There"]', 1 FROM n`, me, from, from, route);
  await db.runAsync(`${n(600_000)} INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) SELECT 'big' || (i / 200), 0, ? + (i / 200) * 50400000 + (i % 200) * 8000, -35.0 + (i % 100) * 0.002, 138.6 + (i % 200) * 0.0008, 8, 14 FROM n`, from);
  await db.runAsync(`${n(60_000)} INSERT OR IGNORE INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at, first_journey, synced) SELECT ?, 'big' || i, i, 0, 138.2 + (i / 300) * 0.005, -35.5 + (i % 300) * 0.004, 138.201 + (i / 300) * 0.005, -35.5 + (i % 300) * 0.004, 90, ? + i, ? + i, 'big' || (i % 3000), 1 FROM n`, me, from, from);
}
