/**
 * A closed place, all the way through: it is still found, and says why, but nothing in the app sends
 * anyone there. Each suggesting function is asked twice: with its own best answer open, and then closed.
 */
jest.mock('../planner', () => ({ placesFor: async () => ({ places: [], offline: true }), exploredNear: async () => 0 }));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), dismissTo: jest.fn() } }));
jest.mock('../roadData', () => ({ overpassRequest: () => Promise.reject(new Error('offline')) }));

import { Linking } from 'react-native';
import { LonLat, haversine } from '../../core/geo';
import { DEFAULT_PREFS, withBudget } from '../../core/outings';
import * as C from '../../core/communityPosts';
import { newPin } from '../../core/pins';
import { Place } from '../../core/places';
import { getDb } from '../../data/db';
import { store } from '../../state/store';
import { asPlace, catalogue, catalogueEntryFor, inSeason, searchCatalogue } from '../catalogue';
import { askClosed, closedAsk } from '../closedAsk';
import { openNearby } from '../closedNearby';
import { __resetClosures, closureFor, closures, isShut, openCheck } from '../closures';
import { closerPlaces } from '../closer';
import * as community from '../communityTest';
import { curatedDestinations } from '../curation';
import { gemsNear } from '../gemFinder';
import { fitsNear } from '../howLong';
import { openAgain } from '../openAgain';
import { openDirections } from '../navigation';
import { planOutings } from '../outings';
import { createBoard, pinTo, planBoard } from '../pins';
import { directionsTo } from '../placeActions';
import { closedHere, recommendOnly } from '../recommend';
import * as spotlight from '../spotlight';
import { whereNext } from '../widgets';

const HENLEY: LonLat = [138.4935, -34.92], VICTOR: LonLat = [138.6169, -35.5522];
const none = () => ({ ids: new Set<string>(), visited: [] as LonLat[] });
const list = closures(), real = [...list];
const close = (p: Pick<Place, 'id' | 'name'>, more: object = {}) => {
  const e = catalogueEntryFor(p as any), c = curatedDestinations().find((x) => `curated:${x.id}` === p.id);
  list.push({ id: 'test', name: p.name ?? '', ids: [p.id, ...((e?.aliases as string[]) ?? []), ...(c ? [`curated:${c.id}`] : [])], state: 'closed', reason: 'A made-up storm.', page: 'https://example.org', checked: '2026-12-30', ...more } as any);
  __resetClosures();
};
const reopen = () => { list.length = 0; list.push(...real); __resetClosures(); };

const entry = (id: string) => asPlace(catalogueEntryFor({ id })!);
const deep = () => entry('pick:deep-creek-np');
const at = (s: string) => new Date(s); // the test machine's clock; places with hours use Adelaide's

afterEach(() => { reopen(); askClosed(null); });

