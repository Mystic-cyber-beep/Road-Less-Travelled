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
  expect(out.sort()).toEqual(['app/pins/plan.tsx', 'app/trip/[id].tsx', 'app/trip/board.tsx', 'app/trip/index.tsx', 'app/trip/new.tsx', 'app/trip/stay.tsx', 'app/trip/way.tsx', 'components/TripParts.tsx', 'components/TripPlanTab.tsx', 'components/TripWatchTab.tsx', 'components/TripWayMap.tsx',
    'data/db.ts', 'data/tripTables.ts', 'services/dataExport.ts', 'services/dataImport.ts', 'services/tripStories.ts', 'services/trips.ts']);
});
