/** The one trip: its people, whose idea each pin was, where it stays, its days; kept in the backup, gone when it should be, and never in what is sent. */
import type { Place } from '../../core/places';

function load() {
  jest.resetModules();
  return {
    exp: require('../dataExport') as typeof import('../dataExport'), imp: require('../dataImport') as typeof import('../dataImport'), pins: require('../pins') as typeof import('../pins'),
    trips: require('../trips') as typeof import('../trips'), stories: require('../tripStories') as typeof import('../tripStories'), db: require('../../data/db') as typeof import('../../data/db'),
    core: require('../../core/bigTrip') as typeof import('../../core/bigTrip'), store: require('../../state/store') as typeof import('../../state/store'), fs: require('expo-file-system/legacy') as any,
  };
}
type M = ReturnType<typeof load>;
const place = (id: string, name: string, lonlat: [number, number]): Place => ({ id, kind: 'waterfall', name, lonlat, source: 'osm', info: {} });
const SPOTS = [place('t:1', 'First falls', [115.1, -8.3]), place('t:2', 'Second falls', [115.2, -8.4]), place('t:3', 'Third falls', [115.3, -8.45]), place('t:4', 'Fourth falls', [115.35, -8.6])];
const D = (n: number) => Date.UTC(2027, 6, n);
async function bali(m: M) {
  m.store.store.set({ me: { ...m.store.store.get().me, id: 'u-1', name: 'Sam' } });
  const b = await m.pins.createBoard({ name: 'Bali with Jess', startsAt: D(1), endsAt: D(6) });
  const pins = []; for (const p of SPOTS) pins.push(await m.pins.pinTo([b.id], { kind: 'place', place: p }));
  await m.trips.startTrip(b.id); await m.trips.addFriend(b.id, ' Jess ');
  const [jess] = (await m.trips.loadExtras(b.id)).people;
  await m.trips.saidBy(b.id, pins[1].id, jess.id);
  await m.trips.saveStay(b.id, { name: 'The rice field house', lonlat: [115.26, -8.5], from: D(1), to: D(5), note: 'Key under the pot' });
  return { b, pins, jess };
}

beforeEach(() => require('expo-sqlite').__resetAll());

test('a trip has its people, their ideas and its stay; a name goes in once', async () => {
  const m = load(), { b, pins, jess } = await bali(m), x = await m.trips.loadExtras(b.id);
  expect(await m.trips.addFriend(b.id, 'jess')).toBe(false); expect(await m.trips.addFriend(b.id, '  ')).toBe(false);
  expect(jess.name).toBe('Jess'); expect(x.by).toEqual({ [pins[1].id]: jess.id }); expect(x.stays).toMatchObject([{ name: 'The rice field house', from: D(1), to: D(5) }]);
  await m.trips.dropFriend(b.id, jess.id);
  expect(await m.trips.loadExtras(b.id)).toMatchObject({ people: [], by: {} });
  expect(m.pins.boardPins(await m.pins.loadPins(), b.id)).toHaveLength(4);
});

test('a place put on day 3 makes the days before it, and the plan reads the board, the travel and the stay together', async () => {
  const m = load(), { b, pins } = await bali(m);
  await m.trips.putOnDay(b.id, pins[0].id, 2);
  const s = await m.pins.loadPins(), leg: any = { id: 'l', source: 'manual', mode: 'flight', start: Date.parse('2027-07-01T01:00:00Z'), startTz: 'Asia/Makassar', title: 'Flight' };
  const plan = m.core.tripPlan(s.boards.find((x) => x.id === b.id)!, s.days, s.entries, m.pins.boardPins(s, b.id), [leg], (await m.trips.loadExtras(b.id)).stays);
  expect(plan.days).toHaveLength(6);
  expect(plan.days[2].pins.map((p) => p.id)).toEqual([pins[0].id]); expect(plan.pins).toHaveLength(3);
  expect(plan.days[0]).toMatchObject({ legs: [{ id: 'l' }], arrive: [{ name: 'The rice field house' }] });
  expect(plan.days.map((d) => !!d.night)).toEqual([true, true, true, true, false, false]);
});

