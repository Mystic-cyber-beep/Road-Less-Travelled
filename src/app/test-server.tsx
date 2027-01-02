import { lightsByThemselves } from '../components/LightUp';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { T } from '../components/ui';
import { setCloudConfig, signIn, signUp } from '../services/cloud';
import { checkLive } from '../services/live';
import { OWN, getDb, inTransaction } from '../data/db';
import { answers, takeTrace } from '../services/trace';
import { slowLooks } from '../services/replayCheck';
import { setMapLight } from '../services/sunMap';
import { usePracticeRoads } from '../services/roadData';
import { seedKeenWeek, seedManyPlaces, seedWaitingDrive } from '../data/keenWeek';
import { encodePolyline, haversine } from '../core/geo';
import { SampleRoad, roadLine } from '../data/sampleRoads';
import { bumpData, store } from '../state/store';
import { savePrefs } from '../services/bootstrap';

/** Emulator walkthrough only (EXPO_PUBLIC_SAMPLE_DATA): use the throwaway test server and a made-up account. */
const TEST_BUILD = process.env.EXPO_PUBLIC_SAMPLE_DATA === '1';
export default function TestServer() {
  const p = useLocalSearchParams<{ url?: string; key?: string; email?: string; history?: string; maps?: string; report?: string; trip?: string; golden?: string; watch?: string; last?: string; week?: string; roads?: string; answers?: string; waiting?: string; unlit?: string; at?: string; n?: string; pins?: string; back?: string; left?: string; hold?: string; samples?: string; cool?: string; light?: string }>();
  const [said, setSaid] = useState('Connecting…');
  useEffect(() => {
    if (!TEST_BUILD || !p.url || !p.key || !p.email) return;
    setSaid('Connecting…');
    (async () => {
      await setCloudConfig({ url: p.url!, anonKey: p.key! });
      await (p.back ? signIn : signUp)(p.email!, 'correct-horse-1'); // `back`: somebody who has an account already
      setSaid(`Test server ready: ${await checkLive(true)}`);
    })().catch((e) => setSaid(`Test server failed: ${String(e?.message ?? e)}`));
  }, [p.url, p.key, p.email, p.back, p.n]);
  // years of heavy use, to time the buttons against (made up; the same size as largeHistory.test.ts)
  useEffect(() => { if (TEST_BUILD && p.history) seedHistory().then(() => setSaid('History ready'), (e) => setSaid(`History failed: ${String(e?.message ?? e)}`)); }, [p.history]);
  // somebody very keen, one week in (data/keenWeek.ts): the app is closed and opened again afterwards, as it would be
  useEffect(() => { if (TEST_BUILD && p.week) getDb().then((db) => inTransaction(() => seedKeenWeek(db, store.get().me.id, p.week === 'dark' ? 'dark' : 'gulf')).then(async () => {
    // and with many places near, and a long drive from this morning still to be matched to its roads
    if (p.waiting) { await seedManyPlaces(db); await seedWaitingDrive(db, store.get().me.id, 'waiting', 3000, Date.now() - 6 * 3600_000); } })).then(() => setSaid('Week ready'), (e) => setSaid(`Week failed: ${String(e?.message ?? e)}`)); }, [p.week, p.waiting]);
  // a replay for somebody who takes a minute to look (services/replayCheck.ts)
  useEffect(() => { if (TEST_BUILD && p.watch) { slowLooks(p.watch === 'slow'); setSaid(p.watch === 'slow' ? 'Replays wait for slow looks' : 'Replays wait as they do'); } }, [p.watch]);
  useEffect(() => { if (TEST_BUILD && p.roads) { usePracticeRoads(); setSaid('Practice roads ready'); } }, [p.roads]);
  // how the app answered since "begin" (services/trace.ts), judged by tools/live-test/flows/answers.js
  useEffect(() => { if (TEST_BUILD && p.answers) { if (p.answers === 'begin') { answers.begin(); setSaid('Watching the answers'); } else setSaid(`Answers ${JSON.stringify(answers.read())}`); } }, [p.answers]);
  // a made-up suburb round here with a road to light up (services/unlitPractice.ts): begin, stand there, the way to walk, and one whose roads come late
  useEffect(() => { if (TEST_BUILD && p.unlit) unlit(p.unlit, p.at).then((x) => { if (x) setSaid(x); }, (e) => setSaid(`Unlit failed: ${String(e?.message ?? e)}`)); }, [p.unlit, p.at, p.n]);
  // one finished drive with a stop in it, to put in a trip (My Trips)
  useEffect(() => { if (TEST_BUILD && p.trip) seedDrive().then(() => setSaid('Sample drive ready'), (e) => setSaid(`Sample drive failed: ${String(e?.message ?? e)}`)); }, [p.trip]);
  // the fault up to 1.0.119, on purpose: that many extra copies of the map on top of each other
  // the roads of that drive as roads they have been down, for the map to light (31-lit-map)
  useEffect(() => { if (TEST_BUILD && p.golden) seedGolden().then(() => setSaid('Golden roads ready'), (e) => setSaid(`Golden roads failed: ${String(e?.message ?? e)}`)); }, [p.golden]);
  useEffect(() => { if (TEST_BUILD && p.maps) for (let i = 0; i < Number(p.maps); i++) setTimeout(() => router.push('/'), i * 400); }, [p.maps]);
  useEffect(() => { if (TEST_BUILD && p.report) setSaid(`Timings ${takeTrace().filter((l) => /^(start|stall|work|map|press|locked|touch)/.test(l)).slice(-90).join(' ; ')}`); }, [p.report]);
  // what was really kept of the newest trip, worked out from its points alone (the walkthrough knows how fast it was going)
  useEffect(() => { if (TEST_BUILD && p.last) lastTrip().then(setSaid, (e) => setSaid(`No last trip: ${String(e?.message ?? e)}`)); }, [p.last]);
  // a long drive to pass on, the words the share sheet was really given, and that drive gone again (37-cool-drive)
  useEffect(() => {
    if (!TEST_BUILD || !p.cool) return;
    const c = require('../services/coolPractice') as typeof import('../services/coolPractice'), d = require('../services/sharedDrives') as typeof import('../services/sharedDrives');
    setSaid('Looking…');
    (p.cool === 'make' ? c.makeCoolDrive().then(() => `Long drive ready ${JSON.stringify(c.COOL_COURSE)}`) : p.cool === 'drop' ? c.dropCoolDrive().then(() => 'Long drive gone') : Promise.resolve(`Passed on ${encodeURIComponent(d.lastPassedOn() ?? '')}`)).then(setSaid, (e) => setSaid(`Not done: ${String(e?.message ?? e)}`));
  }, [p.cool, p.n]);
  // from day to night, or back, under a page that stays open: straight back to that page, and the map turns a few seconds later, in sight
  useEffect(() => {
    if (!TEST_BUILD || (p.light !== 'day' && p.light !== 'night' && p.light !== 'auto')) return;
    const to = p.light;
    setTimeout(() => { router.back(); setTimeout(() => { setMapLight(to).catch(() => {}); }, 4000); }, 600);
  }, [p.light]);
  // one saved place, read from the storage itself (tools/live-test/flows/29-pins-stay.yaml, judged by pins.js)
  useEffect(() => { if (TEST_BUILD && p.pins) (require('../services/testPins') as typeof import('../services/testPins')).onePin(p.pins).then(setSaid, (e) => setSaid(`No pins: ${String(e?.message ?? e)}`)); }, [p.pins, p.n]);
  // "Delete everything" (tools/live-test/flows/30-deleted.yaml): what is left, something that has the storage, and no sample trips from now on
  useEffect(() => {
    if (!TEST_BUILD || !(p.left || p.hold || p.samples)) return;
    const d = require('../services/testDeleting') as typeof import('../services/testDeleting');
    setSaid('Looking…');
    (p.left ? d.whatIsLeft() : p.hold ? d.holdStorage().then(() => 'Storage held') : d.samplesOff().then(() => 'Samples are off')).then(setSaid, (e) => setSaid(`Not done: ${String(e?.message ?? e)}`));
  }, [p.left, p.hold, p.samples]);
  if (!TEST_BUILD) return <Redirect href="/" />;
  return <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}><T center>{said}</T></View>;
}

