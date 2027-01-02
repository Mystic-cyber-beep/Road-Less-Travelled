/**
 * The practice run of the trial ("[live]" in .github/workflows/live-test.yml), without the phones: the very server, steps and limits
 * the walkthrough uses (tools/live-test/server.ts and trial.ts), with the app's real sharing code as the person under test. So a step
 * that measures the wrong thing is found here in minutes, and not after two hours on a pretend phone. Needs PostgreSQL (RLT_PG_HOST).
 * RLT_LONG=1 (about 15 minutes): all of it, with the five minutes really waited for, twice. Otherwise only the first two parts and the last.
 */
import { ChildProcess, spawn } from 'child_process';
import * as path from 'path';

const LONG = process.env.RLT_LONG === '1', long = LONG ? test : test.skip;
jest.setTimeout(LONG ? 900_000 : 180_000);
jest.mock('@react-native-community/netinfo', () => ({ fetch: async () => ({ isConnected: true, isInternetReachable: true }), addEventListener: () => () => {} }));
jest.mock('@react-native-async-storage/async-storage', () => {
  const m = new Map<string, string>();
  return { __esModule: true, default: { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => { m.set(k, v); }, removeItem: async (k: string) => { m.delete(k); } } };
});
const d = process.env.RLT_PG_HOST ? describe : describe.skip, g = globalThis as any, was = process.env.EXPO_PUBLIC_LIVE_PILOT;
const ROOT = path.join(__dirname, '../../..'), A = 18787, B = 18788, WHO = 'kara-practice@example.com';
/** TypeScript as it is, with nothing to fetch first (the phones' own runs use tsx). */
const RUN = `const ts = require('typescript'), fs = require('fs'); require.extensions['.ts'] = (m, f) => m._compile(ts.transpileModule(fs.readFileSync(f, 'utf8'), { compilerOptions: { module: 'commonjs', target: 'es2022', esModuleInterop: true } }).outputText, f); require('./tools/live-test/server.ts');`;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const step = async (s: string) => { const r = await fetch(`http://127.0.0.1:${B}/${s}`), j = await r.json() as any; if (!r.ok) throw new Error(`${s}: ${j.error}`); return j; };
async function until(s: string, ok: (x: any) => boolean, secs = 30) { let x: any; for (let i = 0; i < secs * 2; i++) { x = await step(s); if (ok(x)) return x; await wait(500); } throw new Error(`${s} stayed ${JSON.stringify(x)}`); }

