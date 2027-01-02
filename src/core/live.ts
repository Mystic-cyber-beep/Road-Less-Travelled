import { driveMinutes } from './driveEstimate';
import { LonLat, haversine } from './geo';
import { Marker, Motion, readMarker, onFoot } from './vehicleMarkers';

/**
 * Live sharing: Share my journey, Meet Up and Convoy. The rules here are the same for the real
 * server and the on-phone preview:
 *  - nothing is shared until the person says so, for a set time, with people they can see listed;
 *  - only the latest position is held, and it is deleted the moment sharing stops;
 *  - an old position is always shown as old, with its time. It never pretends to move.
 */
export type LiveKind = 'share' | 'meet' | 'convoy';
export const KIND_LABEL: Record<LiveKind, string> = { share: 'Share my journey', meet: 'Meet Up', convoy: 'Convoy' };
export type Pickup = 'host_rides' | 'host_drives';
export type MemberStatus = 'asked' | 'in' | 'arrived' | 'finished' | 'left';

export interface LivePin { lat: number; lon: number; name: string | null; note: string | null; at: number; stamp?: number;
  /** Come and get me: metres it may be out by, how many seconds old it was when sent, and whether the battery was low */
  acc?: number; age?: number; low?: boolean }
export interface LivePos { lat: number; lon: number; acc: number | null; heading: number | null; moving: boolean; at: number; trail: LonLat[]; low?: boolean }
export interface LiveMember {
  id: string; me: boolean; host: boolean; name: string; color: string; marker: Marker;
  status: MemberStatus; sharing: boolean; until: number | null; pos: LivePos | null;
  /** when they last sent anything, kept after sharing stops so "Finished 3:42 pm" can be said (never where) */
  statusAt: number | null;
  /** the road access or meeting point this person confirmed while parked */
  access: LivePin | null;
}
export interface LiveSession {
  id: string; kind: LiveKind; title: string | null; host: boolean; endsAt: number; maxEndsAt: number;
  untilFinish: boolean; meeting: LivePin | null; members: LiveMember[];
  /** Meet Up where one is on foot and the other drives: whether the person who set it up rides or drives */
  pickup: Pickup | null;
  /** they don't know each other: only the meeting place shows until both choose to share */
  mutual: boolean;
  /** both have said yes to the place */
  agreed: boolean;
  /** another place, waiting for the other person's yes */
  suggestion: (LivePin & { mine: boolean }) | null;
}

export const MIN = 60_000;
export const LIMITS: Record<LiveKind, { maxMin: number; people: number }> = {
  share: { maxMin: 12 * 60, people: 6 }, meet: { maxMin: 6 * 60, people: 2 }, convoy: { maxMin: 12 * 60, people: 12 },
};
export type Length = { key: string; label: string; min: number; untilFinish?: boolean };
export const LENGTHS: Record<LiveKind, Length[]> = {
  share: [
    { key: 'finish', label: 'Until I finish', min: 12 * 60, untilFinish: true },
    { key: '30', label: '30 min', min: 30 }, { key: '60', label: '1 hour', min: 60 }, { key: '180', label: '3 hours', min: 180 },
  ],
  meet: [{ key: '60', label: '1 hour', min: 60 }, { key: '120', label: '2 hours', min: 120 }, { key: '240', label: '4 hours', min: 240 }],
  convoy: [{ key: '120', label: '2 hours', min: 120 }, { key: '240', label: '4 hours', min: 240 }, { key: '480', label: '8 hours', min: 480 }, { key: '720', label: '12 hours', min: 720 }],
};
/** The small trial with named people: two hours at most, whatever is chosen. The server holds to it too (supabase/livefamily/trial.sql). */
export const PILOT_MAX_MIN = 120;
export const PILOT_LENGTHS: Record<LiveKind, Length[]> = {
  share: [{ key: 'finish', label: 'Until I finish', min: PILOT_MAX_MIN, untilFinish: true }, { key: '30', label: '30 min', min: 30 }, { key: '60', label: '1 hour', min: 60 }],
  meet: [{ key: '60', label: '1 hour', min: 60 }, { key: '120', label: '2 hours', min: PILOT_MAX_MIN }],
  convoy: [{ key: '60', label: '1 hour', min: 60 }, { key: '120', label: '2 hours', min: PILOT_MAX_MIN }],
};
export const clampMin = (kind: LiveKind, min: number) => Math.max(5, Math.min(LIMITS[kind].maxMin, Math.round(Number.isFinite(min) ? min : 60)));

