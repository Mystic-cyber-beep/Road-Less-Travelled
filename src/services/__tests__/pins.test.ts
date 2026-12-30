import type { Place } from '../../core/places';

const place = (id: string, kind: Place['kind'], name: string, lonlat: [number, number], extra: Partial<Place> = {}): Place =>
  ({ id, kind, name, lonlat, source: 'osm', info: {}, ...extra });

function fresh() {
  require('expo-sqlite').__resetAll();
  jest.resetModules();
  return {
    pins: require('../pins') as typeof import('../pins'),
    db: require('../../data/db') as typeof import('../../data/db'),
    store: require('../../state/store') as typeof import('../../state/store'),
  };
}
/** The app closed and opened again: same database, nothing in memory. */
function relaunch() {
  jest.resetModules();
  return require('../pins') as typeof import('../pins');
}

test('the old Want to go list moves into a "Want to go" board once, and stays readable where it was', async () => {
  const { pins, db, store } = fresh();
  const d = await db.getDb();
  const me = store.store.get().me.id;
  const ins = (id: string, title: string, cat: string, lat: number, lon: number, wish: number) => d.runAsync(
    "INSERT INTO discoveries (id, user_id, title, note, category, lat, lon, visited_at, photos, shared, wish, created_at, updated_at, synced) VALUES (?, ?, ?, 'note', ?, ?, ?, 1, '[]', 0, ?, 1, 1, 0)",
    id, me, title, cat, lat, lon, wish);
  await ins('w1', 'Waterfall Gully', 'waterfall', -34.9665, 138.68, 1);
  await ins('w2', 'Cleland Wildlife Park', 'wildlife', -34.967, 138.699, 1);
  await ins('b1', 'Morialta Falls', 'waterfall', -34.9017, 138.7225, 0); // been there: not a wish
  await db.kvSet('placeref:w1', { id: 'osm:gully', kind: 'waterfall', wikidata: 'Q5' });

  await pins.initPins();
  let boards = await pins.listBoards();
  expect(boards.map((b) => [b.board.name, b.count, b.board.system])).toEqual([['Want to go', 2, 'wish']]);
  expect(boards[0].pins.map((p) => p.place.name).sort()).toEqual(['Cleland Wildlife Park', 'Waterfall Gully']);
  expect(boards[0].pins.find((p) => p.discoveryId === 'w1')!.place.id).toBe('osm:gully');

  // the entries themselves are untouched
  expect((await d.getAllAsync<any>('SELECT id, wish FROM discoveries ORDER BY id')).map((r) => [r.id, r.wish])).toEqual([['b1', 0], ['w1', 1], ['w2', 1]]);

  // running again (every launch) adds nothing twice; an unpinned entry isn't brought back
  const p2 = relaunch();
  await p2.initPins();
  const wb = (await p2.listBoards())[0];
  await p2.unpin(wb.board.id, wb.pins.find((p) => p.discoveryId === 'w2')!.id);
  const p3 = relaunch();
  await p3.initPins();
  boards = await p3.listBoards();
  expect(boards[0].count).toBe(1);
  // a new Want to go entry saved the old way (map long-press) joins the board on the next load
  await ins('w3', 'Hallett Cove', 'walk', -35.076, 138.505, 1);
  const p4 = relaunch();
  await p4.initPins();
  expect((await p4.listBoards())[0].pins.map((p) => p.place.name)).toContain('Hallett Cove');
});

