import { bounded } from '../core/bounded';
import { LonLat, haversine } from '../core/geo';
import { COME } from '../core/comeGetMe';
import { LIMITS, LiveKind, clampMin } from '../core/live';
import { planExploration } from '../core/router';
import { kvGet, kvSet } from '../data/db';
import { getHere } from './exploreActions';
import * as R from './roadData';
import type { Backend, Card } from './live';
import { onAccountChange } from '../state/accountChange';

/**
 * The preview: the whole of live sharing on this phone alone, with made-up people, so it can be
 * tried before any server is switched on. Nothing is sent anywhere, and every screen says so.
 * Its answers have the same shape as the server's, so the same screens and rules are used.
 */
const KEY = 'live:preview';
interface Bot { id: string; name: string; color: string; marker: string; path: LonLat[]; speed: number; bornAt: number; joinAt: number; askAt?: number; admitted?: boolean; gone?: boolean; stopAfterM?: number; quietAfterM?: number }
interface Sess {
  id: string; kind: LiveKind; title: string | null; createdAt: number; endsAt: number; maxEndsAt: number; untilFinish: boolean; meeting: any; pickup?: any; mutual?: boolean; agreedAt?: number; bots: Bot[];
  me: Card & { sharing: boolean; until: number | null; status: string; statusAt: number; access: any; pos: any };
}
let all: Sess[] | null = null;
onAccountChange(() => { all = null; });
const load = async () => (all ??= await kvGet<Sess[]>(KEY, []));
const save = async () => { await kvSet(KEY, all ?? []); };
/** Quicker on the test emulator, where nobody is watching the clock. */
const PACE = process.env.EXPO_PUBLIC_SAMPLE_DATA === '1' ? 0.5 : 1;

const CAST: Omit<Bot, 'path' | 'bornAt' | 'joinAt'>[] = [
  { id: 'demo-sam', name: 'Sam (made up)', color: '#3A86FF', marker: '4wd', speed: 15 },
  { id: 'demo-alex', name: 'Alex (made up)', color: '#8338EC', marker: 'campervan', speed: 13, quietAfterM: 700 },
  { id: 'demo-jo', name: 'Jo (made up)', color: '#06D6A0', marker: 'motorbike', speed: 14, stopAfterM: 900 },
];

/** Along real roads when they're already on the phone or quick to fetch; otherwise a simple made-up line. */
async function roadPath(from: LonLat, to: LonLat): Promise<LonLat[]> {
  try {
    const r = await bounded(async () => {
      const keys = R.tilesForCorridor(from, to, 1200);
      await R.ensureTiles(keys, undefined, 1, false, R.PRIORITY.normal);
      return planExploration(await R.loadNetwork(keys), from, to, new Set(), { allowUnsealed: false, allow4wd: false, maxDetour: 0 })?.fastest.coords ?? null;
    }, 20_000);
    if (r.state === 'done' && r.value && r.value.length > 3) return r.value;
  } catch {}
  return Array.from({ length: 41 }, (_, i): LonLat => { const k = i / 40; return [from[0] + (to[0] - from[0]) * k + Math.sin(k * 6) * 0.0012, from[1] + (to[1] - from[1]) * k]; });
}

function along(path: LonLat[], m: number): { p: LonLat; heading: number; done: boolean; upto: LonLat[] } {
  let left = m;
  const upto: LonLat[] = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const d = haversine(path[i - 1], path[i]);
    if (left <= d && d > 0) {
      const k = left / d, p: LonLat = [path[i - 1][0] + (path[i][0] - path[i - 1][0]) * k, path[i - 1][1] + (path[i][1] - path[i - 1][1]) * k];
      return { p, heading: dir(path[i - 1], path[i]), done: false, upto: [...upto, p] };
    }
    left -= d;
    upto.push(path[i]);
  }
  const n = path.length;
  return { p: path[n - 1], heading: n > 1 ? dir(path[n - 2], path[n - 1]) : 0, done: true, upto };
}
const dir = (a: LonLat, b: LonLat) => { const r = Math.PI / 180; return (Math.atan2((b[0] - a[0]) * Math.cos(a[1] * r), b[1] - a[1]) / r + 360) % 360; };

