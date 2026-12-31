import { haversine, LonLat } from '../core/geo';
import { STORE } from '../config/release';
import { RoadNetwork } from '../core/roads';
import { getDb, kvGet, kvSet, uuid } from '../data/db';
import { bumpData, store } from '../state/store';
import { processPending } from './processing';
import { ensureTiles, loadNetwork, tilesAround } from './roadData';

/**
 * Sample journeys and places for the emulator screenshots ONLY. `EXPO_PUBLIC_SAMPLE_DATA` is set
 * in the CI emulator build and nowhere else, so in every other build this whole function is a
 * no-op (the condition is fixed when the app is built). It also refuses to run if any journey
 * exists, so it can never mix with real data.
 */
export async function seedSampleData() {
  if (process.env.EXPO_PUBLIC_SAMPLE_DATA !== '1' || STORE) return; // never in a version for the stores
  if (await (require('./testDeleting') as typeof import('./testDeleting')).noSamples()) return;
  await seedSamplePosts().catch((e) => console.warn('[sample] posts', String(e)));
  if (await kvGet('sample:seeded', false)) { await seedSampleBoards().catch((e) => console.warn('[sample] boards', String(e))); return; }
  const db = await getDb();
  const n = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM journeys');
  if ((n?.n ?? 0) > 0) return;
  await kvSet('sample:seeded', true);
  const me = store.get().me.id;
  const day = 86400e3;
  const now = Date.now();
  const trips: { at: number; center: LonLat; km: number; purpose?: string; note?: string; seed: number }[] = [
    { at: now - 1 * day - 3 * 3600e3, center: [138.712, -34.905], km: 9, purpose: 'adventure', note: 'Stopped at the lookout. Worth going back at sunset.', seed: 3 },
    { at: now - 4 * day, center: [138.80, -35.02], km: 7, seed: 5 },
    { at: now - 9 * day, center: [138.645, -34.925], km: 5, purpose: 'work', seed: 7 },
    { at: now - 17 * day, center: [138.76, -34.97], km: 8, purpose: 'adventure', seed: 11 },
    { at: now - 38 * day, center: [138.62, -34.89], km: 4, purpose: 'everyday', seed: 13 },
    { at: now - 70 * day, center: [138.83, -35.06], km: 7, seed: 17 },
  ];
  for (const tr of trips) {
    try {
      const keys = tilesAround(tr.center, 2500);
      const failed = await ensureTiles(keys);
      if (failed.length === keys.length) continue;
      const net = await loadNetwork(keys);
      // a few tries from different roads: some starts are dead ends
      let route: LonLat[] = [];
      for (let k = 0; k < 10 && pathLength(route) < tr.km * 600; k++) {
        const r = walk(net, tr.center, tr.km * 1000, tr.seed + k * 101, k);
        if (pathLength(r) > pathLength(route)) route = r;
      }
      if (route.length < 2) continue;
      const id = uuid();
      const pts = densify(route, 25);
      const speed = 13; // m/s
      let t = tr.at;
      await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, updated_at, synced, purpose, note) VALUES (?, ?, ?, ?, 'pending', 'driver', ?, 1, ?, ?)",
        id, me, tr.at, tr.at + (pts.length * 25) / speed * 1000, now, tr.purpose ?? null, tr.note ?? null);
      for (let i = 0; i < pts.length; i++) {
        if (i) t += (haversine(pts[i - 1], pts[i]) / speed) * 1000;
        await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed, heading) VALUES (?, 0, ?, ?, ?, 8, ?, NULL)', id, Math.round(t), pts[i][1], pts[i][0], speed);
      }
    } catch (e) {
      console.warn('[sample] trip failed', String(e));
    }
  }
  const disc = [
    { title: 'Morialta Falls', category: 'waterfall', lat: -34.9017, lon: 138.7225, wish: 0, note: 'Second falls is the prettiest. Steep track back up.' },
    { title: 'Mount Lofty Summit', category: 'lookout', lat: -34.9785, lon: 138.7085, wish: 0, note: 'Café at the top. Go early on weekends.' },
    { title: 'Stirling bakery', category: 'food', lat: -35.0045, lon: 138.7180, wish: 0, note: null },
    { title: 'Waterfall Gully', category: 'waterfall', lat: -34.9665, lon: 138.6800, wish: 1, note: null },
    { title: 'Cleland Wildlife Park', category: 'wildlife', lat: -34.9670, lon: 138.6990, wish: 1, note: null },
  ];
  for (const [i, d] of disc.entries()) {
    await db.runAsync('INSERT INTO discoveries (id, user_id, title, note, category, lat, lon, visited_at, photos, shared, wish, created_at, updated_at, synced) VALUES (?, ?, ?, ?, ?, ?, ?, ?, \'[]\', 0, ?, ?, ?, 1)',
      uuid(), me, d.title, d.note, d.category, d.lat, d.lon, now - (i + 1) * 5 * day, d.wish, now - (i + 1) * 4 * day, now);
  }
  // two walks (a loop through Morialta, and one around Stirling with steps counted)
  const walks: { at: number; center: LonLat; r: number; steps: number | null; title?: string }[] = [
    { at: now - 2 * day - 6 * 3600e3, center: [138.7215, -34.9025], r: 380, steps: null },
    { at: now - 12 * day, center: [138.7185, -35.0035], r: 260, steps: 3840 },
  ];
  for (const w of walks) {
    const id = uuid();
    const n = Math.round((2 * Math.PI * w.r) / 4);
    await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, updated_at, synced, activity, steps) VALUES (?, ?, ?, ?, 'pending', 'passenger', ?, 1, 'walk', ?)",
      id, me, w.at, w.at + n * 3000, now, w.steps);
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * 2 * Math.PI;
      const wob = 1 + 0.12 * Math.sin(a * 5);
      const lon = w.center[0] + ((w.r * wob * Math.cos(a)) / (111320 * Math.cos((w.center[1] * Math.PI) / 180)));
      const lat = w.center[1] + (w.r * wob * Math.sin(a)) / 110574;
      await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed, heading) VALUES (?, 0, ?, ?, ?, 6, 1.3, NULL)', id, w.at + i * 3000, lat, lon);
    }
  }
  bumpData();
  await seedSampleBoards().catch((e) => console.warn('[sample] boards', String(e)));
  await processPending().catch(() => {});
  await processPending().catch(() => {});
  // an adventure in progress (started before the drives, so they count) and a sample Hidden Gem
  try {
    const { startStarter } = require('./challenges');
    await startStarter('backyard', now - 20 * day);
    const { submitGem, moderateGem } = require('./gems');
    const g = await submitGem('sample', { title: 'Fern Gully Falls (sample)', description: 'A short shady walk to a seasonal waterfall. Best after rain. Sample gem for the test build.',
      category: 'waterfall', lonlat: [138.7262, -34.8995], consentAccess: true, consentPublic: true, consentPhotos: true, photos: 0 }, []);
    await moderateGem(g.id, true);
    // a saved outing (A+ planner) built from real places, with their Wikidata links for photos
    const { buildOutings, DEFAULT_PREFS } = require('../core/outings');
    const { saveOuting } = require('./outings');
    const home: [number, number] = [138.60, -34.92];
    const cand = (id: string, kind: string, name: string, lonlat: [number, number], extra: any = {}) => ({ id, kind, name, lonlat, source: 'osm', info: {}, exploredKmNear: 0, ...extra });
    const plan = buildOutings(home, [
      cand('sample:botanic', 'garden', 'Mount Lofty Botanic Garden', [138.7118, -34.9805], { wikidata: 'Q6921866' }),
      cand('sample:summit', 'lookout', 'Mount Lofty Summit', [138.7085, -34.9785]),
      cand('sample:secondfalls', 'waterfall', 'Second Falls, Waterfall Gully', [138.6795, -34.9705]),
      cand('sample:morialta', 'reserve', 'Morialta Conservation Park', [138.7128, -34.8972], { wikidata: 'Q6912146' }),
    ], { ...DEFAULT_PREFS, interests: ['gardens'] }, 1, 3).outings[0];
    if (plan) await saveOuting(home, plan);
    // a hills outing with a scenic drive (every hero stop has a reviewed real photo)
    const { scenicPlaces } = require('./outings');
    const hills = buildOutings(home, [
      { ...scenicPlaces().find((d: any) => d.id === 'scenic:summit-road'), exploredKmNear: 0 },
      cand('sample:summit2', 'lookout', 'Mount Lofty Summit', [138.7085, -34.9785], { info: { ele: 727 } }),
      cand('sample:secondfalls2', 'waterfall', 'Second Falls, Waterfall Gully', [138.6795, -34.9705]),
      cand('sample:brownhill', 'reserve', 'Brownhill Creek', [138.642, -34.987]),
    ], { ...DEFAULT_PREFS, interests: ['hills', 'scenic'] }, 1, 5).outings[0];
    if (hills) await saveOuting(home, hills);
  } catch (e) {
    console.warn('[sample] extras failed', String(e));
  }
  bumpData();
  console.log('[sample] sample journeys ready');
}

