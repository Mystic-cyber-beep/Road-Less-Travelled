/**
 * Live run 126, the iPhone: standing still, the phone gave its only readings before the meet-up existed. "They can see where you are" was
 * on the screen for over a minute, and the other person saw nothing at all. And the other way round: with no reception, Stop hasn't reached
 * the server, so "nobody can see" isn't true yet.
 */
import { SEEN_FOR, seenNow, stoppedSaid } from '../../core/live';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const g = globalThis as any;
let live: typeof import('../live');
beforeEach(async () => {
  jest.resetModules(); g.__sqliteDbs = new Map(); g.__here = { latitude: -35.52, longitude: 138.69, accuracy: 8 };
  live = require('../live'); await (require('../../data/db') as typeof import('../../data/db')).getDb();
});
afterEach(async () => { await live.stopAll().catch(() => {}); live.forgetLiveMemory(); delete g.__here; });
const me = (id: string) => live.liveState().sessions.find((s) => s.id === id)!.members.find((m) => m.me)!;
async function until(ok: () => boolean) { for (let i = 0; i < 60 && !ok(); i++) await wait(50); }

test('a phone standing still gives no new reading after Share: it is asked for one, and that goes at once', async () => {
  const id = await live.createSession({ kind: 'meet', minutes: 60, sharing: true });
  expect(seenNow(me(id), live.liveState().shown[id], Date.now())).toBe(false); // not claimed before one has gone
  await until(() => !!live.liveState().shown[id]); await live.refreshLiveSessions();
  expect(me(id).pos).toMatchObject({ lat: -35.52, lon: 138.69 }); expect(seenNow(me(id), live.liveState().shown[id], Date.now())).toBe(true);
});
test('the same when it is switched on again after Stop', async () => {
  const id = await live.createSession({ kind: 'meet', minutes: 60, sharing: true }); await until(() => !!live.liveState().shown[id]);
  await live.stopSharing(id); expect(live.liveState().shown[id]).toBeUndefined();
  g.__here = { latitude: -35.53, longitude: 138.7, accuracy: 8 };
  await live.startSharing(id); await until(() => !!live.liveState().shown[id]); await live.refreshLiveSessions();
  expect(me(id).pos).toMatchObject({ lat: -35.53 });
});
test('a second meet-up, while the first is shared already, gets a place too', async () => {
  const a = await live.createSession({ kind: 'meet', minutes: 60, sharing: true }); await until(() => !!live.liveState().shown[a]);
  const b = await live.createSession({ kind: 'meet', minutes: 60, sharing: true }); await until(() => !!live.liveState().shown[b]);
  expect(live.liveState().shown[b]).toBeGreaterThan(0);
});
test('what the phone answers is held back near home like any other reading', async () => {
  await live.setLiveHome([138.69, -35.52]);
  const id = await live.createSession({ kind: 'meet', minutes: 60, sharing: true }); await until(() => live.liveState().hidden); await live.refreshLiveSessions();
  expect(live.liveState().hidden).toBe(true); expect(live.liveState().shown).toEqual({}); expect(me(id).pos).toBeNull();
});
test('not sharing: the phone isn’t asked and nothing goes', async () => {
  const id = await live.createSession({ kind: 'meet', minutes: 60, sharing: false }); await wait(300); await live.refreshLiveSessions();
  expect(me(id).pos).toBeNull(); expect(live.liveState().shown).toEqual({});
});
test('it says they can see for as long as they may, and no longer', () => {
  const now = 1_000_000_000, pos = { lat: 1, lon: 1, acc: 8, heading: null, moving: false, at: now - 60_000, low: false, trail: [] } as any;
  expect(seenNow({ pos: null }, undefined, now)).toBe(false);
  expect(seenNow({ pos }, undefined, now)).toBe(true); // the app was closed and opened: the server still has it
  expect(seenNow({ pos: null }, now - 1000, now)).toBe(true); // it has gone, and the answer hasn't been read yet
  expect(seenNow({ pos: { ...pos, at: now - SEEN_FOR - 1 } }, now - SEEN_FOR - 1, now)).toBe(false);
  expect(SEEN_FOR).toBeGreaterThanOrEqual(5 * 60_000);
});
test('Stop only says nobody can see once the server has heard it', () => {
  expect(stoppedSaid(false)).toBe('Stopped. Nobody can see where you are.');
  expect(stoppedSaid(true)).not.toMatch(/nobody/i);
});
test('the page and the strip ask those same questions, and neither says it by itself', () => {
  const read = (f: string) => require('fs').readFileSync(require('path').join(__dirname, '../..', f), 'utf8') as string;
  for (const f of ['app/live/[id].tsx', 'components/LiveParts.tsx']) { expect(read(f)).toMatch(/seenNow\(/); expect(read(f)).toMatch(/stoppedSaid\(liveState\(\)\.stopping\)/); expect(read(f)).not.toContain('Stopped. Nobody can see'); }
});