describe('nothing that suggests places offers one that is closed', () => {
  const near = async (from: LonLat, budget: number) => (await planOutings(withBudget({ ...DEFAULT_PREFS }, budget), () => {}, 0, { start: { name: 'x', lonlat: from } } as any) as any).outings ?? [];
  const ways: [string, () => Promise<Pick<Place, 'id' | 'name' | 'lonlat'>[]>][] = [
    ['Find a hidden gem', async () => { const r = await gemsNear(VICTOR, 120, none()); return [...r.gems, ...r.longer].map((g) => g.place); }],
    ['How long have you got', async () => (await fitsNear(VICTOR, 120, Date.parse('2027-01-05T00:00:00Z'))).list.map((f) => f.gem.place)],
    ['Closer than you think', async () => (await closerPlaces(HENLEY)).list.map((c) => c.place)],
    ['the planner', async () => (await near(VICTOR, 240)).flatMap((o: any) => o.stops.map((s: any) => s.place))],
    ['Discover, Explore and the empty Feed', async () => recommendOnly(catalogue().places.filter((p) => haversine(p.lonlat, VICTOR) < 30_000).map(asPlace))],
    ['Open and close by', async () => openNearby(deep()).map((x) => x.place)],
    ['Photo of the week', async () => { const s = await spotlight.photoOfTheWeek(); return s ? [s.place as any] : []; }],
  ];
  test.each(ways)('%s', async (_n, ask) => {
    const open = await ask();
    expect(open.length).toBeGreaterThan(0);
    close(open[0]);
    expect(isShut(open[0] as any)).toBe(true);
    const now = await ask();
    expect(now.length).toBeGreaterThan(0);
    expect(now.map((p) => p.id)).not.toContain(open[0].id);
    for (const p of now) expect({ name: p.name, shut: isShut(p as any) }).toEqual({ name: p.name, shut: false });
  });

  test('the last photo of the week is not kept from before it closed', async () => {
    const s = (await spotlight.photoOfTheWeek())!;
    expect(await spotlight.cachedSpotlight(null)).toBeTruthy();
    close(s.place as any);
    expect(await spotlight.cachedSpotlight(null)).toBeNull();
  });

  test('the widget passes over a closed place on their own list, and one near them', async () => {
    const db = await getDb(), me = store.get().me.id, t = entry('osm:r582119'), z = entry('pick:morgans-beach');
    await db.runAsync("INSERT INTO journeys (id, user_id, started_at, status, updated_at) VALUES ('j1', ?, 1, 'done', 1)", me);
    await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon) VALUES (?, 0, 1, ?, ?)', 'j1', t.lonlat[1], t.lonlat[0]);
    expect((await whereNext()).idea).not.toMatch(/Talisker|Deep Creek|Tapanappa|Blowhole/);
    for (const p of [t, z]) await db.runAsync('INSERT INTO discoveries (id, user_id, title, category, lat, lon, visited_at, created_at, updated_at, wish) VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, 1)', p.id, me, p.name, 'other', p.lonlat[1], p.lonlat[0]);
    expect((await whereNext()).idea).toBe(z.name);
  });

  test('a plan from a board leaves a closed pin out, and says why', async () => {
    const b = await createBoard({ name: 'South' });
    for (const p of [entry('osm:r582119'), entry('pick:morgans-beach')]) await pinTo([b.id], { kind: 'place', place: p });
    const plan = (await planBoard(b.id, { minutes: 300, start: { from: VICTOR, name: 'Victor Harbor' }, extra: false }))!;
    expect(plan.included).toHaveLength(1);
    expect(plan.omitted).toEqual([expect.objectContaining({ name: 'Talisker Conservation Park', reason: expect.stringMatching(/Closed for now.*Bushfire/) })]);
  });

  test('a member’s photo of a closed place never leads Home', async () => {
    const place = { id: 'osm:n383963968', name: 'Ingalalla Falls', kind: 'waterfall' as const, lonlat: [138.34283, -35.53108] as LonLat, verified: true };
    await community.setActor('explorer-a');
    const post = await community.submit({ place, caption: 'Running well after the rain this week.', photo: 'file:///kept/a1.jpg', consentPublic: true, consentRoute: false });
    await spotlight.setFeatureConsent(post.id, true, true);
    await community.setActor('moderator');
    await community.act((s) => C.moderate(s, 'moderator', post.id, 'approved'));
    await spotlight.selectForWeek(post.id);
    expect((await spotlight.currentSpotlight('fleurieu'))?.kind).toBe('member');
    close({ id: place.id, name: place.name });
    expect((await spotlight.currentSpotlight('fleurieu'))?.kind).not.toBe('member');
    reopen();
    const pool = spotlight.editorialPool();
    expect(pool.some((c) => /Talisker|Deep Creek/.test(c.place.name ?? ''))).toBe(false);
    expect(pool.length).toBeGreaterThan(20);
  });
});

describe('"Take me there" says so first', () => {
  let opened: string[] = [];
  beforeEach(() => { opened = []; jest.spyOn(Linking, 'openURL').mockImplementation(async (u: string) => { opened.push(u); }); });
  test('closed: no route, from the place, a post’s tag, a saved pin or a stop in a plan', async () => {
    directionsTo(deep());
    expect(closedAsk()).toMatchObject({ info: { label: 'Partly closed', hold: true } });
    expect(closedAsk()!.go).toBeUndefined();
    askClosed(null);
    await openDirections([138.1551, -35.6229], { names: ['Talisker Conservation Park'] });
    expect(closedAsk()).toMatchObject({ info: { label: 'Closed for now' } });
    expect(opened).toEqual([]);
  });
  test('partly closed but worth going: the reason first, then the way', () => {
    directionsTo(entry('pick:seal-bay-cp'));
    expect(closedAsk()!.info.openNow).toMatch(/boardwalk/);
    expect(closedAsk()!.go).toBeDefined();
    directionsTo(entry('osm:r1346622')); // open, but we hold only the middle of the park
    expect(closedAsk()!.go).toBeUndefined();
  });
  test('an open place, or a person near a closed one, goes straight on', async () => {
    await openDirections([138.49, -34.92], { names: ['Henley Beach'] });
    await openDirections([138.1551, -35.6229], { names: ['Talisker Conservation Park'], told: true });
    expect(closedAsk()).toBeNull();
  });
});