async function unlit(what: string, at?: string): Promise<string | void> {
  const u = require('../services/unlitPractice') as typeof import('../services/unlitPractice'), [lat, lon] = String(at).split(',').map(Number);
  if (what === 'begin') { const [x, y] = u.noonAt(Date.now()); await u.beginUnlit([x, y]); return `Unlit streets ready at ${y.toFixed(5)},${x.toFixed(5)}`; }
  if (what === 'here') { await u.standing([lon, lat]); return 'Standing there'; }
  if (what === 'lights') { await u.allYesterday(); lightsByThemselves(true); return 'Trips light up by themselves now'; } // off in walkthroughs until asked (components/LightUp.tsx)
  if (what === 'dark' || what === 'light') { await savePrefs({ themePref: what }); return what === 'dark' ? 'The app is dark now' : 'The app is light now'; }
  if (what === 'way') return `Unlit way ${JSON.stringify(await u.unlitWay())}`;
  if (what === 'log') return `Unlit log ${takeTrace().filter((l) => /^(unlit|lit-|frames|stall)/.test(l)).slice(-60).join(' ; ')}`;
  await u.lateRoads([lon, lat], () => router.push('/unlit'));
}

async function lastTrip() {
  const db = await getDb(), j = (await db.getAllAsync<{ id: string; role: string; status: string }>('SELECT id, role, status FROM journeys ORDER BY started_at DESC LIMIT 1'))[0];
  const p = await db.getAllAsync<{ t: number; lat: number; lon: number }>(`SELECT t, lat, lon FROM points WHERE journey_id = ? AND ${OWN} ORDER BY rowid`, j.id);
  let m = 0, gap = 0, gapAt = 0, back = 0;
  for (let i = 1; i < p.length; i++) { m += haversine([p[i - 1].lon, p[i - 1].lat], [p[i].lon, p[i].lat]); if (p[i].t - p[i - 1].t > gap) { gap = p[i].t - p[i - 1].t; gapAt = p[i - 1].t - p[0].t; } if (p[i].t < p[i - 1].t) back++; }
  const open = (await db.getAllAsync<{ n: number }>("SELECT COUNT(*) AS n FROM journeys WHERE status IN ('recording', 'paused')"))[0].n;
  return `Last trip ${JSON.stringify({ role: j.role, status: j.status, points: p.length, metres: Math.round(m), seconds: p.length ? Math.round((p[p.length - 1].t - p[0].t) / 1000) : 0, gap: Math.round(gap / 1000), gapAt: Math.round(gapAt / 1000), back, open, end: p.length ? [p[p.length - 1].lat, p[p.length - 1].lon] : null })}`;
}

