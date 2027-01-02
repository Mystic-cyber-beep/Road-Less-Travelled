/**
 * Trip purposes, notes and the wishlist in the cloud backup, and work-road privacy, end to end
 * (real sync code against real PostgreSQL with the real security rules; see test/fake-supabase.ts).
 *  - "today's server": the live schema, without the prepared migration
 *  - "after the migration": with supabase/migrations applied
 * Needs a PostgreSQL server (RLT_PG_HOST...). Skipped otherwise.
 */
import { FakeSupabase, startFakeSupabase } from '../../../test/fake-supabase';

jest.setTimeout(120_000);
jest.mock('@react-native-community/netinfo', () => ({
  fetch: async () => ({ isConnected: true, isInternetReachable: true }),
  addEventListener: () => () => {},
}));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

const PG = process.env.RLT_PG_HOST;
const d = PG ? describe : describe.skip;
const g = globalThis as any;
const realFetch = g.fetch;
const conn = () => ({ host: PG!, port: Number(process.env.RLT_PG_PORT ?? 5432), user: process.env.RLT_PG_USER ?? 'postgres' });

function phone() {
  jest.resetModules();
  return {
    cloud: require('../cloud') as typeof import('../cloud'),
    sync: require('../sync') as typeof import('../sync'),
    store: require('../../state/store') as typeof import('../../state/store'),
    db: require('../../data/db') as typeof import('../../data/db'),
    disc: require('../discoveries') as typeof import('../discoveries'),
    journal: require('../journal') as typeof import('../journal'),
    trips: require('../processing') as typeof import('../processing'),
  };
}
type Phone = ReturnType<typeof phone>;

async function newPhone(fake: FakeSupabase, name: string, color: string): Promise<Phone> {
  require('expo-sqlite').__resetAll();
  const p = phone();
  p.store.store.set({ me: { ...p.store.store.get().me, name, color, shareHistory: true }, onboarded: true });
  await p.cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey });
  return p;
}

let n = 0;
/** A finished drive over `pieces` road pieces (ids given), recorded before signing in. */
async function drive(p: Phone, ids: string[], title: string) {
  const db = await p.db.getDb();
  const id = p.db.uuid();
  const t = Date.UTC(2026, 11, 20, 1, 0, 0) + n++ * 1000;
  await db.runAsync(
    `INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, new_m, repeat_m, title, updated_at, synced)
     VALUES (?, 'local', ?, ?, 'complete', 'driver', ?, ?, 0, ?, ?, 0)`, id, t, t + 600_000, ids.length * 50, ids.length * 50, title, t);
  for (const [i, pid] of ids.entries()) {
    await db.runAsync(
      `INSERT OR IGNORE INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, highway, unsealed, first_at, last_at, times, first_journey, synced)
       VALUES ('local', ?, 77, ?, 138.6, -34.9, 138.6005, -34.9, 50, 'Main Road', 'residential', 0, ?, ?, 1, ?, 0)`, pid, i, t, t, id);
    await db.runAsync('INSERT INTO journey_pieces (journey_id, piece_id) VALUES (?, ?)', id, pid);
  }
  return id;
}
const local = async (p: Phone, sql: string, ...args: any[]) => Number((await (await p.db.getDb()).getFirstAsync<{ n: number }>(sql, ...args))!.n);
const server = async (f: FakeSupabase, sql: string, params: unknown[] = []) => Number((await f.pool.query(sql, params)).rows[0].n);

