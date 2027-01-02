/**
 * For the emulator/simulator walkthrough: a throwaway server (real PostgreSQL, the real rules) and
 * scripted made-up companions the app under test shares with. Nothing here touches the live server.
 *   npx tsx tools/live-test/server.ts     app's server :8787 · controls :8788
 *   RLT_TRIAL=1: with the rules of the trial of live sharing on top, and nobody let in yet (trial.ts, "[live]")
 */
import * as http from 'node:http';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { startFakeSupabase } from '../../test/fake-supabase';
import { metres, once, onwards } from './pretendCar';
import { MARK, MOVED, trial } from './trial';

type P = [number, number];
interface Bot { name: string; sb: SupabaseClient; id: string; session?: string; at?: P; to?: P; speed: number; timer?: NodeJS.Timeout; heading: number }
const LOOK: Record<string, [string, string]> = { Sam: ['#3A86FF', '4wd'], Alex: ['#8338EC', 'campervan'], Jo: ['#06D6A0', 'motorbike'], Riley: ['#FF006E', 'truck'] };
const bots = new Map<string, Bot>();
let reachable = true, code = '', session = '', appUser = '';
const log: string[] = [];
const PORTS = (process.env.RLT_PORTS ?? '8787,8788').split(',').map(Number); // (others in a test on a computer)
const TRIAL = process.env.RLT_TRIAL === '1';
let tried: Awaited<ReturnType<typeof trial>> | null = null;

