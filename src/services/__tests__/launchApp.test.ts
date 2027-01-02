/** What the shops would refuse, or a person would be surprised by, in the first release (docs/LAUNCH_CHECKLIST.md, section 5). */
import * as fs from 'fs';
import * as path from 'path';

const root = path.join(__dirname, '../../..'), read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
const g = globalThis as any;
/** The app as built for the shops, or as the test build. */
function built<T>(store: boolean, get: () => T): T {
  const was = process.env.EXPO_PUBLIC_STORE;
  if (store) process.env.EXPO_PUBLIC_STORE = '1'; else delete process.env.EXPO_PUBLIC_STORE;
  let out!: T;
  jest.isolateModules(() => { out = get(); });
  if (was === undefined) delete process.env.EXPO_PUBLIC_STORE; else process.env.EXPO_PUBLIC_STORE = was;
  return out;
}

describe('roads', () => {
  const roads = () => require('../roadData') as typeof import('../roadData');
  const real = g.fetch;
  afterEach(() => { g.fetch = real; });

  test('the shops’ version never asks the server that doesn’t allow commercial apps; the test build still can', () => {
    expect(built(true, roads).OVERPASS_ENDPOINTS).toEqual(['https://overpass.private.coffee/api/interpreter']);
    expect(built(false, roads).OVERPASS_ENDPOINTS).toHaveLength(2);
  });

  test.each([['90', 90], [null, 30], ['date', 90]])('its one server, too busy (retry-after %s), is never asked sooner than it said, by anybody', async (said, seconds) => {
    const r = built(true, roads), clock = Date.now; let asked = 0, ahead = 0;
    Date.now = () => clock() + ahead;
    g.fetch = async () => { asked++; return { ok: false, status: 429, headers: { get: () => (said === 'date' ? new Date(Date.now() + 90_500).toUTCString() : said) } }; };
    try {
      for (const [at, want] of [[0, 1], [0, 1], [(seconds as number) - 20, 1], [(seconds as number) + 2, 2]]) {
        ahead = at * 1000; await expect(r.overpassRequest('q', 50_000, 8000)).rejects.toThrow(/busy/); expect([at, asked]).toEqual([at, want]);
      }
    } finally { Date.now = clock; }
  });

  test('a longer wait than anybody would sit through isn’t sat through: it says busy, and the roads are asked for another time', async () => {
    const r = built(true, roads); g.fetch = async () => ({ ok: false, status: 429, headers: { get: () => '3600' } });
    const began = Date.now(); await expect(r.overpassRequest('q')).rejects.toThrow(/busy/); expect(Date.now() - began).toBeLessThan(6000);
  });
});

describe('family: whether your roads are shared is asked, never assumed', () => {
  let calls: string[], share: boolean[], refuse: string | null;
  function phone() {
    jest.resetModules(); require('expo-sqlite').__resetAll();
    calls = []; share = []; refuse = null; g.__alerts.length = 0; g.__answer = undefined;
    const answer = (name: string) => { calls.push(name); return refuse === name ? { data: null, error: { message: 'no', code: 'X' } } : { data: null, error: null }; };
    const row = { select: () => row, eq: () => row, maybeSingle: async () => ({ data: null, error: null }), insert: (p: any) => ({ select: async () => { share.push(p.share_history); return { ...answer('profile'), data: refuse === 'profile' ? null : [{ updated_at: p.updated_at }] }; } }) } as any;
    jest.doMock('@supabase/supabase-js', () => ({ createClient: () => ({ auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) }, from: () => row, rpc: async (n: string) => answer(n) }) }));
    const cloud = require('../cloud') as typeof import('../cloud'), { store } = require('../../state/store') as typeof import('../../state/store');
    jest.doMock('../sync', () => ({ fullSync: async () => { calls.push('sync'); }, requestBackup: () => {} }));
    store.set({ me: { ...store.get().me, id: 'u1' }, cloud: { ...store.get().cloud, signedIn: true } });
    return { cloud, store };
  }
  afterEach(() => { g.__answer = undefined; });

  test.each([true, false])('the answer (%s) is on the server before the group can see anything', async (yes) => {
    const { cloud, store } = phone();
    await cloud.joinFamily('ABC123', yes);
    expect(calls.slice(0, 2)).toEqual(['profile', 'join_family']);
    expect([share[0], store.get().me.shareHistory]).toEqual([yes, yes]);
    const b = phone(); await b.cloud.createFamily('Ours', yes);
    expect(calls.slice(0, 2)).toEqual(['profile', 'create_family']); expect(share[0]).toBe(yes);
  });

  test('the answer couldn’t be sent: nobody joins', async () => {
    const { cloud } = phone(); refuse = 'profile';
    await expect(cloud.joinFamily('ABC123', false)).rejects.toBeTruthy();
    expect(calls).toEqual(['profile']);
  });

  test('an invitation opened before signing up asks too; anything but a yes keeps the roads private', async () => {
    for (const [press, want] of [['Share my roads', true], ['Keep them private', false], [undefined, false]] as const) {
      const { cloud, store } = phone(); g.__answer = press;
      await (require('../invite') as typeof import('../invite')).savePendingInvite('ABC123');
      await cloud.joinPendingInvite();
      expect(g.__alerts).toHaveLength(1);
      expect(g.__alerts[0].text).toMatch(/never.*where you are now/i);
      expect(store.get().me.shareHistory).toBe(want);
      expect(calls).toContain('join_family');
    }
  });

  test('and both buttons on the Family screen ask', () => {
    const s = read('src/app/family.tsx');
    expect(s).toMatch(/joinFamily\(inv\.code, await askToShare\(\)\)/);
    expect(s).toMatch(/createFamily\(familyName\.trim\(\), await askToShare\(\)\)/);
  });
});

