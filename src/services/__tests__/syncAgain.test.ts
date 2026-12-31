/**
 * A backup asked for while nobody could be said to be signed in (the sign-in had run out, and no reception to renew it) ended
 * at once, but was still taken for running. The next one waited for it, for ever, without a pause: the app never answered again.
 */
let who: () => Promise<string | null>, asked = 0;
jest.mock('../cloud', () => ({ cloud: async () => ({}), currentUserId: () => { asked++; return who(); }, loadFamily: async () => {}, pushProfile: async () => {}, signInKept: async () => false }));

const real = Promise.prototype.then;
/** An endless wait can't be timed out: no timer gets its turn. So the waits are counted, and too many is a failure. */
const guarded = async (work: () => Promise<unknown>) => {
  let n = 0;
  Promise.prototype.then = function (this: Promise<unknown>, ...a: any[]) { if (++n > 20_000) throw new Error('waiting for ever'); return (real as any).apply(this, a); } as typeof real;
  try { await work(); } finally { Promise.prototype.then = real; }
};

beforeEach(() => { jest.resetModules(); asked = 0; who = async () => null; });
const sync = () => (require('../sync') as typeof import('../sync')).fullSync;

test('a backup with nobody signed in is over when it is over: the next one, and two at once, finish too', async () => {
  const fullSync = sync();
  await guarded(async () => { await fullSync(); await fullSync(); await Promise.all([fullSync(), fullSync(), fullSync()]); });
  expect(asked).toBe(4); // three at once are two rounds
});

test('a backup that could not even begin does not stop the ones after it', async () => {
  const fullSync = sync();
  who = async () => { throw new Error('no answer'); };
  await guarded(async () => {
    const first = fullSync().catch((e) => e.message), second = fullSync().catch((e) => e.message);
    expect(await first).toBe('no answer'); who = async () => null; await second;
    await fullSync(); await fullSync();
  });
  expect(asked).toBe(4);
});