test('Make the days: every place gets one, the day they fly in stays free, and a day already made is left alone', async () => {
  const m = load(), { b, pins } = await bali(m);
  await m.trips.putOnDay(b.id, pins[3].id, 1);
  const leg: any = { id: 'l', source: 'manual', mode: 'flight', start: Date.parse('2027-07-01T01:00:00Z'), startTz: 'Asia/Makassar', title: 'Flight' };
  expect(await m.trips.makeDays(b.id, [leg], (await m.trips.loadExtras(b.id)).stays, null)).toBe(3);
  const s = await m.pins.loadPins(), plan = m.core.tripPlan(s.boards.find((x) => x.id === b.id)!, s.days, s.entries, m.pins.boardPins(s, b.id), [leg], []);
  expect(plan.pins).toEqual([]); expect(plan.days[0].pins).toEqual([]); expect(plan.days[1].pins.map((p) => p.id)).toEqual([pins[3].id]); expect(plan.days).toHaveLength(6);
});

test('all of it is in the backup and comes back; restoring twice doubles nothing', async () => {
  const m = load(), { b } = await bali(m), text = JSON.stringify((await m.exp.exportData()).data);
  await m.db.wipePersonalData();
  expect((await m.trips.loadExtras(b.id)).stays).toEqual([]);
  await m.imp.importBackup(JSON.parse(text)); await m.imp.importBackup(JSON.parse(text));
  const s = await m.pins.loadPins(), id = s.boards.find((x) => x.name === 'Bali with Jess')!.id, x = await m.trips.loadExtras(id), second = m.pins.boardPins(s, id).find((p) => p.place.name === 'Second falls')!;
  expect(x.people.map((p) => p.name)).toEqual(['Jess']); expect(x.stays).toMatchObject([{ name: 'The rice field house', note: 'Key under the pot' }]);
  expect(m.core.friendOf(x, second.id)?.name).toBe('Jess');
});

test('Delete everything takes all three tables; so does deleting the board', async () => {
  const m = load(), { b } = await bali(m), left = async () => { const d = await m.db.getDb(); return Promise.all(['trip_stays', 'trip_people', 'trip_ideas'].map(async (t) => (await d.getAllAsync(`SELECT * FROM ${t}`)).length)); };
  expect(await left()).toEqual([1, 1, 1]);
  await m.pins.deleteBoard(b.id);
  expect(await left()).toEqual([0, 0, 0]);
  await bali(m); await m.db.wipePersonalData();
  expect(await left()).toEqual([0, 0, 0]);
});

test('what is sent never has the stay, a flight or an own spot in it unless ticked', () => {
  const { core } = load(), pin = (name: string): any => ({ id: name, place: { name } }), days: any = [{ pins: [pin('First falls'), pin('Mum’s')], arrive: [{ name: 'The rice field house', note: 'Key under the pot' }], legs: [{ title: 'Flight GA 400' }] }];
  const pub = (p: any) => (p.place.name === 'Mum’s' ? null : p.place.name), plain = core.tripWords('Bali', null, days, pub);
  expect(plain).toBe('Bali\n\nDay 1: First falls, a spot of ours');
  const all = core.tripWords('Bali', null, days, pub, { stays: true, travel: true });
  expect(all).toContain('staying at The rice field house'); expect(all).toContain('GA 400'); expect(all).not.toContain('Key under');
});

test('a stay is read by the trip’s own pages and its backup, and by nothing else', () => {
  const fs = require('fs'), path = require('path'), root = path.join(__dirname, '../..'), out: string[] = [];
  const walk = (d: string) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) { if (f.name !== '__tests__') walk(p); } else if (/\.tsx?$/.test(f.name) && /trip_stays|services\/trips'|\.\/trips'|core\/bigTrip'|\.\/bigTrip'/.test(fs.readFileSync(p, 'utf8'))) out.push(path.relative(root, p)); } };
  walk(root);
  expect(out.sort()).toEqual(['app/pins/plan.tsx', 'app/trip/[id].tsx', 'app/trip/board.tsx', 'app/trip/index.tsx', 'app/trip/new.tsx', 'app/trip/stay.tsx', 'app/trip/way.tsx', 'components/TripGoingTab.tsx', 'components/TripParts.tsx', 'components/TripPlanTab.tsx', 'components/TripWatchTab.tsx', 'components/TripWayMap.tsx',
    'data/tripTables.ts', 'data/whose.ts', 'data/deleting.ts', 'services/dataExport.ts', 'services/dataImport.ts', 'services/keepOnline.ts' /* its own copy online, for nobody else; off */, 'services/tripStories.ts', 'services/trips.ts'].sort());
});

