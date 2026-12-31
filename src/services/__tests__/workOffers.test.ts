import { UNSORTED, weekHtml, weekOf, weekPdf, weekRows } from '../../core/workWeek';
import { guessSort } from '../../core/workClients';
import { PLACE as P, Trip, overlappingClients, trip } from './workDays';

/** Trips matched to clients' times for the person to look over: nothing counts before they say so. Made-up people only. */
jest.mock('../../core/units', () => { const u = jest.requireActual('../../core/units'); u.setUnits('km'); return { ...u, deviceLocale: () => 'en-AU' }; });
const TZ = 'Australia/Adelaide', at = (s: string) => Date.parse(`2027-02-${s}:00+10:30`), NOW = at('08T09:00');
let w: typeof import('../workReport'), db: any, me: string;
async function phone(trips: Trip[]) {
  jest.resetModules(); require('expo-sqlite').__resetAll();
  db = await require('../../data/db').getDb(); w = require('../workReport');
  const { store } = require('../../state/store'); me = store.get().me.id; store.set({ purposePrefs: { work: true, ways: ['drive', 'people'] } });
  await w.changePrefs((p) => ({ ...p, tz: TZ, places: 'towns', initials: true }));
  for (const x of trips) {
    await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, activity, distance_m, purpose, updated_at) VALUES (?, ?, ?, ?, 'complete', ?, ?, 99, ?, 0)", x.id, me, x.start, x.end, x.role ?? 'driver', x.activity ?? 'drive', x.purpose === undefined ? 'work' : x.purpose);
    for (const p of x.fixes) await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES (?, ?, ?, ?, ?, ?, ?)', x.id, p.seg, p.t, p.lat, p.lon, p.acc, p.speed);
  }
}
const time = (who: string, a: string, b: string) => w.saveClient({ who, start: at(a), end: at(b) }, undefined, NOW);
const week = async (key = 'week:2027-02-01') => { const r = (await w.review('week', key))!.report; return { r, w: weekOf(r, NOW) }; };
const clients = async (day: string, key?: string) => (await week(key)).w.days.find((d) => d.key === day)!.clients.map((c) => [c.who, c.km]);
type Offer = Awaited<ReturnType<typeof w.offers>>[number];
/** One press, by what they have said about driving to and from home. */
const accept = async (o: Offer, on: Record<string, boolean> = {}) => { const x = w.answersOf(o, (await w.reportPrefs()).homePaid, on); await w.sortDrives(x.sorted, x.looked, x.open); return x; };
const pays = (homePaid?: 'yes' | 'no' | 'unsure') => w.changePrefs((p) => ({ ...p, homePaid }));
const seen = (o: Offer) => o.drives.map((x) => [x.d.id, x.who.join('+'), x.sort]);

test('two clients at once: the trips in and leading to each are matched, shared ones for both, and counted only when accepted', async () => {
  await phone(overlappingClients()); await w.saveShift({ start: at('03T09:00'), end: at('03T16:00'), breakMs: 0 }, NOW); await pays('yes');
  const ids = [await time('JE', '03T09:30', '03T13:15'), await time('MS', '03T10:05', '03T15:30')], [o, ...more] = await w.offers(ids);
  expect(more).toEqual([]);
  expect(seen(o)).toEqual([['pat-1', 'JE', 'home'], ['pat-2', 'JE', 'between'], ['pat-3', 'JE+MS', 'with'], ['pat-4', 'JE+MS', 'with'], ['pat-5', 'MS', 'home']]);
  expect(o.rest).toEqual([]);
  // asking changes nothing, and the page says it isn't sorted rather than "None"
  expect((await w.reportPrefs()).trips ?? {}).toEqual({});
  expect(await clients('2027-02-03')).toEqual([['JE', UNSORTED], ['MS', UNSORTED]]);
  const before = await week(); expect(before.w.clients.map((c) => [c.who, c.km])).toEqual([['JE', UNSORTED], ['MS', UNSORTED], [UNSORTED, before.w.total.km]]);
  expect(weekHtml(before.w)).toContain(UNSORTED); expect(weekPdf(before.w)).toContain(UNSORTED); expect(JSON.stringify(weekRows(before.r, before.w))).toContain(UNSORTED);
  await accept(o);
  expect(await clients('2027-02-03')).toEqual([['JE', '21.2 km'], ['MS', '17.9 km']]);
  const after = await week(); expect(after.w.total.km).toBe(before.w.total.km); expect(after.w.days.find((d) => d.key === '2027-02-03')!.km).toBe('25.1 km'); // a shared trip is once in the total
  expect(await w.offers(ids)).toEqual([]);
});

