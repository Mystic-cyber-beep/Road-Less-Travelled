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
  expect(out.sort()).toEqual(['app/trip/[id].tsx', 'app/trip/board.tsx', 'app/trip/index.tsx', 'app/trip/new.tsx', 'app/trip/stay.tsx', 'app/trip/way.tsx', 'components/TripGoingTab.tsx', 'components/TripParts.tsx', 'components/TripPlanTab.tsx', 'components/TripWatchTab.tsx', 'components/TripWayMap.tsx',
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

// ——— what a checker found ———
const fsx = () => require('fs') as typeof import('fs'), srcOf = (f: string) => fsx().readFileSync(require('path').join(__dirname, '../..', f), 'utf8');
/** From now on, the phone's storage refuses this. */
const refuse = async (m: M, what: string) => (await m.db.getDb()).execAsync(`CREATE TRIGGER no BEFORE ${what} BEGIN SELECT RAISE(ABORT, 'no room'); END`);
const allow = async (m: M) => (await m.db.getDb()).execAsync('DROP TRIGGER no');

test('the way of a planned trip asks nobody for anything: without the squares it is dots', async () => {
  const m = load(), { b } = await bali(m), was = (globalThis as any).fetch, asked: string[] = [];
  (globalThis as any).fetch = async (u: any) => { asked.push(String(u?.url ?? u)); throw new Error('no'); };
  const X = globalThis as any, xhr = X.XMLHttpRequest; X.XMLHttpRequest = class { open(_: string, u: string) { asked.push(u); } send() {} setRequestHeader() {} abort() {} };
  try { expect(await m.trips.findWays(b.id, [[[115.1, -8.3], [115.12, -8.31]], [[115.1, -8.3], [115.26, -8.5]], [[115.1, -8.3], [115.9, -8.9]]])).toEqual({}); await new Promise((r) => setTimeout(r, 50)); } finally { X.fetch = was; X.XMLHttpRequest = xhr; }
  expect(asked).toEqual([]);
  // and it can't: nothing that fetches is called on the way there
  const way = srcOf('services/phoneRoutes.ts'), fn = way.slice(way.indexOf('export async function keptDrive'), way.indexOf('export const phoneProvider')), trips = srcOf('services/trips.ts');
  expect(fn).not.toMatch(/fetchArea|askFor|overpass|ensureTiles|getSquares|setRoadFocus|kept =/); expect(trips).not.toMatch(/routeInTime|phoneProvider|routeProvider|getRoute\b/);
});

test('a trip with only a last day keeps it when something else is changed, and can have a first day put to it', async () => {
  const m = load(); m.store.store.set({ me: { ...m.store.store.get().me, id: 'u-1' } });
  const b = await m.pins.createBoard({ name: 'Home by then', endsAt: D(12) });
  await m.trips.saveTrip(b, { name: 'Home by the twelfth', from: null, to: D(12), who: [] });
  const now = async () => (await m.pins.loadPins()).boards.find((x) => x.id === b.id)!;
  expect(await now()).toMatchObject({ name: 'Home by the twelfth', startsAt: null, endsAt: D(12), someday: false });
  await m.trips.saveTrip(await now(), { name: 'Home', from: D(2), to: D(12), who: [] }); expect(await now()).toMatchObject({ startsAt: D(2), endsAt: D(12) });
  await m.trips.saveTrip(await now(), { name: 'Home', from: null, to: null, who: [] }); expect(await now()).toMatchObject({ startsAt: null, endsAt: null, someday: true });
});

test('the board’s planner is the old one: every choice it had, and it never makes a trip by itself', () => {
  const plan = srcOf('app/pins/plan.tsx');
  for (const w of ['A few days', 'My days (', 'Stay in one place', 'Move on each day', 'DurationScale', 'Choose where to start', 'Finish: ', 'Save ${d.label} and open it', 'Put these days on the board', 'setChosen']) expect(plan).toContain(w);
  expect(plan).not.toMatch(/startTrip|makeTrip|\/trip\//);
  const board = srcOf('app/pins/[id].tsx'); expect(board).toContain("mode: s.days.some("); expect(board).toContain('Turn this board into a trip'); expect(srcOf('app/trip/index.tsx')).toContain('Start from a board');
});

test('Make the days leaves out a place that is closed, and the page says so', async () => {
  const m = load(); m.store.store.set({ me: { ...m.store.store.get().me, id: 'u-1' } });
  const { CLOSURES } = { CLOSURES: require('../../data/closures.json') as any }, list: any[] = Array.isArray(CLOSURES) ? CLOSURES : CLOSURES.closures ?? CLOSURES.places, { isShut } = require('../closures') as typeof import('../closures');
  const shut = list.map((c) => ({ ...SPOTS[0], id: c.ids[0], name: c.name })).find((p) => p.id && isShut(p))!; expect(shut).toBeTruthy();
  const b = await m.pins.createBoard({ name: 'Days', startsAt: D(1), endsAt: D(4) });
  for (const p of [SPOTS[1], SPOTS[2], shut]) await m.pins.pinTo([b.id], { kind: 'place', place: p });
  expect(await m.trips.makeDays(b.id, [], [], null)).toBe(2);
  const s = await m.pins.loadPins(), on = s.entries.filter((e) => e.boardId === b.id && e.dayId).map((e) => s.pins.find((p) => p.id === e.pinId)!.place.id);
  expect(on.sort()).toEqual(['t:2', 't:3']); expect(m.trips.shutPins(m.pins.boardPins(s, b.id)).map((p) => p.place.id)).toEqual([shut.id]);
  expect(srcOf('components/TripPlanTab.tsx')).toContain('Closed for now, so not given a day');
});

test('a flight is on the day it is where it leaves from', () => {
  const { core } = load(), at = Date.parse('2027-07-01T22:30:00Z'); // 08:00 on the 2nd in Adelaide
  expect(core.wholeDay(at, 'Australia/Adelaide')).toBe(D(2));
  expect(srcOf('components/TripPlanTab.tsx')).toContain('dayWords(wholeDay(l.start, l.startTz))');
});

test('a trip that couldn’t be saved leaves nothing behind, and trying again makes one', async () => {
  const m = load(); m.store.store.set({ me: { ...m.store.store.get().me, id: 'u-1' } }); await m.pins.loadPins(); await m.stories.storyReady();
  const jess = m.core.newFriend([], 'Jess', 'p-1')!, go = () => m.trips.saveTrip(null, { name: 'Bali', from: D(1), to: D(3), who: [jess] }), boards = async () => (await m.pins.loadPins()).boards.filter((b) => b.system !== 'wish').length;
  await refuse(m, 'INSERT ON trip_people'); await expect(go()).rejects.toThrow(); expect(await boards()).toBe(0); expect(await m.stories.listTrips()).toEqual([]);
  await allow(m); const id = await go(); expect(await boards()).toBe(1); expect((await m.trips.loadExtras(id)).people).toEqual([jess]);
});

test('a board that couldn’t be deleted still has all of its trip; deleted, its roads are forgotten too', async () => {
  const m = load(), { b } = await bali(m), d = await m.db.getDb(), line = { line: [[115.1, -8.3], [115.2, -8.4]], m: 9, s: 9 };
  await m.db.kvSet('trip:ways', { [b.id]: { a: line }, other: { b: line } });
  const before = [await m.trips.loadExtras(b.id), await m.stories.listTrips()];
  await refuse(m, 'DELETE ON pin_boards'); await expect(m.pins.deleteBoard(b.id)).rejects.toThrow();
  expect([await m.trips.loadExtras(b.id), await m.stories.listTrips()]).toEqual(before); expect(Object.keys(await m.db.kvGet<any>('trip:ways', {}))).toEqual([b.id, 'other']);
  await allow(m); await m.pins.deleteBoard(b.id);
  expect(await m.trips.loadExtras(b.id)).toEqual({ people: [], by: {}, stays: [] }); expect(Object.keys(await m.db.kvGet<any>('trip:ways', {}))).toEqual(['other']); expect((await d.getAllAsync('SELECT * FROM trip_stories')).length).toBe(0);
});

test('two changes to the days at once make no day twice', async () => {
  const m = load(), { b, pins } = await bali(m);
  await Promise.all([m.trips.putOnDay(b.id, pins[0].id, 2), m.trips.putOnDay(b.id, pins[1].id, 2), m.trips.putOnDay(b.id, pins[2].id, 1), m.trips.makeDays(b.id, [], [], null)]);
  const days = (await m.pins.loadPins()).days.filter((x) => x.boardId === b.id);
  expect(days.length).toBeLessThanOrEqual(6); expect(new Set(days.map((x) => x.label)).size).toBe(days.length); expect(new Set(days.map((x) => x.ord)).size).toBe(days.length);
});

test('ninety days are ninety days', () => {
  const { core } = load(), board: any = { id: 'b', startsAt: D(1), endsAt: D(1) + 89 * 86_400_000 };
  expect(core.tripPlan(board, [], [], [], [], []).days).toHaveLength(90); expect(core.daysOf({ startsAt: D(1), endsAt: D(1) * 2 })).toBe(366);
});

test('a backup is held to what the app itself would let in', async () => {
  const m = load(), { b } = await bali(m), long = 'x'.repeat(5000), people = Array.from({ length: 30 }, (_, i) => ({ id: `q${i}`, board_id: 'o', name: i ? `${i}${long}` : 'jess', color: '#FFB92E' }));
  await m.trips.restoreExtras({ people, stays: [{ id: 's1', board_id: 'o', name: long, lon: 999, lat: 5, starts_at: D(4), ends_at: D(2), note: long }, { id: 's2', board_id: 'o', name: '  ' }, { id: 's3', board_id: 'o', name: 'Fine', lon: 115, lat: -8, starts_at: 1e300 }, null],
    ideas: [{ board_id: 'o', pin_id: 'p', person_id: 'nobody' }] }, () => b.id, () => 'p');
  const x = await m.trips.loadExtras(b.id);
  expect(x.people).toHaveLength(8); expect(x.people.filter((p) => /jess/i.test(p.name))).toHaveLength(1); expect(Math.max(...x.people.map((p) => p.name.length))).toBe(24); expect(x.by.p).toBeUndefined();
  const [s1, s3] = ['s1', 's3'].map((id) => x.stays.find((s) => s.id === id)!);
  expect(s1).toMatchObject({ lonlat: null, from: D(4), to: D(4) }); expect(s1.name).toHaveLength(80); expect(s1.note!.length).toBe(1000); expect(s3).toMatchObject({ lonlat: [115, -8], from: null }); expect(x.stays.some((s) => s.id === 's2')).toBe(false);
});

test('a day abroad opens the phone’s page of that day only when it is the same day here', () => {
  const { core } = load(), at = (h: number, day = 3) => new Date(2027, 6, day, h).getTime();
  expect(core.samePhoneDay('2027-07-03', [at(8), at(22)])).toBe(at(0)); expect(core.samePhoneDay('2027-07-03', [at(20), at(2, 4)])).toBeNull(); expect(core.samePhoneDay('2027-07-03', [at(9, 4)])).toBeNull();
});

test('Going: planned flights are listed, nothing is ticked beforehand, and no distance is said where none is known', () => {
  const going = srcOf('components/TripGoingTab.tsx');
  expect(going).toContain('story.legs.map((l) => ({ ord'); expect(going).not.toMatch(/setPicked\((found|offer|r)/); expect(going).toMatch(/!sum\.meters\[k\] \? fmtDuration/); expect(going).toMatch(/j\.distance_m \? ` · \$\{fmtKm/);
});

test('a page that says "Saving…" itself keeps the bubble away, and only while it is there', async () => {
  const m = load(); m.store.store.set({ me: { ...m.store.store.get().me, id: 'u-1' } }); await m.pins.loadPins();
  const slowly = async () => { let free!: () => void; const held = m.db.inTransaction(() => new Promise<void>((r) => { free = r; })), made = m.pins.createBoard({ name: 'Slow' }); await new Promise((r) => setTimeout(r, 1200)); const t = m.store.store.get().toast?.text; free(); await held; await made; return t; };
  const back = m.pins.savingSaidHere(); expect(await slowly()).toBeUndefined(); back(); back();
  expect(await slowly()).toBe('Saving…');
});

test('with big letters on a small phone: names stay on the page, a word isn’t cut in two, and a trip’s name goes under its photos', () => {
  const parts = srcOf('components/TripParts.tsx'), list = srcOf('app/trip/index.tsx');
  expect(parts).toMatch(/maxWidth: '100%'[\s\S]{0,260}flexShrink: 1/); expect(parts).toMatch(/minWidth: 58, flexShrink: 0/); expect(parts).not.toMatch(/[ {]width: 58/); expect(list).toMatch(/under = fontScale > 1\.3/);
});
