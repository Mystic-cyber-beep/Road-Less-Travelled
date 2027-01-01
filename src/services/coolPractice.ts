import { LonLat, encodePolyline, haversine } from '../core/geo';
import { getDb } from '../data/db';
import { bumpData, store } from '../state/store';

/**
 * Walkthrough builds only (tools/live-test/flows/37-cool-drive.yaml): one made-up finished drive of 67 km to pass on, on straight made-up roads with
 * made-up names, where the made-up car can go along it exactly. It stands twelve minutes at the roadside, which may be shown, and forty
 * minutes somewhere else, which never may. In metres east and north of BASE.
 */
const ID = 'sample-long', NAME = 'Sample long way', BASE: LonLat = [139.6, -34.9], KX = 111_320 * Math.cos((BASE[1] * Math.PI) / 180), KY = 111_195;
export const coolAt = (x: number, y: number): LonLat => [BASE[0] + x / KX, BASE[1] + y / KY];
const WAY: { to: [number, number]; road: string; /** stands this far along it, so many minutes */ stop?: [number, number] }[] = [
  { to: [4000, 0], road: 'Saltbush Road' }, { to: [4000, 3000], road: 'Windmill Road' }, { to: [16_000, 3000], road: 'Lantern Road', stop: [6000, 12] },
  { to: [16_000, 5000], road: 'Ridgeback Road' }, { to: [32_000, 5000], road: 'Wheatfield Road' }, { to: [32_000, 23_000], road: 'Quarry Road', stop: [9000, 40] }, { to: [44_000, 23_000], road: 'Harvest Road' },
];
/** Where the made-up car stands and drives in the walkthrough, lon and lat: on the line, round its two next corners, off it, and on once it isn't followed any more. */
export const COOL_COURSE = {
  stand: coolAt(13_500, 3000), toCorner: [coolAt(15_000, 3000)], roundIt: [coolAt(16_000, 3000), coolAt(16_000, 4000)], roundNext: [coolAt(16_000, 5000), coolAt(17_000, 5000)],
  off: [coolAt(17_000, 4400)], after: [coolAt(17_000, 3600)],
};
const SPEED = 25, EVERY = 2, PIECE = 100;

export async function makeCoolDrive(): Promise<void> {
  const db = await getDb(), me = store.get().me.id, MIN = 60_000, l: { t: number; p: LonLat; v: number }[] = [], bits: { a: LonLat; b: LonLat; road: number }[] = [];
  let t = 0, from: [number, number] = [0, 0];
  WAY.forEach(({ to, stop }, road) => {
    const long = Math.hypot(to[0] - from[0], to[1] - from[1]), at = (m: number) => coolAt(from[0] + ((to[0] - from[0]) * m) / long, from[1] + ((to[1] - from[1]) * m) / long);
    for (let m = 0; m < long; m += SPEED * EVERY) {
      l.push({ t, p: at(m), v: SPEED }); t += EVERY * 1000;
      if (stop && m === stop[0]) for (let k = 0; k < stop[1] * 6; k++) { l.push({ t, p: at(m), v: 0 }); t += 10_000; }
    }
    for (let m = 0; m < long; m += PIECE) bits.push({ a: at(m), b: at(m + PIECE), road });
    from = to;
  });
  l.push({ t, p: coolAt(...from), v: 0 });
  // over ten minutes ago, all in one day, and the only trip of that day, so that it is the newest on Journeys whenever the walkthrough runs
  const midnight = new Date().setHours(0, 0, 0, 0), now = Date.now(), start = (now - t - 10 * MIN < midnight ? midnight - MIN : now - 10 * MIN) - t, day = new Date(start).setHours(0, 0, 0, 0);
  await dropCoolDrive();
  await db.runAsync('UPDATE journeys SET started_at = started_at - 172800000, ended_at = ended_at - 172800000 WHERE user_id = ? AND ended_at > ?', me, day);
  const metres = l.slice(1).reduce((m, x, i) => m + haversine(l[i].p, x.p), 0);
  await db.runAsync(`INSERT INTO journeys (id, user_id, title, started_at, ended_at, status, role, distance_m, repeat_m, updated_at, route, synced) VALUES (?, ?, ?, ?, ?, 'complete', 'driver', ?, ?, ?, ?, 1)`, ID, me, NAME, start, start + t, metres, metres, now, JSON.stringify([encodePolyline(l.filter((x) => x.v).map((x) => x.p))]));
  for (let i = 0; i < l.length; i += 60) {
    const some = l.slice(i, i + 60);
    await db.runAsync(`INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES ${some.map(() => '(?, 0, ?, ?, ?, 6, ?)').join(', ')}`, ...some.flatMap((x) => [ID, start + x.t, x.p[1], x.p[0], x.v]));
  }
  for (let i = 0; i < bits.length; i += 40) {
    const some = bits.slice(i, i + 40);
    await db.runAsync(`INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, first_at, last_at, first_journey, synced) VALUES ${some.map(() => '(?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)').join(', ')}`, ...some.flatMap((b, k) => [me, `cool${i + k}`, 900 + b.road, ...b.a, ...b.b, PIECE, WAY[b.road].road, start, start + t, ID]));
    await db.runAsync(`INSERT INTO journey_pieces (journey_id, piece_id) VALUES ${some.map(() => '(?, ?)').join(', ')}`, ...some.flatMap((_, k) => [ID, `cool${i + k}`]));
  }
  bumpData();
}
/** Gone again, with its roads: from here on this phone is somebody else's, who was only sent the link. */
export async function dropCoolDrive(): Promise<void> {
  const db = await getDb();
  for (const q of ['DELETE FROM journey_pieces WHERE journey_id = ?', 'DELETE FROM explored WHERE first_journey = ?', 'DELETE FROM points WHERE journey_id = ?', 'DELETE FROM journeys WHERE id = ?']) await db.runAsync(q, ID);
  bumpData();
}