test('one time checked, then the other: the second is only asked about its own, and the first keeps what was said', async () => {
  await phone(overlappingClients()); await pays('no');
  const je = await time('JE', '03T09:30', '03T13:15'), waiting = [{ start: at('03T10:05'), end: at('03T15:30') }], [a] = await w.offers([je], waiting);
  expect(seen(a).map(([id, who]) => `${id} ${who}`)).toEqual(['pat-1 JE', 'pat-2 JE', 'pat-3 JE', 'pat-4 JE']);
  expect(a.rest).toEqual([]); // the rest waits until every time that day is checked
  await accept(a);
  const ms = await time('MS', '03T10:05', '03T15:30'), [b] = await w.offers([je, ms]);
  expect(b.drives.map((x) => [x.d.id, x.who, x.fresh])).toEqual([['pat-3', ['JE', 'MS'], ['MS']], ['pat-4', ['JE', 'MS'], ['MS']], ['pat-5', ['MS'], ['MS']]]);
  await accept(b); expect(await clients('2027-02-03')).toEqual([['JE', '17.3 km'], ['MS', '14.0 km']]);
  // a time that is moved is asked about again only while a trip near it has no answer
  await w.saveClient({ id: ms, who: 'MS', start: at('03T10:00'), end: at('03T15:30') }, undefined, NOW); expect(await w.offers([je, ms])).toEqual([]);
});

test('a 12:30 am pick-up is offered with the night it belongs to, across the end of a week', async () => {
  // Sunday night's shift, 7 pm to 2 am: collected at 12:30 am on the Monday
  const night = [trip('n-1', '2027-02-07T19:00:00+10:30', P.unley, [{ to: P.norwood, mins: 14 }]), trip('n-2', '2027-02-08T00:05:00+10:30', P.norwood, [{ to: P.burnside, mins: 11 }]), trip('n-3', '2027-02-08T00:32:00+10:30', P.burnside, [{ to: P.prospect, mins: 18 }]), trip('n-4', '2027-02-08T01:20:00+10:30', P.prospect, [{ to: P.unley, mins: 15 }]), trip('next', '2027-02-08T14:00:00+10:30', P.unley, [{ to: P.norwood, mins: 14 }])];
  await phone(night); await w.saveShift({ start: at('07T19:00'), end: at('08T02:00'), breakMs: 0 }, NOW);
  const id = await time('JE', '08T00:30', '08T00:50'), [o, ...more] = await w.offers([id]);
  expect(more).toEqual([]); expect(o.at).toBe(at('07T19:00'));
  expect(seen(o)).toEqual([['n-2', 'JE', 'between'], ['n-3', 'JE', 'with'], ['n-4', 'JE', 'home']]);
  expect(o.rest.map((d) => d.id)).toEqual(['n-1']); // not the next afternoon's
  await accept(o);
  expect((await clients('2027-02-07')).map(([a, b]) => [a, b !== UNSORTED && b !== 'None'])).toEqual([['JE', true]]);
  // and with no hours entered at all
  await phone(overlappingClients()); const late = await time('AB', '02T00:30', '02T02:00'), [p] = await w.offers([late]);
  expect(seen(p)).toEqual([['pat-late', 'AB', 'with']]); expect(p.rest).toEqual([]);
});