test('one pin on several boards (no duplicate rows), move, copy, cover, delete, and it all persists', async () => {
  const { pins, db } = fresh();
  await db.kvSet('community:test:v1', { posts: [{ id: 'post-1', status: 'approved' }] });
  await pins.initPins();
  const bali = await pins.createBoard({ name: 'Bali 2027', country: 'ID', startsAt: Date.UTC(2027, 6, 1), endsAt: Date.UTC(2027, 6, 14) });
  const local = await pins.createBoard({ name: 'Local hidden gems' });
  expect(local.someday).toBe(true);
  expect(bali.someday).toBe(false);
  const gitgit = place('osm:n815318079', 'waterfall', 'Gitgit Waterfall', [115.13508, -8.19356]);
  const p1 = await pins.pinTo([bali.id], { kind: 'place', place: gitgit });
  // the same waterfall from a feed post (another id, a few metres away) onto another board: same pin
  const p2 = await pins.pinTo([local.id, bali.id], { kind: 'post', postId: 'post-1', place: { id: 'curated:gitgit', name: 'Gitgit Waterfall', kind: 'waterfall', lonlat: [115.1352, -8.1937] }, photo: 'file:///g.jpg', credit: 'Explorer A (test)' });
  expect(p2.id).toBe(p1.id);
  const d = await db.getDb();
  expect((await d.getFirstAsync<any>('SELECT COUNT(*) AS n FROM pins')).n).toBe(1);
  expect((await d.getFirstAsync<any>('SELECT COUNT(*) AS n FROM board_pins')).n).toBe(2);
  expect(await pins.isPinned({ kind: 'place', place: { ...gitgit, id: 'curated:gitgit' } })).toBe(true);

  const route = await pins.pinTo([local.id], { kind: 'route', routeId: 'adv:hills-summit-loop', title: 'Hills summit loop', place: place('curated:mount-lofty-summit', 'lookout', 'Mount Lofty Summit', [138.7085, -34.978]) });
  await pins.setCover(local.id, route.id);
  await pins.movePin(route.id, local.id, bali.id);
  await pins.copyPin(route.id, local.id);
  await pins.unpin(bali.id, route.id);

  // relaunch: everything is still there
  const again = relaunch();
  await again.initPins();
  const boards = await again.listBoards();
  const get = (id: string) => boards.find((b) => b.board.id === id)!;
  expect(get(bali.id).pins.map((p) => p.place.name)).toEqual(['Gitgit Waterfall']);
  expect(get(local.id).pins.map((p) => p.origin).sort()).toEqual(['place', 'route']);
  expect(get(bali.id).board.startsAt).toBe(Date.UTC(2027, 6, 1));
  expect(get(bali.id).pins[0].photo).toBe('file:///g.jpg');

  // deleting a board keeps pins that are on another board, and drops ones on no board
  await again.deleteBoard(local.id);
  const after = await again.listBoards();
  expect(after.map((b) => b.board.name)).toEqual(['Bali 2027']);
  expect((await d.getFirstAsync<any>('SELECT COUNT(*) AS n FROM pins')).n).toBe(1); // the route went
});

test('a pin from a withdrawn post keeps the private place only', async () => {
  const { pins, db } = fresh();
  await db.kvSet('community:test:v1', { posts: [{ id: 'post-ok', status: 'approved' }, { id: 'post-gone', status: 'approved' }] });
  await pins.initPins();
  const b = await pins.createBoard({ name: 'Bali 2027' });
  const mk = (id: string, name: string, lon: number) => ({ kind: 'post' as const, postId: id, place: { id: `p:${id}`, name, kind: 'waterfall', lonlat: [lon, -8.2] as [number, number] }, photo: `file:///${id}.jpg`, credit: 'Explorer B (test)' });
  await pins.pinTo([b.id], mk('post-ok', 'Banyumala Waterfall', 115.10));
  await pins.pinTo([b.id], mk('post-gone', 'Gitgit Waterfall', 115.135));
  // the author withdraws one post
  await db.kvSet('community:test:v1', { posts: [{ id: 'post-ok', status: 'approved' }] });
  const again = relaunch();
  await again.initPins();
  const list = (await again.listBoards())[0].pins;
  const gone = list.find((p) => p.place.name === 'Gitgit Waterfall')!;
  expect(gone).toMatchObject({ withdrawn: true, photo: null, credit: null, postId: null });
  expect(gone.place.lonlat).toEqual([115.135, -8.2]);
  expect(list.find((p) => p.place.name === 'Banyumala Waterfall')!.photo).toBe('file:///post-ok.jpg');
});

