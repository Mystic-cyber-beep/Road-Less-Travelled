/**
 * Updating a phone that has an older build on it. The databases in test/fixtures/upgrade were left by running
 * the older builds' own code (1.0.119 is what Kara's Samsung had; how: make.ts.txt beside them), with made-up
 * trips, pins and settings, and a trip in progress when the phone was put down. Today's app is then started on
 * each one, and everything must still be there: also when the phone is switched off at any write along the way.
 */
import * as nodeFs from 'fs';
import * as path from 'path';

jest.setTimeout(240_000);
const g = globalThis as any;
g.fetch = jest.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }));
jest.mock('expo-sensors', () => ({
  Pedometer: { isAvailableAsync: async () => true, requestPermissionsAsync: async () => ({ granted: true }), watchStepCount: () => ({ remove: () => {} }), getStepCountAsync: async () => ({ steps: 0 }) },
}), { virtual: true });
jest.mock('../cloud', () => ({ initCloud: async () => {}, getClient: () => null }));
jest.mock('@maplibre/maplibre-react-native', () => ({ OfflineManager: {} }), { virtual: true });
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { addEventListener: () => () => {}, fetch: async () => ({ isConnected: false }) } }), { virtual: true });

const DIR = path.resolve(__dirname, '../../../test/fixtures/upgrade'), DB = 'roadlesstravelled.db', MIN = 60_000;
type Old = { userVersion: number; closedAt: number; drive: string; walk: string; open: string; trip: 'driving' | 'paused' | 'walk' | 'saving' | 'parked'; schema: string[]; files: string[]; tables: Record<string, { cols: string[]; rows: any[][] }> };
const old = (v: string): Old => JSON.parse(nodeFs.readFileSync(path.join(DIR, `${v}.json`), 'utf8'));
/** how many positions the trip in progress had */
const had = (o: Old) => o.tables.points.rows.filter((r) => r[o.tables.points.cols.indexOf('journey_id')] === o.open).length;
const realNow = Date.now;
let now = 0;
const raw = () => g.__sqliteDbs.get(DB);

/** The phone as the older build left it: database and photo files. */
async function putBack(o: Old) {
  const sql = require('expo-sqlite'), fs = require('expo-file-system/legacy'); require('expo-location');
  sql.__resetAll(); await sql.openDatabaseAsync(DB);
  const here = (x: any) => (typeof x === 'string' ? x.split('%DOCS%').join(fs.documentDirectory) : x);
  for (const s of o.schema) raw().exec(s);
  for (const [t, { cols, rows }] of Object.entries(o.tables)) {
    const st = raw().prepare(`INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`);
    for (const r of rows) st.run(...r.map(here));
  }
  raw().exec(`PRAGMA user_version = ${o.userVersion}`);
  for (const f of o.files) await fs.writeAsStringAsync(`${fs.documentDirectory}photos/${f}`, `picture ${f}`);
  g.__loc.started = false; g.__loc.options = null; g.__loc.geofence = null; g.__loc.foreground = true; g.__loc.failStart = false;
}

/** Today's app starting on it. With `dieAt`, the phone is switched off as that write is about to happen. */
async function open(dieAt = Infinity) {
  jest.resetModules();
  require('react-native').Platform.OS = 'android';
  const sql = require('expo-sqlite'), real = sql.openDatabaseAsync;
  const life = { writes: 0, dead: false, last: '' };
  let died!: () => void; const death = new Promise<void>((r) => { died = r; });
  sql.openDatabaseAsync = async (name: string) => new Proxy(await real(name), {
    get(d: any, k: string) {
      if (typeof d[k] !== 'function') return d[k];
      return (...a: any[]) => {
        if (life.dead) return new Promise(() => {}); // that process is gone
        if ((k === 'runAsync' || k === 'execAsync') && !/^\s*PRAGMA (journal|busy|foreign|sync)/i.test(a[0]) && ++life.writes === dieAt) {
          life.dead = true; life.last = String(a[0]).trim().slice(0, 80);
          // several things in one go: switched off half-way through them
          if (k === 'execAsync') { const all = String(a[0]).split(';'); if (all.length > 2) raw().exec(all.slice(0, all.length >> 1).join(';')); }
          if (raw().isTransaction) raw().exec('ROLLBACK'); // as the storage does by itself when it is next opened
          died();
          return new Promise(() => {});
        }
        return d[k](...a);
      };
    },
  });
  const m = {
    boot: require('../bootstrap') as typeof import('../bootstrap'), tracking: require('../tracking') as typeof import('../tracking'),
    pins: require('../pins') as typeof import('../pins'), covers: require('../pinCovers') as typeof import('../pinCovers'), links: require('../linkImports') as typeof import('../linkImports'),
    times: require('../driveTimes') as typeof import('../driveTimes'), trips: require('../tripStories') as typeof import('../tripStories'), auto: require('../autoTrack') as typeof import('../autoTrack'),
    store: (require('../../state/store') as typeof import('../../state/store')).store,
  };
  const start = (async () => {
    await m.boot.bootstrap();
    if (life.dead) return;
    // what the app does by itself in its first seconds, without waiting for them
    await m.tracking.reviveRecording(); await m.tracking.repairStrandedJourneys(); await m.tracking.repairJourneyTimes();
    await m.pins.initPins(); await m.times.backfillDriveTimes(); await m.times.recountPausedTimes(); await m.auto.ensureAutoTrack();
    await m.trips.listTrips(); // My Trips opened for the first time
    await new Promise((r) => setTimeout(r, 30));
  })();
  await Promise.race([start, death]);
  return { m, life };
}
type M = Awaited<ReturnType<typeof open>>['m'];

