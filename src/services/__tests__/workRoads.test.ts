/** Two phones of one person, on today's server, which doesn't know what a drive was for. Real PostgreSQL: see cloudSync.test.ts. */
import { FakeSupabase, startFakeSupabase } from '../../../test/fake-supabase';

jest.setTimeout(120_000);
jest.mock('@react-native-community/netinfo', () => ({ fetch: async () => ({ isConnected: true, isInternetReachable: true }), addEventListener: () => () => {} }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

const PG = process.env.RLT_PG_HOST, d = PG ? describe : describe.skip, g = globalThis as any, realFetch = g.fetch, T = Date.UTC(2026, 11, 20, 1);

/** A phone of its own; `use` makes its database the one that is open. */
async function newPhone(fake: FakeSupabase) {
  require('expo-sqlite').__resetAll(); jest.resetModules();
  const p = {
    cloud: require('../cloud') as typeof import('../cloud'), sync: require('../sync') as typeof import('../sync'), store: require('../../state/store') as typeof import('../../state/store'),
    db: require('../../data/db') as typeof import('../../data/db'), journal: require('../journal') as typeof import('../journal'), processing: require('../processing') as typeof import('../processing'),
  };
  p.store.store.set({ onboarded: true });
  await p.cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey });
  return p;
}
type Phone = Awaited<ReturnType<typeof newPhone>>;
const back = async (p: Phone) => { await p.sync.fullSync(); expect(p.store.store.get().cloud.error ?? null).toBeNull(); };
let n = 0;
const road = async (p: Phone, piece: string, guess = 0) => (await p.db.getDb()).runAsync(
  `INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, highway, unsealed, first_at, last_at, times, guess, synced)
   VALUES (?, ?, 77, 1, 10.5, 1.25, 10.6, 1.25, 50, 'Made-up Road', 'residential', 0, ?, ?, 1, ?, 0) ON CONFLICT(user_id, piece_id) DO UPDATE SET times = times + 1, synced = 0`, p.store.store.get().me.id, piece, T, T, guess);
async function drive(p: Phone, pieces: string[], purpose: 'work' | 'adventure' | null = null) {
  const db = await p.db.getDb(), id = p.db.uuid(), t = T + 3_600_000 * n++;
  await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, new_m, repeat_m, title, updated_at, synced) VALUES (?, ?, ?, ?, 'complete', 'driver', 50, 50, 0, 'Drive', ?, 0)", id, p.store.store.get().me.id, t, t + 600_000, t);
  await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc) VALUES (?, 0, ?, 1.25, 10.5, 5)', id, t);
  for (const x of pieces) { await road(p, x); await db.runAsync('INSERT INTO journey_pieces (journey_id, piece_id) VALUES (?, ?)', id, x); }
  if (purpose) await p.journal.setPurpose(id, purpose);
  return id;
}

