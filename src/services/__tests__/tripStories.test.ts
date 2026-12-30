/**
 * Trip stories only point at journeys. Synthetic data only (nobody's real travel).
 * A named trip planned before its dates, journeys added after, corrected, exported, restored on
 * another phone, and deleted again, with every journey exactly as it was throughout.
 */
import { buildTimeline, suggestStop, takenFrom, totals } from '../../core/tripStory';
import { toUtc } from '../../core/tripTime';

function load() {
  jest.resetModules();
  return {
    trips: require('../tripStories') as typeof import('../tripStories'), pins: require('../pins') as typeof import('../pins'), photos: require('../tripPhotos') as typeof import('../tripPhotos'),
    exp: require('../dataExport') as typeof import('../dataExport'), imp: require('../dataImport') as typeof import('../dataImport'), store: require('../../state/store') as typeof import('../../state/store'),
    db: require('../../data/db') as typeof import('../../data/db'), processing: require('../processing') as typeof import('../processing'),
    fs: require('expo-file-system/legacy') as { documentDirectory: string; writeAsStringAsync: (u: string, d: string) => Promise<void>; getInfoAsync: (u: string) => Promise<{ exists: boolean }>; deleteAsync: (u: string, o?: { idempotent?: boolean }) => Promise<void> },
  };
}
type M = ReturnType<typeof load>;
const ADL = 'Australia/Adelaide', DPS = 'Asia/Makassar', MIN = 60_000;
const T = toUtc('2027-06-04', '09:00', ADL)!;

/** north for `mins`, parked for `parked`, then north again */
async function journey(m: M, id: string, start: number, o: { parked?: number; activity?: string; role?: string; purpose?: string; pause?: boolean } = {}) {
  const d = await m.db.getDb();
  let t = start, lat = -34.9, n = 0;
  const put = (seg: number) => d.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES (?, ?, ?, ?, 138.6, 8, 12)', id, seg, t, lat);
  for (let i = 0; i <= 60; i++) { await put(0); t += 5000; lat += 0.0005; n++; }
  for (let i = 0; i < (o.parked ?? 0) * 6; i++) { await put(0); t += 10_000; }
  if (o.pause) t += 40 * MIN;
  for (let i = 0; i <= 60; i++) { await put(o.pause ? 1 : 0); t += 5000; lat += 0.0005; n++; }
  await d.runAsync(`INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, title, purpose, activity, moving_ms, route, updated_at) VALUES (?, 'u1', ?, ?, 'complete', ?, 6600, ?, ?, ?, 600000, '[]', 1)`,
    id, start, t, o.role ?? 'driver', `Trip ${id}`, o.purpose ?? null, o.activity ?? 'drive');
}
const everything = async (m: M) => { const d = await m.db.getDb(); return JSON.stringify([await d.getAllAsync('SELECT * FROM journeys ORDER BY id'), await d.getAllAsync('SELECT * FROM points ORDER BY journey_id, t')]); };

async function bali(m: M) {
  m.store.store.set({ me: { ...m.store.store.get().me, id: 'u1', name: 'Test' } });
  const b = await m.pins.createBoard({ name: 'Bali 2027', startsAt: Date.UTC(2027, 5, 4), endsAt: Date.UTC(2027, 5, 6) });
  await m.pins.addDay(b.id, 'Arrive');
  await m.trips.makeTrip(b.id, ADL);
  await m.trips.saveLeg(b.id, { mode: 'flight', status: 'planned', from: { name: 'Adelaide', lonlat: [138.53, -34.95] }, to: { name: 'Bali', lonlat: [115.17, -8.75] }, startTz: ADL, endTz: DPS });
  return b;
}

