/**
 * The trial of live sharing on the practice phones ("[live]"; flows 03-trial-on and 51 to 57): the throwaway server gets the
 * trial's own rules (supabase/livefamily/trial.sql), and what one phone sees of the other is measured. Everybody and everywhere
 * here is made up. Nothing here knows, or can reach, the real server.
 *
 * The app under test is one of the two people. Sam, the other one, is played from here, and asks twice a second, oftener than an
 * app does (every 5 seconds with the map open): add up to 5 seconds to "seen" for what somebody would have on the screen.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';

export type P = [number, number];
interface Bot { name: string; sb: SupabaseClient; id: string; session?: string; at?: P; timer?: NodeJS.Timeout }
export interface Room {
  pool: { query(sql: string, args?: unknown[]): Promise<{ rows: any[] }> };
  bot(name: string): Promise<Bot>;
  drive(b: Bot, from: P, to: P, speed: number): Promise<void>;
  rpc(b: Bot, fn: string, args?: any): Promise<any>;
  /** somebody's own sign-in on another phone, or with another version of the app */
  as(b: Bot | null, headers: Record<string, string>): SupabaseClient;
  me: { get(): { at: P; to: P; speed: number }; go(to: { at: P; to: P; speed: number }, hop: boolean): void };
  code(): string; appUser(): string; session(): string;
  reception(on: boolean): void;
}
/** What the trial's app says with everything it asks (LIVE_MARK in src/config/release.ts). */
export const MARK = 'trial-2';
/** The ordinary walkthroughs, played again in the trial, are moved here, away from where the made-up trips on the phone end: near one of those the trial doesn't share. */
export const MOVED: P = [-0.17, -0.52];
const RULES = path.join(__dirname, '../../supabase/livefamily/trial.sql');

const metres = (a: P, b: P) => Math.hypot((b[0] - a[0]) * 111_320 * Math.cos((a[1] * Math.PI) / 180), (b[1] - a[1]) * 110_900);
const place = (s: string | null): P => { const [lat, lon] = String(s).split(',').map(Number); if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error(`no such place: ${s}`); return [lon, lat]; };
const secs = (ms: number) => Math.round(ms / 100) / 10;