/** Where a made-up person is right now, worked out from the clock, so it survives closing the app. */
function botMember(b: Bot, s: Sess, now: number) {
  const base = { id: b.id, me: false, host: false, name: b.name, color: b.color, marker: b.marker, access: null as any, status_at: b.joinAt, until: s.endsAt };
  if (s.kind === 'convoy' && !b.admitted) return { ...base, status: 'asked', sharing: false, pos: null };
  if (s.kind === 'share') return { ...base, status: 'in', sharing: false, pos: null };
  if (s.mutual && !s.me.sharing) return { ...base, status: 'in', sharing: false, pos: null };
  if (!b.path.length) return { ...base, status: 'in', sharing: true, pos: null };
  let m = Math.max(0, (now - b.joinAt) / 1000) * b.speed / PACE, at = now, moving = true;
  if (b.stopAfterM != null && m > b.stopAfterM) { m = b.stopAfterM; moving = false; }
  if (b.quietAfterM != null && m > b.quietAfterM) { at = b.joinAt + (b.quietAfterM / b.speed) * PACE * 1000; m = b.quietAfterM; } // no reception since then
  const a = along(b.path, m);
  if (a.done) {
    if (s.title !== COME && (s.kind === 'meet' || s.meeting)) return { ...base, status: 'arrived', sharing: false, pos: null, status_at: Math.min(now, b.joinAt + (length(b.path) / b.speed) * PACE * 1000) };
    moving = false;
  }
  const access = !moving && b.stopAfterM != null ? { lat: a.p[1], lon: a.p[0], name: 'Pulled over here', note: 'On the wide shoulder, plenty of room', at: now - 60_000 } : null;
  return { ...base, status: 'in', sharing: true, access, pos: { lat: a.p[1], lon: a.p[0], acc: 8, heading: a.heading, moving, at, trail: a.upto.slice(-14) } };
}
const length = (p: LonLat[]) => { let n = 0; for (let i = 1; i < p.length; i++) n += haversine(p[i - 1], p[i]); return n; };

const off = (at: LonLat, km: number, deg: number): LonLat => { const r = (deg * Math.PI) / 180; return [at[0] + (Math.sin(r) * km) / (111.32 * Math.cos((at[1] * Math.PI) / 180)), at[1] + (Math.cos(r) * km) / 111.32]; };

export const PREVIEW_PEOPLE = CAST.map(({ id, name, color }) => ({ id, name, color }));
async function cast(s: Sess, only?: string | null) {
  const here = (await getHere().catch(() => null)) ?? ([138.6, -34.93] as LonLat);
  const to: LonLat = s.meeting ? [s.meeting.lon, s.meeting.lat] : here;
  const now = Date.now(), who = s.kind === 'convoy' ? CAST : [CAST.find((b) => b.id === only) ?? CAST[0]];
  s.bots = who.map((b, i) => ({ ...b, ...(s.kind === 'convoy' ? {} : { quietAfterM: undefined, stopAfterM: undefined }), ...(s.pickup === 'host_drives' ? { marker: 'walkhat', speed: 1.4 } : s.pickup ? { marker: 'car' } : {}), path: [], bornAt: now, joinAt: now + (4000 + i * 3000) * PACE }));
  await save();
  if (s.kind === 'share') return;
  for (let i = 0; i < s.bots.length; i++) {
    // from different sides, each heading for the same place (or past you, when there isn't one)
    const from = off(to, s.pickup === 'host_drives' ? 0.5 : s.kind === 'meet' ? 3 : 2.5 + i, [40, 165, 285][i]);
    const path = await roadPath(from, s.meeting || s.title === COME ? to : off(to, 2, [220, 345, 105][i]));
    s.bots[i] = { ...s.bots[i], path, joinAt: Math.max(Date.now(), s.bots[i].joinAt) };
    await save();
  }
}

const mine = async (id: string) => { const s = (await load()).find((x) => x.id === id && x.endsAt > Date.now()); if (!s) throw new Error('live_ended'); return s; };
const photos = new Map<string, string>();
const drop = async (id: string) => { photos.delete(id); all = (await load()).filter((x) => x.id !== id); await save(); };