/** What of the older build's data is missing or different now. Allowed to change: only what is worked out afresh, and bookkeeping. */
const FRESH: Record<string, string[]> = { journeys: ['moving_ms', 'stopped_ms', 'est_ms', 'est_m', 'updated_at', 'synced'], explored: ['synced'] };
const MOVES_ON = /^(recording|autoTrack|auto:(log|watchSince|anchor)|autoMisses|wanderer:.*|billing:.*)$/;
function missing(o: Old): string[] {
  const docs = require('expo-file-system/legacy').documentDirectory, out: string[] = [];
  const key: Record<string, string[]> = { points: ['journey_id', 't'], kv: ['k'], board_pins: ['board_id', 'pin_id'], explored: ['user_id', 'piece_id'], place_visits: ['user_id', 'place'], journey_pieces: ['journey_id', 'piece_id'] };
  for (const [t, { cols, rows }] of Object.entries(o.tables)) {
    const k = key[t] ?? ['id'], find = raw().prepare(`SELECT * FROM ${t} WHERE ${k.map((c) => `${c} = ?`).join(' AND ')}`);
    for (const r of rows) {
      const was = Object.fromEntries(cols.map((c, i) => [c, typeof r[i] === 'string' ? r[i].split('%DOCS%').join(docs) : r[i]]));
      if (t === 'kv' && MOVES_ON.test(was.k)) continue;
      const is = find.all(...k.map((c) => was[c])) as any[], name = `${t} ${k.map((c) => was[c]).join(' ')}`;
      if (is.length !== 1) { out.push(`${name}: ${is.length} of it`); continue; }
      for (const c of cols) if (is[0][c] !== was[c] && !FRESH[t]?.includes(c) && !(t === 'journeys' && was.id === o.open)) out.push(`${name}: ${c} was ${was[c]}, is ${is[0][c]}`);
    }
    if (t !== 'kv' && (raw().prepare(`SELECT COUNT(*) n FROM ${t}`).get() as any).n !== rows.length) out.push(`${t}: more than before`);
  }
  if (o.tables.pins) { // each saved place and board has the owner this phone had
    const kv = o.tables.kv.rows.find((r) => r[0] === 'me'), who = kv ? JSON.parse(kv[1]).id : 'local';
    for (const t of ['pins', 'pin_boards']) for (const r of raw().prepare(`SELECT id, user_id FROM ${t}`).all() as any[]) if (r.user_id !== who) out.push(`${t} ${r.id}: whose is ${r.user_id}, not ${who}`);
  }
  if ((raw().prepare('PRAGMA integrity_check').get() as any).integrity_check !== 'ok') out.push('the database is damaged');
  return out;
}

const expectSettings = (m: M) => {
  const s = m.store.get();
  expect(s).toMatchObject({ ready: true, onboarded: true, themePref: 'dark', palette: 'forest', showUnexplored: false, settings: { units: 'km', allow4wd: true, defaultRole: 'passenger' }, purposePrefs: { workPrivate: false } });
  expect(s.me).toMatchObject({ name: 'Test Person', color: '#2F9E8F', emoji: '🚙' });
  expect(s.autoTrack.enabled).toBe(true);
};
const expectPins = async (m: M) => {
  const s = await m.pins.loadPins(true), name = (id: string) => s.pins.find((p) => p.id === id)!.place.name;
  expect(s.boards.map((b) => b.name).sort()).toEqual(['Bali 2027', 'Hills weekend', 'Want to go']);
  expect(s.entries.map((e) => `${s.boards.find((b) => b.id === e.boardId)!.name} > ${name(e.pinId)}`).sort()).toEqual(['Bali 2027 > Mount Barker Summit', 'Hills weekend > Morialta Conservation Park', 'Hills weekend > Mount Barker Summit', 'Want to go > Lookout to try']);
  expect(s.pins.find((p) => p.place.name.startsWith('Morialta'))!.note).toBe('Go early');
  expect(s.days.map((d) => d.label)).toEqual(['Saturday']);
  const fs = require('expo-file-system/legacy');
  for (const c of Object.values(await m.covers.pinCovers())) expect((await fs.getInfoAsync(c.local)).exists).toBe(true);
  expect(Object.values(await m.links.pinLinks()).flat()).toHaveLength(1);
  expect(await m.links.pendingImports()).toHaveLength(1);
};