/** A drive along real roads: keep going, prefer straight on, avoid going back. */
const pathLength = (l: LonLat[]) => l.reduce((s, p, i) => (i ? s + haversine(l[i - 1], p) : 0), 0);

function walk(net: RoadNetwork, center: LonLat, targetM: number, seed: number, nth = 0): LonLat[] {
  let s = seed;
  const rand = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const major = (h?: string | null) => !!h && /primary|secondary|tertiary|unclassified|residential/.test(h);
  const start = net.pieces.filter((p) => major(p.highway)).sort((a, b) => haversine(a.a, center) - haversine(b.a, center))[nth * 7 + Math.floor(rand() * 5)];
  if (!start) return [];
  const used = new Set<number>([net.byId.get(start.id)!]);
  const out: LonLat[] = [start.a, start.b];
  let node = start.nb, bearing = start.bearing, dist = start.len;
  while (dist < targetM) {
    const edges = (net.adj.get(node) ?? []).filter((e) => !used.has(e.piece));
    if (!edges.length) break;
    const scored = edges.map((e) => {
      const p = net.pieces[e.piece];
      const fwd = e.to === p.nb;
      const b = fwd ? p.bearing : (p.bearing + 180) % 360;
      const turn = Math.abs(((b - bearing + 540) % 360) - 180);
      // dead ends score low so the drive keeps going
      const onward = (net.adj.get(e.to) ?? []).filter((x) => !used.has(x.piece) && x.piece !== e.piece).length;
      return { e, p, fwd, b, score: -turn / 60 + rand() * 1.5 + (major(p.highway) ? 1 : 0) + (onward ? 1.5 : -3) };
    }).sort((x, y) => y.score - x.score);
    const c = scored[0];
    used.add(c.e.piece);
    out.push(c.fwd ? c.p.b : c.p.a);
    node = c.e.to; bearing = c.b; dist += c.p.len;
  }
  return out;
}