test('nothing says that no GPS is used between trips: on Android it comes on when it seems you have set off', () => {
  const app = ['src/app', 'src/components', 'src/core', 'src/services'].flatMap((d) => fs.readdirSync(path.join(root, d), { recursive: true }).map((f) => `${d}/${f}`)).filter((f) => /\.tsx$/.test(f));
  expect(app.filter((f) => /no GPS (is used|runs)|GPS is only used while/i.test(read(f)))).toEqual([]);
});

test('what is collected is said beside the switch for automatic recording, also when the phone already allows it', () => {
  const s = read('src/app/auto-recording.tsx');
  expect(s).toMatch(/\{on \? null : [^\n]*LOCATION_DISCLOSURE/);
  expect(s.indexOf('LOCATION_DISCLOSURE}')).toBeLessThan(s.indexOf('title="Record my drives automatically"'));
});

test('nothing for sale: no word of a membership, in the app or on its shop pictures', () => {
  const sells = (store: boolean) => built(store, () => (require('../wanderer') as typeof import('../wanderer')).forSale());
  expect([sells(true), sells(false)]).toEqual([false, true]);
  expect(read('tools/store/shots.json')).not.toMatch(/member|wanderer/i);
  // each of these is said only where it can be bought
  for (const [f, words] of [['src/app/(tabs)/discoveries.tsx', 'title="Wanderer"'], ['src/app/memories.tsx', '>WANDERER<'], ['src/app/adventures.tsx', 'Part of Wanderer']] as const)
    for (const line of read(f).split('\n').filter((l) => l.includes(words))) expect(line).toMatch(/forSale\(\) \?/);
  expect(read('src/app/_layout.tsx')).toMatch(/<Stack\.Protected guard=\{forSale\(\)\}>\s*<Stack\.Screen name="wanderer"/);
  // nor of what hasn't been approved yet
  expect(read('src/app/adventures.tsx').split('\n').filter((l) => l.includes('hasn’t been approved')).every((l) => l.includes('SHOW.planned ?'))).toBe(true);
});

test('the words about steps are true with a backup and without one', () => {
  const ask = JSON.stringify(require('../../../app.json')).match(/"motionPermission":"([^"]+)"/)![1];
  const said = ['src/services/stepDays.ts', 'src/app/settings/[page].tsx', 'src/app/auto-recording.tsx'].flatMap((f) => read(f).split('\n').filter((l) => /steps/i.test(l) && !/^\s*(\*|\/[/*])/.test(l)));
  expect(said.length).toBeGreaterThan(3);
  for (const s of [ask, ...said]) expect(s).not.toMatch(/stay on (your|this) phone/i);
  expect(ask).toMatch(/count your steps/); // what for, and the other thing it is read for
  expect(ask).toMatch(/walk/); expect(ask).toMatch(/park/);
});