test('never a trip from outside work without asking', async () => {
  const day = [
    trip('early', '2027-02-03T07:40:00+10:30', P.unley, [{ to: P.norwood, mins: 14 }]), trip('in', '2027-02-03T10:05:00+10:30', P.burnside, [{ to: P.prospect, mins: 18 }]),
    trip('untagged', '2027-02-03T11:00:00+10:30', P.prospect, [{ to: P.norwood, mins: 15 }], { purpose: null }), trip('mine', '2027-02-03T11:30:00+10:30', P.prospect, [{ to: P.norwood, mins: 15 }], { purpose: 'everyday' }),
    trip('far', '2027-02-03T18:00:00+10:30', P.prospect, [{ to: P.norwood, mins: 15 }], { purpose: null }),
  ];
  await phone(day); await w.saveShift({ start: at('03T09:00'), end: at('03T16:00'), breakMs: 0 }, NOW);
  const [o] = await w.offers([await time('JE', '03T09:30', '03T13:15')]);
  expect(o.drives.map((x) => [x.d.id, x.d.outside])).toEqual([['early', true], ['in', false]]); // marked Work, but before the hours: asked, not ticked
  expect(o.unmarked.map((x) => x.row.id)).toEqual(['untagged']); // not the one they called something else, nor one that evening
  await accept(o);
  const p = await w.reportPrefs(); expect(Object.keys(p.trips ?? {})).toEqual(['in']);
  expect((await db.getAllAsync('SELECT id FROM journeys WHERE purpose IS NULL ORDER BY id')).map((x: any) => x.id)).toEqual(['far', 'untagged']);
  expect((await week()).w.clients.map((c) => c.who)).toContain(UNSORTED); // the early one still has no answer
});

