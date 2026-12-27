/**
 * For the emulator/simulator walkthrough: a throwaway server (real PostgreSQL, the real rules) and
 * scripted made-up companions the app under test shares with. Nothing here touches the live server.
 *   npx tsx tools/live-test/server.ts     app's server :8787 · controls :8788
 */
import * as http from 'node:http';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { startFakeSupabase } from '../../test/fake-supabase';

type P = [number, number];
interface Bot { name: string; sb: SupabaseClient; id: string; session?: string; at?: P; to?: P; speed: number; timer?: NodeJS.Timeout; heading: number }
const LOOK: Record<string, [string, string]> = { Sam: ['#3A86FF', '4wd'], Alex: ['#8338EC', 'campervan'], Jo: ['#06D6A0', 'motorbike'], Riley: ['#FF006E', 'truck'] };
const bots = new Map<string, Bot>();
let reachable = true, code = '', session = '', appUser = '';
const log: string[] = [];

(async () => {
  const fake = await startFakeSupabase({ host: process.env.RLT_PG_HOST ?? '127.0.0.1', port: Number(process.env.RLT_PG_PORT ?? 5432), user: process.env.RLT_PG_USER ?? 'postgres' }, {
    migrations: true, port: 8787, host: '0.0.0.0', reachable: () => reachable,
    onRpc: (fn, sub, r) => {
      if ([...bots.values()].some((b) => b.id === sub)) return;
      if (sub) appUser = sub;
      if (fn === 'live_create') { code = r.code; session = r.id; }
      if (!['live_read', 'live_post'].includes(fn)) log.push(`${new Date().toISOString().slice(11, 19)} ${fn}`);
    },
  });
  await fake.pool.query('update private.live_settings set enabled = true');
  // the companions reach the server by themselves even while the app under test has "no reception"
  const direct = async (b: Bot, fn: string, args: any = {}) => { const { data, error } = await b.sb.rpc(fn, args); if (error) throw new Error(`${b.name} ${fn}: ${error.message}`); return data as any; };
  const bot = async (name: string) => {
    let b = bots.get(name);
    if (b) return b;
    const sb = createClient(fake.url.replace('0.0.0.0', '127.0.0.1'), fake.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await sb.auth.signUp({ email: `${name.toLowerCase()}@example.com`, password: 'correct-horse-1' });
    if (error) throw error;
    b = { name, sb, id: data.user!.id, speed: 14, heading: 0 };
    bots.set(name, b);
    await direct(b, 'live_adult');
    return b;
  };
  const card = (b: Bot) => ({ name: b.name, color: LOOK[b.name]?.[0] ?? '#3A86FF', marker: LOOK[b.name]?.[1] ?? 'car' });
  const post = async (b: Bot, moving: boolean) => { if (reachable && b.at) await direct(b, 'live_post', { p: { lat: b.at[1], lon: b.at[0], acc: 7, heading: b.heading, moving, at: Date.now() } }).catch((e) => log.push(String(e.message))); };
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
  const pt = (s: string | null): P => { const [lat, lon] = String(s).split(',').map(Number); return [lon, lat]; };

  // where the phone under test is: the runner feeds this to the emulator or simulator every second
  let mine: { at: P; to: P; speed: number } = { at: [138.8, -35.02], to: [138.8, -35.02], speed: 0 };
  setInterval(() => {
    const [x, y] = mine.at, k = Math.cos((y * Math.PI) / 180), d = Math.hypot((mine.to[0] - x) * 111_320 * k, (mine.to[1] - y) * 111_320), go = Math.min(d, mine.speed);
    if (d > 0.5 && go) mine.at = [x + (mine.to[0] - x) * (go / d), y + (mine.to[1] - y) * (go / d)];
  }, 1000);

  const does: Record<string, (q: URLSearchParams) => Promise<any>> = {
    info: async () => ({ key: fake.anonKey, code, session }),
    me: async (q) => { mine = { at: q.get('from') ? pt(q.get('from')) : mine.at, to: q.get('to') ? pt(q.get('to')) : mine.at, speed: Number(q.get('speed') ?? 0) }; return mine; },
    where: async () => ({ lat: mine.at[1], lon: mine.at[0] }),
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
  };
  http.createServer(async (req, res) => {
    const u = new URL(req.url!, 'http://x'), f = does[u.pathname.slice(1)];
    try {
      if (!f) throw new Error('unknown step');
      const r = await f(u.searchParams);
      if (u.pathname !== '/where') console.log(u.pathname + u.search, JSON.stringify(r).slice(0, 300));
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(r));
    } catch (e: any) { console.log(u.pathname + u.search, 'FAILED', e.message); res.writeHead(500); res.end(JSON.stringify({ error: e.message })); }
  }).listen(8788, '127.0.0.1', () => console.log('ready'));
})().catch((e) => { console.error(e); process.exit(1); });