for (const migrated of [false, true]) {
  d(migrated ? 'after the journal migration' : 'today’s server (journal migration not applied)', () => {
    let fake: FakeSupabase;
    let kara: Phone;
    let sav: Phone;
    let karaId = '';
    let work = '';
    const tag = migrated ? 'm' : 'l';

    beforeAll(async () => {
      fake = await startFakeSupabase(conn(), { migrations: migrated });
      g.fetch = realFetch;
    });
    afterAll(async () => { await fake?.close(); });

    test('roads driven only for work never reach family members', async () => {
      kara = await newPhone(fake, 'Kara', '#E5484D');
      await drive(kara, [`${tag}home-1`, `${tag}home-2`, `${tag}shared`], 'Shops');
      work = await drive(kara, [`${tag}client-1`, `${tag}client-2`, `${tag}shared`], 'Client visit');
      await kara.journal.setPurpose(work, 'work');
      await kara.journal.setJourneyNote(work, 'Client at 12 Example St');
      await kara.cloud.signUp(`kara-${tag}@example.com`, 'correct-horse-1');
      karaId = kara.store.store.get().me.id;
      expect(kara.store.store.get().cloud.error ?? null).toBeNull();
      await kara.cloud.createFamily('Family', true);

      sav = await newPhone(fake, 'Savannah', '#3A86FF');
      await sav.cloud.signUp(`sav-${tag}@example.com`, 'another-pass-1');
      await sav.cloud.joinFamily(kara.store.store.get().cloud.inviteCode!, true);
      // Savannah sees the everyday roads, including the one also driven for work, but no work-only road
      const seen = (await (await sav.db.getDb()).getAllAsync<{ piece_id: string }>('SELECT piece_id FROM explored WHERE user_id = ? ORDER BY piece_id', karaId)).map((r) => r.piece_id);
      expect(seen).toEqual([`${tag}home-1`, `${tag}home-2`, `${tag}shared`]);
      // Kara keeps all her roads
      expect(await local(kara, 'SELECT COUNT(*) n FROM explored WHERE user_id = ?', karaId)).toBe(5);
      if (migrated) {
        // backed up, but marked private
        expect(await server(fake, 'select count(*) n from public.explored_pieces where user_id = $1 and private', [karaId])).toBe(2);
      } else {
        // kept off the server until the migration, not lost
        expect(await server(fake, 'select count(*) n from public.explored_pieces where user_id = $1', [karaId])).toBe(3);
        expect(await local(kara, 'SELECT COUNT(*) n FROM explored WHERE user_id = ? AND synced = 2', karaId)).toBe(2);
        expect(kara.store.store.get().cloud.backup?.waiting).toBe(0);
      }
    });

    test('re-tagging a work trip as an adventure shares its roads; tagging it work again hides them', async () => {
      await kara.journal.setPurpose(work, 'adventure');
      await kara.sync.fullSync();
      await sav.sync.fullSync();
      expect(await local(sav, 'SELECT COUNT(*) n FROM explored WHERE user_id = ?', karaId)).toBe(5);
      await kara.journal.setPurpose(work, 'work');
      await kara.sync.fullSync();
      await sav.sync.fullSync();
      expect(await local(sav, 'SELECT COUNT(*) n FROM explored WHERE user_id = ?', karaId)).toBe(3);
      expect(await local(sav, "SELECT COUNT(*) n FROM explored WHERE piece_id LIKE '%client%'")).toBe(0);
    });

    test('turning work privacy off shares work roads again', async () => {
      await kara.journal.savePurposePrefs({ workPrivate: false });
      await kara.sync.fullSync();
      await sav.sync.fullSync();
      expect(await local(sav, 'SELECT COUNT(*) n FROM explored WHERE user_id = ?', karaId)).toBe(5);
      await kara.journal.savePurposePrefs({ workPrivate: true });
      await kara.sync.fullSync();
      await sav.sync.fullSync();
      expect(await local(sav, 'SELECT COUNT(*) n FROM explored WHERE user_id = ?', karaId)).toBe(3);
    });

    test(migrated ? 'purpose, notes and the wishlist are backed up and restored' : 'purpose and notes stay on the phone; the wishlist comes back as places to go', async () => {
      await kara.disc.saveDiscovery({ title: 'Upper falls', note: null as any, category: 'waterfall', lat: -34.9, lon: 138.7, visited_at: Date.now(), photos: [], shared: true, wish: true } as any);
      await kara.sync.fullSync();
      expect(kara.store.store.get().cloud.error ?? null).toBeNull();
      const fresh = await newPhone(fake, '', '#FF5A5F');
      await fresh.cloud.signIn(`kara-${tag}@example.com`, 'correct-horse-1');
      const db = await fresh.db.getDb();
      const j = await db.getFirstAsync<any>('SELECT * FROM journeys WHERE id = ?', work);
      const w = await db.getFirstAsync<any>("SELECT * FROM discoveries WHERE title = 'Upper falls'");
      expect(j).toBeTruthy();
      expect(w).toBeTruthy();
      if (migrated) {
        expect(j).toMatchObject({ purpose: 'work', note: 'Client at 12 Example St', activity: 'drive' });
        expect(w.wish).toBe(1);
        // private roads come back to their owner
        expect(await local(fresh, 'SELECT COUNT(*) n FROM explored WHERE user_id = ?', karaId)).toBe(5);
      } else {
        expect(j.purpose).toBeNull();
        expect(w.wish).toBe(1); // never "been there"
        // work-only roads were held back: they are still on the original phone, not lost
        expect(await local(fresh, 'SELECT COUNT(*) n FROM explored WHERE user_id = ?', karaId)).toBe(3);
        expect(await local(kara, 'SELECT COUNT(*) n FROM explored WHERE user_id = ?', karaId)).toBe(5);
      }
    });

    test('a place wanted before its mark was sent is put right once; one another phone has since marked been stays been', async () => {
      const P = (title: string) => ({ title, note: '', category: 'waterfall', lat: -34.9, lon: 138.7, visited_at: Date.UTC(2026, 11, 1), photos: [], shared: true, wish: true }) as any;
      const a = await kara.disc.saveDiscovery(P('Old wish')), b = await kara.disc.saveDiscovery(P('Since been')), been = await kara.disc.saveDiscovery({ ...P('Been'), wish: false });
      await kara.sync.fullSync();
      const id = (x: any) => (typeof x === 'string' ? x : x.id), visited = Date.UTC(2026, 11, 25);
      // as an older version of the app left them: a day, and no mark
      await fake.pool.query(`update public.discoveries set visited_at = '2026-12-01T00:00:00Z'${migrated ? ', wish = false' : ''} where id = any($1)`, [[id(a), id(b)]]);
      await fake.pool.query('update public.discoveries set visited_at = $2, updated_at = now() where id = $1', [id(b), new Date(visited).toISOString()]);
      await kara.db.kvSet(`wishMended:${karaId}`, false);
      await kara.sync.fullSync();
      expect(kara.store.store.get().cloud.error ?? null).toBeNull();
      const fresh = await newPhone(fake, '', '#FF5A5F');
      await fresh.cloud.signIn(`kara-${tag}@example.com`, 'correct-horse-1');
      const got = async (t: string) => (await (await fresh.db.getDb()).getFirstAsync<any>('SELECT wish, visited_at, created_at FROM discoveries WHERE title = ?', t))!;
      const old = await got('Old wish');
      expect([old.wish, new Date(old.visited_at).getFullYear() >= 2026]).toEqual([1, true]);
      expect(await got('Since been')).toMatchObject({ wish: 0, visited_at: visited });
      expect(await got('Been')).toMatchObject({ wish: 0, visited_at: Date.UTC(2026, 11, 1) });
      // gone there at last, on the new phone: that is what is kept
      const d = (await fresh.disc.listDiscoveries()).find((x) => x.title === 'Old wish')!;
      await fresh.disc.saveDiscovery({ ...d, wish: false, visited_at: visited });
      await fresh.sync.fullSync();
      expect(await server(fake, `select count(*) n from public.discoveries where id = $1 and visited_at = $2${migrated ? ' and not wish' : ''}`, [id(a), new Date(visited).toISOString()])).toBe(1);
      // what an older version of the app reads there: an ordinary day, never 1900
      const sent = (await fake.pool.query("select visited_at from public.discoveries where title = 'Upper falls'")).rows[0].visited_at;
      expect(new Date(Date.parse(String(sent))).getFullYear()).toBeGreaterThanOrEqual(2026);
      // family are told it is somewhere to go, not somewhere they went
      await sav.sync.fullSync();
      const theirs = await sav.sync.familyDiscoveries();
      expect(theirs.find((x) => x.title === 'Upper falls')?.wish).toBe(true);
      expect(theirs.find((x) => x.title === 'Been')?.wish).toBe(false);
      void been;
    });

    test(migrated ? 'trips sent before the server had room for their notes are sent once more, with them' : 'the notes only this phone has are counted, not called backed up', async () => {
      if (migrated) {
        await fake.pool.query('update public.journeys set note = null, purpose = null where id = $1', [work]);
        await kara.db.kvSet(`journalSent:${karaId}`, false);
        await kara.sync.fullSync();
        expect(await server(fake, "select count(*) n from public.journeys where id = $1 and purpose = 'work' and note is not null", [work])).toBe(1);
      } else await kara.sync.fullSync();
      expect(kara.store.store.get().cloud.backup?.kept).toMatchObject({ walks: 0, notes: migrated ? 0 : 1, pins: 0 }); expect(kara.store.store.get().cloud.backup?.kept?.other ?? 0).toBe(0);
    });

    if (migrated) test('a note, purpose or photo from a newer phone is never replaced by an older phone’s empty or older one', async () => {
      const db = await kara.db.getDb(), F = require('expo-file-system/legacy'); void F;
      const note = async () => (await fake.pool.query('select note, purpose, steps, photos from public.journeys where id = $1', [id])).rows[0];
      const here = async () => (await db.getFirstAsync<any>('SELECT note, purpose, steps, photos FROM journeys WHERE id = ?', id))!;
      const id = await drive(kara, ['note-1'], 'Two phones'); await db.runAsync('UPDATE journeys SET user_id = ? WHERE id = ?', karaId, id); await db.runAsync("UPDATE explored SET user_id = ? WHERE user_id = 'local'", karaId);
      await kara.sync.fullSync();
      // as it was sent before the server had room: this phone knows nothing of what is there. It has steps, so it is sent again
      await db.runAsync('UPDATE journeys SET sent_words = NULL, steps = 900, synced = 1 WHERE id = ?', id);
      const pic = `${karaId}/trip-${id}/new-phone.jpg`, newer = (n: string) => fake.pool.query("update public.journeys set note = $2, purpose = 'adventure', photos = $3, updated_at = now() where id = $1", [id, n, JSON.stringify([pic])]);
      await newer('From the new phone'); await kara.db.kvSet(`journalSent:${karaId}`, false); await kara.sync.fullSync(); expect(kara.store.store.get().cloud.error ?? null).toBeNull();
      expect(await note()).toEqual({ note: 'From the new phone', purpose: 'adventure', steps: 900, photos: [pic] });
      expect(await here()).toMatchObject({ note: 'From the new phone', purpose: 'adventure', photos: JSON.stringify([{ remote: pic }]) });
      // changed there, and something else changed here: the older note here stays away from it
      await newer('Changed there'); await db.runAsync('UPDATE journeys SET steps = 901, synced = 0 WHERE id = ?', id); await kara.sync.fullSync(); expect([(await note()).note, (await here()).note]).toEqual(['Changed there', 'Changed there']);
      // changed on both: both are kept
      await newer('There'); await kara.journal.setJourneyNote(id, 'Here'); await kara.sync.fullSync(); expect([(await note()).note, (await here()).note]).toEqual(['There\n\nHere', 'There\n\nHere']);
      // emptied here, by hand, with nothing new there: gone, as asked
      await kara.journal.setJourneyNote(id, ''); await kara.sync.fullSync(); expect([(await note()).note, (await here()).note]).toEqual([null, null]);
      // and written there between the look and the sending
      await kara.journal.setJourneyNote(id, 'Mine'); let once = true;
      g.fetch = async (u: any, o: any) => { if (once && o?.method === 'PATCH' && /journeys/.test(String(u?.url ?? u))) { once = false; await newer('Just now'); } return realFetch(u, o); };
      try { await kara.sync.fullSync(); } finally { g.fetch = realFetch; } expect(once).toBe(false); expect((await note()).note).toBe('Just now\n\nMine');
    });

    if (migrated) test('a trip deleted while its photos are being sent: neither it nor they stay on the server', async () => {
      const db = await kara.db.getDb(), F = require('expo-file-system/legacy');
      const id = await drive(kara, ['gone-1'], 'Deleted trip'), at = `${F.documentDirectory}photos/gone.jpg`;
      await F.makeDirectoryAsync(`${F.documentDirectory}photos/`, { intermediates: true }); await F.writeAsStringAsync(at, require('fs').readFileSync(require('path').join(__dirname, '../../../test/fixtures/photos/says-where.jpg')).toString('base64'), { encoding: 'base64' }); // a real picture
      await db.runAsync('UPDATE journeys SET user_id = ?, photos = ? WHERE id = ?', karaId, JSON.stringify([{ local: at }]), id); await db.runAsync("UPDATE explored SET user_id = ? WHERE user_id = 'local'", karaId);
      let deleted = false;
      g.fetch = async (url: any, o: any) => { const r = await realFetch(url, o); if (!deleted && /storage.*trip-/.test(String(url?.url ?? url)) && /POST|PUT/.test(o?.method ?? '')) { deleted = true; await kara.trips.deleteJourney(id); } return r; };
      try { await kara.sync.fullSync(); } finally { g.fetch = realFetch; }
      expect(deleted).toBe(true);
      expect(await server(fake, 'select count(*) n from public.journeys where id = $1', [id])).toBe(0);
      await kara.sync.fullSync();
      expect(await server(fake, "select count(*) n from storage.objects where name like '%trip-' || $1 || '%'", [id])).toBe(0);
      expect(await server(fake, "select count(*) n from public.explored_pieces where piece_id = 'gone-1'")).toBe(0);
      expect(await local(kara, 'SELECT COUNT(*) n FROM pending_deletes')).toBe(0);
    });
  });
}
