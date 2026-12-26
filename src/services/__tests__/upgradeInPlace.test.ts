/**
 * Installing a new build over the top of an older one (never uninstalling): the phone keeps its
 * database and files, and the new build re-runs its upgrade steps on start. Everything a recent
 * build saved must read back exactly, once each: journeys with their route and trip photos, My
 * Pins boards, pins with notes, itinerary days, the private link a pin was saved from, waiting
 * shares and your own cover photo. Synthetic data only (never anyone's real data).
 */
import type { Place } from '../../core/places';

const g = globalThis as any;
const DB_NAME = 'roadlesstravelled.db';

function start() {
  jest.resetModules(); // a new build starting: fresh code, the same database and files
  return {
    pins: require('../pins') as typeof import('../pins'),
    covers: require('../pinCovers') as typeof import('../pinCovers'),
    links: require('../linkImports') as typeof import('../linkImports'),
    exp: require('../dataExport') as typeof import('../dataExport'),
    imp: require('../dataImport') as typeof import('../dataImport'),
    store: require('../../state/store') as typeof import('../../state/store'),
    db: require('../../data/db') as typeof import('../../data/db'),
    fs: require('expo-file-system/legacy') as { documentDirectory: string; writeAsStringAsync: (u: string, d: string) => Promise<void>; getInfoAsync: (u: string) => Promise<{ exists: boolean }> },
  };
}
type M = ReturnType<typeof start>;
const place = (id: string, kind: Place['kind'], name: string, lonlat: [number, number]): Place => ({ id, kind, name, lonlat, source: 'osm', info: {} });
const IG = { url: 'https://www.instagram.com/reel/C1abcDEF/', app: 'instagram', at: 1766300000000 };

async function everything(m: M) {
  const s = await m.pins.loadPins(true);
  const name = (id: string) => s.pins.find((p) => p.id === id)?.place.name;
  const d = await m.db.getDb();
  return {
    boards: s.boards.map((b) => `${b.name}${b.startsAt ? ` from ${b.startsAt}` : ''}`).sort(),
    pins: s.pins.map((p) => `${p.place.name}${p.note ? ` (${p.note})` : ''}`).sort(),
    entries: s.entries.map((e) => `${s.boards.find((b) => b.id === e.boardId)?.name} › ${name(e.pinId)}${e.dayId ? ` › ${s.days.find((x) => x.id === e.dayId)?.label}` : ''}`).sort(),
    links: Object.values(await m.links.pinLinks()).flat().map((l: any) => l.url).sort(),
    pending: (await m.links.pendingImports()).map((p) => p.id),
    covers: Object.values(await m.covers.pinCovers()).map((c: any) => c.local).sort(),
    journeys: await d.getAllAsync<any>('SELECT id, title, route, photos, distance_m FROM journeys ORDER BY id'),
    points: (await d.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM points'))!.n,
  };
}

describe('a new build installed over the top keeps everything, once', () => {
  test('boards, pins, notes, days, links, waiting shares, covers, journeys, routes and trip photos', async () => {
    require('expo-sqlite').__resetAll();
    // the older build: a family's data
    let m = start();
    m.store.store.set({ me: { ...m.store.store.get().me, id: 'u-fixture', name: 'Fixture' } });
    const hills = await m.pins.createBoard({ name: 'Hills weekend' });
    const bali = await m.pins.createBoard({ name: 'Bali 2027', country: 'ID', startsAt: Date.UTC(2027, 6, 1) });
    const mor = await m.pins.pinTo([hills.id], { kind: 'place', place: place('osm:r123', 'waterfall', 'Morialta Conservation Park', [138.7206, -34.9008]) });
    const sum = await m.pins.pinTo([hills.id, bali.id], { kind: 'place', place: place('curated:mount-barker-summit', 'lookout', 'Mount Barker Summit', [138.8835, -35.0526]) });
    await m.pins.updatePin(mor.id, { note: 'Go early' });
    const day = await m.pins.addDay(hills.id, 'Saturday');
    await m.pins.assignToDay(hills.id, mor.id, day.id);
    await m.db.kvSet('pins:links', { [mor.id]: [IG] });
    await m.db.kvSet('pins:pending', [{ id: 'pend-1', link: { url: 'https://maps.app.goo.gl/AbC', app: 'google-maps', text: 'Piazzale' }, at: 1 }]);
    const cover = `${m.fs.documentDirectory}photos/cover-summit.jpg`;
    await m.fs.writeAsStringAsync(cover, 'jpeg bytes');
    await m.covers.setPinCover(sum.id, cover);
    const tripPhoto = `${m.fs.documentDirectory}photos/trip-1.jpg`;
    await m.fs.writeAsStringAsync(tripPhoto, 'jpeg bytes');
    const d = await m.db.getDb();
    const t = 1766300000000;
    await d.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, title, route, photos, updated_at) VALUES ('j1', 'u-fixture', ?, ?, 'complete', 'driver', 6900, 'Mount Barker to Hahndorf', '[\"abc\"]', ?, ?)", t, t + 600_000, JSON.stringify([tripPhoto]), t);
    for (let i = 0; i < 50; i++) await d.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon) VALUES (?, 0, ?, -35.05, 138.85)', 'j1', t + i * 1000);
    const before = await everything(m);
    expect(before.pins).toHaveLength(2);
    expect(before.covers).toEqual([cover]);

    // the new build starts on the same phone: its upgrade steps run again (as after an install over the top)
    const raw = g.__sqliteDbs.get(DB_NAME);
    const latest = (raw.prepare('PRAGMA user_version').get() as any).user_version as number;
    raw.exec(`PRAGMA user_version = ${Math.max(1, latest - 4)}`);
    m = start();
    await m.db.getDb();
    await m.pins.initPins();
    await m.pins.migrateWishlist();
    expect((raw.prepare('PRAGMA user_version').get() as any).user_version).toBe(latest);
    const after = await everything(m);
    expect(after).toEqual(before);
    expect((await m.fs.getInfoAsync(cover)).exists).toBe(true);
    expect((await m.fs.getInfoAsync(tripPhoto)).exists).toBe(true);

    // and a second start, or restoring a backup onto the upgraded phone, adds no duplicates
    const file = JSON.stringify((await m.exp.exportData()).data);
    m = start();
    await m.pins.initPins();
    await m.imp.importBackup(m.imp.parseBackup(file));
    expect(await everything(m)).toEqual(before);
  });
});