beforeAll(() => { Date.now = () => now; });
afterAll(async () => { Date.now = realNow; await new Promise((r) => setTimeout(r, 22_000)); }, 40_000); // the app's own delayed start-up jobs

test('from the very first version, switched off at any step of the upgrade itself: every trip, point and find is kept', async () => {
  const src = nodeFs.readFileSync(path.resolve(__dirname, '../../data/db.ts'), 'utf8'), first = /\/\/ v1\n\s*`([\s\S]*?)`/.exec(src)![1];
  const o: Old = { ...old('1.0.119'), userVersion: 1, open: '', files: ['gem-1.jpg'], schema: first.split(';').filter((x) => x.trim()), tables: {} };
  const keep: Record<string, string[]> = { journeys: ['purpose', 'note', 'activity', 'steps', 'photos', 'moving_ms', 'stopped_ms', 'est_ms', 'est_m', 'orig_started_at', 'orig_ended_at'], discoveries: ['wish'] };
  for (const [t, { cols, rows }] of Object.entries(old('1.0.119').tables)) {
    if (!first.includes(`EXISTS ${t} (`)) continue;
    const has = cols.map((c, i) => (keep[t]?.includes(c) ? -1 : i)).filter((i) => i >= 0);
    o.tables[t] = { cols: has.map((i) => cols[i]), rows: rows.filter((r) => t !== 'kv' || /^(onboarded|me|theme|settings)$/.test(r[0])).filter((r) => t !== 'journeys' || r[cols.indexOf('status')] === 'complete').map((r) => has.map((i) => r[i])) };
  }
  const steps: number[] = [];
  for (let k = 1; k < 100; k++) {
    await putBack(o); now = o.closedAt + 10 * MIN;
    const first1 = await open(k);
    if (!first1.life.dead) { expect(missing(o)).toEqual([]); break; }
    steps.push((raw().prepare('PRAGMA user_version').get() as any).user_version);
    now += MIN;
    const { m } = await open();
    expect({ at: `${k}: ${first1.life.last}`, missing: missing(o) }).toEqual({ at: `${k}: ${first1.life.last}`, missing: [] });
    expect(m.store.get()).toMatchObject({ ready: true, onboarded: true, me: { name: 'Test Person' } });
    expect((raw().prepare('PRAGMA user_version').get() as any).user_version).toBeGreaterThanOrEqual(9);
  }
  expect(new Set(steps)).toEqual(new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14])); // it really was stopped between, and inside, every step
});

// signed in; never signed in; the setting unreadable; no setting at all
describe.each(['1.0.119', '1.0.135', '1.0.157'])('deletions waiting when %s is updated', (v) => {
  test.each([['signed in', '{"id":"one","name":"Test Person"}', '|one|'], ['never signed in', '{"id":"local","name":"Test Person"}', null], ['damaged', '{"id":', null], ['missing', null, null]])('%s: each gets its owner or none, switched off at any write', async (_n, me, owner) => {
    const base = old(v), kv = base.tables.kv, o: Old = { ...base, tables: { ...base.tables,
      kv: { cols: kv.cols, rows: [...kv.rows.filter((r) => r[0] !== 'me'), ...(me ? [['me', me]] : [])] },
      pending_deletes: { cols: ['kind', 'id'], rows: [['piece', 'road-1'], ['journey', 'trip-1'], ['discovery', 'find-1'], ['photo', 'two/trip-1/a.jpg']] } } };
    const at: number[] = [], D = () => require('../../data/db') as typeof import('../../data/db');
    for (let k = 1; k < 60; k++) {
      await putBack(o); now = o.closedAt + 10 * MIN;
      const first = await open(k); if (first.life.dead) { at.push((raw().prepare('PRAGMA user_version').get() as any).user_version); jest.resetModules(); await D().getDb(); }
      expect({ k, rows: raw().prepare('SELECT id, owners FROM pending_deletes ORDER BY id').all() }).toEqual({ k, rows: [{ id: 'find-1', owners: owner }, { id: 'road-1', owners: owner }, { id: 'trip-1', owners: owner }, { id: 'two/trip-1/a.jpg', owners: '|two|' }] });
      expect(raw().prepare('SELECT COUNT(*) n FROM points').get()).toEqual({ n: o.tables.points.rows.length });
      if (at.filter((x) => x === 9).length > 1 || !first.life.dead) break; // past the upgrade
    }
    expect(new Set(at)).toEqual(new Set([6, 7, 8, 9]));
  });
});