const t0 = Date.UTC(2027, 6, 1, 2), HOUR = 3_600_000;
/** A phone as the version before this left it: trips made with the old My trips, and none of the new tables. */
async function oldPhone(m: M) {
  m.store.store.set({ me: { ...m.store.store.get().me, id: 'u-1', name: 'Sam' } });
  const b = await m.pins.createBoard({ name: 'Old trip', startsAt: D(1), endsAt: D(3) }), plain = await m.pins.createBoard({ name: 'Only a board', startsAt: D(9) }), d = await m.db.getDb();
  const p = await m.pins.pinTo([b.id], { kind: 'place', place: SPOTS[0] }), day = await m.pins.addDay(b.id, 'Market day'); await m.pins.assignToDay(b.id, p.id, day.id);
  for (const [id, at, act] of [['j1', t0, 'drive'], ['j2', t0 + 2 * HOUR, 'walk'], ['j3', t0 + 48 * HOUR, 'drive']] as const) {
    await d.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, activity, title, updated_at) VALUES (?, 'u-1', ?, ?, 'complete', 'driver', 5000, ?, ?, ?)", id, at, at + HOUR, act, `Journey ${id}`, at);
    for (let i = 0; i < 20; i++) await d.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES (?, 0, ?, ?, 115.2, 5, 10)', id, at + i * 5000, -8.4 + i * 0.0005);
  }
  await m.stories.makeTrip(b.id, 'Asia/Makassar'); await m.stories.addJourneys(b.id, ['j1', 'j2', 'j3']);
  await m.stories.saveLeg(b.id, { mode: 'flight', status: 'planned', title: 'Flight home', start: t0 + 50 * HOUR, startTz: 'Asia/Makassar', endTz: 'Australia/Adelaide' });
  await m.stories.saveStop(b.id, null, { name: 'Lunch', start: t0 + HOUR, tz: 'Asia/Makassar' }); await m.stories.setTrip(b.id, { startedAt: t0 - HOUR });
  await d.execAsync('DROP TABLE trip_stays; DROP TABLE trip_people; DROP TABLE trip_ideas; PRAGMA user_version = 12');
  return { b, plain, p };
}
const TABLES = ['journeys', 'points', 'pin_boards', 'pins', 'board_pins', 'board_days', 'trip_stories', 'trip_events', 'trip_media'];
const rowsOf = async (m: M) => { const d = await m.db.getDb(); return Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, await d.getAllAsync(`SELECT * FROM ${t}`)]))); };

test('a phone with trips made before this opens with every row as it was, and its trip has the new page’s things too', async () => {
  let m = load(); const { b, plain } = await oldPhone(m), before = JSON.stringify(await rowsOf(m));
  m = load(); m.store.store.set({ me: { ...m.store.store.get().me, id: 'u-1' } });
  const d = await m.db.getDb();
  expect((await d.getFirstAsync<any>('PRAGMA user_version')).user_version).toBeGreaterThanOrEqual(13);
  expect(JSON.stringify(await rowsOf(m))).toBe(before);
  await m.pins.initPins();
  expect((await m.stories.listTrips()).map((r) => r.board.name)).toEqual(['Old trip']); // a board with dates isn't made a trip by itself
  expect(await m.trips.loadExtras(b.id)).toEqual({ people: [], by: {}, stays: [] });
  const s = await m.pins.loadPins(), story = (await m.stories.loadStory(b.id))!, plan = m.core.tripPlan(s.boards.find((x) => x.id === b.id)!, s.days, s.entries, m.pins.boardPins(s, b.id), story.legs, []);
  expect(plan.days).toHaveLength(3); expect(plan.days[0]).toMatchObject({ day: { label: 'Market day' }, pins: [{}] }); expect(plan.days[2].legs.map((l) => l.title)).toEqual(['Flight home']);
  expect(story.stops.some((x) => x.name === 'Lunch')).toBe(true);
  const days = await m.trips.tripDays(story);
  expect(days.map((x) => [x.date, x.day.items.map((j) => j.id)])).toEqual([['2027-07-01', ['j1', 'j2']], ['2027-07-03', ['j3']]]);
  expect(days.map((x) => m.core.dayNo(story.board, days.map((y) => y.date), x.date))).toEqual([1, 3]);
  await m.trips.saveStay(b.id, { name: 'Guesthouse', lonlat: null, from: D(1), to: D(2), note: null }); await m.trips.startTrip(plain.id);
  expect((await m.trips.loadExtras(b.id)).stays).toHaveLength(1); expect(await m.stories.listTrips()).toHaveLength(2);
});

