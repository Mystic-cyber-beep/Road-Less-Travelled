import { CLIENT_RULES } from '../../core/workClients';
import { ClientTime, sharedExtra } from '../../core/workClients';
import { Measured, ReportPrefs, TripInput, WorkRow, buildReport, csvOf, periodsOf } from '../../core/workReport';
import { Shift, shiftsFor } from '../../core/workShift';
import { dayAt } from '../../core/tripTime';
import { Week, weekHtml, weekOf, weekPdf, weekRows } from '../../core/workWeek';
import { overlappingClients } from './workDays';

/** The week page adds up, over many made-up weeks. Made-up people only. */
jest.mock('../../core/units', () => { const u = jest.requireActual('../../core/units'); u.setUnits('km'); return { ...u, deviceLocale: () => 'en-AU' }; });
jest.mock('expo-mail-composer', () => ({ isAvailableAsync: async () => true, composeAsync: jest.fn(async () => ({ status: 'undetermined' })) }));
const TZ = 'Australia/Adelaide', H = 3600_000, M = 60_000, DAY = 24 * H;
const pdfWords = (f: string) => [...f.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)].map((x) => x[1].replace(/\\(\d{3})/g, (_, o) => new TextDecoder('windows-1252').decode(Uint8Array.of(parseInt(o, 8)))).replace(/\\(.)/g, '$1'));
const plain = (h: string) => h.replace(/&#39;/g, "'").replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const rnd = (seed: number) => () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
const moved = (meters: number, ms: number): Measured => ({ meters, movingMs: ms, stoppedMs: 0, pausedMs: 0, missingMs: 0, stops: 0, gaps: [], pauses: [], quietMs: 0, first: null, last: null, restored: false } as unknown as Measured);

/** Three weeks of somebody's work: overnight shifts, split days, breaks, two or three clients at once, travel ticks, drives sorted or not. */
function made(seed: number, from: number) {
  const r = rnd(seed), pick = (n: number) => Math.floor(r() * n), shifts: Shift[] = [], clients: ClientTime[] = [], trips: TripInput[] = [], who = ['AB', 'CD', 'EF', 'GH'];
  let at = from + pick(12) * H;
  while (at < from + 21 * DAY) {
    const len = (2 + pick(20) / 2) * H, s: Shift = { id: `s${shifts.length}`, start: at, end: at + len, breakMs: r() < 0.3 ? 30 * M : 0, entered: 0, holiday: r() < 0.1 || undefined };
    shifts.push(s);
    for (const w of who) if (r() < 0.5) {
      const a = s.start + pick(len / M / 2) * M, b = Math.min(s.end, a + (30 + pick(300)) * M);
      clients.push({ id: `c${clients.length}`, who: w, start: a, end: b, entered: 0, there: r() < 0.5 ? [30, 45, 60][pick(3)] : undefined, home: r() < 0.5 ? 45 : undefined });
    }
    let t = s.start;
    while (t < s.end - 40 * M) {
      const ms = (5 + pick(30)) * M, m = moved(1000 + pick(40000), ms), row: WorkRow = { id: `t${trips.length}`, started_at: t, ended_at: t + ms, status: 'complete', role: 'driver', activity: r() < 0.15 ? 'walk' : 'drive', distance_m: m.meters }, w = who.filter(() => r() < 0.3), k = pick(4);
      trips.push({ row, m, legs: row.activity === 'walk' || k === 3 ? undefined : [{ m, from: t, mark: { span: [t, t + ms], sort: (['with', 'between', 'home'] as const)[k], who: w } }] });
      t += ms + (20 + pick(200)) * M;
    }
    at += len + (r() < 0.2 ? 90 * M : (8 + pick(24)) * H);
    at -= at % M;
  }
  return { shifts, clients, trips };
}
function weeks(d: ReturnType<typeof made>, prefs: ReportPrefs) {
  const p = { ...prefs, tz: TZ, shifts: d.shifts, clients: d.clients };
  return periodsOf('week', d.trips.map((x) => x.row), () => TZ, d.shifts, TZ, undefined, d.clients).map((q) => { const r = buildReport('week', q, d.trips.filter((x) => q.ids.includes(x.row.id)), p, TZ, null, d.shifts); return { q, r, w: weekOf(r, 0) }; });
}
const sum = <X,>(a: X[], f: (x: X) => number) => a.reduce((t, x) => t + f(x), 0);
/** Every figure on the page, in the PDF, the page for a browser and the spreadsheet. */
function everywhere(w: Week, r: ReturnType<typeof weeks>[number]['r']) {
  const pdf = weekPdf(w), words = pdfWords(pdf), html = plain(weekHtml(w)), csv = csvOf(r, 0, weekRows(r, w));
  const has = (t: string) => { if (t && !(words.includes(t) && html.includes(t))) throw new Error(`not everywhere: ${t}`); };
  for (const d of w.days) {
    [d.day, d.hours, d.travel, d.km].forEach(has); for (const s of d.spans) { has(s.start); has(s.finish); }
    for (const c of d.clients) { [c.who, c.hours, c.travel, c.km].forEach(has); expect(csv).toContain(`${c.who},${d.key},${c.hours},${c.travel},${c.km}\r\n`); }
    expect(csv).toMatch(new RegExp(`${d.key},[^\\n]*,${d.hours},[^\\n]*,${d.travel},`));
  }
  for (const c of w.clients) { [c.who, c.hours, c.travel, c.km].forEach(has); expect(csv).toContain(`${c.who},Week,${c.hours},${c.travel},${c.km}\r\n`); }
  for (const b of w.big) has(b.value);
  if (w.pay) { expect(html).toContain(w.pay); expect(words.join(' ')).toContain(w.pay); for (const [a, b] of w.total.pay) { has(a); has(b); } expect(csv).toContain(`Week,,,${w.total.hours},${(w.sums.hoursMs / H).toFixed(2)},${w.total.pay[0][1]},${w.total.pay[1][1]},${(w.sums.payMs / H).toFixed(2)},`); }
  expect(csv).toContain(`Week,,,${w.total.hours},`);
  return pdf;
}

const STARTS = { 'an ordinary month': '2027-01-31T13:30:00Z', 'the clocks go back, Sunday 4 April': '2027-03-28T13:30:00Z', 'the clocks go forward, Sunday 3 October': '2027-09-26T14:30:00Z' };
test.each(Object.entries(STARTS))('it adds up: %s', (_, from) => {
  let overnight = 0, turned = 0, seen = 0;
  for (let seed = 1; seed <= 60; seed++) for (const shared of ['once', 'each'] as const) {
    const d = made(seed * 7919, Date.parse(from)), all = weeks(d, { shared }), home = (c: ClientTime) => shiftsFor(c, d.shifts)[0]?.id;
    // nothing lost between weeks, nothing in two
    expect(all.flatMap((x) => x.q.shifts).sort()).toEqual(d.shifts.map((x) => x.id).sort());
    expect(all.flatMap((x) => x.q.clients).sort()).toEqual(d.clients.map((x) => x.id).sort());
    expect(all.flatMap((x) => x.q.ids).sort()).toEqual(d.trips.map((x) => x.row.id).sort());
    for (const { r, w } of all) {
      seen++;
      // reckoned again here from what was typed: real time passed, less breaks, on the day each shift started
      const mine = d.shifts.filter((s) => r.shifts.some((x) => x.id === s.id)), seenIn = (s: Shift) => d.clients.filter((c) => home(c) === s.id), theirs = mine.flatMap(seenIn);
      expect(w.sums.hoursMs).toBe(sum(mine, (s) => s.end - s.start - s.breakMs)); // time on the clock, whoever was on
      expect(w.sums.payMs).toBe(w.sums.hoursMs + (shared === 'each' ? sum(mine, (s) => sharedExtra(seenIn(s), [s])) : 0)); expect(sum(w.sums.days, (x) => x.payMs)).toBe(w.sums.payMs);
      expect([w.pay != null, w.total.pay.length, r.askShared]).toEqual([w.sums.payMs > w.sums.hoursMs, w.pay ? 2 : 0, false]);
      expect(w.sums.travelMs).toBe(sum(theirs, (c) => ((c.there ?? 0) + (c.home ?? 0)) * M));
      const legs = d.trips.filter((x) => r.trips.some((y) => y.id === x.row.id) && x.row.activity === 'drive').map((x) => ({ m: x.m.meters, who: x.legs?.[0].mark?.who ?? [] })), drove = sum(legs, (l) => l.m);
      expect(w.sums.meters).toBeCloseTo(drove, 3); expect(r.totals.meters.driver).toBeCloseTo(drove, 3); // travel time never goes into it
      // the days make the week
      expect(sum(w.sums.days, (x) => x.hoursMs)).toBe(w.sums.hoursMs); expect(sum(w.sums.days, (x) => x.travelMs)).toBe(w.sums.travelMs); expect(sum(w.sums.days, (x) => x.meters)).toBeCloseTo(w.sums.meters, 3);
      for (const day of w.days) expect(day.spans.length).toBe(mine.filter((s) => dayAt(s.start, TZ) === day.key).length);
      // clients: their own time, and drives for two under both but once in the week
      for (const c of r.clients) { expect(c.ms).toBe(sum(theirs.filter((x) => x.who === c.who), (x) => x.end - x.start)); expect(c.drive.meters).toBeCloseTo(sum(legs.filter((l) => l.who.includes(c.who)), (l) => l.m), 3); }
      expect(sum(r.clients, (c) => c.drive.meters) + sum(legs.filter((l) => !l.who.length), (l) => l.m) - sum(legs, (l) => l.m * Math.max(0, l.who.length - 1))).toBeCloseTo(w.sums.meters, 2);
      if (mine.some((s) => dayAt(s.start, TZ) !== dayAt(s.end, TZ))) overnight++;
      if (w.days.some((x) => x.notes.some((n) => /clocks changed/.test(n)))) turned++;
      if (seed <= 12) expect(everywhere(w, r)).toContain('/Count 1 '); // one page, however full
    }
  }
  expect(seen).toBeGreaterThan(300); expect(overnight).toBeGreaterThan(50);
  if (from !== STARTS['an ordinary month']) expect(turned).toBeGreaterThan(5);
});

test('the night the clocks change counts the hours that passed', () => {
  const d = { clients: [], trips: [], shifts: [{ id: 'a', start: Date.parse('2027-04-03T22:00:00+10:30'), end: Date.parse('2027-04-04T06:00:00+09:30'), breakMs: 0, entered: 0 }, { id: 'b', start: Date.parse('2027-10-02T22:00:00+09:30'), end: Date.parse('2027-10-03T06:00:00+10:30'), breakMs: 0, entered: 0 }] };
  const [a, b] = weeks(d, {}).map((x) => x.w);
  expect([a.total.hours, b.total.hours]).toEqual(['9 h', '7 h']);
  expect(a.days[0]).toMatchObject({ key: '2027-04-03', spans: [{ start: '10:00 pm', finish: '6:00 am, Sun', hours: '9 h' }] });
});

// ───────────────────────────── the whole way, from the phone's own trips

let w: typeof import('../workReport'), db: any, mail: any, store: any;
const at = (s: string) => Date.parse(`2027-02-${s}:00+10:30`), NOW = at('08T09:00');
const fresh = async () => {
  jest.resetModules(); require('expo-sqlite').__resetAll();
  w = require('../workReport'); mail = require('expo-mail-composer'); db = await require('../../data/db').getDb(); store = require('../../state/store').store;
  store.set({ purposePrefs: { work: true, ways: ['drive', 'people'] } });
  await w.changePrefs((p) => ({ ...p, tz: TZ, name: 'Pat Example' }));
  for (const x of overlappingClients()) {
    await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, activity, distance_m, purpose, updated_at) VALUES (?, ?, ?, ?, 'complete', 'driver', 'drive', 99, 'work', 0)", x.id, store.get().me.id, x.start, x.end);
    for (const p of x.fixes) await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES (?, ?, ?, ?, ?, ?, ?)', x.id, p.seg, p.t, p.lat, p.lon, p.acc, p.speed);
  }
  await w.saveShift({ start: at('03T09:00'), end: at('03T16:00'), breakMs: 0 }, NOW);
  await w.setTravel('AB', 45);
  await w.saveClient({ who: 'AB', start: at('03T09:30'), end: at('03T13:15'), there: 45, home: 45 }, undefined, NOW);
  await w.saveClient({ who: 'CD', start: at('03T10:05'), end: at('03T15:30'), there: 30 }, undefined, NOW);
  await w.sortDrives((await w.drivesIn((await w.review('day', 'day:2027-02-03'))!)).map((x) => ({ id: x.id, span: x.span, mark: x.guess })));
};
const week = async () => { const r = (await w.review('week', 'week:2027-02-01'))!; return { r: r.report, w: weekOf(r.report, NOW) }; };