function densify(line: LonLat[], stepM: number): LonLat[] {
  const out: LonLat[] = [line[0]];
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i];
    const n = Math.max(1, Math.round(haversine(a, b) / stepM));
    for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}

/**
 * Two made-up posts for the Feed's first page, once (EXPO_PUBLIC_SAMPLE_DATA builds only): the test posts everybody's build has
 * are left out there, so the walkthrough would have nobody's post to report and none of its own to take down. Both use the
 * app's own licensed photo of the place; the other person is still called "(test)".
 */
export async function seedSamplePosts() {
  if (process.env.EXPO_PUBLIC_SAMPLE_DATA !== '1' || STORE) return; // never in a version for the stores
  if (await kvGet('sample:posts', false)) return;
  const { act } = require('./communityTest') as typeof import('./communityTest');
  await act((s) => {
    const like = (from: string, id: string, account: 'explorer-a' | 'explorer-b', caption: string, createdAt: number) => {
      const p = s.posts.find((x) => x.id === `test-seed-${from}`), who = s.profiles[account];
      if (!p || !who || s.posts.some((x) => x.id === id)) return [];
      const { test: _, ...rest } = p;
      return [{ ...rest, id, account, authorPublicId: who.publicId, authorName: who.name, caption, createdAt }];
    };
    return { ...s, posts: [...like('semaphore-jetty', 'post-sample-theirs', 'explorer-b', 'Made up for the pictures: flat and easy, with the sea beside you all the way.', Date.now() - 60_000),
      ...like('granite-island', 'post-sample-mine', 'explorer-a', 'Made up for the pictures: windy, so bring a jacket.', Date.now() - 120_000), ...s.posts] };
  });
  await kvSet('sample:posts', true);
}