/**
 * Made up, over the last 75 minutes: a short work drive; then out (ten minutes, a twelve-minute stop,
 * fifteen minutes more: 22 km as the driver) and back by another road as a passenger. Real public roads (data/sampleRoads.ts).
 */
async function seedDrive() {
  const db = await getDb(), M = 60_000, me = store.get().me.id, midnight = new Date().setHours(0, 0, 0, 0);
  const now = Date.now() - 76 * M < midnight ? midnight - M : Date.now(); // just after midnight it was all yesterday, so it stays one day
  const add = async (id: string, title: string, start: number, secs: number, role: string, purpose: string | null, park: [number, number] | null, road: SampleRoad) => {
    const moving = (s: number) => (park ? Math.min(s, park[0]) + Math.max(0, s - park[1]) : s), all = Array.from({ length: secs / 5 + 1 }, (_, i) => i * 5), line = roadLine(road), m = line.meters, mps = m / moving(secs), at = (s: number) => line.at(s * mps);
    await db.runAsync('DELETE FROM points WHERE journey_id = ?', id);
    await db.runAsync(`INSERT OR REPLACE INTO journeys (id, user_id, title, started_at, ended_at, status, role, purpose, distance_m, repeat_m, updated_at, route, synced) VALUES (?, ?, ?, ?, ?, 'complete', ?, ?, ?, ?, ?, ?, 1)`,
      id, me, title, start, start + secs * 1000, role, purpose, m, m, now, JSON.stringify([encodePolyline(all.filter((s) => s % 10 === 0).map((s) => at(moving(s))))]));
    for (let i = 0; i < all.length; i += 60) {
      const some = all.slice(i, i + 60);
      await db.runAsync(`INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES ${some.map(() => '(?, 0, ?, ?, ?, 8, ?)').join(', ')}`, ...some.flatMap((s) => [id, start + s * 1000, at(moving(s))[1], at(moving(s))[0], park && s > park[0] && s < park[1] ? 0 : mps]));
    }
  };
  await (require('../services/journal') as typeof import('../services/journal')).savePurposePrefs({ work: true }); // the walkthrough checks that work is left out until asked for
  await add('sample-work', 'Sample work run', now - 75 * M, 840, 'driver', 'work', null, 'work');
  await add('sample-drive', 'Sample hills run', now - 60 * M, 2220, 'driver', null, [600, 1320], 'out');
  await add('sample-back', 'Sample way back', now - 20 * M, 900, 'passenger', null, null, 'back');
  bumpData();
}

async function seedGolden() {
  const db = await getDb(), me = store.get().me.id, now = Date.now(), line = roadLine('out'), n = Math.floor(line.meters / 60);
  for (let i = 0; i < n; i += 60) {
    const some = Array.from({ length: Math.min(60, n - i) }, (_, k) => i + k);
    await db.runAsync(`INSERT OR IGNORE INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at, first_journey, synced) VALUES ${some.map(() => "(?, ?, 1, ?, ?, ?, ?, ?, 60, ?, ?, 'sample-drive', 1)").join(', ')}`,
      ...some.flatMap((k) => [me, `golden${k}`, k, ...line.at(k * 60), ...line.at((k + 1) * 60), now, now]));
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
