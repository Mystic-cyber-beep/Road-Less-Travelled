import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync, strToU8 } from 'fflate';
import { BBox, LonLat } from '../../core/geo';
import { RoadSquare, packSquare, readLatest, squaresOf, unpackSquare } from '../../core/roadSquares';
import { squaresBase, ROAD_SQUARES, ROAD_SQUARE_HOSTS } from '../../config/roadSquares';
import { build, readOpl } from '../../../tools/roads/build';

/** Our own ready-made squares of road map: made the same every time, off unless a listed host is chosen, and never trusted blindly. */
process.env.EXPO_PUBLIC_NAVIGATION = '1';
jest.mock('expo-crypto', () => ({ CryptoDigestAlgorithm: { SHA256: 'SHA-256' }, digest: async (_: string, b: Uint8Array) => { const h = require('node:crypto').createHash('sha256').update(b).digest(); return h.buffer.slice(h.byteOffset, h.byteOffset + 32); } }));
jest.mock('expo-router', () => ({ router: { push: () => {} } }));

// a made-up town: one way street, a private road, dirt, a roundabout, a path, a banned turn
const at = (x: number, y: number): LonLat => [+(138.61 + x / 91_000).toFixed(6), +(-34.93 + y / 111_000).toFixed(6)];
const el = (id: number, nodes: number[], pts: [number, number][], tags: object) => ({ type: 'way', id, nodes, geometry: pts.map((p) => { const [lon, lat] = at(...p); return { lon, lat }; }), tags });
const TOWN: any[] = [
  el(1, [11, 12, 13], [[0, 0], [0, 600], [0, 1200]], { highway: 'residential', name: 'Pretend Street', maxspeed: '50' }),
  el(2, [12, 15], [[0, 600], [800, 600]], { highway: 'tertiary', name: 'Café Road', oneway: 'yes' }),
  el(3, [13, 16, 15], [[0, 1200], [800, 1200], [800, 600]], { highway: 'track', surface: 'gravel' }),
  el(4, [15, 17], [[800, 600], [900, 600]], { highway: 'residential', name: 'Keep Out', access: 'private' }),
  el(5, [11, 18], [[0, 0], [300, 200]], { highway: 'path' }),
  el(6, [15, 20], [[800, 600], [12_000, 9000]], { highway: 'primary', ref: 'A1', junction: 'roundabout' }),
  { type: 'relation', id: 9, tags: { type: 'restriction', restriction: 'no_right_turn' }, members: [{ type: 'way', role: 'from', ref: 1 }, { type: 'node', role: 'via', ref: 12 }, { type: 'way', role: 'to', ref: 2 }] },
];
const AREA: BBox = { minLon: 138.4, minLat: -35.1, maxLon: 138.9, maxLat: -34.7 }, root = fs.mkdtempSync(path.join(os.tmpdir(), 'rsq-'));
async function* lines(l: any[]) { for (const e of l) yield JSON.stringify(e); }
const make = (dir: string, l = TOWN, date = '2026-12-29') => build({ lines: lines(l), opl: false, out: path.join(root, dir), date, area: AREA, name: 'town' });
const files = (d: string): string[] => fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.relative(d, path.join(f.parentPath, f.name))).sort();
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

/** The reader in the app as it was in FORMAT 1 before 2 Jan 2027, kept here word for word but for its checks. Never change it. */
function before(text: string) {
  const KEYS = ['ow', 'us', 'fw', 'rb', 'ms', 'x', 'cr'], p = JSON.parse(text); if (p.v !== 1) throw new Error('not one of ours');
  let id = 0, node = 0, x = 0, y = 0; const ways: any[] = [];
  for (const [step, h, nm, more, nodes, at] of p.w) {
    id += step; const n = nodes.map((d: number) => (node += d)), c: LonLat[] = []; for (let i = 0; i < at.length; i += 2) { x += at[i]; y += at[i + 1]; c.push([x / 1e6, y / 1e6]); }
    const w: any = { id, n, c, h: p.h[h] }; if (nm !== -1) w.nm = p.nm[nm]; if (more) for (const k of KEYS) if (more[k] !== undefined) w[k] = more[k]; ways.push(w);
  }
  return { ways, turns: p.t.map(([from, via, to, only]: number[]) => ({ from, via, to, ...(only ? { only: true } : {}) })) };
}