// 1.0.157 three times: in the middle of a drive; parked, with a Finish that was never answered (Kara, 31 Dec); and just after
// Save, before the roads were worked out
describe.each(['1.0.119', '1.0.129', '1.0.135', '1.0.157', '1.0.157-parked', '1.0.157-saving'])('updating from %s', (v) => {
  const o = old(v), all = had(o), saving = o.trip === 'saving';

  test('ten minutes later: everything is there, and the trip in progress carries on', async () => {
    await putBack(o); now = o.closedAt + 10 * MIN;
    const { m } = await open();
    expect(missing(o)).toEqual([]);
    expectSettings(m); await expectPins(m);
    const kept = () => raw().prepare("SELECT status, ended_at, (SELECT COUNT(*) FROM points WHERE journey_id = id) n FROM journeys WHERE id = ?").get(o.open) as any;
    if (saving) { // already saved: it stays saved, and is worked through later
      expect(m.store.get().recording).toBeNull();
      expect(kept()).toMatchObject({ n: all, ended_at: o.closedAt, status: 'processing' });
      now += MIN; await open(); expect(missing(o)).toEqual([]); expect(kept().n).toBe(all);
      // reception is back, but the road servers don't answer: tried, and kept for the next time
      await require('../processing').processPending();
      expect(kept()).toMatchObject({ n: all, ended_at: o.closedAt }); expect(['pending', 'complete']).toContain(kept().status);
      return;
    }
    expect(m.store.get().recording).toMatchObject({ journeyId: o.open, state: o.trip === 'paused' ? 'paused' : 'recording', role: o.trip === 'walk' ? 'passenger' : 'driver' });
    expect(m.store.get().recording!.activity).toBe(o.trip === 'walk' ? 'walk' : undefined);
    // and it can be finished, with every point it had
    expect(await m.tracking.finishJourney()).toBe(o.open);
    const j = kept();
    expect(j).toMatchObject({ n: all }); expect(j.status).not.toBe('recording'); expect(j.ended_at).toBeGreaterThan(0);
    // opened again: nothing doubled
    now += MIN; await open(); expect(missing(o)).toEqual([]);
  });

  test('three days later: the trip left running is saved where it ended, not joined to today', async () => {
    await putBack(o); now = o.closedAt + 3 * 24 * 60 * MIN;
    const { m } = await open();
    expect(missing(o)).toEqual([]);
    expectSettings(m); await expectPins(m);
    const j = raw().prepare('SELECT status, ended_at, (SELECT COUNT(*) FROM points WHERE journey_id = id) n FROM journeys WHERE id = ?').get(o.open) as any;
    expect(j.n).toBe(all);
    if (o.trip === 'paused') expect(m.store.get().recording).toMatchObject({ journeyId: o.open, state: 'paused' }); // paused by hand: theirs to finish
    else { expect(m.store.get().recording).toBeNull(); expect(j.ended_at).toBeLessThanOrEqual(o.closedAt); }
  });

  test('the phone switched off at any write along the way, then opened again: nothing lost, nothing doubled', async () => {
    const spots: string[] = [];
    for (const later of [10 * MIN, 3 * 24 * 60 * MIN]) for (let k = 1; k < 200; k++) {
      await putBack(o); now = o.closedAt + later;
      const first = await open(k);
      if (!first.life.dead) break; // it got to the end: every write has been tried
      spots.push(first.life.last);
      now += MIN;
      const { m } = await open();
      expect({ at: `${k}: ${first.life.last}`, missing: missing(o) }).toEqual({ at: `${k}: ${first.life.last}`, missing: [] });
      expectSettings(m); await expectPins(m);
      const j = raw().prepare('SELECT status, (SELECT COUNT(*) FROM points WHERE journey_id = id) n FROM journeys WHERE id = ?').get(o.open) as any;
      expect({ at: first.life.last, n: j.n }).toEqual({ at: first.life.last, n: all });
      if (later === 10 * MIN && saving) expect(j.status).toBe('processing');
      else if (later === 10 * MIN) expect(m.store.get().recording?.journeyId).toBe(o.open);
    }
    expect(spots.length).toBeGreaterThan(10);
    if (process.env.SHOW_SPOTS) console.log(spots.length, spots.join('\n'));
  });
});