test('the week, with travel time on its own beside the drive the phone recorded', async () => {
  await fresh();
  const x = await week(), wed = x.w.days.find((d) => d.key === '2027-02-03')!;
  expect(wed).toMatchObject({ day: 'Wed 3 Feb', spans: [{ start: '9:00 am', finish: '4:00 pm' }], hours: '7 h', travel: '2 h', km: '25.1 km' });
  expect(wed.clients).toEqual([{ who: 'AB', hours: '3 h 45 min', travel: '1 h 30 min', km: '21.2 km' }, { who: 'CD', hours: '5 h 25 min', travel: '30 min', km: '17.9 km' }]);
  expect(x.w.notes.join(' ')).toMatch(/isn’t part of the hours, and it isn’t recorded driving/); expect(x.w.notes.join(' ')).toMatch(/counted once\./);
  expect(x.w.missing[0]).toMatch(/Tue 2 Feb and Fri 5 Feb have work but no start and finish/);
  everywhere(x.w, x.r);
  const { sheetOf } = require('../../core/workReport'), day = (await w.review('day', 'day:2027-02-03'))!.report, s = sheetOf(day, NOW);
  expect(s.days[0].clients).toContainEqual(['AB, travel there', '45 min entered. The phone recorded 3.3 km, 11 min']);
  expect(s.days[0].clients).toContainEqual(['AB, travel home', '45 min entered. The phone recorded no drive then']);
  expect(s.parts.find((p: any) => /^Travel time/.test(p.title)).rows).toEqual([['AB', '1 h 30 min'], ['CD', '30 min'], ['All travel time', '2 h']]);
  expect(day.totals.movingMs.driver / M).toBeCloseTo(72, 0);
});