describe('making them', () => {
  test('the same input makes the same files, byte for byte, whatever order it comes in', async () => {
    const a = await make('a'), b = await make('b', [...TOWN].reverse()), A = path.join(root, 'a', 'v1'), B = path.join(root, 'b', 'v1');
    expect(files(A)).toEqual(files(B)); expect(files(A).length).toBeGreaterThan(5); expect(a.whole).toBe(b.whole);
    for (const f of files(A)) expect(fs.readFileSync(path.join(A, f)).equals(fs.readFileSync(path.join(B, f)))).toBe(true);
    expect(JSON.parse(fs.readFileSync(path.join(A, 'latest.json'), 'utf8'))).toMatchObject({ format: 1, date: '2026-12-29', credit: '© OpenStreetMap contributors', licence: expect.stringMatching(/ODbL/) });
  });
  test('everything the app keeps about a road is there again, and only roads a car may use', () => {
    const { parseOverpass } = require('../../core/roads') as typeof import('../../core/roads'), ways = parseOverpass({ elements: TOWN });
    const s: RoadSquare = { ways, rules: { turns: [{ from: 1, via: 12, to: 2 }, { from: 1, via: 12, to: 3, only: true }], round: [] } }, back = unpackSquare('full', '1_2', packSquare('full', '1_2', '2026-12-29', s));
    expect(back.ways).toEqual(ways); expect(back.rules).toEqual({ turns: s.rules.turns, round: [6] }); expect(ways.map((w) => w.id)).toEqual([1, 2, 3, 6]);
    expect(packSquare('full', '1_2', '2026-12-29', s)).toContain('© OpenStreetMap contributors');
  });
  test('a square of another place, another format, or with a wrong number isn’t read', () => {
    const t = packSquare('full', '1_2', '2026-12-29', { ways: [], rules: { turns: [], round: [] } });
    expect(() => unpackSquare('full', '1_3', t)).toThrow(); expect(() => unpackSquare('mid', '1_2', t)).toThrow(); expect(() => unpackSquare('full', '1_2', t.replace('"v":1', '"v":2'))).toThrow();
    expect(() => unpackSquare('full', '1_2', JSON.stringify({ ...JSON.parse(t), h: ['x'], w: [[1, 0, -1, 0, [1, 1], [1, 2, 3]]] }))).toThrow(); expect(() => unpackSquare('full', '1_2', '{')).toThrow();
  });
  test('an app with the reader from before 2 January 2027 reads today’s squares as it always did, and today’s app reads the squares from then', () => {
    const { parseOverpass } = require('../../core/roads') as typeof import('../../core/roads'), ways = parseOverpass({ elements: [...TOWN, el(7, [11, 30], [[0, 0], [-300, 0]], { highway: 'residential', name: 'Bus Lane', motor_vehicle: 'psv' })] });
    const turns = [{ from: 1, via: 12, to: 2, side: 'r' as const }, { from: 1, via: 12, to: 3, only: true }], t = packSquare('full', '1_2', '2027-01-02', { ways, rules: { turns, round: [], long: [{ from: 1, through: [2], to: 3 }], shut: [13], gates: [15] } }), now = unpackSquare('full', '1_2', t);
    expect(now.rules).toMatchObject({ turns, long: [{ from: 1, through: [2], to: 3 }], shut: [13], gates: [15] }); expect(now.ways.find((w) => w.id === 7)!.x).toBe('b');
    const old = before(t); // the same roads, every one, and the same bans: what it doesn't know it passes over
    expect(old.ways).toEqual(now.ways); expect(old.turns).toEqual([{ from: 1, via: 12, to: 2 }, { from: 1, via: 12, to: 3, only: true }]); expect(old.ways).toHaveLength(5);
    const p = JSON.parse(t); for (const k of ['l', 's', 'g']) delete p[k]; p.t = p.t.map((r: number[]) => r.slice(0, 4)); // a square made then
    expect(unpackSquare('full', '1_2', JSON.stringify(p))).toEqual({ ways: now.ways, rules: { turns: old.turns, round: [6] } });
  });
  test('a long slanting road is only in the squares it goes through', () => {
    const k = squaresOf('full', [[138.01, -34.99], [138.49, -34.51]]); expect(k.length).toBeLessThan(25); expect(k).toContain('2760_-700'); expect(k).not.toContain('2760_-691');
    expect(squaresOf('full', [[138.01, -34.99], [138.04, -34.99]])).toEqual(['2760_-700']);
  });
  test('OpenStreetMap’s own text form is read', () => {
    expect(readOpl('w7 v3 dV c1 t2026-01-01T00:00:00Z i1 uX Thighway=primary,name=King%20%William%2c%%20%St Nn1x138.6y-34.9,n2x138.61y-34.91')).toEqual({ type: 'way', id: 7, nodes: [1, 2], geometry: [{ lon: 138.6, lat: -34.9 }, { lon: 138.61, lat: -34.91 }], tags: { highway: 'primary', name: 'King William, St' } });
    expect(readOpl('r9 v1 dV Ttype=restriction,restriction=no_left_turn Mw7@from,n2@via,w8@to')).toMatchObject({ type: 'relation', id: 9, members: [{ type: 'way', ref: 7, role: 'from' }, { type: 'node', ref: 2, role: 'via' }, { type: 'way', ref: 8, role: 'to' }] });
    expect(readOpl('n1 v1 x138.6 y-34.9')).toBeNull();
  });
});