// ───────────────────────── how old is a position, in plain words
export type Fresh = 'live' | 'recent' | 'old';
/** The server lets go of a spot after five minutes without news, by its own clock: until a little after that, somebody may still have it. */
export const SEEN_FOR = 5 * 60_000 + 15_000;
/** Can they see where you are? Only once a position has really gone, and for as long as they may still have it. `sent`: when the last one was taken. */
export const seenNow = (me: Pick<LiveMember, 'pos'>, sent: number | undefined, now: number) => { const at = Math.max(me.pos?.at ?? 0, sent ?? 0); return at > 0 && now - at < SEEN_FOR; };
/** After Stop. `waiting`: the server hasn't heard it yet, so they may still have the last spot. */
export const stoppedSaid = (waiting: boolean) => (waiting ? 'Stopped. Your last spot goes once there’s reception, or after 5 minutes.' : 'Stopped. Nobody can see where you are.');
export function freshness(at: number, now: number): Fresh {
  const age = now - at;
  return age < 45_000 ? 'live' : age < 5 * MIN ? 'recent' : 'old';
}
export const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
export function ago(at: number, now: number): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  return s < 15 ? 'just now' : s < 60 ? `${s} sec ago` : s < 60 * 60 ? `${Math.floor(s / 60)} min ago` : clock(at);
}

export interface MemberLine { state: string; when: string | null; fresh: Fresh | null; rough: boolean }
/** What to say about someone. Refusals and never-answered look the same: "Not sharing". */
export function memberLine(m: LiveMember, now: number): MemberLine {
  if (m.status === 'asked') return { state: 'Waiting to join', when: null, fresh: null, rough: false };
  if (m.status === 'arrived') return { state: onFoot(m.marker) ? 'Arrived and waiting' : 'Arrived and parked', when: m.statusAt ? clock(m.statusAt) : null, fresh: null, rough: false };
  if (m.status === 'finished') return { state: 'Finished their drive', when: m.statusAt ? clock(m.statusAt) : null, fresh: null, rough: false };
  if (!m.sharing || !m.pos || (m.until != null && m.until <= now)) return { state: m.sharing && !m.pos ? 'Waiting for their location' : 'Not sharing', when: null, fresh: null, rough: false };
  const fresh = freshness(m.pos.at, now);
  const rough = m.pos.acc != null && m.pos.acc > 100;
  const state = fresh === 'old' ? 'Last seen here' : m.pos.moving ? (fresh === 'live' ? 'On the move' : 'Was moving') : 'Stopped';
  return { state, when: fresh === 'old' ? clock(m.pos.at) : ago(m.pos.at, now), fresh, rough };
}
/** Only what may be drawn: people sharing now, whose time hasn't run out. */
export const visible = (s: LiveSession, now: number) => (s.endsAt <= now ? [] : s.members.filter((m) => m.sharing && m.pos && (m.until == null || m.until > now)));