test('travel time inside the hours is one setting: the words change and no figure does', async () => {
  await fresh();
  const before = (await week()).w;
  CLIENT_RULES.travelHours = 'inside';
  try {
    const x = await week(); expect(x.w.notes.join(' ')).toMatch(/already inside the hours, and it isn’t recorded driving/);
    expect({ ...x.w, notes: 0 }).toEqual({ ...before, notes: 0 }); everywhere(x.w, x.r);
  } finally { CLIENT_RULES.travelHours = 'apart'; }
});

test('shared time counts once unless they say for each, and the page says which', async () => {
  await fresh(); await w.changePrefs((p) => ({ ...p, shared: 'each' }));
  const x = await week(), wed = x.w.days.find((d) => d.key === '2027-02-03')!;
  expect(wed.hours).toBe('7 h'); expect(wed.spans[0].hours).toBe('7 h'); expect(wed.notes.join(' ')).toContain('7 h worked + 3 h 10 min of overlap paid again = 10 h 10 min to pay.');
  expect(x.w.notes.join(' ')).toContain('overlapping clients are each paid'); everywhere(x.w, x.r);
  await w.changePrefs((p) => ({ ...p, noClients: true })); // names kept off: the person's own totals don't move
  const y = await week(); expect([y.w.total, y.w.clients, JSON.stringify(y.w).includes('AB')]).toEqual([x.w.total, [], false]);
});