(async () => {
  const fake = await startFakeSupabase({ host: process.env.RLT_PG_HOST ?? '127.0.0.1', port: Number(process.env.RLT_PG_PORT ?? 5432), user: process.env.RLT_PG_USER ?? 'postgres' }, {
    migrations: true, port: PORTS[0], host: '0.0.0.0', reachable: (req) => reachable || (TRIAL && !!req.headers['x-made-up']), // in the trial only the app loses its reception: Sam goes on looking
    onRpc: (fn, sub, r) => {
      if ([...bots.values()].some((b) => b.id === sub)) return;
      if (sub) appUser = sub;
      tried?.heard(fn, r);
      if (fn === 'live_create') { code = r.code; session = r.id; }
      if (!['live_read', 'live_post'].includes(fn)) log.push(`${new Date().toISOString().slice(11, 19)} ${fn}`);
    },
  });
  if (!TRIAL) await fake.pool.query('update private.live_settings set enabled = true'); // the trial's is switched on as the lead does it (trial-on)
  // the companions reach the server by themselves even while the app under test has "no reception"
  const direct = async (b: Bot, fn: string, args: any = {}) => { const { data, error } = await b.sb.rpc(fn, args); if (error) throw new Error(`${b.name} ${fn}: ${error.message}`); return data as any; };
  const at127 = fake.url.replace('0.0.0.0', '127.0.0.1');
  const bot = async (name: string) => {
    let b = bots.get(name);
    if (b) return b;
    const sb = createClient(at127, fake.anonKey, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { 'x-rlt-device': `${name}-phone-`.repeat(8).slice(0, 64), ...(TRIAL ? { 'x-rlt-live': MARK, 'x-made-up': '1' } : {}) } } });
    const { data, error } = await sb.auth.signUp({ email: `${name.toLowerCase()}@example.com`, password: 'correct-horse-1' });
    if (error) throw error;
    b = { name, sb, id: data.user!.id, speed: 14, heading: 0 };
    bots.set(name, b);
    if (!TRIAL) await direct(b, 'live_adult'); // (there: once somebody is named and it is on)
    return b;
  };
  const card = (b: Bot) => ({ name: b.name, color: LOOK[b.name]?.[0] ?? '#3A86FF', marker: LOOK[b.name]?.[1] ?? 'car' });
  const post = async (b: Bot, moving: boolean) => { if ((reachable || TRIAL) && b.at) await direct(b, 'live_post', { p: { lat: b.at[1], lon: b.at[0], acc: 7, heading: b.heading, moving, at: Date.now() } }).catch((e) => log.push(String(e.message))); };
  const drive = (b: Bot, from: P, to: P, speed: number) => {
    clearInterval(b.timer);
    b.at = from; b.to = to; b.speed = speed;
    const step = async () => {
      const [x, y] = b.at!, k = Math.cos((y * Math.PI) / 180), dx = (to[0] - x) * 111_320 * k, dy = (to[1] - y) * 111_320, d = Math.hypot(dx, dy), go = Math.min(d, speed * 3);
      const moving = d > 5 && speed > 0;
      if (moving) { b.heading = Math.round((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360; b.at = [x + (to[0] - x) * (go / d), y + (to[1] - y) * (go / d)]; }
      await post(b, moving);
    };
    b.timer = setInterval(step, 3000);
    return step();
  };
  const pt = (s: string | null): P => { const [lat, lon] = String(s).split(',').map(Number); return TRIAL ? [lon + MOVED[0], lat + MOVED[1]] : [lon, lat]; };

  // where the phone under test is: the runner feeds this to the emulator or simulator every second
  let mine: { at: P; to: P; speed: number } = { at: [138.8, -35.02], to: [138.8, -35.02], speed: 0 };
  setInterval(() => {
    const [x, y] = mine.at, k = Math.cos((y * Math.PI) / 180), d = Math.hypot((mine.to[0] - x) * 111_320 * k, (mine.to[1] - y) * 111_320), go = Math.min(d, mine.speed);
    if (d > 0.5 && go) mine.at = [x + (mine.to[0] - x) * (go / d), y + (mine.to[1] - y) * (go / d)];
  }, 1000);

  /**
   * Directions (flows/22-directions.yaml). The app says which way it would go (src/services/driveCheck.ts), and the
   * made-up car drives exactly that; asked to, it takes a wrong turn and carries on down that road until there's a new route.
   */
  type Said = { id?: string; what: string; t: number; front: boolean; [k: string]: any };
  const afresh = () => ({ told: [] as Said[], path: [] as P[], routes: 0, wrong: [] as { at: number; line: P[] }[] | null, mode: 'waiting' as 'waiting' | 'route' | 'wrong' | 'there', speed: 0, driven: 0, along: 0, /** how long the computer once left the phone without a new place, seconds */ unfed: 0, fedAt: 0, miss: false, signal: true, noSignalRoutes: 0, wrongAt: 0, newAfter: null as number | null, stoodStill: 0, todo: [] as string[] });
  const nav = afresh();
  const fresh = once<Said>();
  setInterval(() => {
    if (!nav.speed || nav.mode === 'waiting' || nav.mode === 'there') return;
    const turn = nav.miss && nav.mode === 'route' && nav.routes === 1 ? nav.wrong?.find((w) => w.at > nav.along - 1 && w.at <= nav.along + nav.speed) : null;
    if (turn) { nav.mode = 'wrong'; nav.wrongAt = Date.now(); nav.miss = false; nav.path = turn.line.slice(1); console.log(`wrong turn, ${Math.round(nav.along)} m in`); }
    let left = nav.speed, at = mine.at;
    while (left > 0 && nav.path.length) {
      const d = metres(at, nav.path[0]);
      if (d <= left) { at = nav.path.shift()!; left -= d; } else { const k = left / d; at = [at[0] + (nav.path[0][0] - at[0]) * k, at[1] + (nav.path[0][1] - at[1]) * k]; left = 0; }
    }
    const went = nav.speed - left; nav.driven += went; nav.along += went;
    if (!went) { if (nav.mode === 'wrong') nav.stoodStill++; else nav.mode = 'there'; }
    mine = { at, to: at, speed: 0 };
  }, 1000);
  const hear = (all: Said[]) => {
    for (const e of fresh(all)) {
      nav.told.push(e);
      if (e.what === 'wrong-ways') { nav.wrong = e.ways; console.log(`places to go wrong: ${e.ways.map((w: any) => Math.round(w.at)).join(', ') || 'none'} ${e.why ?? ''}`); }
      if (e.what === 'said') console.log(`${new Date(e.t).toISOString().slice(11, 19)}${e.front ? '' : ' (in the background)'} ${e.line}`);
      // what the voice did: how it ended, was it heard to begin, where it was asked to speak and where it did, how it was done, how long
      if (e.what === 'voice') console.log(`voice ${e.said?.how}${e.said?.began === false ? ', never began' : ''} | asked ${e.at}, came out of ${e.said?.from ?? '?'} | by ${e.said?.by ?? '?'} | ${e.chosen ? 'chosen voice' : 'own voice'} | ${Math.round(e.ms / 100) / 10} s | ${e.text} | ${JSON.stringify(e.state)}`);
      if (e.what !== 'route') continue;
      nav.routes++; console.log(`route ${nav.routes}: ${e.metres} m, ${e.steps} steps${nav.signal ? '' : ', with no signal'}`);
      if (e.first) { /* carried on with, the car is already some way along it */ const o = nav.driven ? onwards(e.line, mine.at, nav.driven) : { path: e.line.slice(1), along: 0 }; nav.path = o.path; nav.mode = 'waiting'; nav.along = o.along; continue; }
      if (!nav.signal) nav.noSignalRoutes++;
      if (nav.newAfter == null && nav.wrongAt) nav.newAfter = Math.round((Date.now() - nav.wrongAt) / 100) / 10;
      if (nav.mode !== 'there') { nav.path = onwards(e.line, mine.at).path; nav.mode = 'route'; }
    }
  };
  const navNow = () => {
    const is = nav.told.filter((e) => e.what === 'is'), last = is[is.length - 1], hidden = is.filter((e) => !e.front && e.phase === 'following'), said = nav.told.filter((e) => e.what === 'said'), first = nav.told.find((e) => e.what === 'route');
    return {
      mode: nav.mode, routes: nav.routes, wrongs: nav.wrong?.length ?? -1, driven: Math.round(nav.driven), unfed: Math.round(nav.unfed), phase: last?.phase ?? 'none', front: String(last?.front ?? ''), left: last?.left ?? -1, moving: String(last?.moving ?? ''), said: said.length, saidHidden: said.filter((e) => !e.front).length,
      hiddenMoved: hidden.length ? Math.max(...hidden.map((e) => e.along)) - Math.min(...hidden.map((e) => e.along)) : 0, lean: is.some((e) => e.front && e.lean), lamps: Math.max(0, ...is.filter((e) => e.front).map((e) => e.lamps ?? 0)), noSignalRoutes: nav.noSignalRoutes, signal: nav.signal ? 'on' : 'off', newAfter: nav.newAfter, stoodStill: nav.stoodStill, metres: first?.metres ?? 0, steps: first?.steps ?? 0,
      ...(() => { const f = is.slice(3).filter((e, i, all) => e.front && all[i - 1]?.front && e.moving && e.t - all[i - 1].t > 1500).map((e) => e.fps).sort((a, b) => a - b), l = is.slice(3).filter((e, i, all) => e.front && all[i - 1]?.front).map((e) => e.longest); return { fps: f.length ? f[f.length >> 1] : -1, fpsLow: f.length ? f[Math.floor(f.length * 0.1)] : -1, longestStall: l.length ? Math.max(...l) : -1 }; })(),
      // the same small sum, in front (the map being drawn) and with the phone locked (nothing drawn): a practice computer that is short of breath shows here
      ...(() => { const mid = (front: boolean) => { const s = is.slice(3).filter((e) => e.front === front && e.sum != null).map((e) => e.sum as number).sort((a, b) => a - b); return s.length ? s[s.length >> 1] : -1; }; return { sumDrawn: mid(true), sumLocked: mid(false) }; })(),
      timings: nav.told.filter((e) => e.what === 'timed').map(({ t, what, front, ...x }) => x),
      noRoute: nav.told.filter((e) => e.what === 'no-route').map(({ t, what, front, ...x }) => x),
    };
  };

  /**
   * The road and places server, as the app asks it (flows/25-finish-busy.yaml). `roads-are?mode=`: quick (no roads there), slow
   * (45 seconds before a word), huge (one answer of 15 MB, then quick ones) or none (cut off at once).
   */
  let cool = { message: '', link: '', sheet: 'not seen' };
  let silent = false, sway = false, swayed = false, walls = false;
  let roads = { mode: 'quick', asked: 0, huge: 0 };
  const hugeAnswer = () => JSON.stringify({ elements: Array.from({ length: 30_000 }, (_, i) => ({
    type: 'way', id: i + 1, nodes: Array.from({ length: 8 }, (_, k) => i * 8 + k + 1), tags: { highway: 'residential', name: `Sample Street ${i}` },
    geometry: Array.from({ length: 8 }, (_, k) => ({ lat: -34.8 + Math.floor(i / 200) * 0.00033, lon: 138.75 + (i % 200) * 0.0005 + k * 0.00005 })),
  })) });
  const answerRoads = async (res: http.ServerResponse, streets: boolean) => {
    roads.asked++;
    if (roads.mode === 'none') return void res.destroy();
    if (roads.mode === 'slow') await new Promise((r) => setTimeout(r, 45_000));
    const big = streets && roads.mode === 'huge' && !roads.huge;
    if (big) roads.huge++;
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(big ? hugeAnswer() : '{"elements":[]}');
  };

  if (TRIAL) tried = await trial({
    pool: fake.pool, bot, drive: (b, a, z, v) => drive(b as Bot, a, z, v), rpc: (b, fn, args) => direct(b as Bot, fn, args), code: () => code, appUser: () => appUser, session: () => session,
    as: (b, headers) => createClient(at127, fake.anonKey, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { ...headers, 'x-made-up': '1' } }, ...(b ? { accessToken: async () => (await (b as Bot).sb.auth.getSession()).data.session?.access_token ?? null } : {}) }),
    me: { get: () => mine, go: (to, hop) => { if (hop) nav.todo.push('gps-off', 'gps-on'); mine = to; } }, reception: (on) => { reachable = on; },
  });
  process.on('SIGTERM', () => { const over = () => process.exit(0); setTimeout(over, 3000); fake.close().then(over, over); }); // its database goes with it
  const ask = { words: null as string[] | null, open: 0, opened: 0 };
  const does: Record<string, (q: URLSearchParams, body?: any) => Promise<any>> = {
    'nav-told': async (_, body) => { hear(body ?? []); return { ok: true }; },
    'nav-new': async () => { Object.assign(nav, afresh()); return { ok: true }; },
    nav: async () => navNow(),
    'nav-lines': async () => nav.told.filter((e) => e.what === 'said').map((e) => ({ t: e.t, front: e.front, line: e.line })),
    'nav-drive': async (q) => { nav.speed = Number(q.get('speed') ?? 18); if (nav.mode === 'waiting') { if (!nav.path.length) throw new Error('the app has given no route'); nav.mode = 'route'; } return navNow(); },
    /** on foot, exactly along the way the app picked (flows/26-unlit-road.yaml): `nav` says when it is there */
    'walk-along': async (q, body) => { Object.assign(nav, afresh()); if (!(body?.line?.length > 1)) throw new Error('no way to walk'); nav.path = body.line.slice(); nav.mode = 'route'; nav.speed = Number(q.get('speed') ?? 2); return { corners: nav.path.length }; },
    'nav-miss': async () => { if (!nav.wrong?.some((w) => w.at > nav.along)) throw new Error('no wrong turn left to take'); nav.miss = true; return navNow(); },
    /** something only the computer can do to the phone: run.sh does it, within a second or two (directions.sh) */
    'nav-do': async (q) => { nav.todo.push(q.get('what')!); return { ok: true }; },
    'nav-signal': async (q) => { nav.signal = q.get('on') !== '0'; return { ok: true }; },
    /** what the app handed the share sheet (flows/37-cool-drive.yaml), for the computer to open as if somebody had sent it (directions.sh); `sheet`: the phone's own sheet was really up */
    cool: async (q, body) => { if (body?.message) { const link = /https:\S+/.exec(body.message)?.[0]; if (!link) throw new Error('no link in the message'); cool = { message: body.message, link, sheet: 'not seen' }; } if (q.get('sheet')) cool.sheet = q.get('sheet')!; return cool; },
    'roads-are': async (q) => { if (q.get('mode')) roads = { mode: q.get('mode')!, asked: 0, huge: 0 }; return roads; },
    /** where the car is now, for a flow to wait on */
    at: async () => ({ lat: mine.at[1], lon: mine.at[0] }),
    /** no more positions at all, as under a roof (run.sh turns the phone's own location off), or back again */
    positions: async (q) => { silent = q.get('on') === '0'; nav.todo.push(silent ? 'gps-off' : 'gps-on'); return { silent }; },
    /** A real phone lying still goes on hearing where it is. A pretend iPhone tells the app only of a change: put in the same place over and over it says nothing more, and
     * an app that waits to know it is still never does. While this is on, a phone that stands still is put a metre north, back again, and so on. */
    sway: async (q) => { sway = q.get('on') !== '0'; return { sway }; },
    /** Parked between tall walls: each reading up to 30 m out, with speeds of 0 to 6 m/s nobody is doing (flows/39-directions-stop.yaml) */
    walls: async (q) => { walls = q.get('on') !== '0'; return { walls }; },
    info: async () => ({ key: fake.anonKey, code, session }),
    /** `hop`: to another part of the world at once. A phone that has lain still for a while (a pretend one has nothing in it that feels movement) isn't asked again
     * where it is: Google's own location service goes on giving the last place. Turned off and on, it forgets that one and looks afresh. */
    me: async (q) => { if (q.get('hop') || (TRIAL && q.get('from') && metres(pt(q.get('from')), mine.at) > 300)) nav.todo.push('gps-off', 'gps-on'); mine = { at: q.get('from') ? pt(q.get('from')) : mine.at, to: q.get('to') ? pt(q.get('to')) : mine.at, speed: Number(q.get('speed') ?? 0) }; return mine; },
    where: async () => { const at = Date.now(); if (nav.fedAt) nav.unfed = Math.max(nav.unfed, (at - nav.fedAt) / 1000); nav.fedAt = at; const d = nav.todo.shift(), going = nav.speed > 0 && ['route', 'wrong'].includes(nav.mode); swayed = sway && !swayed; if (walls && !silent && !going) return { lat: mine.at[1] + (Math.random() - 0.5) * 0.00054, lon: mine.at[0] + (Math.random() - 0.5) * 0.00065, knots: Math.round(Math.random() * 12), ...(d ? { do: d } : {}) }; return { ...(silent ? {} : { lat: mine.at[1] + (swayed && !going && !mine.speed ? 0.000009 : 0), lon: mine.at[0] }), ...(going ? { knots: Math.round(nav.speed * 1.94) } : {}), ...(d ? { do: d } : {}) }; },
    /** a companion starts something and gives back its invitation code */
    host: async (q) => {
      const b = await bot(q.get('who') ?? 'Sam');
      const r = await direct(b, 'live_create', { p: { ...card(b), kind: q.get('kind') ?? 'share', minutes: 60, sharing: true, title: q.get('title') } });
      b.session = r.id;
      return { code: r.code, id: r.id };
    },
    /** the web link and number for someone without the app */
    web: async (q) => { const b = await bot(q.get('who') ?? 'Sam'); return direct(b, 'live_web_invite', { p_session: b.session }); },
    /** companions use the app's invitation code (as if they had received the link) */
    join: async (q) => {
      for (const n of (q.get('who') ?? 'Sam').split(',')) { const b = await bot(n); b.session = await direct(b, 'live_join', { p_code: q.get('code') ?? code, p: card(b) }); }
      return { ok: true };
    },
    share: async (q) => { for (const n of (q.get('who') ?? 'Sam').split(',')) { const b = await bot(n); await direct(b, 'live_sharing', { p_session: b.session, p_on: q.get('on') !== '0' }); if (q.get('on') === '0') clearInterval(b.timer); } return { ok: true }; },
    drive: async (q) => { await drive(await bot(q.get('who') ?? 'Sam'), pt(q.get('from')), pt(q.get('to')), Number(q.get('speed') ?? 14)); return { ok: true }; },
    /** stopped in a real-life tricky spot: confirms a pin with a note */
    // "Ask out loud" (41-ask, ask-practice.js): the question typed for a phone nobody can speak to, and what its own ears did
    'ask-say': async (q) => { ask.words = [q.get('q') ?? '']; return { typed: ask.words[0] }; },
    'ask-words': async () => { const words = ask.words; ask.words = null; return { words }; },
    'ask-heard': async (q) => { const n = Number(q.get('open') ?? 0); ask.open += n; if (n > 0) ask.opened++; if (!n) console.log(`/ask-heard said: ${[...q].filter(([k]) => k !== 'ms').map(([k, v]) => `${k} ${v}`).join(', ')}${q.get('ms') ? `, after ${Math.round(Number(q.get('ms')) / 1000)} s` : ''}`); return { ok: true }; },
    'ask-state': async () => ({ open: ask.open, opened: ask.opened }),
    parked: async (q) => { const b = await bot(q.get('who') ?? 'Sam'); const at = q.get('at') ? pt(q.get('at')) : b.at!; await drive(b, at, at, 0); await direct(b, 'live_place', { p_session: b.session, p_what: 'access', p_pin: { lat: at[1], lon: at[0], name: 'Confirmed spot', note: q.get('note') } }); return { ok: true }; },
    /** says yes to the place on offer, or suggests another */
    agree: async (q) => { const b = await bot(q.get('who') ?? 'Sam'); const s = (await direct(b, 'live_read')).sessions.find((x: any) => x.id === b.session); const p = s.suggestion ?? s.meeting; await direct(b, 'live_place', { p_session: b.session, p_what: 'agree', p_pin: { lat: p.lat, lon: p.lon, at: p.at } }); return { ok: true }; },
    suggest: async (q) => { const b = await bot(q.get('who') ?? 'Sam'); const [lon, lat] = pt(q.get('at')); await direct(b, 'live_place', { p_session: b.session, p_what: 'meeting', p_pin: { lat, lon, name: q.get('name'), note: q.get('note') } }); return { ok: true }; },
    arrive: async (q) => { const b = await bot(q.get('who') ?? 'Sam'); clearInterval(b.timer); await direct(b, 'live_arrive', { p_session: b.session }); return { ok: true }; },
    leave: async (q) => { const b = await bot(q.get('who') ?? 'Sam'); clearInterval(b.timer); await direct(b, 'live_leave', { p_session: b.session, p_end: true }); return { ok: true }; },
    reception: async (q) => { reachable = q.get('on') !== '0'; return { reachable }; },
    /** what the server really holds about the app under test */
    check: async () => {
      const r = (await fake.pool.query(`select (select count(*)::int from private.live_positions where user_id = $1) positions, (select extract(epoch from now() - max(at))::int from private.live_positions where user_id = $1) age,
        (select count(*)::int from private.live_members m join private.live_sessions s on s.id = m.session_id where m.user_id = $1 and m.sharing and s.ended_at is null and s.ends_at > now()) sharing,
        (select marker from private.live_members where user_id = $1 order by status_at desc limit 1) marker`, [appUser || '00000000-0000-0000-0000-000000000000'])).rows[0];
      return { ...r, log: log.slice(-12) };
    },
    ...(tried?.does ?? {}),
  };
  http.createServer(async (req, res) => {
    const u = new URL(req.url!, 'http://x'), f = does[u.pathname.slice(1)];
    if (u.pathname === '/roads' && req.method === 'POST') { let q = ''; for await (const c of req) q += c; return void answerRoads(res, /highway/.test(decodeURIComponent(q))).catch(() => res.destroy()); }
    try {
      if (!f) throw new Error('unknown step');
      let text = ''; if (req.method === 'POST') for await (const c of req) text += c;
      const r = await f(u.searchParams, text ? JSON.parse(text) : undefined);
      if (!['/where', '/nav-told', '/nav', '/ask-words', '/ask-heard'].includes(u.pathname)) console.log(u.pathname + u.search, JSON.stringify(r).slice(0, 300));
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(r));
    } catch (e: any) { console.log(u.pathname + u.search, 'FAILED', e.message); res.writeHead(500); res.end(JSON.stringify({ error: e.message })); }
  }).listen(PORTS[1], '127.0.0.1', () => console.log('ready'));
})().catch((e) => { console.error(e); process.exit(1); });
