import type { Place } from '../../core/places';

const place = (id: string, kind: Place['kind'], name: string, lonlat: [number, number]): Place => ({ id, kind, name, lonlat, source: 'osm', info: {} });

function fresh() {
  require('expo-sqlite').__resetAll();
  jest.resetModules();
  return {
    pins: require('../pins') as typeof import('../pins'),
    days: require('../boardDays') as typeof import('../boardDays'),
  };
}

const ADELAIDE: [number, number] = [138.6007, -34.9285];

test('a holiday board split into days, put on its itinerary without losing anything', async () => {
  const { pins, days } = fresh();
  const b = await pins.createBoard({ name: 'Fleurieu weekend', start: { name: 'Adelaide CBD', lonlat: ADELAIDE } });
  const other = await pins.createBoard({ name: 'Somewhere else' });
  const add = (id: string, kind: Place['kind'], name: string, ll: [number, number], boards = [b.id]) => pins.pinTo(boards, { kind: 'place', place: place(id, kind, name, ll) });
  const willunga = await add('osm:willunga', 'beach', 'Port Willunga', [138.465, -35.262]);
  const ochre = await add('osm:ochre', 'reserve', 'Ochre Point, Moana', [138.47338, -35.2031], [b.id, other.id]);
  const granite = await add('osm:granite', 'reserve', 'Granite Island', [138.632, -35.565]);
  const horseshoe = await add('osm:horseshoe', 'beach', 'Horseshoe Bay', [138.682, -35.533]);
  const second = await add('osm:second', 'beach', 'Second Valley', [138.2186, -35.5115]);
  const ingalalla = await add('osm:ingalalla', 'waterfall', 'Ingalalla Falls', [138.34283, -35.53108]);
  // the owner already made one day, named it, and put a pin there; another pin stays unplanned
  const sat = await pins.addDay(b.id, 'Saturday');
  await pins.assignToDay(b.id, granite.id, sat.id);
  const keep = await add('osm:keep', 'heritage', 'Old Mill (not chosen)', [138.7, -34.9]);

  const chosen = [willunga, ochre, granite, horseshoe, second, ingalalla].map((p) => p.id);
  expect(await days.boardHasDays(b.id)).toBe(true);
  const plan = (await days.planBoardDays(b.id, { minutes: 360, pinIds: chosen, mode: 'base' }))!;
  expect(plan.startName).toBe('Adelaide CBD'); // the board's own start, not the phone's location
  expect(plan.days.length).toBeGreaterThanOrEqual(2);
  for (const d of plan.days) expect(d.outing.totalMin).toBeLessThanOrEqual(360);
  expect(plan.days.flatMap((d) => d.pinIds).sort()).toEqual([...chosen].sort());

  const added = await days.saveDaysToBoard(b.id, plan);
  expect(added).toBe(plan.days.length - 1); // Saturday is reused, the rest are new

  // relaunch: everything is still there
  jest.resetModules();
  const again = require('../pins') as typeof import('../pins');
  const s = await again.loadPins(true);
  const mine = s.days.filter((d) => d.boardId === b.id).sort((x, y) => x.ord - y.ord);
  expect(mine[0]).toMatchObject({ id: sat.id, label: 'Saturday' }); // kept its name
  expect(mine.slice(1).map((d) => d.label)).toEqual(plan.days.slice(1).map((d) => d.label));
  // each day holds its planned pins in driving order
  for (const [i, d] of plan.days.entries()) {
    const es = s.entries.filter((e) => e.boardId === b.id && e.dayId === mine[i].id).sort((x, y) => x.ord - y.ord);
    expect(es.map((e) => e.pinId)).toEqual(d.pinIds);
  }
  // the pin that wasn't chosen is untouched, the pins and the other board are all still there
  expect(s.entries.find((e) => e.boardId === b.id && e.pinId === keep.id)!.dayId).toBeNull();
  expect(s.entries.filter((e) => e.boardId === b.id)).toHaveLength(7);
  expect(s.entries.filter((e) => e.boardId === other.id).map((e) => e.pinId)).toEqual([ochre.id]);
  expect(s.pins).toHaveLength(7);

  // and now "My days" plans the board as arranged
  const days2 = require('../boardDays') as typeof import('../boardDays');
  const mineDays = (await days2.planBoardDays(b.id, { minutes: 360, mode: 'mine' }))!;
  expect(mineDays.days.map((d) => d.label)).toEqual(mine.map((d) => d.label));
  expect(mineDays.days.map((d) => d.pinIds)).toEqual(plan.days.map((d) => d.pinIds));
});

test('a road trip with a finish: each day starts where the last one ended', async () => {
  const { pins, days } = fresh();
  const b = await pins.createBoard({ name: 'Coast road' });
  const add = (id: string, kind: Place['kind'], name: string, ll: [number, number]) => pins.pinTo([b.id], { kind: 'place', place: place(id, kind, name, ll) });
  await add('osm:willunga', 'beach', 'Port Willunga', [138.465, -35.262]);
  await add('osm:second', 'beach', 'Second Valley', [138.2186, -35.5115]);
  await add('osm:horseshoe', 'beach', 'Horseshoe Bay', [138.682, -35.533]);
  const plan = (await days.planBoardDays(b.id, { minutes: 180, mode: 'roadtrip', start: { from: ADELAIDE, name: 'Adelaide CBD' }, finish: { lonlat: [138.6169, -35.5522], name: 'Victor Harbor' } }))!;
  expect(plan.days.length).toBeGreaterThanOrEqual(2);
  for (let i = 1; i < plan.days.length; i++) expect(plan.days[i].from).toEqual(plan.days[i - 1].outing.finish!.lonlat);
  expect(plan.days[plan.days.length - 1].outing.finish!.name).toBe('Victor Harbor');
  for (const d of plan.days) if (!d.long) expect(d.outing.totalMin).toBeLessThanOrEqual(180);
});
