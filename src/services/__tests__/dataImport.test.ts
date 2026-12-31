/**
 * Backup and restore through the app's own export file: export on one phone, restore on a fresh
 * install (or the same phone). Restore is additive: it never changes or deletes what is already
 * there, and a damaged file changes nothing.
 */
function load() {
  jest.resetModules();
  const m = {
    exp: require('../dataExport') as typeof import('../dataExport'),
    imp: require('../dataImport') as typeof import('../dataImport'),
    processing: require('../processing') as typeof import('../processing'),
    store: require('../../state/store') as typeof import('../../state/store'),
    db: require('../../data/db') as typeof import('../../data/db'),
  };
  return m;
}
type M = ReturnType<typeof load>;

const T = 1766300000000;
async function seed(m: M, user: string) {
  m.store.store.set({ me: { ...m.store.store.get().me, id: user, name: 'Kara' } }); await m.db.kvSet('me', m.store.store.get().me); // as signing in does
  const db = await m.db.getDb();
  for (let i = 0; i < 3; i++) {
    await db.runAsync(
      `INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, new_m, repeat_m, title, places, route, updated_at, synced, purpose, note, activity, steps, photos)
       VALUES (?, ?, ?, ?, 'complete', 'driver', ?, 100, 0, ?, '["Hahndorf"]', '["_p~iF~ps|U_ulLnnqC"]', ?, 1, ?, ?, ?, ?, ?)`,
      `j${i}`, user, T + i * 1000, T + i * 1000 + 600, 1000 + i, `Trip ${i}`, T, i === 0 ? 'adventure' : null, i === 0 ? 'Lovely day' : null,
      i === 2 ? 'walk' : 'drive', i === 2 ? 4200 : null,
      JSON.stringify(i === 0 ? [{ remote: 'u/photo-a.jpg' }, { local: 'file:///gone/photo-b.jpg' }] : []),
    );
  }
  for (let i = 0; i < 4; i++) {
    await db.runAsync(
      `INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, highway, unsealed, first_at, last_at, times, first_journey, synced)
       VALUES (?, ?, 10, ?, 138.6, -34.9, 138.601, -34.9, 50, 'Main Road', 'residential', 0, ?, ?, 2, ?, 1)`,
      user, `p${i}`, i, T, T + 5, i < 2 ? 'j0' : 'j1',
    );
    await db.runAsync('INSERT INTO journey_pieces (journey_id, piece_id) VALUES (?, ?)', i < 2 ? 'j0' : 'j1', `p${i}`);
  }
  await db.runAsync('INSERT INTO journey_pieces (journey_id, piece_id) VALUES (?, ?)', 'j1', 'p0'); // driven twice
  await db.runAsync(
    `INSERT INTO discoveries (id, user_id, title, note, category, lat, lon, visited_at, photos, shared, created_at, updated_at, synced, wish)
     VALUES ('d1', ?, 'Hidden falls', 'Bring boots', 'waterfall', -34.9, 138.7, ?, '[]', 0, ?, ?, 1, 1)`, user, T, T, T);
  await db.runAsync("INSERT INTO place_visits (user_id, place, state, first_at) VALUES (?, 'Hahndorf', 'SA', ?)", user, T);
  await db.runAsync("INSERT INTO challenges (id, user_id, kind, spec, started_at) VALUES ('c1', ?, 'adventure', ?, ?)", user, JSON.stringify({ id: 'hills' }), T);
  await db.runAsync("INSERT INTO place_stops (user_id, place_id, kind, name, at, journey_id, lat, lon) VALUES (?, 'pl1', 'lookout', 'Summit', ?, 'j0', -34.97, 138.7)", user, T);
  await m.db.kvSet('outings:saved', [{ id: 'coast@1', savedAt: T, from: [138.6, -34.9], outing: { id: 'coast' }, visited: {} }]);
  await m.db.kvSet('settings', { units: 'mi', defaultRole: 'passenger' });
  await m.db.kvSet('purpose:prefs', { workPrivate: true, defaultPurpose: 'adventure' });
}

