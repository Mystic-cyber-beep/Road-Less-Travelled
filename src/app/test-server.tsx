import { Redirect, router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { T } from '../components/ui';
import { setCloudConfig, signUp } from '../services/cloud';
import { checkLive } from '../services/live';
import { getDb } from '../data/db';
import { takeTrace } from '../services/trace';
import { store } from '../state/store';

/** Emulator walkthrough only (EXPO_PUBLIC_SAMPLE_DATA): use the throwaway test server and a made-up account. */
const TEST_BUILD = process.env.EXPO_PUBLIC_SAMPLE_DATA === '1';
export default function TestServer() {
  const p = useLocalSearchParams<{ url?: string; key?: string; email?: string; history?: string; maps?: string; report?: string }>();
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
  // the fault up to 1.0.119, on purpose: that many extra copies of the map on top of each other
  useEffect(() => { if (TEST_BUILD && p.maps) for (let i = 0; i < Number(p.maps); i++) setTimeout(() => router.push('/'), i * 400); }, [p.maps]);
  useEffect(() => { if (TEST_BUILD && p.report) setSaid(`Timings ${takeTrace().filter((l) => /^(start|stall|work|map|press|locked|touch)/.test(l)).slice(-90).join(' ; ')}`); }, [p.report]);
  if (!TEST_BUILD) return <Redirect href="/" />;
  return <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}><T center>{said}</T></View>;
}

async function seedHistory() {
  const db = await getDb(), me = store.get().me.id, from = Date.now() - 5 * 365 * 86_400_000, route = JSON.stringify(['a'.repeat(900)]);
  const n = (k: number) => `WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < ${k - 1})`;
  await db.runAsync(`${n(3000)} INSERT OR IGNORE INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, new_m, updated_at, route, places, synced) SELECT 'big' || i, ?, ? + i * 50400000, ? + i * 50400000 + 1600000, 'complete', 'driver', 12000, 300, 0, ?, '["Here","There"]', 1 FROM n`, me, from, from, route);
  await db.runAsync(`${n(600_000)} INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) SELECT 'big' || (i / 200), 0, ? + (i / 200) * 50400000 + (i % 200) * 8000, -35.0 + (i % 100) * 0.002, 138.6 + (i % 200) * 0.0008, 8, 14 FROM n`, from);
  await db.runAsync(`${n(60_000)} INSERT OR IGNORE INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at, first_journey, synced) SELECT ?, 'big' || i, i, 0, 138.2 + (i / 300) * 0.005, -35.5 + (i % 300) * 0.004, 138.201 + (i / 300) * 0.005, -35.5 + (i % 300) * 0.004, 90, ? + i, ? + i, 'big' || (i % 3000), 1 FROM n`, me, from, from);
}
