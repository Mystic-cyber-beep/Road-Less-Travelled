/**
 * Accounts, backup and family sharing, end to end: the app's real cloud/sync code talking
 * to a local stand-in for Supabase (real PostgreSQL with the real schema, security rules and
 * family functions — see test/fake-supabase.ts). Each "phone" is a fresh app instance with
 * its own SQLite database.
 *
 * Needs a PostgreSQL server: set RLT_PG_HOST (and RLT_PG_PORT, RLT_PG_USER). Skipped otherwise.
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

function phone() {
  // a fresh app instance; the caller decides whether its SQLite database is new (new phone)
  jest.resetModules();
  return {
    cloud: require('../cloud') as typeof import('../cloud'),
    sync: require('../sync') as typeof import('../sync'),
    store: require('../../state/store') as typeof import('../../state/store'),
    db: require('../../data/db') as typeof import('../../data/db'),
    disc: require('../discoveries') as typeof import('../discoveries'),
    processing: require('../processing') as typeof import('../processing'),
    data: require('../dataExport') as typeof import('../dataExport'),
    invite: require('../invite') as typeof import('../invite'),
    stats: require('../stats') as typeof import('../stats'),
  };
}
type Phone = ReturnType<typeof phone>;

async function newPhone(fake: FakeSupabase, me: { name: string; color: string; shareHistory?: boolean }): Promise<Phone> {
  require('expo-sqlite').__resetAll();
  const p = phone();
  p.store.store.set({ me: { ...p.store.store.get().me, ...me, shareHistory: me.shareHistory ?? true }, onboarded: true });
  await p.cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey });
  return p;
}

let piece = 0;
/** A finished drive recorded on this phone before signing in (user 'local'). */
async function recordDrive(p: Phone, pieces: number, title: string) {
  const db = await p.db.getDb();
  const id = p.db.uuid();
  const t = Date.UTC(2026, 11, 20, 1, 0, 0) + piece * 1000;
  await db.runAsync(
    `INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, new_m, repeat_m, title, places, route, updated_at, synced)
     VALUES (?, 'local', ?, ?, 'complete', 'driver', ?, ?, 0, ?, ?, ?, ?, 0)`,
    id, t, t + 600_000, pieces * 50, pieces * 50, title, JSON.stringify(['Hahndorf']), JSON.stringify(['_p~iF~ps|U_ulLnnqC']), t,
  );
  for (let i = 0; i < pieces; i++, piece++) {
    const pid = `${1000 + piece}-${1001 + piece}-0`;
    await db.runAsync(
      `INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, highway, unsealed, first_at, last_at, times, first_journey, synced)
       VALUES ('local', ?, 77, ?, 138.6, -34.9, 138.6005, -34.9, 50, 'Main Road', 'residential', 0, ?, ?, 1, ?, 0)`,
      pid, i, t, t, id,
    );
    await db.runAsync('INSERT INTO journey_pieces (journey_id, piece_id) VALUES (?, ?)', id, pid);
  }
  await db.runAsync(`INSERT OR IGNORE INTO place_visits (user_id, place, state, first_at, synced) VALUES ('local', 'Hahndorf', 'South Australia', ?, 0)`, t);
  return id;
}

async function count(fake: FakeSupabase, sql: string, params: unknown[] = []) {
  return Number((await fake.pool.query(sql, params)).rows[0].n);
}