describe('where they may come from', () => {
  test('nowhere today: no host is chosen, whatever a build says', () => { expect(ROAD_SQUARE_HOSTS).toEqual([]); expect(ROAD_SQUARES).toBeNull(); expect(squaresBase('https://roads.example.com/x')).toBeNull(); });
  test('only a listed host, only https', () => {
    const on = ['roads.example.com'], no = (a: string) => expect(squaresBase(a, on)).toBeNull();
    expect(squaresBase('https://roads.example.com/sa/', on)).toBe('https://roads.example.com/sa');
    for (const a of ['http://roads.example.com', 'https://roads.example.com.evil.net', 'https://evil.net/roads.example.com', 'https://me@roads.example.com', 'https://roads.example.com:81', 'https://roads.example.com/a/../b', 'https://roads.example.com/?x=1', 'http://localhost:8789']) no(a);
    expect(squaresBase('http://localhost:8789', on, true)).toBe('http://localhost:8789');
  });
  test('an odd list of what there is counts as none', () => {
    const ok = { format: 1, set: 'sa-2026-12-29', date: '2026-12-29', area: AREA, index: {} }; expect(readLatest(ok)).toBeTruthy();
    for (const x of [{ format: 2 }, { set: '../x' }, { set: 'a/b' }, { date: 'soon' }, { area: null }, { index: null }]) expect(readLatest({ ...ok, ...x })).toBeNull(); expect(readLatest(null)).toBeNull();
  });
});