describe('a trip', () => {
  let m: M, b: Awaited<ReturnType<typeof bali>>, before = '', file = '';
  beforeAll(async () => { require('expo-sqlite').__resetAll(); m = load(); b = await bali(m); });

  test('can be named and planned before anything is recorded', async () => {
    const s = (await m.trips.loadStory(b.id))!;
    expect(s.legs).toHaveLength(1);
    expect(buildTimeline(s.legs, s.stops)).toMatchObject({ items: [], planned: 1 });
    expect((await m.trips.listTrips()).map((x) => x.board.name)).toEqual(['Bali 2027']);
  });

  test('offers the journeys in its dates, adds only the chosen ones, and only once', async () => {
    await journey(m, 'drive', T, { parked: 15 });
    await journey(m, 'walk', T + 2 * 3600_000, { activity: 'walk' });
    await journey(m, 'work', T + 4 * 3600_000, { purpose: 'work' });
    await journey(m, 'ride', T + 24 * 3600_000, { role: 'passenger', pause: true });
    await journey(m, 'later', T + 40 * 86400_000);
    before = await everything(m);
    const offer = await m.trips.journeysToOffer(b.id);
    expect(offer.map((x) => x.id).sort()).toEqual(['drive', 'ride', 'walk', 'work']);
    expect(offer.find((x) => x.id === 'work')!.purpose).toBe('work');
    expect((await m.trips.loadStory(b.id))!.legs).toHaveLength(1); // offered isn't added
    expect(await m.trips.addJourneys(b.id, ['drive', 'walk', 'ride', 'nobody'])).toBe(3);
    expect(await m.trips.addJourneys(b.id, ['drive'])).toBe(0);
    expect((await m.trips.journeysToOffer(b.id)).map((x) => x.id)).toEqual(['work']);
    expect(await everything(m)).toBe(before);
  });

  test('finds the real stop; the pause on another journey is a break, not a stop', async () => {
    const s = (await m.trips.loadStory(b.id))!;
    expect(s.stops.filter((x) => !x.parked).map((x) => [x.source, x.journeyId, x.kept])).toEqual([['found', 'drive', false]]);
    expect(s.stops.filter((x) => x.parked).map((x) => x.journeyId)).toEqual(['drive']); // until the next one that day; the one after is tomorrow's
    const tl = buildTimeline(s.legs, s.stops);
    expect(tl.items.filter((i) => i.kind === 'gap' && i.why === 'paused')).toHaveLength(1);
    await m.trips.setTrip(b.id, { stopMin: 20 });
    expect((await m.trips.loadStory(b.id))!.stops.filter((x) => !x.parked)).toEqual([]);
    await m.trips.setTrip(b.id, { stopMin: 10 });
  });

  test('a corrected leg moves from driving to passenger in the story, never in the journey', async () => {
    const s = (await m.trips.loadStory(b.id))!, drive = s.legs.find((l) => l.journeyId === 'drive')!;
    expect(totals(s.legs).meters).toMatchObject({ driving: 6600, passenger: 6600, walking: 6600, flying: 0 });
    await m.trips.correctLeg(drive.id, { mode: 'bus', role: 'passenger' });
    expect(totals((await m.trips.loadStory(b.id))!.legs).meters).toMatchObject({ driving: 0, passenger: 13200 });
    expect(await everything(m)).toBe(before);
    await m.trips.correctLeg(drive.id, { mode: null, role: null });
    expect(totals((await m.trips.loadStory(b.id))!.legs).meters.driving).toBe(6600);
  });

  test('part of a journey can be marked as a train, in this story only, and taken back', async () => {
    const saved = await everything(m), was = (await m.trips.loadStory(b.id))!, id = (await m.trips.savePart(b.id, 'drive', { start: T, end: T + 4 * MIN, mode: 'train', role: 'passenger' }))!;
    const s = (await m.trips.loadStory(b.id))!, l = s.legs.find((x) => x.journeyId === 'drive')!;
    expect(l.parts).toMatchObject([{ id, mode: 'train', role: 'passenger' }]);
    expect(s.legs).toHaveLength(was.legs.length); // a part is not another journey
    expect(buildTimeline(s.legs, s.stops).items.filter((i) => i.kind === 'move' && i.leg.journeyId === 'drive').map((i) => i.leg.mode)).toEqual(expect.arrayContaining(['train']));
    expect((await m.trips.loadOuting({ journey: 'drive' }))!.legs[0].parts).toEqual([]); // another story
    expect(await m.trips.savePart(b.id, 'drive', { start: T, end: T, mode: 'bus', role: 'passenger' })).toBeNull();
    await m.trips.removeEvent(id);
    expect((await m.trips.loadStory(b.id))!.legs.find((x) => x.journeyId === 'drive')!.parts).toEqual([]);
    expect(await everything(m)).toBe(saved);
  });

  test('a flight can be marked flown', async () => {
    const f = (await m.trips.loadStory(b.id))!.legs.find((l) => l.mode === 'flight')!;
    await m.trips.saveLeg(b.id, { mode: 'flight', status: 'completed', from: f.from, to: f.to, start: T + 6 * 3600_000, end: T + 11 * 3600_000, startTz: ADL, endTz: DPS }, f.id);
    const s = (await m.trips.loadStory(b.id))!, tl = buildTimeline(s.legs, s.stops);
    expect(tl.items.filter((i) => i.kind === 'flight')).toHaveLength(1);
    expect(s.legs.find((l) => l.mode === 'flight')).toMatchObject({ source: 'manual', meters: 0, endTz: DPS });
  });

  test('stops can be named, split, joined and hidden, and stay that way', async () => {
    const get = async () => (await m.trips.loadStory(b.id))!.stops.filter((x) => !x.hidden && !x.parked);
    let [s] = await get();
    await m.trips.saveStop(b.id, s, { name: 'Bakery' });
    [s] = await get();
    expect(await get()).toHaveLength(1); expect(s).toMatchObject({ name: 'Bakery', kept: true, source: 'found' });
    expect(await m.trips.splitStop(b.id, s, s.end! + 1)).toBeNull();
    await m.trips.splitStop(b.id, s, s.start! + 6 * MIN);
    expect((await get()).map((x) => x.name)).toEqual(['Bakery', null]);
    const [x, y] = await get();
    await m.trips.mergeStops(b.id, x, y);
    [s] = await get();
    expect(await get()).toHaveLength(1); expect((s.end! - s.start!) / MIN).toBeGreaterThan(14);
    await m.trips.saveStop(b.id, s, { hidden: true });
    expect(await get()).toEqual([]);
    await m.trips.saveStop(b.id, { ...s, hidden: false }, { hidden: false });
    expect(await get()).toHaveLength(1);
    await m.trips.saveStop(b.id, null, { name: 'Missed café', start: T + 3 * 3600_000, tz: ADL });
    expect((await get()).map((z) => z.name)).toEqual(['Bakery', 'Missed café']);
  });

  test('photos: only picked ones, with import time kept apart from the time the picture gives', async () => {
    const src = `${m.fs.documentDirectory}picked.jpg`;
    await m.fs.writeAsStringAsync(src, 'jpeg');
    const s = (await m.trips.loadStory(b.id))!, bakery = s.stops.find((x) => x.name === 'Bakery')!, now = Date.now();
    await m.trips.addPhotos(b.id, null, [{ uri: src, exif: { DateTimeOriginal: '2027:06:04 09:10:00' } }, { uri: src }], ADL);
    let x = (await m.trips.loadStory(b.id))!;
    expect(x.loose).toHaveLength(2);
    expect(x.loose[0]).toMatchObject({ takenAt: T + 10 * MIN, takenZoneAssumed: true, missing: false });
    expect(x.loose[0].importedAt).toBeGreaterThanOrEqual(now);
    expect(x.loose[1].takenAt).toBeNull(); // unknown stays unknown
    expect(suggestStop(x.loose[0].takenAt, x.stops)!.name).toBe('Bakery');
    expect(suggestStop(x.loose[1].takenAt, x.stops)).toBeNull();
    await m.trips.movePhoto(x.loose[0].id, bakery.id);
    // one already on the journey is shown by reference
    await m.photos.addTripPhotos('drive', [src]);
    expect(await m.trips.addJourneyPhotos(b.id, bakery.id, 'drive')).toBe(1);
    expect(await m.trips.addJourneyPhotos(b.id, bakery.id, 'drive')).toBe(0);
    x = (await m.trips.loadStory(b.id))!;
    expect(x.stops.find((z) => z.name === 'Bakery')!.media).toHaveLength(2);
    const ref = x.stops.find((z) => z.name === 'Bakery')!.media.find((p) => p.takenAt == null)!;
    await m.trips.removePhoto(ref.id);
    expect((await m.fs.getInfoAsync(ref.uri as string)).exists).toBe(true); // the journey's own photo stays
    await m.trips.addJourneyPhotos(b.id, bakery.id, 'drive');
    expect(takenFrom({ DateTimeOriginal: '2027:06:04 09:10:00', OffsetTimeOriginal: '+08:00' }, ADL)).toEqual({ at: Date.UTC(2027, 5, 4, 1, 10), assumed: false });
    expect(takenFrom({ DateTimeOriginal: '0000:00:00 00:00:00' }, ADL)).toBeNull();
  });

  test('reopens the same, and comes back whole from a backup on another phone, without its pictures', async () => {
    const shape = async (n: M) => { const s = (await n.trips.loadStory(b.id))!; return { info: s.info, legs: s.legs.map((l) => [l.mode, l.role, l.status, l.start, l.endTz, l.meters]), stops: s.stops.map((x) => [x.name, x.start, x.end, x.source, x.hidden]) }; };
    file = JSON.stringify((await m.exp.exportData()).data);
    const was = await shape(m);
    const photos = (await m.trips.loadStory(b.id))!.stops.flatMap((s) => s.media.map((p) => p.uri as string)), loose = (await m.trips.loadStory(b.id))!.loose.map((p) => p.uri as string);
    m = load();
    m.store.store.set({ me: { ...m.store.store.get().me, id: 'u1' } });
    expect(await shape(m)).toEqual(was);
    // restoring onto the same phone changes nothing
    const again = await m.imp.importBackup(m.imp.parseBackup(file));
    expect(again).toMatchObject({ trips: 0, journeys: 0 });
    expect(await shape(m)).toEqual(was);
    // another phone: none of the picture files are there
    for (const u of [...photos, ...loose]) await m.fs.deleteAsync(u, { idempotent: true });
    require('expo-sqlite').__resetAll();
    m = load();
    m.store.store.set({ me: { ...m.store.store.get().me, id: 'u2' } });
    const r = await m.imp.importBackup(m.imp.parseBackup(file));
    expect(r).toMatchObject({ trips: 1, boards: 1 });
    expect(r.photosMissing).toBeGreaterThanOrEqual(3);
    expect(m.imp.summaryText(r)).toMatch(/1 trip story/); expect(m.imp.summaryText(r)).toMatch(/doesn’t contain photos themselves/);
    const s = (await m.trips.loadStory(b.id))!;
    expect(s.legs.filter((l) => l.journeyId).every((l) => !l.missing)).toBe(true);
    expect(s.legs.map((l) => l.meters)).toEqual(was.legs.map((l) => l[5]));
    expect(s.stops.find((x) => x.name === 'Bakery')!.media).toEqual([]);
    expect(() => m.imp.parseBackup(JSON.stringify({ app: 'Road Less Travelled', tripStories: { trips: 'x' } }))).toThrow(/damaged/);
  });
});