export const preview: Backend = {
  async create(p) {
    const now = Date.now(), kind = p.kind;
    const s: Sess = {
      id: `demo-${now}`, kind, title: p.title ?? null, createdAt: now, endsAt: now + clampMin(kind, p.minutes) * 60_000, maxEndsAt: now + LIMITS[kind].maxMin * 60_000,
      untilFinish: kind === 'share' && !!p.until_finish, meeting: p.meeting ? { ...p.meeting, at: now } : null, pickup: p.pickup ?? null, mutual: !!p.mutual, bots: [],
      me: { name: p.name, color: p.color, marker: p.marker, sharing: kind === 'share' || !!p.sharing, until: now + clampMin(kind, p.minutes) * 60_000, status: 'in', statusAt: now, access: null, pos: null },
    };
    all = [...(await load()), s];
    await save();
    cast(s, p.who).catch(() => {});
    return { id: s.id, code: 'PREVIEWPREVIEW22' };
  },
  async invite(id) { await mine(id); return 'PREVIEWPREVIEW22'; },
  async webInvite(id) { await mine(id); return { code: 'PREVIEWPREVIEW22', pin: '123456' }; },
  async peek() { throw new Error('live_link'); },
  async join() { throw new Error('live_link'); },
  async admit(id, user, yes) { const s = await mine(id); s.bots = yes ? s.bots.map((b) => (b.id === user ? { ...b, admitted: true, joinAt: Date.now() } : b)) : s.bots.filter((b) => b.id !== user); await save(); },
  async done(id) { await drop(id); },
  async sharing(id, on, minutes, marker) {
    const s = await mine(id);
    s.me = { ...s.me, marker: marker ?? s.me.marker, sharing: on, status: 'in', until: on ? Math.min(s.endsAt, Date.now() + (minutes ?? 1440) * 60_000) : null, pos: on ? s.me.pos : null, access: on ? s.me.access : null };
    await save();
  },
  async post(p) {
    const now = Date.now(), on = (await load()).filter((s) => s.endsAt > now && s.me.sharing && (s.me.until ?? 0) > now);
    for (const s of on) { s.me.pos = p; if (p.marker) s.me.marker = p.marker; }
    await save();
    return on.map((s) => s.id);
  },
  async hide() { for (const s of await load()) s.me = { ...s.me, pos: null, access: null }; await save(); },
  async read() {
    const now = Date.now();
    const live = (await load()).filter((s) => s.endsAt > now);
    if (live.length !== all!.length) { all = live; await save(); }
    return {
      now, sessions: live.map((s) => ({
        id: s.id, kind: s.kind, title: s.title, host: true, ends_at: s.endsAt, max_ends_at: s.maxEndsAt, until_finish: s.untilFinish, meeting: s.meeting, pickup: s.pickup ?? null, mutual: !!s.mutual,
        agreed: s.kind === 'meet' && !!s.meeting && !!s.bots.length && now > Math.max(s.bots[0].joinAt, s.meeting.at) + 2500 * PACE, suggestion: null,
        members: [
          { id: 'me', me: true, host: true, name: s.me.name, color: s.me.color, marker: s.me.marker, status: s.me.status, status_at: s.me.statusAt, sharing: s.me.sharing, until: s.me.until, access: s.me.access, pos: s.me.sharing ? s.me.pos : null },
          ...s.bots.filter((b) => (b.admitted || s.kind !== 'convoy' ? b.joinAt : b.bornAt + 3000) <= now).map((b) => botMember(b, s, now)),
        ],
      })),
    };
  },
  async leave(id) { await drop(id); },
  async finish() {
    all = (await load()).filter((s) => s.kind !== 'share');
    for (const s of all) if (s.kind === 'convoy' && s.me.sharing) s.me = { ...s.me, sharing: false, until: null, pos: null, status: 'finished', statusAt: Date.now() };
    await save();
  },
  async arrive(id) {
    const s = await mine(id);
    s.me = { ...s.me, sharing: false, pos: null, until: null, status: 'arrived', statusAt: Date.now() };
    if (s.kind === 'share') await drop(id); else await save();
  },
  async extend(id, minutes) { const s = await mine(id); s.endsAt = Math.min(s.maxEndsAt, s.endsAt + minutes * 60_000); if (s.me.sharing) s.me.until = s.endsAt; await save(); },
  async place(id, what, pin) { const s = await mine(id), p = pin ? { ...pin, at: Date.now() } : null; if (what === 'meeting') s.meeting = p; else if (what === 'access') s.me.access = p; await save(); },
  // held only while the app is open: the preview keeps no photo
  async spotPhoto(id, jpeg) { await mine(id); if (jpeg) photos.set(id, jpeg); else photos.delete(id); },
  async readSpotPhoto(id) { await mine(id); return photos.get(id) ?? null; },
  async block(user) { for (const s of await load()) s.bots = s.bots.filter((b) => b.id !== user); await save(); },
};