test('a backup from before this still opens, and brings the trip back whole; one with these things opens where there are none', async () => {
  let m = load(); await oldPhone(m);
  m = load(); m.store.store.set({ me: { ...m.store.store.get().me, id: 'u-1' } });
  const data: any = JSON.parse(JSON.stringify((await m.exp.exportData()).data)); delete data.tripExtras; // as the older version wrote it
  await m.db.wipePersonalData();
  const sum = await m.imp.importBackup(data), story = (await m.stories.loadStory((await m.stories.listTrips())[0].board.id))!;
  expect(sum).toBeTruthy(); expect(story.board.name).toBe('Old trip'); expect(story.legs.filter((l) => l.journeyId).length).toBe(3); expect(story.legs.map((l) => l.title)).toContain('Flight home');
  expect(() => m.imp.parseBackup(JSON.stringify({ ...data, tripExtras: { stays: 'x' } }))).toThrow(/damaged/);
});

test('what somebody else on this phone sees of it: nothing; and it is there again when its owner is back', async () => {
  const m = load(), { b } = await bali(m), { changeHands } = require('../../data/accountThings') as typeof import('../../data/accountThings'), d = await m.db.getDb();
  await m.db.kvSet('trip:ways', { a: { line: [], m: 1, s: 1 } });
  await m.db.inTransaction(() => changeHands(d as any, 'u-1', 'u-2'));
  expect(await m.trips.loadExtras(b.id)).toEqual({ people: [], by: {}, stays: [] }); expect(await m.db.kvGet('trip:ways', null)).toBeNull();
  await m.db.inTransaction(() => changeHands(d as any, 'u-2', 'u-1'));
  const x = await m.trips.loadExtras(b.id); expect(x.stays).toMatchObject([{ name: 'The rice field house', lonlat: [115.26, -8.5] }]); expect(x.people).toHaveLength(1); expect(Object.keys(x.by)).toHaveLength(1);
});

test('the trips in order, and which day a day is', () => {
  const { core } = load(), r = (n: string, startsAt: number | null, endsAt: number | null = null) => ({ n, board: { startsAt, endsAt } });
  expect(core.tripOrder([r('long ago', D(1), D(2)), r('some day', null), r('later', D(20)), r('now', D(8), D(12)), r('just over', D(5), D(9))], D(10)).map((x) => x.n)).toEqual(['now', 'later', 'some day', 'just over', 'long ago']);
  expect(core.dayNo({ startsAt: D(1) }, [], '2027-07-03')).toBe(3); expect(core.dayNo({ startsAt: D(3) }, [], '2027-07-01')).toBeNull();
  expect(core.dayNo({ startsAt: null }, ['2027-07-09', '2027-07-04', '2027-07-09'], '2027-07-09')).toBe(2);
});

test('a way that is only planned is golden and not lit, on the same map as a drive; what was driven or walked is drawn as Journeys draws it', () => {
  const fs = require('fs'), path = require('path'), src = (f: string) => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8') as string, way = src('components/TripWayMap.tsx'), map = src('components/DriveMap.tsx');
  expect(way).toMatch(/<DriveMap [^>]*\bplan\b/); expect(way).not.toMatch(/<Map\b|StaticMap|Lamp/); expect(map).toMatch(/lit && !plan/); expect(map).toMatch(/plan \? null : standAlongSteps/);
  expect(src('components/TripWatchTab.tsx')).toMatch(/<DayFeature/);
  expect(src('app/trip/new.tsx')).toMatch(/Just names on this phone/);
});