test('a changed travel time leaves the days already ticked alone; ticks and settings come back from a backup', async () => {
  await fresh(); await w.setTravel('AB', 60); expect((await week()).w.total.travel).toBe('2 h');
  const p = await w.reportPrefs(), ab = p.clients!.find((c) => c.who === 'AB')!;
  await w.tickTravel({ [ab.id]: { there: 60 } }); expect((await week()).w.total.travel).toBe('1 h 30 min');
  await w.changePrefs((x) => ({ ...x, shared: 'each', showLimits: true })); const kept = await w.reportPrefs();
  await require('../../data/db').kvSet('work:report', {}); await w.restoreWorkReport({ ...kept, travel: { ...kept.travel, X: -5, Y: 'lots' } });
  const back = await w.reportPrefs(); expect([back.travel, back.shared, back.showLimits, back.clients]).toEqual([{ AB: 60 }, 'each', true, kept.clients]);
});

test('limits stay out of sight until they are turned on, and one already set stays', async () => {
  await fresh(); const { limitsOn } = require('../../core/workReport');
  expect(limitsOn(await w.reportPrefs())).toBe(false);
  await w.saveClient({ who: 'EF', start: at('04T09:00'), end: at('04T10:00') }, { hours: 6, per: 'week' }, NOW);
  const p = await w.reportPrefs(); expect(limitsOn(p)).toBe(true); expect(w.limitWords(p, 'EF', at('04T09:00'), TZ)).toMatch(/1 h of 6 h/);
  expect(w.limitWords({ ...p, showLimits: false }, 'EF', at('04T09:00'), TZ)).toBeNull();
});

test('the one page goes to their own email, and only if it is still what they looked at', async () => {
  await fresh(); const { r } = await week();
  w.approve(r, 'week', 'week:2027-02-01', true);
  expect(await w.emailReport('pay@example.com', 'week', NOW)).toBe('opened');
  const sent = mail.composeAsync.mock.calls[0][0]; expect(sent.recipients).toEqual(['pay@example.com']); expect(sent.attachments).toHaveLength(1); expect(sent.attachments[0]).toMatch(/work-week-2027-02-01-pat-example\.pdf$/);
  await w.saveShift({ start: at('05T09:00'), end: at('05T12:00'), breakMs: 0 }, NOW);
  expect(await w.emailReport('pay@example.com', 'week', NOW)).toBe('changed'); expect(mail.composeAsync).toHaveBeenCalledTimes(1);
});