describe('deleting', () => {
  test('a trip, or its whole board, leaves every journey as it was', async () => {
    require('expo-sqlite').__resetAll();
    const m = load(), b = await bali(m);
    await journey(m, 'drive', T, { parked: 15 });
    const src = `${m.fs.documentDirectory}p.jpg`;
    await m.fs.writeAsStringAsync(src, 'jpeg');
    await m.photos.addTripPhotos('drive', [src]);
    const before = await everything(m);
    await m.trips.addJourneys(b.id, ['drive']);
    await m.trips.addJourneyPhotos(b.id, null, 'drive');
    const [own] = await m.trips.addPhotos(b.id, null, [{ uri: src }], ADL);
    const s = (await m.trips.loadStory(b.id))!, uri = (id: string) => s.loose.find((p) => p.id === id)!.uri as string, shared = s.loose.find((p) => p.id !== own)!;
    await m.trips.deleteTrip(b.id);
    expect(await m.trips.loadStory(b.id)).toBeNull();
    expect((await m.pins.loadPins()).boards.some((x) => x.id === b.id)).toBe(true);
    expect((await m.fs.getInfoAsync(uri(own))).exists).toBe(false); // the story's own copy
    expect((await m.fs.getInfoAsync(uri(shared.id))).exists).toBe(true); // the journey's
    await m.trips.makeTrip(b.id); await m.trips.addJourneys(b.id, ['drive']);
    await m.pins.deleteBoard(b.id);
    expect(await m.trips.listTrips()).toEqual([]);
    expect(await everything(m)).toBe(before);
  });
  test('a journey deleted later is said to be gone, and never played', async () => {
    require('expo-sqlite').__resetAll();
    const m = load(), b = await bali(m);
    await journey(m, 'drive', T);
    await m.trips.addJourneys(b.id, ['drive']);
    await m.processing.deleteJourney('drive');
    const s = (await m.trips.loadStory(b.id))!;
    expect(s.legs.find((l) => l.journeyId === 'drive')).toMatchObject({ missing: true });
    expect(buildTimeline(s.legs, s.stops).items).toEqual([]);
  });
  test('erasing everything takes the stories too', async () => {
    require('expo-sqlite').__resetAll();
    const m = load(); await bali(m);
    await m.db.wipePersonalData();
    expect((await m.trips.exportStories())).toEqual({ trips: [], events: [], media: [] });
  });
});