describe('does your work pay for driving to and from home', () => {
  const start = async (paid?: 'yes' | 'no' | 'unsure') => {
    await phone(overlappingClients().filter((x) => /^pat-\d/.test(x.id))); await w.saveShift({ start: at('03T09:00'), end: at('03T15:40'), breakMs: 0 }, NOW); await pays(paid);
    const ids = [await time('JE', '03T09:30', '03T13:15'), await time('MS', '03T10:05', '03T15:30')], [o] = await w.offers(ids);
    expect(o.drives.filter((x) => x.sort === 'home').map((x) => x.d.id)).toEqual(['pat-1', 'pat-5']);
    return { ids, o, on: o.drives.filter((x) => w.startsOn(x, paid)).map((x) => x.d.id) };
  };
  const home = async () => (await week()).r.drives!.home;

  test('yes: both start switched on, for the client they are nearest to', async () => {
    const { ids, o, on } = await start('yes'); expect(on).toEqual(['pat-1', 'pat-2', 'pat-3', 'pat-4', 'pat-5']);
    await accept(o); expect(await clients('2027-02-03')).toEqual([['JE', '21.2 km'], ['MS', '17.9 km']]);
    expect((await week()).w.clients.map((c) => c.who)).toEqual(['JE', 'MS']); expect(await w.offers(ids)).toEqual([]);
  });

  test('no: both start off, are put down as home, and one can still be switched on', async () => {
    const { ids, o, on } = await start('no'); expect(on).toEqual(['pat-2', 'pat-3', 'pat-4']);
    await accept(o); expect(await clients('2027-02-03')).toEqual([['JE', '17.3 km'], ['MS', '14.0 km']]);
    expect((await week()).w.clients.slice(2).map((c) => [c.who, c.km])).toEqual([['No client', '7.8 km']]); expect((await home()).drives).toBe(2);
    expect(await w.offers(ids)).toEqual([]);
    await pays('yes'); expect(await w.offers(ids)).toEqual([]); // what was already said is never rewritten
    const again = await start('no'); await accept(again.o, { [w.switchOf(again.o.drives[0].d, 'JE')]: true });
    expect(await clients('2027-02-03')).toEqual([['JE', '21.2 km'], ['MS', '14.0 km']]);
  });

  test.each(['unsure', undefined] as const)('%s: both start off and stay "Not sorted yet", then are offered again once they know', async (paid) => {
    const { ids, o, on } = await start(paid); expect(on).toEqual(['pat-2', 'pat-3', 'pat-4']);
    const x = await accept(o); expect(Object.values(x.open)).toEqual(['unsure', 'unsure']);
    expect(await clients('2027-02-03')).toEqual([['JE', '17.3 km'], ['MS', '14.0 km']]);
    const p = await week(); expect(p.w.clients.slice(2).map((c) => [c.who, c.km])).toEqual([[UNSORTED, '7.8 km']]); expect(p.w.total.km).toBe('25.1 km'); expect(p.r.drives!.home.drives).toBe(0);
    expect(await w.offers(ids)).toEqual([]); // not asked over and over
    // "fill it in for me" doesn't guess it either
    const left = (await w.drivesIn((await w.review('week', 'week:2027-02-01'))!)).filter((d) => !d.mark); expect(left.map((d) => w.fillFor(d, paid))).toEqual([null, null]); expect(w.fillFor(left[0], 'no')).toEqual({ sort: 'home' });
    await pays('yes'); const [again] = await w.offers(ids);
    expect(seen(again)).toEqual([['pat-1', 'JE', 'home'], ['pat-5', 'MS', 'home']]); expect(again.rest).toEqual([]);
    await accept(again); expect(await clients('2027-02-03')).toEqual([['JE', '21.2 km'], ['MS', '17.9 km']]); expect(await w.offers(ids)).toEqual([]);
  });

  test('switched off by hand is an answer, even when they aren’t sure', async () => {
    const { ids, o } = await start(); await accept(o, { [w.switchOf(o.drives[0].d, 'JE')]: false });
    expect((await home()).drives).toBe(1); await pays('yes'); expect(seen((await w.offers(ids))[0])).toEqual([['pat-5', 'MS', 'home']]);
  });

  test('a drive home waits until every time that day is checked, and is then asked about', async () => {
    await phone(overlappingClients()); await pays('yes');
    const ms = await time('MS', '03T10:05', '03T15:30'), waiting = [{ start: at('03T09:30'), end: at('03T13:15') }], [a] = await w.offers([ms], waiting);
    expect(a.drives.map((x) => x.d.id)).not.toContain('pat-5'); expect(a.held).toBe(true); await accept(a);
    const je = await time('JE', '03T09:30', '03T13:15'), [b] = await w.offers([ms, je]); expect(seen(b).map(([id, who]) => `${id} ${who}`)).toContain('pat-5 MS');
  });

  test('the answer is kept in a backup, and when trips are forgotten', async () => {
    await phone([]); await w.restoreWorkReport({ homePaid: 'no' }); expect((await w.reportPrefs()).homePaid).toBe('no');
    await w.forgetWorkNotes(); expect((await w.reportPrefs()).homePaid).toBe('no');
    await phone([]); await w.restoreWorkReport({ homePaid: 'maybe' }); expect((await w.reportPrefs()).homePaid).toBeUndefined();
  });
});

test('who a drive leads to', () => {
  const H = 3600_000, c = (who: string, a: number, b: number) => ({ id: who, who, start: a * H, end: b * H, entered: 0 });
  expect(guessSort({ start: 9 * H, end: 9.2 * H }, [c('AB', 9.5, 12), c('CD', 10, 12)], false)).toEqual({ sort: 'between', who: ['AB'] });
  expect(guessSort({ start: 9 * H, end: 9.2 * H }, [c('AB', 11.5, 12)], false)).toEqual({ sort: 'between' }); // too long before
  expect(guessSort({ start: 10 * H, end: 10.2 * H }, [c('AB', 9, 12), c('CD', 10.3, 12)], false)).toEqual({ sort: 'with', who: ['AB', 'CD'] }); // AB along to collect CD
  expect(guessSort({ start: 10 * H, end: 10.2 * H }, [c('AB', 9, 12), c('CD', 11.5, 12)], false)).toEqual({ sort: 'with', who: ['AB'] });
});