/**
 * Sample pin boards for the emulator screenshots (EXPO_PUBLIC_SAMPLE_DATA builds only, once):
 * a local Adelaide Hills board and a future Bali trip with two itinerary days, made from real
 * catalogue places, editorial sample posts and a sample shared route. Named "(sample)".
 */
export async function seedSampleBoards() {
  if (process.env.EXPO_PUBLIC_SAMPLE_DATA !== '1' || STORE) return; // never in a version for the stores
  if (await kvGet('sample:boards', false)) return;
  await kvSet('sample:boards', true);
  const pins = require('./pins') as typeof import('./pins');
  const { catalogueEntryFor, asPlace } = require('./catalogue') as typeof import('./catalogue');
  const { SAMPLE_POSTS } = require('../core/community') as typeof import('../core/community');
  await pins.loadPins(true); // brings the sample Want to go places over too
  const cat = (id: string) => { const e = catalogueEntryFor({ id }); return e ? asPlace(e) : null; };
  const post = (id: string) => SAMPLE_POSTS.find((p) => p.id === `sample:${id}`);

  const hills = await pins.createBoard({ name: 'Adelaide Hills escapes (sample)', region: 'Adelaide Hills' });
  for (const id of ['osm:r552035', 'osm:w153931832']) { const p = cat(id); if (p) await pins.pinTo([hills.id], { kind: 'place', place: p }); }
  for (const id of ['mount-lofty-summit', 'waterfall-gully-second-falls']) {
    const p = post(id);
    if (p) await pins.pinTo([hills.id], { kind: 'post', postId: p.id, place: { id: p.place.id, name: p.place.name ?? '', kind: p.place.kind, lonlat: p.place.lonlat } });
  }
  const { SAMPLE_ADVENTURES } = require('../data/sampleAdventures');
  const adv = (SAMPLE_ADVENTURES as import('../core/adventures').SharedAdventure[] | undefined)?.find((a) => a.id === 'adv:hills-summit-loop');
  if (adv) {
    const { heroPlace } = require('../components/AdventureCard');
    const hero = heroPlace(adv);
    if (hero) await pins.pinTo([hills.id], { kind: 'route', routeId: adv.id, title: adv.title, place: hero });
  }

  const y = new Date().getFullYear() + 1;
  const bali = await pins.createBoard({ name: `Bali ${y} (sample)`, region: 'Ubud & the north', country: 'ID', startsAt: Date.UTC(y, 6, 1), endsAt: Date.UTC(y, 6, 14) });
  const ids = ['osm:r9732447', 'osm:w284575978', 'osm:n815318079', 'osm:n4423304495', 'osm:w460354842'];
  const added: import('../core/pins').Pin[] = [];
  for (const id of ids) { const p = cat(id); if (p) added.push(await pins.pinTo([bali.id], { kind: 'place', place: p })); }
  if (added.length >= 4) {
    await pins.updateBoard(bali.id, { start: { name: added[0].place.name, lonlat: added[0].place.lonlat, pinId: added[0].id } });
    const d1 = await pins.addDay(bali.id, 'Day 1 · Ubud');
    const d2 = await pins.addDay(bali.id, 'Day 2 · The north');
    await pins.assignToDay(bali.id, added[0].id, d1.id);
    await pins.assignToDay(bali.id, added[1].id, d1.id);
    await pins.assignToDay(bali.id, added[2].id, d2.id);
    await pins.assignToDay(bali.id, added[3].id, d2.id);
  }
}