describe('playing a journey, or a day, without making a trip', () => {
  let m: M, before = '';
  const morning = new Date(2027, 2, 6, 9).getTime(), day = new Date(2027, 2, 6).getTime(), H = 3600_000; // the phone's own day, as Journeys groups them
  const rows = async () => { const d = await m.db.getDb(); return Promise.all(['trip_stories', 'trip_events', 'trip_media'].map(async (x) => (await d.getAllAsync(`SELECT * FROM ${x}`)).length)); };
  beforeAll(async () => {
    require('expo-sqlite').__resetAll(); m = load();
    m.store.store.set({ me: { ...m.store.store.get().me, id: 'u1', name: 'Test' } });
    await journey(m, 'out', morning, { parked: 15 });
    await journey(m, 'job', morning + 2 * H, { purpose: 'work' });
    await journey(m, 'beach', morning + 4 * H, { activity: 'walk' });
    await journey(m, 'back', morning + 6 * H, { role: 'passenger', pause: true });
    await journey(m, 'tomorrow', morning + 24 * H);
    const d = await m.db.getDb();
    await d.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, title, activity, route, updated_at) VALUES ('blip', 'u1', ?, ?, 'complete', 'driver', 120, NULL, 'drive', NULL, 1)", morning + 9 * H, morning + 9 * H + 60_000);
    await d.runAsync("INSERT INTO points (journey_id, seg, t, lat, lon, acc) VALUES ('blip', 0, ?, -34.9, 138.6, 8)", morning + 9 * H);
    before = await everything(m);
  });

  test('one journey plays as recorded, with only the stops its recording shows, and nothing is saved', async () => {
    const s = (await m.trips.loadOuting({ journey: 'out' }))!, tl = buildTimeline(s.legs, s.stops, { legs: true });
    expect(s).toMatchObject({ outing: 'journey', board: { name: 'Trip out' } });
    expect(tl.items.map((i) => i.kind)).toEqual(['move', 'move']);
    expect(s.stops.map((x) => x.parked)).toEqual([undefined, 'away']); // and where it ended, until the next journey
    expect(s.stops[0]).toMatchObject({ source: 'found', name: null, media: [], kept: false });
    expect(await rows()).toEqual([0, 0, 0]);
    expect(await m.trips.loadOuting({ journey: 'nobody' })).toBeNull();
  });

  test('a day is there and back in order, with Work left out unless asked for', async () => {
    const s = (await m.trips.loadOuting({ day }))!, tl = buildTimeline(s.legs, s.stops, { legs: true });
    expect(s.legs.map((l) => l.journeyId)).toEqual(['out', 'beach', 'back', 'blip']);
    expect(s.work).toEqual({ count: 1, shown: false });
    expect(tl.chapters.filter((c) => c.kind === 'leg').map((c) => c.label)).toEqual(['Trip out', 'Trip beach', 'Trip back', 'Car']);
    const sum = totals(s.legs);
    expect([sum.meters.driving, sum.meters.passenger, sum.meters.walking]).toEqual([6720, 6600, 6600]);
    // the pause and the jump to each new start stay blank; the last one has too little to draw and says so
    expect(tl.items.filter((i) => i.kind === 'gap').map((i) => i.kind === 'gap' && i.why)).toEqual(['between', 'between', 'paused', 'thin']);
    const all = (await m.trips.loadOuting({ day }, true))!;
    expect(all.legs.map((l) => [l.journeyId, !!l.work])).toEqual([['out', false], ['job', true], ['beach', false], ['back', false], ['blip', false]]);
    expect(await rows()).toEqual([0, 0, 0]);
    expect(await everything(m)).toBe(before);
  });

  test('an ordinary day with only a few laps of the garden plays, as a walk with no stops made up', async () => {
    const d = await m.db.getDb(), n = new Date(T + 20 * 86400_000); n.setHours(0, 0, 0, 0);
    const t0 = n.getTime() + 10 * 3600_000;
    for (let i = 0; i < 150; i++) await d.runAsync("INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES ('garden', 0, ?, ?, ?, 6, 0.9)", t0 + i * 5000, -34.9 + (6 * Math.sin(i * 0.75)) / 111_195, 138.6 + (6 * Math.cos(i * 0.75)) / 91_300);
    await d.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, title, activity, moving_ms, route, updated_at) VALUES ('garden', 'u1', ?, ?, 'complete', 'driver', 0, 'Walk', 'walk', 0, '[]', 1)", t0, t0 + 150 * 5000);
    const s = (await m.trips.loadOuting({ day: n.getTime() }))!, tl = buildTimeline(s.legs, s.stops);
    expect(s.stops).toEqual([]);
    expect(tl.items.map((i) => [i.kind, i.leg?.mode])).toEqual([['move', 'walk']]);
    const id = await m.trips.savePart('journey:garden', 'garden', { start: t0, end: t0 + 5 * MIN, mode: 'bus', role: 'passenger' });
    expect((await m.trips.loadOuting({ day: n.getTime() }))!.legs[0].parts).toMatchObject([{ id, mode: 'bus' }]);
    await m.trips.removeEvent(id!); await d.runAsync("DELETE FROM points WHERE journey_id = 'garden'"); await d.runAsync("DELETE FROM journeys WHERE id = 'garden'");
  });

  test('a journey with one point has nothing to draw', async () => {
    const s = (await m.trips.loadOuting({ journey: 'blip' }))!;
    expect(buildTimeline(s.legs, s.stops).items).toMatchObject([{ kind: 'gap', why: 'thin' }]);
  });

  test('what is added afterwards hangs off the journey, shows in its day too, and is not a trip', async () => {
    const own = m.trips.journeyStory('out'), s = (await m.trips.loadOuting({ journey: 'out' }))!;
    const id = await m.trips.saveStop(own, s.stops[0], { name: 'Aldinga' });
    await m.fs.writeAsStringAsync(`${m.fs.documentDirectory}a.jpg`, 'x');
    await m.trips.addPhotos(own, id, [{ uri: `${m.fs.documentDirectory}a.jpg` }], ADL);
    expect(await rows()).toEqual([1, 1, 1]);
    for (const x of [await m.trips.loadOuting({ journey: 'out' }), await m.trips.loadOuting({ day })]) {
      const st = x!.stops.filter((q) => q.journeyId === 'out' && !q.parked);
      expect(st).toMatchObject([{ id, name: 'Aldinga', kept: true, start: s.stops[0].start, end: s.stops[0].end }]);
      expect(st[0].media).toHaveLength(1);
    }
    expect(await m.trips.listTrips()).toEqual([]);
    expect(await everything(m)).toBe(before);
  });

  test('a stop the person adds by hand sits at its own moment of the recording', async () => {
    const at = morning + 6 * H + 100_000, id = await m.trips.saveStop(m.trips.journeyStory('back'), null, { name: 'Sunset', start: at, end: at, tz: ADL, lonlat: [138.6, -34.89] });
    const s = (await m.trips.loadOuting({ day }))!, tl = buildTimeline(s.legs, s.stops), k = tl.stops.findIndex((x) => x.stop.id === id);
    const it = tl.items.find((i) => i.at + i.len === tl.stops[k].at)!;
    expect(it).toMatchObject({ kind: 'move', end: at });
    await m.trips.removeEvent(id);
    expect(await rows()).toEqual([1, 1, 1]); // the row for 'back' went with its last thing
  });

  test('photos already on the journey come at its end, saying nothing about where; at a stop, they are not shown twice', async () => {
    await m.fs.writeAsStringAsync(`${m.fs.documentDirectory}b.jpg`, 'x');
    await m.photos.addTripPhotos('beach', [`${m.fs.documentDirectory}b.jpg`]);
    let s = (await m.trips.loadOuting({ day }))!;
    const card = s.stops.filter(m.trips.isPhotosCard);
    expect(card).toMatchObject([{ lonlat: null, name: 'Photos from this journey' }]);
    expect(card[0].media).toMatchObject([{ takenAt: null }]);
    const order = buildTimeline(s.legs, s.stops, { legs: true }).chapters.map((c) => c.label);
    expect(order.indexOf('Photos from this journey')).toBe(order.indexOf('Trip back') - 1);
    const own = m.trips.journeyStory('beach'), stop = await m.trips.saveStop(own, null, { name: 'Jetty', start: morning + 4 * H + 60_000 });
    expect(await m.trips.addJourneyPhotos(own, stop, 'beach')).toBe(1);
    s = (await m.trips.loadOuting({ day }))!;
    expect(s.stops.filter(m.trips.isPhotosCard)).toEqual([]);
    expect(s.stops.find((x) => x.id === stop)!.media).toHaveLength(1);
  });

  test('a backup keeps it, and deleting the journey takes it away', async () => {
    const file = JSON.stringify((await m.exp.exportData()).data);
    require('expo-sqlite').__resetAll(); m = load();
    m.store.store.set({ me: { ...m.store.store.get().me, id: 'u1', name: 'Test' } });
    const r = await m.imp.importBackup(m.imp.parseBackup(file));
    expect(r.trips).toBe(0); // nothing here was a trip
    expect((await m.trips.loadOuting({ journey: 'out' }))!.stops.find((x) => x.name === 'Aldinga')!.media).toHaveLength(1);
    await m.processing.deleteJourney('out');
    await m.processing.deleteJourney('beach');
    expect(await rows()).toEqual([0, 0, 0]);
  });
});