d('a drive that came from another phone, and what it was for isn’t known here', () => {
  let fake: FakeSupabase;
  beforeAll(async () => { fake = await startFakeSupabase({ host: PG!, port: Number(process.env.RLT_PG_PORT ?? 5432), user: process.env.RLT_PG_USER ?? 'postgres' }); g.fetch = realFetch; });
  afterAll(() => fake?.close());
  const seen = async (p: Phone) => (await fake.pool.query('select piece_id from public.explored_pieces where user_id = $1 order by 1', [p.store.store.get().me.id])).rows.map((r: any) => r.piece_id);
  const two = async (mail: string, pieces: string[], purpose: 'work' | null) => {
    const a = await newPhone(fake); await a.cloud.signUp(mail, 'correct-horse-1'); const id = await drive(a, pieces, purpose); await back(a); a.cloud.cloud;
    const b = await newPhone(fake); await b.cloud.signIn(mail, 'correct-horse-1'); await back(b);
    expect((await (await b.db.getDb()).getFirstAsync<any>('SELECT purpose FROM journeys WHERE id = ?', id)).purpose).toBeNull(); // the server can't say
    return { b, id };
  };

  test('a road driven only for work on both phones doesn’t reach family', async () => {
    const { b } = await two('both@example.com', ['r1', 'r2'], 'work'); expect(await seen(b)).toEqual([]);
    await drive(b, ['r1', 'r3'], 'work'); await back(b); expect(await seen(b)).toEqual([]);
    await drive(b, ['r1']); await back(b); expect(await seen(b)).toEqual(['r1']); // and driven for something else too, it does
  });

  test('its roads lit again here are held until somebody says what it was for', async () => {
    const { b, id } = await two('again@example.com', ['r1'], 'work');
    await road(b, 'r1', 1); await back(b); await back(b); expect(await seen(b)).toEqual([]);
    expect(b.store.store.get().cloud.backup?.waiting).toBe(0); // held, as work roads are, and not for ever on its way
    await b.journal.setPurpose(id, 'adventure'); await back(b); expect(await seen(b)).toEqual(['r1']);
  });

  test('a phone that got the drive with an older version knows it too', async () => {
    const { b } = await two('older@example.com', ['r1'], 'work');
    await drive(b, ['own']); await back(b); await (await b.db.getDb()).runAsync("DELETE FROM kv WHERE k LIKE 'trips:unsure:%'");
    await drive(b, ['r1'], 'work'); await back(b); expect(await seen(b)).toEqual(['own']);
    const o = await drive(b, ['o2']); await back(b); expect(await seen(b)).toEqual(['o2', 'own']); expect(o).toBeTruthy(); // its own drives are known
  });

  test('a road family has already, of a drive that wasn’t for work, stays', async () => {
    const { b, id } = await two('stays@example.com', ['r1'], null); expect(await seen(b)).toEqual(['r1']);
    await drive(b, ['r1'], 'work'); await back(b); expect(await seen(b)).toEqual(['r1']);
    await b.journal.setPurpose(id, 'work'); await back(b); expect(await seen(b)).toEqual([]);
  });

  test('tagged Work by mistake after a new install, and the tag taken off again: its roads go back', async () => {
    const { b, id } = await two('mistake@example.com', ['r1', 'r2'], null); expect(await seen(b)).toEqual(['r1', 'r2']);
    await b.journal.setPurpose(id, 'work'); await back(b); expect(await seen(b)).toEqual([]);
    await b.journal.setPurpose(id, null); await back(b); expect(await seen(b)).toEqual(['r1', 'r2']);
  });

  test('the same for several marked at once, also before the first backup after an update', async () => {
    for (const updated of [false, true]) {
      const { b, id } = await two(`several${updated}@example.com`, ['r1'], 'work'), { markWork } = require('../workReport') as typeof import('../workReport');
      if (updated) await (await b.db.getDb()).runAsync("DELETE FROM kv WHERE k LIKE 'trips:unsure:%'");
      await markWork([{ id, to: 'work' }, { id, to: null }], null); await road(b, 'r1'); await back(b); await road(b, 'r1'); await back(b); expect([updated, await seen(b)]).toEqual([updated, ['r1']]);
    }
  });

  test('called work on the other phone: the sheet opened and closed here, or a note, is no answer', async () => {
    const { b, id } = await two('closed@example.com', ['r1'], 'work');
    await b.journal.setJourneyNote(id, 'By the sea'); await road(b, 'r1', 1); await back(b); expect(await seen(b)).toEqual([]);
    // closing only closes, "Remove tag" is there only when there is one, and nobody sets a purpose but by a press
    const read = (f: string) => require('fs').readFileSync(require('path').join(__dirname, '../..', f), 'utf8') as string, sheet = read('components/PurposeSheet.tsx');
    expect(sheet.match(/onPick\(/g)).toHaveLength(2); expect(sheet).toMatch(/onPress=\{\(\) => onPick\(k\)\}/); expect(sheet).toMatch(/\{current \? \(\s*<Pressable onPress=\{\(\) => onPick\(null\)\}/); expect(sheet).toContain('onRequestClose={onClose}');
    for (const f of ['app/journey/[id].tsx', 'app/(tabs)/journeys.tsx']) expect(read(f)).toMatch(/<PurposeSheet [^\n]*onClose=\{\(\) => setTagging\((false|null)\)\}/);
  });
});