export function leftLabel(endsAt: number, now: number): string {
  const m = Math.ceil((endsAt - now) / MIN);
  if (m <= 0) return 'Ended';
  if (m < 60) return `${m} min left`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r} min left` : `${h} h left`;
}
/** Seen by whom, in words, for the sharing bar. */
export function sharingWith(ss: LiveSession[]): string {
  const names = [...new Set(ss.flatMap((s) => s.members.filter((m) => !m.me && m.status !== 'asked' && m.status !== 'left').map((m) => m.name)))];
  if (!names.length) return 'nobody yet';
  if (names.length <= 2) return names.join(' and ');
  return `${names.length} people`;
}

// ───────────────────────── when to send
export interface Sent { at: number; lat: number; lon: number; moving: boolean }
/** Often enough to be useful, seldom enough for the battery: about 8 s moving, 45 s when stopped. */
export function shouldSend(last: Sent | null, now: number, p: { lat: number; lon: number; moving: boolean }): boolean {
  if (!last) return true;
  const age = now - last.at;
  if (age < 4000) return false;
  if (p.moving !== last.moving) return true;
  if (p.moving) return age >= 8000 && (age >= 20_000 || haversine([last.lon, last.lat], [p.lon, p.lat]) >= 15);
  return age >= 45_000;
}

/** Near somewhere you often start or finish trips (home, work): nothing is sent from there. */
export const HIDE_M = 250;
export const nearPrivate = (p: LonLat, spots: LonLat[]) => spots.some((s) => haversine(s, p) < HIDE_M);

/** The recent trail to share, if the person chose to: only points really recorded, away from private spots. */
export function shareTrail(track: LonLat[], hidden: (p: LonLat) => boolean, maxM = 1500, maxPts = 40): LonLat[] {
  const out: LonLat[] = [];
  let m = 0;
  for (let i = track.length - 1; i >= 0 && m < maxM; i--) {
    if (hidden(track[i])) break;
    if (out.length) m += haversine(out[out.length - 1], track[i]);
    out.push(track[i]);
  }
  const every = Math.max(1, Math.ceil(out.length / maxPts));
  return out.filter((_, i) => i % every === 0).reverse().map((p) => [round5(p[0]), round5(p[1])]);
}
export const round5 = (n: number) => Math.round(n * 1e5) / 1e5;

/** Parked at the agreed spot: stopped, close, and with a position good enough to say so. */
export function hasArrived(meeting: LivePin | null, p: { lat: number; lon: number; acc: number | null }, m: Motion, now: number, within = 120, acc = 60): boolean {
  if (!meeting || m.moving || m.slowSince == null || now - m.slowSince < 45_000) return false;
  return (p.acc ?? 999) <= acc && haversine([meeting.lon, meeting.lat], [p.lon, p.lat]) <= within;
}
/**
 * How close counts as arriving by itself, or null for "wait to be told". Never before both agreed on the
 * place (asking for a pick-up from where you stand must not end your own sharing). A meet-up needs you at
 * the spot itself: parking nearby and walking the rest isn't arriving. In a pick-up only the driver
 * arrives by themselves: whoever waits on foot has a hand free to say "I'm here".
 */
export function arriveWithin(s: LiveSession): number | null {
  if (s.kind !== 'meet') return 120;
  if (!s.agreed || s.suggestion) return null;
  return s.pickup && iWalk(s) ? null : 40;
}

/** A rough "how far", straight across the map (never a promise about the road). */
export const straightLine = (a: LonLat, b: LonLat) => haversine(a, b);
/** A rough drive time from distance alone, said as "about": roads are longer than a straight line. */
export const aboutMinutes = (m: number, at?: LonLat): number => driveMinutes(m, at);

// ───────────────────────── Take me to them
export type GoTarget = { ok: true; pin: LivePin; from: 'access' | 'meeting' | 'position'; warn: string | null } | { ok: false; why: string };
/**
 * Where "Take me to them" may go. Never to a moving car. A point they confirmed while parked wins;
 * the raw position is the fallback, always with a warning, because a phone can't tell the bridge
 * from the road underneath it.
 */
export function goTo(m: LiveMember, s: LiveSession, now: number): GoTarget {
  const first = m.name.split(' ')[0];
  if (m.access && now - m.access.at < 6 * 60 * MIN && (m.status === 'arrived' || (m.sharing && m.pos && !m.pos.moving && freshness(m.pos.at, now) !== 'old')))
    return { ok: true, pin: m.access, from: 'access', warn: null };
  if (m.status === 'arrived' && s.meeting) return { ok: true, pin: s.meeting, from: 'meeting', warn: null };
  if (!m.sharing || !m.pos || (m.until != null && m.until <= now)) return { ok: false, why: `${first} isn’t sharing a location right now.` };
  if (m.pos.moving && freshness(m.pos.at, now) !== 'old') return { ok: false, why: `${first} is on the move. This works once they’ve stopped, or choose a place to meet.` };
  if (now - m.pos.at > 10 * MIN) return { ok: false, why: `The last location is from ${clock(m.pos.at)}, too old to follow. Ask ${first} where they are.` };
  if ((m.pos.acc ?? 999) > 100) return { ok: false, why: `The location is only rough (within about ${Math.round((m.pos.acc ?? 0) / 10) * 10 || 100} m). Ask ${first} to confirm a pin.` };
  return {
    ok: true, from: 'position', pin: { lat: m.pos.lat, lon: m.pos.lon, name: `${first}’s location`, note: null, at: m.pos.at },
    warn: `This is where the phone says ${first} is, within about ${Math.max(5, Math.round(m.pos.acc ?? 0))} m. It can’t tell a bridge from the road below, or which side of a divided road. Check how to reach it before you go.`,
  };
}
/** On foot in this one? A pick-up says so; otherwise the marker does. */
/** `walking`: this phone is recording a walk. It knows that before anything is sent, and near home nothing is. */
export function iWalk(s: LiveSession, walking = false): boolean {
  const me = s.members.find((m) => m.me);
  // a driver who has parked and set off on foot is walking now, whatever the plan was
  return walking || (!!me && onFoot(me.marker)) || (!!s.pickup && (s.pickup === 'host_rides') === s.host);
}
/** About how long on foot (roads and paths are longer than a straight line). */
export const aboutWalkMinutes = (m: number) => Math.max(1, Math.round((m * 1.3) / 80));

export type SpotWarning = 'home' | 'motorway' | 'no-road';
/** What to say about a chosen meeting place, from what is on the phone. Silence means "nothing known against it", never "safe". */
export function spotWarnings(p: LonLat, hidden: boolean, roads: { h: string; m: number }[] | null): SpotWarning[] {
  const out: SpotWarning[] = hidden ? ['home'] : [];
  if (!roads) return out;
  const fast = (h: string) => /^(motorway|trunk)/.test(h);
  const by = (f: (h: string) => boolean) => Math.min(Infinity, ...roads.filter((r) => f(r.h)).map((r) => r.m));
  const ordinary = by((h) => !fast(h)), big = by(fast);
  if (big <= 40 && big < ordinary) out.push('motorway');
  else if (Math.min(ordinary, big) > 150) out.push('no-road');
  return out;
}
export const SPOT_WARNING: Record<SpotWarning, string> = {
  home: 'This is close to where your trips often start or end, maybe home. A public place nearby keeps that private.',
  motorway: 'This looks closest to a main road where stopping and walking may not be safe. Pick a side street, car park or entrance.',
  'no-road': 'We don’t know of a road this close. Check that a car can get in and stop here.',
};

// ───────────────────────── links
export const LIVE_CODE = /^[A-HJ-NP-Z2-9]{16}$/;
export const cleanCode = (s: string | null | undefined) => {
  const c = String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return LIVE_CODE.test(c) ? c : null;
};
export const spacedCode = (c: string) => c.replace(/(.{4})(?=.)/g, '$1 ');
export function inviteText(kind: LiveKind, url: string, endsAt: number, meetingName?: string | null, pickup?: Pickup | null): string {
  const what = kind === 'share' ? 'I’m sharing my drive with you' : pickup === 'host_rides' ? `Can you pick me up${meetingName ? ` at ${meetingName}` : ''}?` : pickup ? `I can pick you up${meetingName ? ` at ${meetingName}` : ''}` : kind === 'meet' ? `Let’s meet${meetingName ? ` at ${meetingName}` : ' up'}` : 'Join our convoy';
  return `${what}${/\?$/.test(what) ? ' It’s on' : ' on'} Road Less Travelled. This private link ${kind === 'convoy' ? 'works' : 'works once,'} until ${clock(endsAt)}:\n${url}`;
}

// ───────────────────────── reading the server's answer
const num = (x: any): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);
/** The server's own time for a place is kept (`stamp`), so a yes can name exactly what was on the screen. */
const pin = (x: any): LivePin | null => (x && num(x.lat) != null && num(x.lon) != null ? { lat: x.lat, lon: x.lon, name: x.name ?? null, note: x.note ?? null, at: num(x.at) ?? 0,
  ...(num(x.acc) != null ? { acc: x.acc } : {}), ...(num(x.age) != null ? { age: x.age } : {}), ...(x.low === true ? { low: true } : {}) } : null);
/** `skew` = this phone's clock minus the server's, so a wrong phone clock can't make old look new. */
export function readSessions(rows: any, skew: number): LiveSession[] {
  if (!Array.isArray(rows)) return [];
  const t = (x: any) => (num(x) == null ? null : x + skew);
  const p2 = (x: any) => { const p = pin(x); return p ? { ...p, stamp: p.at, at: p.at + skew } : null; };
  return rows.filter((r) => r && typeof r.id === 'string' && ['share', 'meet', 'convoy'].includes(r.kind)).map((r) => ({
    id: r.id, kind: r.kind, title: r.title ?? null, host: !!r.host, endsAt: t(r.ends_at) ?? 0, maxEndsAt: t(r.max_ends_at) ?? 0,
    untilFinish: !!r.until_finish, meeting: p2(r.meeting),
    pickup: r.pickup === 'host_rides' || r.pickup === 'host_drives' ? r.pickup : null, mutual: !!r.mutual, agreed: !!r.agreed,
    suggestion: p2(r.suggestion) ? { ...p2(r.suggestion)!, mine: !!r.suggestion.mine } : null,
    members: (Array.isArray(r.members) ? r.members : []).map((m: any): LiveMember => ({
      id: String(m.id), me: !!m.me, host: !!m.host, name: String(m.name ?? 'Someone'), color: /^#[0-9A-Fa-f]{6}$/.test(m.color) ? m.color : '#3A86FF',
      marker: readMarker(m.marker), status: m.status, sharing: !!m.sharing, until: t(m.until), statusAt: t(m.status_at), access: p2(m.access),
      pos: pin(m.pos) ? {
        lat: m.pos.lat, lon: m.pos.lon, acc: num(m.pos.acc), heading: num(m.pos.heading), moving: !!m.pos.moving, at: t(m.pos.at) ?? 0, low: !!m.pos.low,
        trail: Array.isArray(m.pos.trail) ? m.pos.trail.filter((q: any) => Array.isArray(q) && num(q[0]) != null && num(q[1]) != null) : [],
      } : null,
    })),
  }));
}