const tables = ['journeys', 'explored', 'journey_pieces', 'discoveries', 'place_visits', 'challenges', 'place_stops'];
async function counts(m: M) {
  const db = await m.db.getDb();
  const out: Record<string, number> = {};
  for (const t of tables) out[t] = (await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t}`))!.n;
  return out;
}

describe('export, then restore on a fresh install', () => {
  let file = '';
  let m: M;
  beforeAll(async () => {
    require('expo-sqlite').__resetAll();
    m = load();
    await seed(m, 'u-old');
    file = JSON.stringify((await m.exp.exportData()).data);
  });

  test('the export carries what a restore needs', () => {
    const d = JSON.parse(file);
    expect(d).toMatchObject({ app: 'Road Less Travelled', format: 2 });
    expect(d.journeys).toHaveLength(3);
    expect(d.exploredRoadPieces).toHaveLength(4);
    expect(d.journeyPieces).toHaveLength(5);
    expect(d.savedOutings).toHaveLength(1);
    expect(d.settings).toEqual({ units: 'mi', defaultRole: 'passenger' });
  });

  test('everything comes back on a new phone, under the new account', async () => {
    require('expo-sqlite').__resetAll(); // uninstall and reinstall
    m = load();
    m.store.store.set({ me: { ...m.store.store.get().me, id: 'u-new' } }); await m.db.kvSet('me', m.store.store.get().me); // as signing in does
    const s = await m.imp.importBackup(m.imp.parseBackup(file));
    expect(s).toEqual({ journeys: 3, roadPieces: 4, discoveries: 1, places: 1, challenges: 1, placeStops: 1, savedOutings: 1, boards: 1, pins: 1, trips: 0, alreadyHere: 0, photosMissing: 1, profile: true });
    // the wish-listed discovery's Want to go pin comes back once (not again from the discovery)
    expect((await require('../pins').loadPins(true)).pins).toHaveLength(1);
    expect(await counts(m)).toEqual({ journeys: 3, explored: 4, journey_pieces: 5, discoveries: 1, place_visits: 1, challenges: 1, place_stops: 1 });
    const db = await m.db.getDb();
    const j0 = await db.getFirstAsync<any>("SELECT * FROM journeys WHERE id = 'j0'");
    expect(j0).toMatchObject({ user_id: 'u-new', status: 'complete', title: 'Trip 0', purpose: 'adventure', note: 'Lovely day', distance_m: 1000, synced: 0 });
    expect(JSON.parse(j0.photos)).toEqual([{ remote: 'u/photo-a.jpg' }]); // the missing local file is left out
    expect(JSON.parse(j0.route)).toEqual(['_p~iF~ps|U_ulLnnqC']);
    expect(await db.getFirstAsync<any>("SELECT activity, steps FROM journeys WHERE id = 'j2'")).toEqual({ activity: 'walk', steps: 4200 });
    expect(await db.getFirstAsync<any>("SELECT title, note, wish, shared FROM discoveries WHERE id = 'd1'")).toEqual({ title: 'Hidden falls', note: 'Bring boots', wish: 1, shared: 0 });
    expect(JSON.parse((await db.getFirstAsync<any>("SELECT spec FROM challenges WHERE id = 'c1'")).spec)).toEqual({ id: 'hills' });
    expect((await db.getFirstAsync<any>("SELECT times FROM explored WHERE piece_id = 'p0'")).times).toBe(2);
    expect(await m.db.kvGet('outings:saved', [])).toHaveLength(1);
    expect(await m.db.kvGet('settings', null)).toEqual({ units: 'mi', defaultRole: 'passenger' });
    expect(m.store.store.get().purposePrefs.defaultPurpose).toBe('adventure');
    expect(m.imp.summaryText(s)).toMatch(/^Restored 3 journeys, 4 road sections, 1 discovery, 1 place, 1 adventure, 1 saved outing, 1 board, 1 pin, your profile\. 1 of your own photo isn’t on this phone, and the backup file doesn’t contain photos themselves/);
  });

  test('restored journeys keep their roads: deleting one removes only roads no other journey explored', async () => {
    await m.processing.deleteJourney('j1');
    const db = await m.db.getDb();
    const left = (await db.getAllAsync<{ piece_id: string }>('SELECT piece_id FROM explored ORDER BY piece_id')).map((r) => r.piece_id);
    expect(left).toEqual(['p0', 'p1']); // p0 was also driven on j0
  });

  test('restoring the same file again adds nothing and changes nothing', async () => {
    const db = await m.db.getDb();
    await db.runAsync("UPDATE journeys SET title = 'Renamed since' WHERE id = 'j0'");
    const before = await counts(m);
    const s = await m.imp.importBackup(m.imp.parseBackup(file));
    // j1 was deleted after the first restore, so it (and its two road pieces) come back; the rest are already here
    expect(s).toMatchObject({ journeys: 1, roadPieces: 2, discoveries: 0, places: 0, challenges: 0, placeStops: 0, savedOutings: 0 });
    expect(s.alreadyHere).toBe(2 + 2 + 1 + 1 + 1 + 1 + 1 + 2); // … and the Want to go board and pin
    expect((await db.getFirstAsync<any>("SELECT title FROM journeys WHERE id = 'j0'")).title).toBe('Renamed since');
    const after = await counts(m);
    expect(after.journeys).toBe(before.journeys + 1);
    const again = await m.imp.importBackup(m.imp.parseBackup(file));
    expect(again).toMatchObject({ journeys: 0, roadPieces: 0, savedOutings: 0 });
    expect(m.imp.summaryText(again)).toMatch(/^Nothing new to restore/);
  });
});

describe('restoring onto a phone that already has its own data', () => {
  test('merges: keeps everything already there, adds the rest, never deletes', async () => {
    require('expo-sqlite').__resetAll();
    let m = load();
    await seed(m, 'u-1');
    const file = JSON.stringify((await m.exp.exportData()).data);
    require('expo-sqlite').__resetAll();
    m = load();
    m.store.store.set({ me: { ...m.store.store.get().me, id: 'u-1' } }); await m.db.kvSet('me', m.store.store.get().me); // as signing in does
    const db = await m.db.getDb();
    // this phone's own things: a newer drive, the same road driven more often, its own settings
    await db.runAsync("INSERT INTO journeys (id, user_id, started_at, status, role, updated_at, title) VALUES ('mine', 'u-1', ?, 'complete', 'driver', ?, 'New phone drive')", T + 99, T);
    await db.runAsync(
      `INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at, times) VALUES ('u-1', 'p0', 10, 0, 138.6, -34.9, 138.601, -34.9, 50, ?, ?, 7)`, T + 50, T + 90);
    await m.db.kvSet('settings', { units: 'km' });
    await m.db.kvSet('outings:saved', [{ id: 'mine@1', savedAt: T, outing: { id: 'mine' }, visited: {} }]);
    const s = await m.imp.importBackup(m.imp.parseBackup(file));
    expect(s).toMatchObject({ journeys: 3, roadPieces: 3, savedOutings: 1 });
    expect((await db.getFirstAsync<any>("SELECT title FROM journeys WHERE id = 'mine'")).title).toBe('New phone drive');
    expect(await db.getFirstAsync<any>("SELECT times, first_at, last_at FROM explored WHERE piece_id = 'p0'")).toEqual({ times: 7, first_at: T, last_at: T + 90 });
    expect(await m.db.kvGet('settings', null)).toEqual({ units: 'km' }); // this phone's own choice wins
    expect((await m.db.kvGet<any[]>('outings:saved', [])).map((o) => o.id)).toEqual(['mine@1', 'coast@1']);
  });

  test('an older export (format 1, no journey links) still restores, linking roads to their first journey', async () => {
    require('expo-sqlite').__resetAll();
    let m = load();
    await seed(m, 'u-1');
    const d: any = (await m.exp.exportData()).data;
    delete d.format; delete d.journeyPieces; delete d.savedOutings; delete d.settings; delete d.purposePrefs;
    require('expo-sqlite').__resetAll();
    m = load();
    const s = await m.imp.importBackup(m.imp.parseBackup(JSON.stringify(d)));
    expect(s).toMatchObject({ journeys: 3, roadPieces: 4, savedOutings: 0 });
    const db = await m.db.getDb();
    expect((await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM journey_pieces'))!.n).toBe(4);
  });
});

describe('bad or damaged files', () => {
  test('a file that is not a backup is refused with a clear message', () => {
    const { parseBackup } = load().imp;
    expect(() => parseBackup('<?xml version="1.0"?><gpx></gpx>')).toThrow(/isn’t a Road Less Travelled backup/);
    expect(() => parseBackup(JSON.stringify({ app: 'Other app', journeys: [] }))).toThrow(/not the \.gpx/);
    expect(() => parseBackup(JSON.stringify({ app: 'Road Less Travelled', journeys: 'oops' }))).toThrow(/damaged/);
  });

  test('if anything fails part-way, nothing at all is restored', async () => {
    require('expo-sqlite').__resetAll();
    let m = load();
    await seed(m, 'u-1');
    const file = JSON.stringify((await m.exp.exportData()).data);
    require('expo-sqlite').__resetAll();
    m = load();
    const db = await m.db.getDb();
    await db.execAsync('ALTER TABLE place_stops RENAME TO place_stops_moved'); // the last table can't be written
    await expect(m.imp.importBackup(m.imp.parseBackup(file))).rejects.toThrow();
    await db.execAsync('ALTER TABLE place_stops_moved RENAME TO place_stops');
    expect(Object.values(await counts(m)).every((n) => n === 0)).toBe(true); // the earlier tables were rolled back too
    expect((await m.imp.importBackup(m.imp.parseBackup(file))).journeys).toBe(3); // and works once fixed
  });
});

test('moving to a new phone: what doesn’t come along is said before exporting and after restoring', async () => {
  require('expo-sqlite').__resetAll();
  let m = load();
  await seed(m, 'u-1');
  const db = await m.db.getDb();
  await db.runAsync("UPDATE discoveries SET photos = ?", JSON.stringify([{ local: 'file:///old-phone/photos/falls.jpg' }]));
  await m.db.kvSet('walk:steps', true);
  await m.db.kvSet('autoTrack', { enabled: true, pausedUntil: null });
  const file = JSON.stringify((await m.exp.exportData()).data);
  require('expo-sqlite').__resetAll();
  m = load();
  const s = await m.imp.importBackup(m.imp.parseBackup(file));
  // names, notes, purposes and pins are back (above); photos that lived only on the old phone are counted, not dropped quietly
  expect(s).toMatchObject({ journeys: 3, discoveries: 1, pins: 1, photosMissing: 2 });
  expect(m.imp.summaryText(s)).toMatch(/2 of your own photos aren’t on this phone/);
  // the new phone hasn't been asked for these permissions, so they stay off, and the screen says to turn them on
  expect(await m.db.kvGet('walk:steps', false)).toBe(false);
  expect(await m.db.kvGet('autoTrack', null)).toBeNull();
  const screen = require('fs').readFileSync('src/app/privacy.tsx', 'utf8') as string;
  expect(screen).toMatch(/with your own photos and videos if you like/);
  expect(screen).toMatch(/turn automatic recording and step counting on again/);
});