describe('in the app', () => {
  const HOST = 'https://roads.example.com/x', trip = { from: at(5, 5), to: at(790, 1190) };
  let asked: string[], overpass: string[], spoil: (p: string, b: Uint8Array) => Uint8Array | number | 'hang';
  let sq: typeof import('../roadSquares'), roads: typeof import('../roadData'), routing: typeof import('../routing'), phone: typeof import('../phoneRoutes');
  beforeAll(async () => { await make('app'); });
  const start = () => { jest.resetModules(); sq = require('../roadSquares'); roads = require('../roadData'); routing = require('../routing'); phone = require('../phoneRoutes'); sq.useSquaresFrom(HOST); };
  beforeEach(() => {
    require('expo-sqlite').__resetAll(); asked = []; overpass = []; spoil = (_, b) => b; start();
    (globalThis as any).fetch = (url: string, o: any) => new Promise((ok, no) => {
      o?.signal?.addEventListener('abort', () => no(new Error('Aborted')));
      if (!url.startsWith(HOST)) { overpass.push(url); ok({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ elements: TOWN }) }); return; }
      const p = url.slice(HOST.length + 1), f = path.join(root, 'app', p); asked.push(p);
      if (!fs.existsSync(f)) { ok({ ok: false, status: 404, url }); return; }
      const b = spoil(p, new Uint8Array(fs.readFileSync(f)));
      if (b === 'hang') return;
      if (typeof b === 'number') { ok({ ok: false, status: b, url }); return; }
      ok({ ok: true, status: 200, url, headers: { get: () => null }, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) });
    });
  });
  const go = () => routing.getRoute(trip);
  const same = async () => { const r = await go(); sq.useSquaresFrom(null); require('expo-sqlite').__resetAll(); start(); sq.useSquaresFrom(null); const o = await go(); expect(r.line).toEqual(o.line); expect(r.steps).toEqual(o.steps); return r; };

  test('switched off, nothing of it is asked for', async () => { sq.useSquaresFrom(null); await go(); expect(asked).toEqual([]); expect(overpass.length).toBeGreaterThan(0); });
  test('a route from them alone, the same as from a road server, banned turn and all', async () => {
    const r = await go(); expect(overpass).toEqual([]); expect(asked[0]).toBe('v1/latest.json'); expect(r.steps.map((s) => s.road)).not.toContain('Café Road');
    const n = asked.length; phone.forgetPhoneRoads(); await go(); expect(asked).toHaveLength(n); // kept: not asked for again
    await same();
  });
  test.each<[string, typeof spoil]>([
    ['a damaged file', (p, b) => { if (/full/.test(p)) { b = b.slice(); b[b.length >> 1] ^= 255; } return b; }],
    ['a file cut short', (p, b) => (/full/.test(p) ? b.slice(0, b.length - 5) : b)],
    ['a file that is far too big', (p, b) => (/full/.test(p) ? new Uint8Array(5_000_000) : b)],
    ['missing files', (p, b) => (/full/.test(p) ? 404 : b)],
    ['a broken list', (p, b) => (/\/i\//.test(p) ? strToU8('no') : b)],
    ['no answer about what there is', (p, b) => (/latest/.test(p) ? 503 : b)],
    ['nonsense about what there is', (p, b) => (/latest/.test(p) ? strToU8('<html>') : b)],
  ])('%s: the road servers are asked instead, and the route is the same', async (_, how) => { spoil = how; const r = await go(); expect(overpass.length).toBeGreaterThan(0); expect(r.steps.length).toBeGreaterThan(1); });
  test('a file with the right checksum that isn’t a square, or unpacks past what it says', async () => {
    const dir = path.join(root, 'app', 'v1'), was = new Map<string, Buffer>(), keep = (f: string) => { was.set(f, fs.readFileSync(f)); return was.get(f)!; };
    const latest = path.join(dir, 'latest.json'), l = JSON.parse(keep(latest).toString()), d = Object.keys(l.index)[0], list = path.join(dir, l.set, 'i', `${d}.rsq`), i = JSON.parse(require('fflate').strFromU8(require('fflate').gunzipSync(new Uint8Array(keep(list)))));
    const put = (f: string, raw: string, says?: number) => { const z = gzipSync(strToU8(raw)); fs.writeFileSync(f, z); return [z.length, says ?? raw.length, createHash('sha256').update(z).digest('hex')]; };
    try {
      let n = 0; for (const k of Object.keys(i.full)) { const f = path.join(dir, l.set, 'full', `${k}.rsq`); keep(f); i.full[k] = n++ % 2 ? put(f, '{"v":1}') : put(f, ' '.repeat(2_000_000), 100); }
      l.index[d] = put(list, JSON.stringify(i)); fs.writeFileSync(latest, JSON.stringify(l));
      await go(); expect(overpass.length).toBeGreaterThan(0);
    } finally { for (const [f, b] of was) fs.writeFileSync(f, b); }
  });
  test('a host that never answers costs seconds, not the minute', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask', 'performance'] });
    try { spoil = () => 'hang'; const t = Date.now(); let s = -1; go().then(() => { s = Date.now() - t; }); for (let i = 0; i < 30; i++) await jest.advanceTimersByTimeAsync(1000); expect(s).toBeGreaterThan(0); expect(s).toBeLessThanOrEqual(sq.ALL_MS + 1000); } finally { jest.useRealTimers(); }
  });
  test('explored roads and Surprise Me read them too, a place with no roads is an answer, and outside the area the road servers are asked', async () => {
    const near = roads.tilesAround(trip.from, 1500); expect(await roads.ensureTiles(near)).toEqual([]); expect(overpass).toEqual([]);
    expect((await roads.loadNetwork(near)).pieces.length).toBeGreaterThan(20);
    expect(await roads.ensureTiles(['2770_-701'])).toEqual([]); expect(overpass).toEqual([]);
    expect(await roads.ensureTiles(['2900_-701'])).toEqual([]); expect(overpass).toHaveLength(1);
  });
  test('roads saved on the phone are never lost: not by a broken file with no reception, nor replaced by older squares', async () => {
    const near = roads.tilesAround(trip.from, 500), rows = async () => (await (await (require('../../data/db') as typeof import('../../data/db')).getDb()).getAllAsync<{ key: string; data: string }>('SELECT key, data FROM road_tiles ORDER BY key'));
    sq.useSquaresFrom(null); await roads.ensureTiles(near); const was = await rows(); expect(was.length).toBeGreaterThan(0);
    // today's roads are newer than the squares: a refresh goes to the road servers
    sq.useSquaresFrom(HOST); overpass = []; asked = []; await roads.ensureTiles(near, undefined, 1, true); expect(overpass.length).toBeGreaterThan(0); expect(asked.some((p) => /full/.test(p))).toBe(false);
    const f = (globalThis as any).fetch; (globalThis as any).fetch = async () => { throw new TypeError('Network request failed'); };
    try { sq.useSquaresFrom(HOST); expect(await roads.ensureTiles(near, undefined, 1, true)).toEqual(near); } finally { (globalThis as any).fetch = f; }
    expect(await rows()).toEqual(was);
  }, 30_000);
  test('a host that sends the app on somewhere else isn’t followed', async () => {
    const f = (globalThis as any).fetch; (globalThis as any).fetch = async (u: string, o: any) => { const r = await f(u, o); return u.startsWith(HOST) ? { ...r, url: 'https://elsewhere.example.net/x' } : r; };
    await go(); expect(asked).toEqual(['v1/latest.json']); expect(overpass.length).toBeGreaterThan(0);
  });
});