describe('parked for hours between two journeys', () => {
  const morning = new Date(2027, 2, 6, 9).getTime(), day = new Date(2027, 2, 6).getTime(), H = 3600_000;
  const parked = (s: { stops: import('../tripStories').TripStop[] } | null) => s!.stops.filter((x) => x.parked);
  let m: M, before = '', file = '';
  const pick = (assets: object[] | null) => jest.doMock('expo-image-picker', () => ({ launchImageLibraryAsync: async () => ({ canceled: !assets, assets }) }));
  beforeAll(async () => {
    require('expo-sqlite').__resetAll(); m = load();
    m.store.store.set({ me: { ...m.store.store.get().me, id: 'u1', name: 'Test' } });
    await journey(m, 'there', morning);
    await journey(m, 'on', morning + 3 * H);
    // the second sets off from where the first ended
    const d = await m.db.getDb(), e = (await d.getFirstAsync<{ lat: number }>("SELECT lat FROM points WHERE journey_id = 'there' ORDER BY t DESC LIMIT 1"))!.lat;
    await d.runAsync("UPDATE points SET lat = lat + ? WHERE journey_id = 'on'", e + 34.9);
    before = await everything(m);
  });
  afterAll(() => jest.dontMock('expo-image-picker'));

  test('is a stop with its length, in the day and in the journey itself, and reading it saves nothing', async () => {
    for (const s of [await m.trips.loadOuting({ day }), await m.trips.loadOuting({ journey: 'there' })]) {
      const [p, ...more] = parked(s), end = s!.legs[0].end!;
      expect(more).toEqual([]);
      expect(p).toMatchObject({ start: end, end: morning + 3 * H, parked: 'here', journeyId: 'there', kept: false, name: null });
      const tl = buildTimeline(s!.legs, s!.stops, { legs: true });
      expect(tl.stops).toHaveLength(1);
      expect(tl.stops[0].at).toBe(tl.items.filter((i) => i.leg.journeyId === 'there').reduce((n, i) => n + i.len, 0)); // after the first, before the second
    }
    expect(parked(await m.trips.loadOuting({ journey: 'on' }))).toEqual([]); // nothing after it that day
    expect((await m.trips.exportStories()).events).toEqual([]);
  });

  test('looking in the chooser and picking nothing leaves no trace; what is picked stays with that stop', async () => {
    pick(null);
    const [p] = parked(await m.trips.loadOuting({ day })), own = m.trips.storyFor(`day:${day}`, 'day', p.journeyId)!;
    expect(own).toBe('journey:there');
    expect(await m.trips.addToStop(own, p)).toEqual([]);
    expect((await m.trips.exportStories()).events).toEqual([]);
    const src = `${m.fs.documentDirectory}park.jpg`;
    await m.fs.writeAsStringAsync(src, 'jpeg');
    m = load(); m.store.store.set({ me: { ...m.store.store.get().me, id: 'u1', name: 'Test' } });
    pick([{ uri: src, type: 'image' }]);
    expect(await m.trips.addToStop(own, p)).toHaveLength(1);
    for (const s of [await m.trips.loadOuting({ day }), await m.trips.loadOuting({ journey: 'there' })]) {
      const all = s!.stops;
      expect(all).toHaveLength(1);
      expect(all[0]).toMatchObject({ kept: true, parked: 'here', start: p.start, end: p.end });
      expect(all[0].media).toHaveLength(1);
    }
    expect(await m.trips.addToStop(own, parked(await m.trips.loadOuting({ day }))[0])).toHaveLength(1); // another, to the same stop
    expect((await m.trips.loadOuting({ day }))!.stops.map((x) => x.media.length)).toEqual([2]);
    expect(await everything(m)).toBe(before);
  });

  test('left out, it stays left out; and it never runs over a Work journey that is left out', async () => {
    let s = (await m.trips.loadOuting({ day }))!;
    await m.trips.saveStop('journey:there', s.stops[0], { hidden: true });
    const was = s.stops[0];
    s = (await m.trips.loadOuting({ day }))!;
    expect(s.stops.filter((x) => !x.hidden)).toEqual([]);
    await m.trips.saveStop('journey:there', was, { hidden: false });
    await journey(m, 'shift', morning + 5 * H, { purpose: 'work' });
    expect(parked(await m.trips.loadOuting({ day })).filter((x) => x.journeyId === 'on')).toEqual([]);
    expect(parked(await m.trips.loadOuting({ day }, true)).filter((x) => x.journeyId === 'on')).toHaveLength(1);
    await m.processing.deleteJourney('shift');
  });

  test('comes back from a backup with its photos, still at that stop', async () => {
    file = JSON.stringify((await m.exp.exportData()).data);
    require('expo-sqlite').__resetAll(); m = load();
    m.store.store.set({ me: { ...m.store.store.get().me, id: 'u1', name: 'Test' } });
    await m.imp.importBackup(m.imp.parseBackup(file));
    const s = (await m.trips.loadOuting({ day }))!, st = s.stops.filter((x) => !m.trips.isPhotosCard(x));
    expect(st).toMatchObject([{ kept: true, journeyId: 'there', end: morning + 3 * H }]);
    expect(st[0].media.map((x) => x.missing)).toEqual([false, false]);
  });
});

describe('the made-up demo', () => {
  test('has everything the player must cope with, and says it is made up', () => {
    const { demoStory } = require('../../data/tripDemo') as typeof import('../../data/tripDemo');
    const s = demoStory(), tl = buildTimeline(s.legs, s.stops), t = totals(s.legs);
    expect(s.board.name).toMatch(/made-up demo/i);
    expect(tl.items.map((i) => (i.kind === 'gap' ? `gap:${i.why}` : i.kind)).filter((k) => k !== 'move')).toEqual(['gap:lost', 'flight', 'gap:between', 'gap:between']);
    expect(tl.chapters.filter((c) => c.kind === 'day')).toHaveLength(3);
    expect(s.stops.map((x) => x.media.length)).toEqual([1, 1, 0]);
    expect(s.stops.flatMap((x) => x.media).every((p) => (p.credit || (p.kind === 'video' && /made for this app/.test(p.caption!))) && p.takenAt == null)).toBe(true);
    for (const k of ['driving', 'passenger', 'walking'] as const) expect(t.meters[k]).toBeGreaterThan(1000);
    expect(t.meters.flying).toBe(0); expect(tl.planned).toBe(1); expect(tl.repeated).toEqual([]);
  });
});