export async function trial(room: Room) {
  const { pool } = room, one = async (sql: string, args: unknown[] = []) => Object.values((await pool.query(sql, args)).rows[0] ?? {})[0] as any;
  await pool.query(fs.readFileSync(RULES, 'utf8'));
  let home: P | null = null, cy: Bot | null = null;
  const report: string[] = [];
  const says = (line: string) => { report.push(line); console.log(line); };

  // ── what Sam has on his phone, asked twice a second
  type Look = { t: number; pos: { lat: number; lon: number; at: number; moving: boolean } | null; sharing: boolean; sessions: number; off: boolean };
  const blank = () => ({
    look: null as Look | null, shownUntil: null as number | null, back: null as number | null, backFrom: 0,
    /** began, and how long until the other phone had it */
    moved: null as null | { t: number; from: P; took: number | null }, stop: null as null | { t: number; heard: number | null; gone: number | null },
    samMoved: null as null | { t: number; from: P; took: number | null }, samOff: null as null | { t: number; took: number | null }, samQuiet: null as null | { t: number; gone: number | null },
    steady: null as null | { t: number; reads: number; gone: number; oldest: number }, ended: null as number | null, closest: null as number | null, killed: 0,
  });
  let m = blank(), asking = false, watching = false;
  setInterval(async () => {
    if (!watching || asking) return;
    asking = true;
    try {
      const b = await room.bot('Sam'), { data, error } = await b.sb.rpc('live_read'), t = Date.now(), was = m.look;
      if (error && !/live_/.test(error.message)) return; // not an answer
      const mine = (data as any)?.sessions?.flatMap((s: any) => s.members).find((x: any) => x.id === room.appUser()), pos = mine?.sharing ? mine.pos ?? null : null;
      m.look = { t, pos, sharing: !!mine?.sharing, sessions: (data as any)?.sessions?.length ?? 0, off: !!error };
      if (pos) {
        const at: P = [pos.lon, pos.lat];
        if (m.moved && m.moved.took == null && metres(m.moved.from, at) > 25) { m.moved.took = secs(t - m.moved.t); says(`a move, seen by the other person after ${m.moved.took} s`); }
        if (home) m.closest = Math.min(m.closest ?? Infinity, Math.round(metres(home, at)));
        if (m.backFrom && m.back == null && pos.at > m.backFrom) { m.back = secs(t - m.backFrom); says(`reception back: seen again after ${m.back} s`); }
      } else {
        if (was?.pos) m.shownUntil = secs(t - was.pos.at);
        if (m.stop && m.stop.gone == null) { m.stop.gone = secs(t - m.stop.t); says(`Stop: gone from the other phone ${m.stop.gone} s after the press was asked for${m.stop.heard == null ? '' : `, ${secs(t - m.stop.heard)} s after the server heard it`}`); }
      }
      if (m.steady) { m.steady.reads++; if (!pos) m.steady.gone++; else m.steady.oldest = Math.max(m.steady.oldest, secs(t - pos.at)); }
    } catch { /* asked again in half a second */ } finally { asking = false; }
  }, 500);

  const clean = async () => {
    for (const r of (await pool.query('select id from private.live_sessions')).rows) await pool.query('select private.live_end_session($1)', [r.id]);
    await pool.query('delete from private.live_sessions');
    const sam = await room.bot('Sam'); clearInterval(sam.timer); sam.session = undefined; m = blank();
  };
  const isOn = () => one('select private.live_is_on()');
  /** As the lead does it (pilot.py): off, the two named, on. Then Sam says he is an adult, as the app's own person does on its screen. */
  const on = async (email: string) => {
    await room.bot('Sam'); await pool.query('select private.live_off()');
    for (const e of [email, 'sam@example.com']) { const who = await one('select private.live_look($1)', [e]); if (!who.listed) await pool.query('select private.live_allow($1, true, $2)', [e, who.id]); }
    says(await one('select private.live_on()'));
    await room.rpc(await room.bot('Sam'), 'live_adult'); watching = true;
  };
  let email = '';

  return {
    /** everything the server just answered the app (not Sam) */
    heard(fn: string, r: any) {
      const t = Date.now();
      if (['live_leave', 'live_finish'].includes(fn) || (fn === 'live_sharing' && !r)) { // (that one says nothing back: on or off is looked at below)
        if (m.stop && m.stop.heard == null) m.stop.heard = t;
        if (fn !== 'live_sharing' && home && m.ended == null) m.ended = Math.round(metres(home, room.me.get().at));
      }
      if (fn !== 'live_read') return;
      const sam = r?.sessions?.flatMap((s: any) => s.members).find((x: any) => !x.me && x.name === 'Sam'), pos = sam?.sharing ? sam.pos : null;
      if (pos && m.samMoved && m.samMoved.took == null && metres(m.samMoved.from, [pos.lon, pos.lat]) > 25) { m.samMoved.took = secs(t - m.samMoved.t); says(`the other person's move, heard by the app after ${m.samMoved.took} s`); }
      if (!pos && m.samOff && m.samOff.took == null) { m.samOff.took = secs(t - m.samOff.t); says(`the other person's Stop, heard by the app after ${m.samOff.took} s`); }
      if (!pos && m.samQuiet && m.samQuiet.gone == null) { m.samQuiet.gone = secs(t - m.samQuiet.t); says(`no word from the other person: gone from the app after ${m.samQuiet.gone} s`); }
    },
    does: {
      /** has this run's person an account already? (a part tried again signs in) */
      'trial-known': async (q: URLSearchParams) => ({ back: (await one('select count(*)::int from auth.users where email = $1', [q.get('email')])) ? '1' : '' }),
      'trial-on': async (q: URLSearchParams) => { email = q.get('email')!; await on(email); return { on: 1 }; },
      /** as the lead presses it, in the middle of everything */
      'trial-off': async () => { m.stop = { t: Date.now(), heard: null, gone: null }; await pool.query('select private.live_off()'); m.stop.heard = Date.now(); return { off: 1 }; },
      'trial-kept': async () => { const s = await one('select private.live_status()'); return { kept: s.kept, positions: s.positions, on: s.on }; },
      'trial-clean': async () => { if (!(await isOn()) && email) await on(email); await clean(); return { clean: 1 }; },
      'trial-me': async (q: URLSearchParams) => {
        const was = room.me.get(), at = q.get('from') ? place(q.get('from')) : was.at, next = { at, to: q.get('to') ? place(q.get('to')) : at, speed: Number(q.get('speed') ?? 0) };
        room.me.go(next, metres(was.at, at) > 300); return next;
      },
      /** how far the middle of the map, as the app said it, is from where the phone is standing */
      'trial-map': async (q: URLSearchParams) => { const off = Math.round(metres(place(q.get('at')), room.me.get().at)); says(`"Follow my location": the map was ${off} m from the phone`); return { off }; },
      /** and the place the meet up was really made for */
      'trial-meeting': async () => { const p = await one('select meeting from private.live_sessions where ended_at is null order by created_at desc limit 1'); return { off: p ? Math.round(metres([p.lon, p.lat], room.me.get().at)) : null }; },
      'trial-sam': async (q: URLSearchParams) => { const b = await room.bot('Sam'), at = q.get('from') ? place(q.get('from')) : b.at!; m.samQuiet = null; await room.drive(b, at, q.get('to') ? place(q.get('to')) : at, Number(q.get('speed') ?? 0)); return { ok: true }; },
      /** both have been standing: now the app's phone drives off, or Sam does */
      'trial-go': async (q: URLSearchParams) => { const { at } = room.me.get(); m.moved = { t: Date.now(), from: at, took: null }; room.me.go({ at, to: place(q.get('to')), speed: Number(q.get('speed') ?? 14) }, false); return { ok: true }; },
      'trial-sam-go': async (q: URLSearchParams) => { const b = await room.bot('Sam'); m.samMoved = { t: Date.now(), from: b.at!, took: null }; await room.drive(b, b.at!, place(q.get('to')), Number(q.get('speed') ?? 14)); return { ok: true }; },
      'trial-sam-off': async () => { const b = await room.bot('Sam'); clearInterval(b.timer); m.samOff = { t: Date.now(), took: null }; await room.rpc(b, 'live_sharing', { p_session: b.session, p_on: false }); return { ok: true }; },
      /** Sam's phone says nothing more, and doesn't say why */
      'trial-sam-quiet': async () => { const b = await room.bot('Sam'); clearInterval(b.timer); m.samQuiet = { t: Date.now(), gone: null }; return { ok: true }; },
      /** asked for just before Stop is pressed on the phone */
      'trial-stopping': async () => { m.stop = { t: Date.now(), heard: null, gone: null }; return { ok: true }; },
      'trial-times': async () => ({ moved: m.moved?.took ?? null, stopped: m.stop?.gone ?? null, samMoved: m.samMoved?.took ?? null, samOff: m.samOff?.took ?? null, samQuiet: m.samQuiet?.gone ?? null, back: m.back }),
      /** standing still: is the app's person on Sam's phone the whole time, and how old does the spot get? */
      'trial-steady': async (q: URLSearchParams) => { if (q.get('begin')) m.steady = { t: Date.now(), reads: 0, gone: 0, oldest: 0 }; const s = m.steady!; if (!q.get('begin')) says(`standing still for ${Math.round((Date.now() - s.t) / 1000)} s: gone ${s.gone} of ${s.reads} looks, the oldest spot ${s.oldest} s old`); return { ...s }; },
      /** what Sam sees of the app's person: shown or not, how old the spot is, and how far that is behind where the phone really is */
      'trial-sees': async () => {
        const l = m.look, p = l?.pos;
        return { sees: p ? 1 : 0, sharing: !!l?.sharing, sessions: l?.sessions ?? 0, off: !!l?.off, asked: l ? secs(Date.now() - l.t) : null, age: p ? secs(Date.now() - p.at) : null, moving: p?.moving ?? null, behind: p ? Math.round(metres([p.lon, p.lat], room.me.get().at)) : null, shownUntil: m.shownUntil };
      },
      /** only the app's phone loses its reception: Sam goes on looking */
      'trial-reception': async (q: URLSearchParams) => { const yes = q.get('on') !== '0'; room.reception(yes); if (yes) { m.back = null; m.backFrom = Date.now(); } return { reachable: yes }; },
      'trial-killed': async (q: URLSearchParams) => { if (q.get('was')) { m.killed = Date.now(); says(`the app was closed by the phone (${q.get('was')})`); } return { killed: m.killed ? 1 : 0 }; },
      /** with the app closed and nobody having opened it again: does the phone bring it back by itself? Said in the results, not judged */
      'trial-closed': async () => { const p = m.look?.pos; says(p && p.at > m.killed + 5000 ? `while it was closed: sent again by itself, ${secs(p.at - m.killed)} s after` : `while it was closed: nothing new sent, the spot is ${p ? `${Math.round((Date.now() - p.at) / 1000)} s old` : 'gone'}`); return { ok: true }; },
      'trial-home': async (q: URLSearchParams) => { home = place(q.get('at')); return { home: 1 }; },
      /** how far from home sharing ended by itself, and the nearest spot anybody was ever shown */
      'trial-ended': async (q: URLSearchParams) => { const r = { ended: m.ended, closest: m.closest, now: home ? Math.round(metres(home, room.me.get().at)) : null }; if (q.get('say')) says(`near home: ended ${r.ended} m from it, nobody was shown nearer than ${r.closest} m`); return r; },
      /** the two hours cut short: that it is two, and off by itself after three, is tested on the database (supabase/livefamily) */
      'trial-short': async (q: URLSearchParams) => { await pool.query(`update private.live_sessions set ends_at = now() + make_interval(secs => $1), max_ends_at = now() + make_interval(secs => $1) where ended_at is null`, [Number(q.get('seconds') ?? 60)]); return { ok: true }; },
      /**
       * Somebody who isn't one of the two, with the very invitation in their hand; Sam's own account on another phone; his phone with the ordinary version; and
       * nobody signed in at all. `let`: what they were let into. `saw`: what they saw of anybody.
       */
      'trial-third': async () => {
        cy ??= await room.bot('Cy');
        const sam = await room.bot('Sam'), tries: string[] = []; let into = 0, saw = 0;
        const ask = async (who: string, sb: SupabaseClient, fn: string, args: any, gave: (d: any) => boolean) => {
          const { data, error } = await sb.rpc(fn, args), got = !error && gave(data); tries.push(`${who} ${fn}: ${error ? error.message : got ? 'ANSWERED' : 'nothing'}`);
          if (got) { if (/read/.test(fn)) saw++; else into++; }
        };
        const any = (d: any) => d != null, seen = (d: any) => d?.sessions?.length > 0;
        for (const code of [room.code()]) { await ask('Cy', cy.sb, 'live_peek', { p_code: code }, any); await ask('Cy', cy.sb, 'live_join', { p_code: code, p: { name: 'Cy', color: '#3A86FF', marker: 'car' } }, any); }
        await ask('Cy', cy.sb, 'live_adult', {}, () => true); await ask('Cy', cy.sb, 'live_read', {}, seen); await ask('Cy', cy.sb, 'live_ready', {}, (d) => !!d?.enabled);
        await ask('Sam on another phone', room.as(sam, { 'x-rlt-device': 'another-phone-'.repeat(8).slice(0, 64), 'x-rlt-live': MARK }), 'live_read', {}, seen);
        await ask('Sam, the ordinary version', room.as(sam, { 'x-rlt-device': 'Sam-phone-'.repeat(8).slice(0, 64) }), 'live_read', {}, seen);
        await ask('nobody signed in', room.as(null, { 'x-rlt-device': 'another-phone-'.repeat(8).slice(0, 64), 'x-rlt-live': MARK }), 'live_read', {}, seen);
        says(`a third person: let into ${into}, saw ${saw}, in ${tries.length} tries`);
        return { let: into, saw, tries };
      },
      /** for results.txt: what was measured since the last time it was asked */
      'trial-report': async () => ({ lines: report.splice(0) }),
    } as Record<string, (q: URLSearchParams, body?: any) => Promise<any>>,
  };
}