d('the practice run of the trial', () => {
  let server: ChildProcess, live: typeof import('../live'), feed: NodeJS.Timeout, reads: NodeJS.Timeout, said = '', open = true;
  const sam = () => live.liveState().sessions.flatMap((s) => s.members).find((m) => m.name === 'Sam');
  /** a meet-up from where the phone is, with Sam in it, both sharing */
  const together = async (kind: 'meet' | 'share' = 'meet') => {
    const id = await live.createSession(kind === 'share' ? { kind, minutes: 120, until_finish: true } : { kind, minutes: 120, sharing: true, meeting: { lat: -35.522, lon: 138.69, name: 'Spot on the map' } });
    await step('join?who=Sam'); if (kind === 'meet') await step('share?who=Sam');
    return id;
  };
  beforeAll(async () => {
    process.env.EXPO_PUBLIC_LIVE_PILOT = '1';
    server = spawn(process.execPath, ['-e', RUN], { cwd: ROOT, env: { ...process.env, RLT_TRIAL: '1', RLT_PORTS: `${A},${B}` } });
    server.stdout!.on('data', (x) => { said += x; }); server.stderr!.on('data', (x) => { said += x; });
    for (let i = 0; i < 240 && !/^ready$/m.test(said); i++) await wait(250);
    if (!/^ready$/m.test(said)) throw new Error(`the server didn't start: ${said.slice(-800)}`);
    g.__sqliteDbs = new Map();
    const db = require('../../data/db') as typeof import('../../data/db'), cloud = require('../cloud') as typeof import('../cloud'), { store } = require('../../state/store') as typeof import('../../state/store');
    live = require('../live') as typeof import('../live');
    await db.getDb(); store.set({ me: { ...store.get().me, name: 'Kara', color: '#FFB703' }, onboarded: true });
    await cloud.setCloudConfig({ url: `http://127.0.0.1:${A}`, anonKey: (await step('info')).key });
    expect((await step(`trial-known?email=${WHO}`)).back).toBe(''); await cloud.signUp(WHO, 'correct-horse-1'); expect((await step(`trial-known?email=${WHO}`)).back).toBe('1');
    let from: [number, number] | null = null; // the phone: where it is every second, as run.sh gives it, and a look every five seconds, as with the map open
    feed = setInterval(async () => {
      const w = await step('where').catch(() => null); if (!w?.lat) return;
      const moved = from ? Math.hypot((w.lon - from[1]) * 90_600, (w.lat - from[0]) * 110_900) : 0; from = [w.lat, w.lon];
      g.__here = { latitude: w.lat, longitude: w.lon, accuracy: 8 };
      if (open) live.onRecordedFixes([{ timestamp: Date.now(), coords: { latitude: w.lat, longitude: w.lon, accuracy: 8, speed: moved < 200 ? moved : 0, heading: null, altitude: null, altitudeAccuracy: null } } as any]);
    }, 1000);
    reads = setInterval(() => { if (open && live.liveState().sessions.length) live.refreshLiveSessions().catch(() => {}); }, 5000);
  });
  afterAll(async () => { clearInterval(feed); clearInterval(reads); if (server && server.exitCode == null) { const over = new Promise((r) => server.once('exit', r)); server.kill(); await Promise.race([over, wait(5000)]); } if (was == null) delete process.env.EXPO_PUBLIC_LIVE_PILOT; else process.env.EXPO_PUBLIC_LIVE_PILOT = was; if (process.env.RLT_SAY) console.log(said); });

  test('03: off at first and nobody let in; then on for the two named, each an adult, with home told', async () => {
    expect(await live.checkLive(true)).toBe('preview');
    await step(`trial-on?email=${WHO}`); expect(await live.checkLive(true)).toBe('server'); expect(live.liveState().adult).toBe(false);
    await live.confirmAdult(); await step('trial-home?at=-35.5000,138.6300'); await live.setLiveHome([138.63, -35.5]);
  });

  test('51: a third person, a move each way, standing still, Stop, on again, Sam’s Stop, and Sam gone', async () => {
    await step('trial-clean'); await step('trial-me?from=-35.5250,138.6800'); await wait(2500);
    const id = await live.createSession({ kind: 'meet', minutes: 120, sharing: true, meeting: { lat: -35.522, lon: 138.69, name: 'Spot on the map' } });
    const far = (await step('trial-meeting')).off; expect(far).toBeGreaterThan(900); expect(far).toBeLessThan(1050); // a place that isn't where the phone is, is said to be that
    expect((await step('trial-map?at=-35.525,138.680')).off).toBeLessThan(5); expect((await step('trial-map?at=-35.180,138.737')).off).toBeGreaterThan(30_000);
    expect(await step('trial-third')).toMatchObject({ let: 0, saw: 0 });
    await step('join?who=Sam'); await step('share?who=Sam'); await step('trial-sam?from=-35.5245,138.6850'); // the same invitation still works for the right person
    await until('trial-sees', (x) => x.sees === 1 && x.behind <= 20); expect(await step('trial-third')).toMatchObject({ let: 0, saw: 0 });
    await step('trial-steady?begin=1'); await wait(12_000); const s = await step('trial-steady'); expect(s.gone).toBe(0); expect(s.reads).toBeGreaterThan(10);
    await step('trial-go?to=-35.5100,138.7400&speed=14'); expect((await until('trial-times', (x) => x.moved != null, 45)).moved).toBeLessThan(40);
    await step('trial-sam-go?to=-35.5100,138.7450&speed=14'); expect((await until('trial-times', (x) => x.samMoved != null, 45)).samMoved).toBeLessThan(30);
    await until('trial-sees', (x) => x.sees === 1 && x.age <= 20 && x.behind <= 300 && x.moving === true);
    await step('trial-stopping'); await live.stopSharing(id); expect((await until('trial-times', (x) => x.stopped != null)).stopped).toBeLessThan(5);
    expect(await step('check')).toMatchObject({ sharing: 0, positions: 0 }); expect(await step('trial-sees')).toMatchObject({ sees: 0, sharing: false });
    await wait(21_000); await live.startSharing(id); await until('trial-sees', (x) => x.sees === 1);
    await step('trial-sam-off'); await until('trial-times', (x) => x.samOff != null); expect(sam()?.pos).toBeNull();
    await step('leave?who=Sam'); await live.refreshLiveSessions(); expect(sam()).toBeUndefined(); await live.endSession(id);
  });

  long('52: Sam’s phone says nothing more, and after five minutes the app has no spot of his', async () => {
    await step('trial-clean'); await together(); await step('trial-sam?from=-35.5245,138.6850&to=-35.5100,138.7450&speed=8'); await wait(3000); await live.refreshLiveSessions(); expect(sam()?.pos).toBeTruthy();
    await step('trial-sam-quiet'); await wait(8000); expect(sam()?.pos).toBeTruthy(); expect((await step('trial-times')).samQuiet).toBeNull();
    if (LONG) { const x = await until('trial-times', (t) => t.samQuiet != null, 340); expect(x.samQuiet).toBeGreaterThanOrEqual(285); expect(x.samQuiet).toBeLessThanOrEqual(320); }
    await step('trial-sam?speed=8&to=-35.5100,138.7450'); await wait(1000); await live.refreshLiveSessions(); expect(sam()?.pos).toBeTruthy();
  });

  long('53: no reception on the app’s phone only: Sam goes on looking, the spot gets old, and it comes back', async () => {
    await until('trial-sees', (x) => x.sees === 1); await step('trial-reception?on=0'); await wait(12_000);
    expect(live.liveState().offline).toBe(true); const x = await step('trial-sees'); expect(x).toMatchObject({ sees: 1, sharing: true }); expect(x.age).toBeGreaterThan(8); expect(x.asked).toBeLessThan(3);
    if (LONG) { const y = await until('trial-sees', (z) => z.sees === 0, 340); expect(y.shownUntil).toBeGreaterThan(290); expect(y.shownUntil).toBeLessThanOrEqual(301); }
    await step('trial-reception?on=1'); expect((await until('trial-times', (t) => t.back != null, 40)).back).toBeLessThan(40); await until('trial-sees', (z) => z.sees === 1 && z.behind <= 300);
  });

  long('54: closed by the phone, it is told once; opened again, the same sharing goes on', async () => {
    expect((await step('trial-killed')).killed).toBe(0); await step('trial-killed?was=123'); expect((await step('trial-killed')).killed).toBe(1);
    open = false; await wait(6000); await step('trial-closed'); live.forgetLiveMemory(); open = true; await live.loadLive(); await until('trial-sees', (x) => x.sees === 1 && x.age <= 20);
  });

  long('55: not started near home; begun further out, over before it, and not back on the way out', async () => {
    await step('trial-clean'); await live.refreshLiveSessions(); await step('trial-me?from=-35.5070,138.6300'); await wait(22_000);
    await expect(live.createSession({ kind: 'share', minutes: 120, until_finish: true })).rejects.toThrow('live_start_near'); expect(await step('check')).toMatchObject({ sharing: 0, positions: 0 });
    await step('trial-me?from=-35.5000,138.5800'); await wait(2500); await together('share'); await step('trial-me?to=-35.5000,138.6300&speed=60'); await until('trial-sees', (x) => x.sees === 1);
    const x = await until('trial-ended', (e) => e.ended != null, 90); expect(live.liveState().endedNear).toBe(true); expect(x.ended).toBeGreaterThan(450); expect(x.ended).toBeLessThan(2300); expect(x.closest).toBeGreaterThan(550);
    await step('trial-ended?say=1'); await until('trial-sees', (e) => e.sees === 0 && e.sessions === 0); await step('trial-me?to=-35.5000,138.5800&speed=60'); await wait(15_000); expect(await step('check')).toMatchObject({ sharing: 0, positions: 0 });
  });

  long('56: it ends by itself', async () => {
    await step('trial-clean'); await step('trial-me?from=-35.4700,138.5900'); await wait(22_000); await together(); await until('trial-sees', (x) => x.sees === 1);
    await step('trial-short?seconds=5'); await until('trial-sees', (x) => x.sees === 0 && x.sessions === 0 && !x.off); await live.refreshLiveSessions(); expect(live.liveState().sessions).toEqual([]);
  });

  test('57: the lead’s off ends it for both and keeps nothing; and what was measured is there to be read', async () => {
    await step('trial-clean'); await live.refreshLiveSessions(); await together(); await until('trial-sees', (x) => x.sees === 1);
    await step('trial-off'); expect((await until('trial-times', (x) => x.stopped != null)).stopped).toBeLessThan(2); expect(await step('trial-kept')).toEqual({ kept: 0, positions: 0, on: false });
    await live.refreshLiveSessions(); expect(live.liveState().sessions).toEqual([]);
    const { lines } = await step('trial-report'); for (const w of [/a move, seen by the other person after/, /standing still for/, /Stop: gone from the other phone/, ...(LONG ? [/near home: ended/, /reception back/, /while it was closed/] : []), /a third person: let into 0, saw 0/]) expect(lines.join('\n')).toMatch(w);
    expect((await step('trial-report')).lines).toEqual([]);
  });
});