test('itinerary days persist, and plan from the board saves a normal outing', async () => {
  const { pins } = fresh();
  await pins.initPins();
  const b = await pins.createBoard({ name: 'Bali 2027' });
  const P = (id: string, kind: Place['kind'], name: string, ll: [number, number]) => pins.pinTo([b.id], { kind: 'place', place: place(id, kind, name, ll, { wikidata: 'Q' + id.length }) });
  const monkey = await P('osm:r9732447', 'reserve', 'Mandala Wisata Wenara Wana', [115.25811, -8.51877]);
  const palace = await P('osm:w284575978', 'heritage', 'Puri Saren Agung', [115.26271, -8.50672]);
  const gitgit = await P('osm:n815318079', 'waterfall', 'Gitgit Waterfall', [115.13508, -8.19356]);
  const d1 = await pins.addDay(b.id);
  const d2 = await pins.addDay(b.id);
  await pins.assignToDay(b.id, palace.id, d1.id);
  await pins.assignToDay(b.id, monkey.id, d1.id);
  await pins.assignToDay(b.id, gitgit.id, d2.id);
  await pins.moveInItinerary(b.id, monkey.id, -1);
  const again = relaunch();
  const s = await again.loadPins(true);
  const { itinerary } = require('../../core/pins') as typeof import('../../core/pins');
  const it = itinerary(s.entries.filter((e) => e.boardId === b.id), s.days.filter((d) => d.boardId === b.id));
  expect(it.days.map((g) => [g.day!.label, g.entries.map((e) => e.pinId)])).toEqual([['Day 1', [monkey.id, palace.id]], ['Day 2', [gitgit.id]]]);
  expect(it.unassigned).toEqual([]);

  // phone in Adelaide: planning starts in Bali (the pin nearest the middle of the board, or the one chosen)
  const plan = (await again.planBoard(b.id, { minutes: 180, here: [138.6, -34.92], start: { from: [115.25811, -8.51877], name: 'Mandala Wisata Wenara Wana', pinId: monkey.id } }))!;
  expect(plan.startName).toBe('Mandala Wisata Wenara Wana');
  expect(plan.outing!.totalMin).toBeLessThanOrEqual(180);
  expect(plan.included).toEqual([palace.id]);
  expect(plan.omitted.map((o) => o.pinId)).toEqual([gitgit.id]);
  const auto = (await again.planBoard(b.id, { minutes: 180, here: [138.6, -34.92] }))!;
  expect(auto.from[0]).toBeGreaterThan(115);
  const outings = require('../outings') as typeof import('../outings');
  const saved = await outings.saveOuting(plan.from, plan.outing!);
  expect((await outings.savedOutings())[0].id).toBe(saved.id);
  expect(saved.outing.startName).toBe('Mandala Wisata Wenara Wana');
});

test('shared board (test mode): share from a private board, the other account accepts and copies into theirs without duplicates', async () => {
  const { pins } = fresh();
  const shared = require('../sharedBoards') as typeof import('../sharedBoards');
  const S = require('../../core/sharedBoards') as typeof import('../../core/sharedBoards');
  await pins.initPins();
  const mine = await pins.createBoard({ name: 'Bali 2027', startsAt: Date.UTC(2027, 6, 1) });
  const g = await pins.pinTo([mine.id], { kind: 'place', place: place('osm:n815318079', 'waterfall', 'Gitgit Waterfall', [115.13508, -8.19356]) });
  await pins.updatePin(g.id, { note: 'our villa is next door' });
  await shared.createSharedBoard('Bali with B');
  const { kvGet } = require('../../data/db') as typeof import('../../data/db');
  let s = await kvGet<any>('pins:shared:test:v1', null);
  const id = s.boards[0].id;
  expect(await shared.shareFromBoard(id, (await pins.listBoards()).find((b) => b.board.id === mine.id)!.pins)).toBe(1);
  await shared.act((x, who) => S.invite(x, who, id, 'explorer-b', 'editor'));
  await shared.setActor('explorer-b');
  await shared.act((x, who) => S.accept(x, who, id));
  s = await kvGet<any>('pins:shared:test:v1', null);
  expect(JSON.stringify(s)).not.toMatch(/villa|2027/);
  const theirs = await pins.createBoard({ name: 'B’s trip' });
  await shared.copyToMyBoard(id, [s.boards[0].pins[0].id], theirs.id);
  await shared.copyToMyBoard(id, [s.boards[0].pins[0].id], theirs.id);
  const after = (await pins.listBoards()).find((b) => b.board.id === theirs.id)!;
  expect(after.count).toBe(1);
  expect(after.pins[0].id).toBe(g.id); // the same place is one pin (on this shared test phone)
});

test('one tap in the Feed saves to the board it belongs on, making a first one when there is none', async () => {
  const { pins } = fresh();
  const { quickPin } = require('../feedMix') as typeof import('../feedMix');
  await pins.initPins();
  const src = (id: string, name: string) => ({ place: place(id, 'beach', name, [138.5, -35]), kind: 'place' as const });
  const { name: first } = await quickPin(src('osm:a', 'Second Valley') as any);
  expect(first).toBe('Places to go');
  expect((await quickPin(src('osm:b', 'Rapid Bay') as any)).name).toBe(first);
  const falls = await pins.createBoard({ name: 'Waterfalls' });
  expect((await quickPin({ kind: 'place', place: place('osm:c', 'waterfall', 'Ingalalla Falls', [138.4, -35.4]) } as any)).id).toBe(falls.id);
  expect((await quickPin(src('osm:d', 'Sellicks Beach') as any)).name).toBe(first); // the last board used is only for waterfalls
  const b = (await pins.listBoards()).filter((x) => x.board.name === first);
  expect(b.map((x) => x.pins.map((p) => p.place.name).sort())).toEqual([['Rapid Bay', 'Second Valley', 'Sellicks Beach']]);
});