describe('what it says', () => {
  test('a closed place is still found, and keeps its place in Discover', () => {
    expect(searchCatalogue({ text: 'talisker' }).map((p) => p.id)).toContain('osm:r582119');
    expect(closedHere([entry('osm:r582119')]).map((p) => p.name)).toEqual(['Talisker Conservation Park']);
  });
  test('Deep Creek: what is closed, what is open, when it was read, where', () => {
    const c = closureFor(deep(), at('2026-12-31T10:00'))!;
    expect(c).toMatchObject({ label: 'Partly closed', read: 'Last checked 30 December 2026' });
    expect(c.reason).toMatch(/Deep Creek Waterfall.*Aaron Creek/); expect(c.openNow).toMatch(/Stringybark Campground/); expect(c.page).toMatch(/^https:\/\/www\.parks\.sa\.gov\.au/);
  });
  test('it never ends by itself: past the date, and long after anyone read the page, it says to check', () => {
    const tree = entry('osm:n418751925');
    expect(closureFor(tree, at('2027-01-05T10:00'))).toMatchObject({ hold: true, when: 'Until 28 February 2027, by its page.' });
    expect(closureFor(tree, at('2027-03-20T10:00'))).toMatchObject({ hold: true, label: 'It may be open again', read: expect.stringMatching(/^Check it’s open before you go/) });
  });
  test('an open place says when its page was read, then to check after 60 days', () => {
    const p = entry('pick:belair-national-park');
    expect(openCheck(p, at('2027-01-02T10:00'))[0].text).toMatch(/^Last checked \d+ December 2026/);
    expect(openCheck(p, at('2027-04-02T10:00'))[0].text).toMatch(/^Check it’s open before you go/);
    expect(openCheck(p, at('2027-01-02T10:00')).some((x) => /fire season/.test(x.text))).toBe(true);
    expect(openCheck(p, at('2027-07-02T10:00')).some((x) => /fire season/.test(x.text))).toBe(false);
  });
  test('closed overnight: nothing by day, held at night, in Adelaide’s time', () => {
    const p = entry('pick:totness-rp');
    expect(closureFor(p, at('2027-01-05T02:00:00Z'))).toBeNull(); // 12:30 pm
    expect(closureFor(p, at('2027-01-05T08:00:00Z'))).toMatchObject({ hold: false, label: 'Closes at 9 pm' }); // 6:30 pm
    expect(closureFor(p, at('2027-01-05T12:00:00Z'))).toMatchObject({ hold: true, label: 'Closed until 5 am' }); // 10:30 pm
    expect(closureFor(p, at('2027-01-05T17:00:00Z'))).toMatchObject({ hold: true }); // 3:30 am
    expect(closureFor(p, at('2027-01-20T12:00:00Z'))).toBeNull(); // not one of the dates
  });
  test('the same months every year', () => {
    const p = entry('osm:r1013442');
    for (const y of [2027, 2029]) { expect(closureFor(p, at(`${y}-06-01T10:00`))?.when).toBe('1 May to 31 December, every year.'); expect(closureFor(p, at(`${y}-02-01T10:00`))).toBeNull(); }
    const winter = catalogue().places.find((e) => e.evidence.pick?.open && !inSeason(e, at('2027-01-10T10:00')))!;
    expect(closureFor(winter, at('2027-01-10T10:00'))).toMatchObject({ hold: true, label: 'Closed for the season' });
  });
  test('every entry has an official page, a date, plain words and places we hold', () => {
    const known = (require('../../data/curatedPlaces.json') as { places: { id: string }[] }).places;
    for (const c of closures()) {
      expect(c.page).toMatch(/^https:\/\/www\.parks\.sa\.gov\.au\//); expect(c.checked).toMatch(/^\d{4}-\d\d-\d\d$/);
      expect(c.reason).not.toMatch(/—|due to|temporarily|prior to|&/);
      for (const id of c.ids) expect({ id, held: id.startsWith('curated:') ? known.some((x) => `curated:${x.id}` === id) : !!catalogueEntryFor({ id }) }).toEqual({ id, held: true });
    }
  });
});

test('open and close by: near the closed place, checked, open, and no four-wheel drive needed', () => {
  const o = openNearby(deep());
  expect(o.length).toBeGreaterThanOrEqual(2); expect(o.length).toBeLessThanOrEqual(3);
  for (const x of o) { expect(isShut(x.place)).toBe(false); expect(x.away).toBeLessThan(60_000); expect(x.place.name).not.toMatch(/Tunkalilla|Blowhole|Boat Harbor/); }
  if (process.env.SAY) console.log(o.map((x) => `${x.place.name} ${(x.away / 1000).toFixed(1)}`).join(', '));
});

test('"Open again" shows once a closed pin is open, for a month, unless they have been since', () => {
  const pin = newPin({ kind: 'place', place: entry('osm:r582119') }, 'p1', 1), t0 = Date.parse('2027-01-02T10:00');
  const a = openAgain([pin], {}, t0);
  expect(a.again.size).toBe(0);
  for (let i = list.length - 1; i >= 0; i--) if (list[i].id === 'talisker-cp') list.splice(i, 1);
  __resetClosures();
  const b = openAgain([pin], a.seen, t0 + 86_400_000);
  expect([...b.again]).toEqual(['p1']);
  expect(openAgain([{ ...pin, visitedAt: t0 + 2 * 86_400_000 }], b.seen, t0 + 3 * 86_400_000).again.size).toBe(0);
  expect(openAgain([pin], b.seen, t0 + 40 * 86_400_000)).toMatchObject({ seen: {}, again: new Set() });
});