d('accounts, backup and family sharing', () => {
  let fake: FakeSupabase;
  let kara: Phone;
  let karaId = '';
  let savId = '';
  let firstJourney = '';
  let photoPath = '';
  const local = async (p: Phone, sql: string, ...args: any[]) => Number((await (await p.db.getDb()).getFirstAsync<{ n: number }>(sql, ...args))!.n);

  beforeAll(async () => {
    fake = await startFakeSupabase({ host: PG!, port: Number(process.env.RLT_PG_PORT ?? 5432), user: process.env.RLT_PG_USER ?? 'postgres' });
    g.fetch = realFetch; // other test files replace fetch
  });
  afterAll(async () => {
    await fake?.close();
  });

  test('journeys, roads and discoveries recorded before signing up are kept and backed up', async () => {
    kara = await newPhone(fake, { name: 'Kara', color: '#E5484D' });
    firstJourney = await recordDrive(kara, 6, 'Hills loop');
    await recordDrive(kara, 4, 'Beach run');
    // a discovery with a photo, also from before signing up
    const FS = require('expo-file-system/legacy');
    const photo = `${FS.documentDirectory}photos/waterfall.jpg`;
    await FS.writeAsStringAsync(photo, require('fs').readFileSync(require('path').join(__dirname, '../../../test/fixtures/photos/says-where.jpg')).toString('base64'), { encoding: 'base64' });
    kara.store.store.set({ me: { ...kara.store.store.get().me, id: 'local' } });
    await kara.disc.saveDiscovery({ title: 'Secret waterfall', note: 'After rain', category: 'waterfall', lat: -34.95, lon: 138.7, visited_at: Date.now(), photos: [{ local: photo }], shared: true });
    await kara.disc.saveDiscovery({ title: 'Private spot', note: null as any, category: 'lookout', lat: -34.9, lon: 138.65, visited_at: Date.now(), photos: [], shared: false });

    const r = await kara.cloud.signUp('kara@example.com', 'correct-horse-1');
    expect(r.needsConfirm).toBe(false);
    karaId = kara.store.store.get().me.id;
    expect(karaId).toMatch(/^[0-9a-f-]{36}$/);
    expect(kara.store.store.get().cloud.error ?? null).toBeNull();

    // nothing was lost locally: it now belongs to the account
    expect(await local(kara, "SELECT COUNT(*) n FROM journeys WHERE user_id = 'local'")).toBe(0);
    expect(await local(kara, 'SELECT COUNT(*) n FROM journeys WHERE user_id = ?', karaId)).toBe(2);
    expect(await local(kara, 'SELECT COUNT(*) n FROM explored WHERE user_id = ?', karaId)).toBe(10);
    expect(await local(kara, 'SELECT COUNT(*) n FROM discoveries WHERE user_id = ?', karaId)).toBe(2);
    expect(await local(kara, 'SELECT COUNT(*) n FROM explored WHERE synced = 0')).toBe(0);
    expect(kara.store.store.get().cloud.backup).toEqual({ journeys: 2, roads: 10, discoveries: 2, photos: 1, waiting: 0, stuck: 0, onlyHere: 0, kept: { walks: 0, notes: 0, pins: 0 } });

    // and it is on the server
    expect(await count(fake, 'select count(*) n from public.explored_pieces where user_id = $1', [karaId])).toBe(10);
    expect(await count(fake, 'select count(*) n from public.journeys where user_id = $1', [karaId])).toBe(2);
    expect(await count(fake, 'select count(*) n from public.discoveries where user_id = $1', [karaId])).toBe(2);
    expect(await count(fake, 'select count(*) n from public.place_visits where user_id = $1', [karaId])).toBe(1);
    const prof = (await fake.pool.query('select * from public.profiles where id = $1', [karaId])).rows[0];
    expect(prof.display_name).toBe('Kara');
    expect(prof.color).toBe('#E5484D');
    const photos = (await fake.pool.query("select name from storage.objects where bucket_id = 'photos'")).rows.map((x: any) => x.name);
    expect(photos).toHaveLength(1);
    photoPath = photos[0];
    expect(photoPath.startsWith(`${karaId}/`)).toBe(true);
  });

  test('signing up while the server still requires email confirmation explains what to do', async () => {
    fake.setConfirmEmail(true);
    const p = await newPhone(fake, { name: 'Test', color: '#3A86FF' });
    const r = await p.cloud.signUp('confirm-me@example.com', 'long-enough-pw');
    expect(r.needsConfirm).toBe(true);
    expect(p.store.store.get().cloud.signedIn).toBeFalsy();
    fake.setConfirmEmail(false);
  });

  test('a family is private: invite code needed, and only sharing members are visible', async () => {
    await kara.cloud.createFamily('Our family', true);
    const code = kara.store.store.get().cloud.inviteCode!;
    expect(code).toMatch(/^[A-Z0-9]{6,12}$/);
    expect(kara.store.store.get().cloud.isFamilyOwner).toBe(true);
    // invite links don't need to carry server details for the built-in server
    expect(kara.cloud.parseInvite(`roadlesstravelled://join?code=${code}`)?.code).toBe(code);

    // Savannah, on her own phone, with her own drive
    const sav = await newPhone(fake, { name: 'Savannah', color: '#3A86FF' });
    await recordDrive(sav, 3, 'School run');
    await sav.cloud.signUp('savannah@example.com', 'another-pass-1');
    savId = sav.store.store.get().me.id;
    await expect(sav.cloud.joinFamily('WRONG999', true)).rejects.toBeTruthy();
    await sav.cloud.joinFamily(code, true);
    expect(sav.store.store.get().cloud.familyId).toBe(kara.store.store.get().cloud.familyId);
    // Savannah now has Kara's shared roads in Kara's colour
    expect(await local(sav, 'SELECT COUNT(*) n FROM explored WHERE user_id = ?', karaId)).toBe(10);
    const members = sav.store.store.get().members;
    expect(members.find((m) => m.userId === karaId)).toMatchObject({ name: 'Kara', color: '#E5484D', sharing: true });
    // shared discoveries (with photo) are visible to family; private ones are not
    const fam = await sav.sync.familyDiscoveries();
    expect(fam.map((x: any) => x.title)).toEqual(['Secret waterfall']);
    expect(await sav.sync.photoUrl(photoPath)).toBeTruthy();
    // opened: what the phone has comes at once, before anything online is waited for, and then the online copy
    const open = (id: string) => { const shown: any[] = []; return { shown, done: sav.sync.openFamilyDiscovery(id, (r, why) => { shown.push(why ?? r.title); }) }; };
    const one = open(fam[0].id); expect(one.shown).toEqual(['Secret waterfall']);
    await one.done; expect(one.shown).toEqual(['Secret waterfall', 'Secret waterfall']);
    // no signal: the same, at once and for as long as it takes; and the list keeps what it had
    const online = g.fetch; g.fetch = async () => { throw new TypeError('Network request failed'); };
    try {
      const two = open(fam[0].id); expect(two.shown).toEqual(['Secret waterfall']);
      await two.done; expect(two.shown).toEqual(['Secret waterfall']);
      expect((await sav.sync.familyDiscoveries()).map((x: any) => x.title)).toEqual(['Secret waterfall']);
      const none = open('00000000-0000-4000-8000-000000000000'); await none.done; expect(none.shown).toEqual(['away']);
      // whoever has the phone next is shown nothing of it
      const was = sav.store.store.get(); (require('../../state/forget') as typeof import('../../state/forget')).forgetWhere();
      sav.store.store.set({ cloud: was.cloud, members: was.members });
      const after = open(fam[0].id); await after.done; expect(after.shown).toEqual(['away']);
    } finally { g.fetch = online; }
    const none = open('00000000-0000-4000-8000-000000000000'); await none.done; expect(none.shown).toEqual(['gone']);
    // her journeys stay private: Kara can't read them
    const karaBefore = await kara.stats.personStats(karaId);
    await kara.sync.fullSync();
    expect(await local(kara, 'SELECT COUNT(*) n FROM explored WHERE user_id = ?', savId)).toBe(3);
    // individual progress stays separate; the family view combines everyone who shares
    const karaAfter = await kara.stats.personStats(karaId);
    expect(karaAfter).toEqual(karaBefore);
    expect((await kara.stats.personStats(savId)).uniqueKm).toBeCloseTo(0.15, 2);
    const fam2 = await kara.stats.familyStats([karaId, savId]);
    expect(fam2.uniqueKm).toBeCloseTo(karaAfter.uniqueKm + 0.15, 2);
    expect(await local(kara, 'SELECT COUNT(*) n FROM journeys WHERE user_id = ?', savId)).toBe(0);

    // Dakota taps the invitation link before she has an account (the link is a normal https
    // link; the code is after '#', so it never reaches a web server). The app keeps the code,
    // and creating her account joins the family automatically. She keeps her roads private.
    const link = (await kara.cloud.inviteLink())!;
    expect(link.startsWith(`https://mystic-cyber-beep.github.io/rlt/join#code=${code}`)).toBe(true);
    const dak = await newPhone(fake, { name: 'Dakota', color: '#8338EC', shareHistory: false });
    await recordDrive(dak, 2, 'Secret drive');
    const tapped = dak.invite.fragmentParams(link.split('#')[1]);
    expect(tapped.url).toBe(fake.url); // self-hosted servers travel with the link
    await dak.invite.savePendingInvite(tapped.code);
    await dak.cloud.signUp('dakota@example.com', 'third-pass-123');
    const dakId = dak.store.store.get().me.id;
    expect(dak.store.store.get().cloud.familyId).toBe(kara.store.store.get().cloud.familyId);
    expect(await dak.invite.getPendingInvite()).toBeNull();
    // the code typed by hand still works as a fallback (and pasting the whole message does too)
    expect(kara.cloud.parseInvite(`Join us! Tap this link:\n${link}\n\nIf you’re asked for a code: ${code}`)?.code).toBe(code);
    expect(kara.cloud.parseInvite(` ${code.toLowerCase()} `)?.code).toBe(code);
    await kara.sync.fullSync();
    expect(await local(kara, 'SELECT COUNT(*) n FROM explored WHERE user_id = ?', dakId)).toBe(0);
    expect(kara.store.store.get().members.find((m) => m.userId === dakId)?.sharing).toBe(false);

    // a stranger with the app but no invite sees nothing of the family
    const str = await newPhone(fake, { name: 'Stranger', color: '#000000' });
    await str.cloud.signUp('stranger@example.com', 'stranger-pass-1');
    expect(str.store.store.get().cloud.familyId ?? null).toBeNull();
    expect(await local(str, 'SELECT COUNT(*) n FROM explored WHERE user_id <> ?', str.store.store.get().me.id)).toBe(0);
    expect(await str.sync.familyDiscoveries()).toEqual([]);
    expect(await str.sync.photoUrl(photoPath)).toBeNull();
  });

  test('a new phone restores everything after signing in', async () => {
    const newKara = await newPhone(fake, { name: '', color: '#FF5A5F' });
    newKara.store.store.set({ onboarded: false });
    await newKara.cloud.signIn('kara@example.com', 'correct-horse-1');
    const s = newKara.store.store.get();
    expect(s.me).toMatchObject({ id: karaId, name: 'Kara', color: '#E5484D' });
    expect(s.onboarded).toBe(true);
    expect(await local(newKara, 'SELECT COUNT(*) n FROM journeys WHERE user_id = ?', karaId)).toBe(2);
    expect(await local(newKara, 'SELECT COUNT(*) n FROM explored WHERE user_id = ?', karaId)).toBe(10);
    expect(await local(newKara, 'SELECT COUNT(*) n FROM journey_pieces')).toBe(10);
    expect(await local(newKara, 'SELECT COUNT(*) n FROM discoveries WHERE user_id = ?', karaId)).toBe(2);
    expect(await local(newKara, 'SELECT COUNT(*) n FROM explored WHERE user_id = ?', savId)).toBe(3); // family roads too
    expect(s.cloud.familyName).toBe('Our family');
    const j = await (await newKara.db.getDb()).getFirstAsync<any>('SELECT * FROM journeys WHERE id = ?', firstJourney);
    expect(j).toMatchObject({ title: 'Hills loop', distance_m: 300, status: 'complete' });
  });

  test('family members’ roads come without when or how often they were driven, and dates already here aren’t altered', async () => {
    const asked: string[] = [], answers: string[] = [], send = g.fetch;
    g.fetch = async (url: any, init: any) => {
      const r = await send(url, init);
      if (/explored_pieces/.test(String(url)) && (init?.method ?? 'GET') === 'GET') { asked.push(String(url)); answers.push(await r.clone().text()); }
      return r;
    };
    const p = await newPhone(fake, { name: 'Kara', color: '#112233' });
    const db = await p.db.getDb();
    try {
      await p.cloud.signIn('kara@example.com', 'correct-horse-1');
      await p.sync.fullSync();
      const theirs = await db.getAllAsync<any>('SELECT * FROM explored WHERE user_id = ?', savId);
      expect(theirs.length).toBe(3);
      for (const r of theirs) expect(r).toMatchObject({ first_at: 0, last_at: 0, times: 1, name: 'Main Road' });
      // her own come back with their dates; not one of the relatives' dates is even sent to this phone
      expect((await db.getFirstAsync<any>('SELECT MIN(first_at) AS t FROM explored WHERE user_id = ?', karaId)).t).toBeGreaterThan(1e12);
      const family = answers.filter((_, i) => asked[i].includes(savId));
      expect(family.length).toBeGreaterThan(0);
      for (const x of family) expect(x).not.toMatch(/first_at|last_at|"times"|updated_at/);
      // a phone that already has them (an older version): nothing stored is rewritten by the next sync
      await db.runAsync('UPDATE explored SET first_at = 5, last_at = 9, times = 4 WHERE user_id = ?', savId);
      await db.runAsync('UPDATE members SET synced_at = 0');
      await p.sync.fullSync();
      for (const r of await db.getAllAsync<any>('SELECT * FROM explored WHERE user_id = ?', savId)) expect(r).toMatchObject({ first_at: 5, last_at: 9, times: 4 });
    } finally { g.fetch = send; }
  });

  test('deleting a journey removes its roads from the backup and from family members’ maps', async () => {
    await kara.processing.deleteJourney(firstJourney);
    await kara.sync.fullSync();
    expect(kara.store.store.get().cloud.error ?? null).toBeNull();
    expect(await count(fake, 'select count(*) n from public.journeys where user_id = $1', [karaId])).toBe(1);
    expect(await count(fake, 'select count(*) n from public.explored_pieces where user_id = $1', [karaId])).toBe(4);
    const sav = phone(); // Savannah's phone again (same database)
    require('expo-sqlite'); // keep the database
    await sav.cloud.setCloudConfig({ url: fake.url, anonKey: fake.anonKey });
    // (her sign-in session lives on in this phone's storage only within the test run, so sign in)
    await sav.cloud.signIn('savannah@example.com', 'another-pass-1');
    await sav.sync.fullSync();
    expect(await local(sav, 'SELECT COUNT(*) n FROM explored WHERE user_id = ?', karaId)).toBe(4);
  });

  test('changes are backed up automatically a few seconds later', async () => {
    const before = await count(fake, 'select count(*) n from public.discoveries where user_id = $1', [karaId]);
    await kara.disc.saveDiscovery({ title: 'Picnic spot', note: null as any, category: 'picnic', lat: -34.91, lon: 138.61, visited_at: Date.now(), photos: [], shared: true });
    await new Promise((r) => setTimeout(r, 7000));
    expect(await count(fake, 'select count(*) n from public.discoveries where user_id = $1', [karaId])).toBe(before + 1);
  });

  test('deleting an account removes its data and photos from the server, and leaves the family intact', async () => {
    // on her new phone: the photo is only in the backup
    kara = await newPhone(fake, { name: '', color: '#FF5A5F' }); await kara.cloud.signIn('kara@example.com', 'correct-horse-1');
    await kara.data.deleteEverything();
    expect(await count(fake, 'select count(*) n from public.explored_pieces where user_id = $1', [karaId])).toBe(0);
    expect(await count(fake, 'select count(*) n from public.journeys where user_id = $1', [karaId])).toBe(0);
    expect(await count(fake, 'select count(*) n from public.discoveries where user_id = $1', [karaId])).toBe(0);
    expect(await count(fake, 'select count(*) n from public.profiles where id = $1', [karaId])).toBe(0);
    expect(await count(fake, 'select count(*) n from storage.objects where name like $1', [`${karaId}/%`])).toBe(0);
    expect(await count(fake, 'select count(*) n from auth.users where id = $1', [karaId])).toBe(0);
    expect(await count(fake, 'select count(*) n from public.families')).toBe(1);
    expect(await local(kara, 'SELECT COUNT(*) n FROM journeys')).toBe(0);
  });
});
