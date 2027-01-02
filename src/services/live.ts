import type { LocationObject } from 'expo-location';
import * as FileSystem from 'expo-file-system/legacy';
import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { bounded } from '../core/bounded';
import { LonLat, projectToSegment } from '../core/geo';
import { LiveKind, LivePin, LiveSession, Pickup, Sent, cleanCode, arriveWithin, hasArrived, nearPrivate, readSessions, shareTrail, shouldSend, SpotWarning, spotWarnings } from '../core/live';
import { EARLY_M, HiddenArea, hiddenAreas, inHidden } from '../core/hiddenArea';
import { Motion, Travel, TravelState, markerFor, stepMotion, stepTravel, travelMarker } from '../core/vehicleMarkers';
import { LIVE_TEST } from '../config/liveTest';
import { LIVE_MARK, LIVE_PILOT, LIVE_REAL } from '../config/release';
import { kvGet, kvSet } from '../data/db';
import { store } from '../state/store';
import { myPrivateSpots } from './gems';
import { note } from './incidents';
import { preview } from './livePreview';
import { liveClient, liveSignedIn, thisPhone, loadTester, testerName, testerSignIn, testerSignOut } from './liveServer';
import { look } from './mapLook';
import { ownPlaces, setOwnPlace } from './ownPlaces';
import { onAccountChange } from '../state/accountChange';

/**
 * Live sharing on the phone. Three promises shape this file:
 *  1. It can never slow, stop or change a recording. The recorder hands over its fixes and carries
 *     on; everything here runs afterwards, with time limits, and failures are only shown.
 *  2. Only the newest position is ever sent. With no reception nothing is queued: when it returns,
 *     the current position goes out, and only if the same session is still running.
 *  3. Stop means stop: this phone stops sending at that moment, even before the server answers.
 *  4. It sends only for what was started, joined or switched on here, by a press on this phone.
 */
export interface Card { name: string; color: string; marker: string }
export interface NewSession { kind: LiveKind; minutes: number; pickup?: Pickup | null; mutual?: boolean; until_finish?: boolean; title?: string | null; sharing?: boolean; meeting?: { lat: number; lon: number; name?: string | null; note?: string | null } | null; /** in the preview: which made-up person comes */ who?: string | null }
export interface Peek { kind: LiveKind; pickup: Pickup | null; from: string; title: string | null; endsAt: number; people: number; mine: boolean }
export interface Backend {
  create(p: NewSession & Card): Promise<{ id: string; code: string }>;
  invite(id: string): Promise<string>;
  webInvite(id: string): Promise<{ code: string; pin: string }>;
  peek(code: string): Promise<any>;
  join(code: string, me: Card): Promise<string>;
  admit(id: string, user: string, yes: boolean): Promise<void>;
  sharing(id: string, on: boolean, minutes?: number, marker?: string): Promise<void>;
  done(id: string): Promise<void>;
  post(p: any): Promise<string[]>;
  read(): Promise<{ now: number; sessions: any[] }>;
  /** somewhere private: gone from everybody's map until the next position. Sharing stays on */
  hide(): Promise<void>;
  leave(id: string, end: boolean): Promise<void>;
  finish(): Promise<void>;
  arrive(id: string): Promise<void>;
  extend(id: string, minutes: number): Promise<void>;
  place(id: string, what: 'meeting' | 'access' | 'agree' | 'decline', pin: { lat: number; lon: number; name?: string | null; note?: string | null; at?: number; acc?: number; age?: number; low?: boolean } | null): Promise<void>;
  /** Come and get me: one small photo of what is around you (JPEG as text), gone when it ends */
  spotPhoto(id: string, jpeg: string | null): Promise<void>;
  readSpotPhoto(id: string): Promise<string | null>;
  block(user: string, reason?: string): Promise<void>;
}

export type Mode = 'preview' | 'server';
export interface LiveState {
  mode: Mode; adult: boolean; sessions: LiveSession[]; readAt: number | null; offline: boolean;
  /** invitations made on this phone, by session */
  codes: Record<string, string>;
  /** nothing sent right now because you are near somewhere private (home, work) */
  hidden: boolean;
  /** sharing ended by itself because you came near somewhere private. Said on this phone only, until it is read or sharing starts again */
  endedNear: boolean;
  sentAt: number | null;
  /** when the server last took this phone's position, by session: nobody sees anything before that */
  shown: Record<string, number>;
  showTrail: boolean;
  tellBattery: boolean;
  /** driving, on foot, or not sure, as the people you share with see it */
  travel: Travel;
  /** this phone has been told where home is, so it can keep quiet there. Asked for in the trial: a new phone hasn't learned it from trips yet */
  home: boolean;
  /** stops this phone still has to tell the server about */
  stopping: boolean;
  /** in a private live-test build: the made-up name signed in to the test server */
  tester: string | null;
}
const EMPTY: LiveState = { mode: 'preview', adult: false, sessions: [], readAt: null, offline: false, codes: {}, hidden: false, endedNear: false, sentAt: null, shown: {}, showTrail: false, tellBattery: false, travel: 'drive', home: false, stopping: false, tester: null };
let state = EMPTY;
const subs = new Set<() => void>();
function set(p: Partial<LiveState>) { state = { ...state, ...p }; subs.forEach((f) => f()); }
export const liveState = () => state;
export const useLive = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, liveState, liveState);

// ───────────────────────── what survives closing the app: which session, never a position
interface Kept { /** what was started, joined or switched on here: this phone sends for nothing else */ own?: string[]; /** which server this belongs to: a session on the test server is never mentioned to another */ on?: string | null; mode: Mode; codes: Record<string, string>; sharing: string[]; showTrail: boolean; tellBattery?: boolean; /** LiveState.endedNear */ near?: boolean; stops: Stop[];
  /** agreed meeting places, so they still show with no reception after the app was closed. A chosen place, never a position. */
  places?: KeptPlace[] }
interface KeptPlace { id: string; kind: LiveKind; title: string | null; host: boolean; endsAt: number; meeting: LivePin; pickup: Pickup | null }
type Stop = { do: 'off' | 'leave' | 'end' | 'finish'; id?: string; mode: Mode };
const KEY = 'live:kept', HERE = LIVE_TEST?.url ?? null;
const NOTHING: Kept = { mode: 'preview', codes: {}, sharing: [], showTrail: false, stops: [] };
let kept = NOTHING;
let loading: Promise<void> | null = null;
/** Signing out has stopped all of it; what the server couldn't be told waits for the one it is about. */
onAccountChange(async () => {
  if (again) { clearTimeout(again); again = null; }
  await flushing?.catch(() => {});
  kept = NOTHING; state = EMPTY; loading = null; checkedAt = 0; last = null; recent = []; spots = null; areas = null; told = false; early = null; lookedAt = 0; motion = null; travel = null; travelOf = null;
  await loadLive();
});
export function loadLive(): Promise<void> {
  loading ??= (async () => {
    const was = await kvGet<Partial<Kept>>(KEY, {});
    if ((was.on ?? null) === HERE) kept = { ...kept, ...was };
    else await kvSet(KEY, (kept = { ...kept, on: HERE })); // the build changed servers: start clean. What was shared there ends there by itself
    if (!LIVE_REAL && kept.mode === 'server') // the trial's version was here before, and this one may not share: everything it was in is left
      await keep({ mode: 'preview', codes: {}, sharing: [], own: [], places: [], stops: [...kept.stops, ...(kept.own ?? kept.sharing).map((id): Stop => ({ do: 'leave', id, mode: 'server' }))] });
    await endedBefore();
    set({ home: !!(await ownPlaces()).home, tester: await loadTester(), mode: kept.mode, codes: kept.codes, showTrail: kept.showTrail, tellBattery: !!kept.tellBattery, endedNear: !!kept.near, sessions: state.sessions.length ? state.sessions : fromKept(), adult: await kvGet('live:adult', false), stopping: kept.stops.length > 0 });
  })().catch(() => { loading = null; });
  return loading;
}
/** Before the server has answered: the places you agreed to meet at, and nobody's position. */
function fromKept(): LiveSession[] {
  const now = Date.now(), c = card();
  return (kept.places ?? []).filter((p) => p.endsAt > now && !kept.stops.some((x) => x.id === p.id && x.do !== 'off')).map((p) => ({
    ...p, maxEndsAt: p.endsAt, untilFinish: false, mutual: false, agreed: false, suggestion: null,
    members: [{ id: 'me', me: true, host: p.host, ...c, marker: markerFor(look(), store.get().recording?.activity), status: 'in', sharing: kept.sharing.includes(p.id), until: null, pos: null, statusAt: null, access: null }],
  }));
}
let saving: Promise<void> = Promise.resolve();
/** Counts at once here; on the phone one after the other, always the newest, so an older one can't land last. */
function keep(p: Partial<Kept>): Promise<void> { kept = { ...kept, ...p, on: HERE }; saving = saving.catch(() => {}).then(() => kvSet(KEY, kept)); return saving; }
/**
 * Something else can hold up the database just as sharing is stopped. A small file then says which sessions have ended (never
 * where anyone is), so they aren't picked up again if the phone closes the app meanwhile. If the phone's storage as a whole is
 * what is stuck, this can't be saved either: then only the server, told at once, or the session's own time limit ends it.
 */
interface Ended { on: string | null; ended: { ids: string[]; stop: Stop }[] }
let unsaved: Ended['ended'] = []; // stops the database doesn't have yet: the file holds them all
let noting: Promise<unknown> = Promise.resolve();
const ENDED = `${FileSystem.documentDirectory}live-ended.json`;
/** Brings the file up to date, one time after the other. */
const noteEnded = () => (noting = noting.then(() => bounded(() => (unsaved.length ? FileSystem.writeAsStringAsync(ENDED, JSON.stringify({ on: HERE, ended: unsaved } satisfies Ended)) : FileSystem.deleteAsync(ENDED, { idempotent: true })), 5000)));
const nowSaved = (had: Ended['ended']) => { unsaved = unsaved.filter((x) => !had.includes(x)); return noteEnded(); };
async function endedBefore() {
  const r = await bounded(async () => ((await FileSystem.getInfoAsync(ENDED)).exists ? (JSON.parse(await FileSystem.readAsStringAsync(ENDED)) as Ended) : null), 2000), e = r.state === 'done' ? r.value : null;
  if (r.state === 'late') return;
  const still = (e?.on === HERE && Array.isArray(e.ended) ? e.ended : []).filter((x) => kept.sharing.some((id) => x.ids.includes(id))), ids = still.flatMap((x) => x.ids);
  unsaved = [...still, ...unsaved];
  if (still.length) keep({ sharing: kept.sharing.filter((id) => !ids.includes(id)), stops: [...kept.stops, ...still.map((x) => x.stop)] }).then(() => nowSaved(still), () => {});
  else if (e || r.state === 'failed') noteEnded();
}

// ───────────────────────── the server
const LIMIT = 12_000;
async function rpc(fn: string, args: Record<string, unknown> = {}): Promise<any> {
  const r = await bounded(async () => {
    const sb = await liveClient();
    if (!sb) throw new Error('live_signed_out');
    const ask = sb.rpc(fn, args).setHeader('x-rlt-device', await thisPhone());
    const { data, error } = await (LIVE_PILOT ? ask.setHeader('x-rlt-live', LIVE_MARK) : ask);
    if (error) throw new Error(error.message || 'network');
    return data;
  }, LIMIT);
  if (r.state === 'done') return r.value;
  throw r.state === 'failed' ? r.error : new Error('network');
}
/** Everything that may ever be in a message to the server, by name: what isn't here doesn't leave the phone. */
export const MAY_SEND = {
  create: ['kind', 'minutes', 'pickup', 'mutual', 'until_finish', 'title', 'sharing', 'meeting', 'name', 'color', 'marker'],
  join: ['name', 'color', 'marker'],
  post: ['lat', 'lon', 'acc', 'heading', 'moving', 'at', 'marker', 'low', 'trail'],
  pin: ['lat', 'lon', 'name', 'note', 'at', 'acc', 'age', 'low'],
} as const;
const only = (what: keyof typeof MAY_SEND, p: any) => p && Object.fromEntries(MAY_SEND[what].filter((k) => p[k] !== undefined).map((k) => [k, p[k]]));
const server: Backend = {
  create: (p) => rpc('live_create', { p: only('create', { ...p, meeting: p.meeting && only('pin', p.meeting) }) }),
  invite: (id) => rpc('live_invite', { p_session: id }),
  webInvite: (id) => rpc('live_web_invite', { p_session: id }),
  peek: (code) => rpc('live_peek', { p_code: code }),
  join: (code, p) => rpc('live_join', { p_code: code, p: only('join', p) }),
  admit: (id, user, yes) => rpc('live_admit', { p_session: id, p_user: user, p_yes: yes }),
  sharing: (id, on, minutes, marker) => rpc('live_sharing', { p_session: id, p_on: on, p_minutes: minutes ?? null, p_marker: marker ?? null }),
  done: (id) => rpc('live_done', { p_session: id }),
  post: (p) => rpc('live_post', { p: only('post', p) }),
  hide: () => rpc('live_hide'),
  read: () => rpc('live_read'),
  leave: (id, end) => rpc('live_leave', { p_session: id, p_end: end }),
  finish: () => rpc('live_finish'),
  arrive: (id) => rpc('live_arrive', { p_session: id }),
  extend: (id, minutes) => rpc('live_extend', { p_session: id, p_minutes: minutes }),
  place: (id, what, pin) => rpc('live_place', { p_session: id, p_what: what, p_pin: only('pin', pin) }),
  spotPhoto: (id, jpeg) => rpc('live_spot_photo', { p_session: id, p_jpeg: jpeg }),
  readSpotPhoto: (id) => rpc('live_spot_photo_read', { p_session: id }),
  block: (user, reason) => rpc('live_block', { p_user: user, p_reason: reason ?? null }),
};
const via = (mode: Mode): Backend => (mode === 'server' ? server : preview);
const api = () => via(state.mode);

let checkedAt = 0;
/** In the trial it is switched on while people stand there waiting: a phone that heard "off" asks again soon. */
const ASK_AGAIN = () => (LIVE_PILOT && state.mode === 'preview' ? 10_000 : 10 * 60_000);
/** Is live sharing switched on at the server? Until the owner switches it on, and in every build that isn't made for it, the preview is used. */
export async function checkLive(force = false): Promise<Mode> {
  await loadLive();
  if (!LIVE_REAL) { if (kept.stops.length) flushStops().catch(() => {}); return state.mode; }
  if (kept.sharing.length && !force) return state.mode; // never changes under a running session
  if (!liveSignedIn()) { if (state.mode !== 'preview') { await keep({ mode: 'preview' }); set({ mode: 'preview' }); } return 'preview'; }
  if (!force && Date.now() - checkedAt < ASK_AGAIN()) return state.mode;
  try {
    const r = await rpc('live_ready');
    checkedAt = Date.now();
    const mode: Mode = r?.enabled ? 'server' : 'preview';
    if (mode !== state.mode) set({ sessions: [], codes: {} });
    await keep({ mode });
    set({ mode, ...(r?.enabled ? { adult: !!r.adult } : {}) });
  } catch (e: any) {
    // the server has never heard of it (not installed): the preview. No answer at all: stay as we were.
    if (!isNetwork(e)) { checkedAt = Date.now(); await keep({ mode: 'preview' }); set({ mode: 'preview' }); }
  }
  return state.mode;
}
export const isNetwork = (e: any) => /network|fetch|abort|timeout|timed out|socket|ECONN|5\d\d/i.test(String(e?.message ?? e));

export async function confirmAdult() {
  if (state.mode === 'server') await rpc('live_adult');
  await kvSet('live:adult', true);
  set({ adult: true });
}

/** Private live-test builds only: the test server's own sign-in. It never touches the family account or backup. */
export async function signInTester(name: string, password: string) {
  await testerSignIn(name, password);
  set({ tester: testerName() });
  if ((await checkLive(true)) !== 'server') throw new Error('live_off');
}
export async function signOutTester() {
  await stopAll(); // nobody is left able to see you
  if (kept.stops.length) throw new Error('network'); // the server hasn't heard the stop yet, and only this sign-in can tell it
  await testerSignOut();
  await keep({ mode: 'preview', codes: {}, sharing: [], places: [] });
  set({ tester: null, mode: 'preview', sessions: [], codes: {} });
}

/** What went wrong, in plain words. */
export function liveProblem(e: any): string {
  const m = String(e?.message ?? e);
  if (/live_link/.test(m)) return 'This invitation isn’t valid any more. Links are private, work once and run out. Ask for a new one.';
  if (/live_full/.test(m)) return 'This one is full.';
  if (/live_changed/.test(m)) return 'The place was changed just now. Have another look.';
  if (/live_ended/.test(m)) return 'This has already ended.';
  if (/live_stopped/.test(m)) return 'You pressed Stop, so it wasn’t started.';
  if (/live_limit/.test(m)) return 'You already have a few of these running. End one first.';
  if (/live_adults_only/.test(m)) return 'Live sharing is only for people 18 or over for now.';
  if (/live_wrong_sign_in/.test(m)) return 'That test name or password isn’t right.';
  if (LIVE_TEST && /live_signed_out|permission denied|JWT/.test(m)) return 'Sign in to the live test first (Profile → My people).';
  if (/live_signed_out/.test(m)) return 'Sign in first (Profile → Account and privacy).';
  if (/live_near_home/.test(m)) return 'That’s close to home. Choose somewhere public.';
  if (/live_home/.test(m)) return 'Say where home is first, so nobody sees you near it.';
  if (/live_unsure/.test(m)) return 'We can’t tell yet if that’s near home. Try again in a moment.';
  if (/live_device/.test(m)) return 'This phone couldn’t get ready to share. Close the app and try again.';
  if (LIVE_PILOT && /live_off/.test(m)) return 'Live sharing isn’t on for you just now.';
  if (/live_off/.test(m)) return 'Live sharing isn’t switched on yet.';
  if (/live_start_near/.test(m)) return 'You’re near home, or somewhere you often stop. Start once you’re further away.';
  if (/live_where/.test(m)) return 'This phone can’t tell where it is yet. Try again in the open.';
  return 'No answer. Check your reception and try again.';
}

const card = (): Card => {
  const s = store.get();
  return { name: (LIVE_TEST ? testerName() ?? 'A tester' : s.me.name || 'A friend').slice(0, 40), // a live test never sends a real name
    color: s.me.color, marker: markerFor(look(), s.recording?.activity) };
};

// ───────────────────────── reading
let reading: Promise<void> | null = null;
export function refreshLiveSessions(): Promise<void> {
  reading ??= (async () => {
    await loadLive();
    const mode = state.mode; let was = changes;
    try {
      let r = await via(mode).read();
      // asked before something was stopped: that answer would bring it back
      for (let i = 0; i < 3 && was !== changes && mode === state.mode; i++) { was = changes; r = await via(mode).read(); }
      if (mode !== state.mode || was !== changes) return;
      const sent = Date.now();
      let sessions = readSessions(r.sessions, sent - Number(r.now));
      // a stop pressed here counts at once, whatever the server still says
      sessions = sessions.filter((s) => !kept.stops.some((x) => x.id === s.id && x.do !== 'off'))
        .map((s) => (kept.stops.some((x) => x.id === s.id || (x.do === 'finish' && s.kind !== 'meet')) ? { ...s, members: s.members.map((m) => (m.me ? { ...m, sharing: false, pos: null } : m)) } : s));
      await reconcile(sessions);
      if (was !== changes) return; // stopped while that was being saved
      set({ sessions, readAt: Date.now(), offline: false });
    } catch (e) {
      if (isNetwork(e)) set({ offline: true });
      else { await keep({ sharing: [], places: [] }); set({ sessions: [], offline: false }); }
    }
  })().finally(() => { reading = null; });
  return reading;
}
/** This phone sends only for sessions where the person's own sharing is on right now. */
async function reconcile(sessions: LiveSession[]) {
  const mine = (id: string) => state.mode === 'preview' || !!kept.own?.includes(id);
  const sharing = sessions.filter((s) => mine(s.id) && s.members.some((m) => m.me && m.sharing)).map((s) => s.id);
  const own = kept.own?.filter((id) => sessions.some((s) => s.id === id)), saves: Promise<void>[] = []; // all of it is put away at once: Stop pressed half-way would be undone by the rest
  if (own && own.length !== kept.own!.length) saves.push(keep({ own }));
  const codes = Object.fromEntries(Object.entries(kept.codes).filter(([id]) => sessions.some((s) => s.id === id)));
  if (sharing.join() !== kept.sharing.join() || Object.keys(codes).length !== Object.keys(kept.codes).length) { saves.push(keep({ sharing, codes })); set({ codes }); }
  const places = sessions.flatMap((s): KeptPlace[] => (s.meeting ? [{ id: s.id, kind: s.kind, title: s.title, host: s.host, endsAt: s.endsAt, meeting: s.meeting, pickup: s.pickup }] : []));
  if (JSON.stringify(places) !== JSON.stringify(kept.places ?? [])) saves.push(keep({ places }));
  if (!sharing.length) { last = null; if (state.hidden || state.sentAt) set({ hidden: false, sentAt: null, shown: {} }); }
  await Promise.all(saves);
}

// ───────────────────────── sending
let motion: Motion | null = null;
let travel: TravelState | null = null, travelOf: string | null = null;
let last: Sent | null = null;
let busy = false;
let spots: { at: number; list: LonLat[] } | null = null;
let recent: LonLat[] = [];
/** Where trips often start or end, and the home and work they have told this phone about. */
async function privateSpots(): Promise<LonLat[] | null> {
  const own = await ownPlaces(), found = await usualSpots();
  if (!!own.home !== state.home) set({ home: !!own.home });
  return found && [...Object.values(own).flatMap((p) => (p ? [p.lonlat] : [])), ...found];
}
async function usualSpots(): Promise<LonLat[] | null> {
  if (spots && Date.now() - spots.at < 15 * 60_000) return spots.list;
  const r = await bounded(() => myPrivateSpots(), 5000);
  if (r.state === 'done') spots = { at: Date.now(), list: r.value };
  return spots?.list ?? null; // unknown yet: nothing is sent until it is known
}
/** With people on the other end of it, the area nobody is shown in gives nothing away (core/hiddenArea.ts). The preview and the practice phones, where nobody is, keep the plain distance. */
export const AREAS = LIVE_PILOT || LIVE_TEST != null;
const QUIET = 'live:quiet';
let areas: HiddenArea[] | null = null;
const chance = () => (require('expo-crypto') as typeof import('expo-crypto')).getRandomBytes(4).reduce((n, b) => (n + b) / 256, 0);
/** How much before the edge this time's sharing ends. */
let early: number | null = null;
async function hiddenIn(list: LonLat[]): Promise<(p: LonLat, acc: number | null) => boolean> {
  if (!AREAS) return (p) => nearPrivate(p, list);
  const had = (areas ??= await kvGet<HiddenArea[]>(QUIET, []));
  const { all, now } = hiddenAreas(list, had, chance);
  if (all.length !== had.length) { await kvSet(QUIET, all); areas = all; } // kept first: one used and then forgotten would be made again, differently
  return (p, acc) => inHidden(p, acc, now);
}
/** Is this somewhere private? `null`: not known, and then it is treated as if it were. */
async function isHidden(p: LonLat, acc: number | null): Promise<boolean | null> {
  try { const list = await privateSpots(); return list && (await hiddenIn(list))(p, acc); } catch { return null; }
}
/** Nobody has this phone's position any more: so says the server. Until it does, it is asked again. */
let told = false, hideAgain: ReturnType<typeof setTimeout> | null = null;
async function hideNow() {
  if (!state.hidden) set({ hidden: true });
  if (told || hideAgain || !kept.sharing.length) return;
  try { await via(state.mode).hide(); told = true; set({ shown: {} }); }
  catch (e) { if (isNetwork(e)) { set({ offline: true }); hideAgain = setTimeout(() => { hideAgain = null; if (state.hidden && !busy) hideNow().catch(() => {}); }, 10_000); } else await refreshLiveSessions(); }
}
/**
 * Somewhere private: with people on the other end, sharing ends, as if Stop had been pressed, and doesn't come back by itself.
 * They are told no more than that. An area nobody leaves or comes back to on the map says less than one somebody does.
 */
async function endNear() {
  lookedAt = 0; set({ endedNear: true }); keep({ near: true }).catch(() => {});
  const kind = (id: string) => state.sessions.find((s) => s.id === id)?.kind;
  if (kept.sharing.some((id) => !kind(id))) await bounded(() => refreshLiveSessions(), 5000); // the app was closed: which kind is it?
  await Promise.all(kept.sharing.map((id) => stop({ do: kind(id) === 'share' ? 'end' : 'off', id, mode: state.mode })));
}
export const readEndedNear = () => { set({ endedNear: false }); keep({ near: false }).catch(() => {}); };
/** Before anything is started (a recording too): may this phone share from where it is? Not near somewhere private, and not when that can't be told. */
export async function mayStart(): Promise<void> {
  await homeFirst();
  if (!AREAS || Date.now() - lookedAt < 20_000) return; // (and every position is looked at again once it is on)
  const p = await whereIAm(); if (!p) throw new Error('live_where');
  const near = await isHidden(p, 100 + EARLY_M);
  if (near !== false) throw new Error(near ? 'live_start_near' : 'live_unsure');
  lookedAt = Date.now(); if (!kept.sharing.length) early = null;
  if (state.endedNear) readEndedNear();
}
/**
 * A phone standing still may give no new reading for minutes (an iPhone above all), and those of the moment Share was pressed came before
 * there was anybody to send them to. So while somebody is meant to see this phone and has had nothing lately, it is asked where it is.
 * What it says goes the same way as every other reading, past the same checks for home and for Stop.
 */
const LATELY = 90_000;
let asking = false, wake: (() => void) | null = null;
export async function stayShown(atOnce = false) {
  if (asking) { if (atOnce) wake?.(); return; }
  asking = true;
  try {
    const due = () => !finishing && kept.sharing.some((id) => Date.now() - (state.shown[id] ?? 0) > LATELY);
    for (let n = 0; due(); n++) {
      const L = require('expo-location') as typeof import('expo-location');
      const r = await bounded(async () => ((await L.getForegroundPermissionsAsync()).granted ? L.getCurrentPositionAsync({ accuracy: L.Accuracy.High, mayShowUserSettingsDialog: false }) : null), 20_000);
      if (r.state === 'done' && r.value && due()) await take([r.value]);
      if (due()) await new Promise<void>((ok) => { const t = setTimeout(ok, n < 12 ? 3000 : 30_000); wake = () => { clearTimeout(t); n = 0; ok(); }; });
      wake = null;
    }
  } catch {} finally { asking = false; }
}
let lookedAt = 0;
export const forgetPrivateSpots = () => { spots = null; };

/** Called with every batch the recorder has already saved. Never awaited by it, and never throws. */
export function onRecordedFixes(locations: LocationObject[]) {
  take(locations).catch(() => {});
}
async function take(locations: LocationObject[]) {
  await loadLive();
  if (finishing) return; // Finish has been pressed
  if (kept.stops.length) flushStops().catch(() => {});
  if (!kept.sharing.length) { recent = []; travel = null; return; }
  for (const l of locations) {
    const c = l.coords;
    const f = { t: l.timestamp, lat: c.latitude, lon: c.longitude, speed: c.speed ?? null, heading: c.heading ?? null, acc: c.accuracy ?? null };
    motion = stepMotion(motion, f);
    // waiting to be picked up counts as on foot, even with a drive still recording, until it really moves off
    const riding = state.sessions.some((s) => kept.sharing.includes(s.id) && !!s.pickup && (s.pickup === 'host_rides') === s.host);
    const began = riding || store.get().recording?.activity === 'walk' ? 'walk' as const : 'drive' as const, id = `${store.get().recording?.journeyId ?? ''}${riding ? '+ride' : ''}`;
    if (id !== travelOf) { travel = null; travelOf = id; } // a new recording says plainly what it is
    travel = stepTravel(travel, f, began);
    if (travel.as !== state.travel) set({ travel: travel.as });
    if ((c.accuracy ?? 999) <= 50) recent = [...recent.slice(-300), [c.longitude, c.latitude]];
  }
  const l = locations[locations.length - 1], now = Date.now();
  if (!l || !motion || now - l.timestamp > 2 * 60_000) return; // a late, old batch is not where you are
  const here = { lat: l.coords.latitude, lon: l.coords.longitude, acc: l.coords.accuracy ?? null };
  if (busy) return;
  busy = true;
  try {
    // looked at with every position, not only when one is due: the last one must go as soon as it is somewhere private
    const quiet = await isHidden([here.lon, here.lat], AREAS ? (here.acc ?? 100) + (early ??= chance() * EARLY_M) : here.acc);
    if (quiet && AREAS) { await endNear(); return; }
    if (quiet !== false || (LIVE_PILOT && !state.home)) { await hideNow(); return; }
    if (!shouldSend(last, now, { ...here, moving: motion.moving })) return;
    const mode = state.mode;
    const p = {
      lat: here.lat, lon: here.lon, acc: here.acc == null ? null : Math.round(here.acc), heading: motion.heading, moving: motion.moving, at: l.timestamp, marker: travelMarker(look(), travel?.as ?? 'drive'),
      ...((await batteryLow()) ? { low: true } : {}),
      ...(state.showTrail && !LIVE_PILOT /* never in the trial */ ? { trail: await trailNow() } : {}),
    };
    // what goes, goes to everything the server thinks is shared: so it hears of a Stop first, and until it has, nothing goes
    if (kept.stops.length) { await flushStops().catch(() => {}); if (kept.stops.length) return; }
    if (finishing || !kept.sharing.length) return; // stopped while we were checking
    told = false;
    const on = await via(mode).post(p);
    last = { at: now, lat: here.lat, lon: here.lon, moving: motion.moving };
    set({ offline: false, hidden: false, sentAt: Date.now(), shown: Object.fromEntries(on.filter((id) => kept.sharing.includes(id)).map((id) => [id, Date.now()])) });
    if (kept.sharing.some((id) => !on.includes(id))) await refreshLiveSessions(); // one of them ended or ran out
    // stopped for a while: with the screen locked this phone hasn't heard whether the place was agreed or moved
    if (!motion.moving && motion.slowSince != null && now - motion.slowSince >= 45_000 && state.sessions.some((s) => s.kind === 'meet' && on.includes(s.id))) await refreshLiveSessions();
    for (const s of state.sessions) { const near = arriveWithin(s); if (near && on.includes(s.id) && kept.sharing.includes(s.id) && hasArrived(s.meeting, here, motion, now, near, s.kind === 'meet' ? 30 : 60)) await arrive(s.id).catch(() => {}); }
  } catch (e) {
    last = { at: now - 2000, lat: here.lat, lon: here.lon, moving: motion.moving }; // try again soon, not at every fix
    if (isNetwork(e)) set({ offline: true });
    else await refreshLiveSessions();
  } finally { busy = false; }
}

async function trailNow() { const list = await privateSpots(), hidden = list && (await hiddenIn(list)); return hidden ? shareTrail(recent, (p) => hidden(p, 0)) : []; }

let finishing = 0, byFinish = false;
/** Did the last press of Finish end any sharing? */
export const finishEndedSharing = () => byFinish;
/** Finish was pressed (`byPerson`: sharing ends, at once), or a recording has ended by itself: that only ends "until I finish". */
export async function onRecordingFinished(byPerson: boolean) {
  if (byPerson) { finishing++; byFinish = false; }
  try { await loadLive(); } finally { if (byPerson) finishing--; }
  recent = [];
  if (!kept.sharing.length) return;
  if (byPerson) return stop({ do: 'finish', mode: state.mode });
  if (!state.sessions.length) await refreshLiveSessions(); // the app was closed: which kind is it?
  for (const s of state.sessions) if (s.untilFinish && s.host) await stop({ do: 'end', id: s.id, mode: state.mode });
}

// ───────────────────────── stopping: at once here, and told to the server until it has heard
let changes = 0;
/** Told of every press of Stop as it is pressed (`null`: of all of it), for whatever goes on by itself beside this. */
const hears = new Set<(id: string | null, all: boolean) => Promise<void> | void>();
export const onStop = (f: (id: string | null, all: boolean) => Promise<void> | void) => { hears.add(f); };
let pressed = 0, finished = 0; const pressedFor = new Map<string, number>();
/** Something is being switched on: has Stop been pressed for it since? */
function begins(id: string | null, kind?: LiveKind) { const n = () => `${pressed} ${id ? pressedFor.get(id) ?? 0 : 0} ${kind === 'meet' ? 0 : finished}`, was = n(); return { over: () => n() !== was }; }
const stoppedFirst = () => new Error('live_stopped');
async function stop(s: Stop) {
  changes++;
  if (s.id) { pressedFor.set(s.id, (pressedFor.get(s.id) ?? 0) + 1); for (const f of hears) Promise.resolve(f(s.id, s.do !== 'off')).catch(() => {}); } else finished++;
  const gone = (x: LiveSession) => s.do === 'finish' ? x.kind === 'share' : s.do !== 'off' && x.id === s.id;
  const quiet = (x: LiveSession) => (s.do === 'finish' ? x.kind !== 'meet' : x.id === s.id);
  const known = new Map(state.sessions.map((x) => [x.id, x]));
  const sharing = kept.sharing.filter((id) => { const x = known.get(id); return x ? !(gone(x) || quiet(x)) : s.do !== 'finish' && id !== s.id; });
  set({ stopping: true, sessions: state.sessions.filter((x) => !gone(x)).map((x) => (quiet(x) ? { ...x, members: x.members.map((m) => (m.me ? { ...m, sharing: false, pos: null, access: null, ...(s.do === 'finish' ? { status: 'finished' as const, statusAt: Date.now() } : {}) } : m)) } : x)) });
  set({ shown: Object.fromEntries(Object.entries(state.shown).filter(([id]) => sharing.includes(id))) });
  if (!sharing.length) { last = null; set({ hidden: false, sentAt: null }); }
  const ids = kept.sharing.filter((id) => !sharing.includes(id)), saved = keep({ sharing, stops: [...kept.stops, s] }), told = flushStops(); // the server isn't kept waiting for this phone's storage
  told.catch(() => {});
  if (ids.length) {
    if (s.do === 'finish') byFinish = true;
    unsaved = [...unsaved, { ids, stop: s }];
    const had = unsaved;
    if ((await bounded(saved, 300)).state === 'done') { unsaved = unsaved.filter((x) => !had.includes(x)); if (had.length > 1) noteEnded(); }
    else { noteEnded(); saved.then(() => nowSaved(had), () => {}); }
  }
  await saved; await told; await saving;
}
let flushing: Promise<void> | null = null;
let again: ReturnType<typeof setTimeout> | null = null;
function flushStops(): Promise<void> {
  flushing ??= (async () => {
    while (kept.stops.length) {
      const s = kept.stops[0], b = via(s.mode);
      try {
        if (s.do === 'finish') await b.finish();
        else if (s.do === 'off') await b.sharing(s.id!, false);
        else await b.leave(s.id!, s.do === 'end');
      } catch (e) {
        if (isNetwork(e)) {
          set({ offline: true });
          note('live-stop-waiting');
          if (!again) again = setTimeout(() => { again = null; flushStops().catch(() => {}); }, 15_000);
          return;
        }
        // already ended or signed out: nothing left to stop
      }
      changes++;
      keep({ stops: kept.stops.slice(1) }).catch(() => {});
    }
    set({ stopping: false });
  })().finally(() => { flushing = null; });
  return flushing;
}
export const stopSharing = (id: string) => stop({ do: 'off', id, mode: state.mode });
export const leaveSession = (id: string) => stop({ do: 'leave', id, mode: state.mode });
export const endSession = (id: string) => stop({ do: 'end', id, mode: state.mode });
/** The one big Stop: everything you are sharing, everywhere. */
export async function stopAll() {
  pressed++; changes++;
  const others = [...hears].map((f) => f(null, false));
  const on = state.sessions.filter((s) => s.members.some((m) => m.me && m.sharing)), unread = kept.sharing.filter((id) => !state.sessions.some((s) => s.id === id));
  // all at once: with a slow answer to the first, the next would still be shared
  await Promise.all([...others, ...on.map((s) => (s.kind === 'share' ? endSession(s.id) : stopSharing(s.id))), ...unread.map(stopSharing)]);
}

// ───────────────────────── doing things
/** The trial: nobody shares until this phone knows where home is, and nobody is asked to meet there. */
async function homeFirst() { if (LIVE_PILOT && !(await ownPlaces()).home) { set({ home: false }); throw new Error('live_home'); } }
async function notHome(p: { lat: number; lon: number } | null | undefined) {
  if (!LIVE_PILOT || !p) return;
  await homeFirst();
  const hidden = await isHidden([p.lon, p.lat], 0);
  if (hidden !== false) throw new Error(hidden ? 'live_near_home' : 'live_unsure');
}
/** Home, kept where "take me home" keeps it: on this phone only. */
export async function setLiveHome(lonlat: LonLat, detail = '') { await setOwnPlace('home', { lonlat, detail }); set({ home: true }); }
/** Where this phone is, when it is sure enough: to be looked at on a map before it is called home. */
export async function whereIAm(): Promise<LonLat | null> {
  const L = require('expo-location') as typeof import('expo-location');
  const r = await bounded(async () => ((await L.requestForegroundPermissionsAsync()).granted ? L.getCurrentPositionAsync({ accuracy: L.Accuracy.High, mayShowUserSettingsDialog: true /* they pressed "I'm home now" */ }) : null), 20_000);
  const c = r.state === 'done' ? r.value?.coords : null;
  return !c || (c.accuracy ?? 999) > 100 ? null : [c.longitude, c.latitude];
}
export async function createSession({ onFoot, who, ...p }: NewSession & { showTrail?: boolean; /** waiting on foot, with nothing being recorded */ onFoot?: boolean }): Promise<string> {
  const shares = p.kind === 'share' || !!p.sharing, press = begins(null, p.kind);
  await checkLive();
  if (LIVE_TEST && state.mode !== 'server') throw new Error('live_signed_out'); // never made-up people in a real test
  if (LIVE_PILOT && state.mode !== 'server') throw new Error(liveSignedIn() ? 'live_off' : 'live_signed_out');
  if (shares) await mayStart();
  await notHome(p.meeting);
  if (kept.stops.length) await bounded(flushStops(), LIMIT); // a Finish still to be told would end this new one too
  if (shares && press.over()) throw stoppedFirst();
  const r = await api().create({ ...p, ...card(), ...(onFoot ? { marker: markerFor(look(), 'walk') } : {}), ...(state.mode === 'preview' && who ? { who } : {}) });
  if (shares && press.over()) { endSession(r.id).catch(() => {}); throw stoppedFirst(); } // pressed while it was being made
  last = null;
  await keep({ own: [...(kept.own ?? []), r.id], codes: { ...kept.codes, [r.id]: r.code }, sharing: shares ? [...kept.sharing, r.id] : kept.sharing, showTrail: !!p.showTrail });
  set({ codes: kept.codes, showTrail: !!p.showTrail });
  await refreshLiveSessions();
  stayShown(true);
  return r.id;
}
export async function newInvite(id: string): Promise<string> {
  const code = await api().invite(id);
  await keep({ codes: { ...kept.codes, [id]: code } });
  set({ codes: kept.codes });
  return code;
}
export const newWebInvite = (id: string) => api().webInvite(id);
export async function peekInvite(raw: string): Promise<Peek> {
  const code = cleanCode(raw);
  if (!code) throw new Error('live_link');
  if (LIVE_PILOT && state.mode !== 'server') throw new Error(liveSignedIn() ? 'live_off' : 'live_signed_out');
  const r = await api().peek(code);
  return { kind: r.kind, pickup: r.pickup ?? null, from: r.from, title: r.title ?? null, endsAt: r.ends_at + (Date.now() - r.now), people: r.people, mine: !!r.mine };
}
export async function joinInvite(raw: string): Promise<string> {
  const id = await api().join(cleanCode(raw) ?? '', card());
  await keep({ own: [...new Set([...(kept.own ?? []), id])] });
  await refreshLiveSessions();
  return id;
}
export async function startSharing(id: string, minutes?: number) {
  const press = begins(id, state.sessions.find((s) => s.id === id)?.kind);
  await mayStart();
  await flushStops(); // an earlier stop must not arrive after this
  if (press.over()) throw stoppedFirst();
  await api().sharing(id, true, minutes, card().marker); // the marker for how you travel now, not when you joined
  if (press.over()) { stopSharing(id).catch(() => {}); throw stoppedFirst(); } // pressed while it was being switched on: said again, after it
  last = null;
  await keep({ own: [...new Set([...(kept.own ?? []), id])], sharing: [...new Set([...kept.sharing, id])] });
  await refreshLiveSessions();
  stayShown(true);
}
export async function setShowTrail(on: boolean) { await keep({ showTrail: on }); set({ showTrail: on }); }
const then = async (p: Promise<unknown>) => { await p; await refreshLiveSessions(); };
export const admit = (id: string, user: string, yes: boolean) => then(api().admit(id, user, yes));
export const arrive = (id: string) => then(api().arrive(id));
export const extend = (id: string, minutes: number) => then(api().extend(id, minutes));
export const setMeeting = async (id: string, pin: Pick<LivePin, 'lat' | 'lon' | 'name' | 'note'> | null) => { await notHome(pin); await then(api().place(id, 'meeting', pin)); };
export const setAccess = async (id: string, pin: Pick<LivePin, 'lat' | 'lon' | 'name' | 'note' | 'acc' | 'age' | 'low'> | null) => { await notHome(pin); if (pin && !kept.sharing.includes(id)) throw new Error('live_ended'); await then(api().place(id, 'access', pin)); };
export const setSpotPhoto = (id: string, jpeg: string | null) => api().spotPhoto(id, jpeg);
export const readSpotPhoto = (id: string) => api().readSpotPhoto(id);
/** Yes to exactly the place that was on the screen: if it was changed meanwhile, the server says no. */
export const agreeSpot = async (id: string, pin: LivePin) => { await notHome(pin); await then(api().place(id, 'agree', { lat: pin.lat, lon: pin.lon, at: pin.stamp ?? pin.at })); };
export const declineSpot = (id: string) => then(api().place(id, 'decline', null));
/** Parked, and walking the last bit: the drive is saved, the walk is its own journey, and the meet-up carries on. */
export async function parkAndWalk(): Promise<{ ok: boolean; reason?: string }> {
  const T = require('./tracking') as typeof import('./tracking');
  await T.finishJourney(); // throws if it couldn't be saved: then no walk begins
  return T.startJourney('passenger', 'walk');
}
/** "We've met" / "Picked up": it ends for both, and this phone stops sending at once. */
export async function doneMeeting(id: string) {
  changes++; await keep({ sharing: kept.sharing.filter((x) => x !== id) });
  await then(api().done(id).then(() => { changes++; })); // an answer asked for before this would bring it back
}
/** What this phone knows against a meeting place: near home, beside a fast road, or away from any road. */
export async function checkSpot(p: LonLat): Promise<SpotWarning[]> {
  const home = (await isHidden(p, 0)) ?? LIVE_PILOT; // not known: in the trial that is said as "close to home", never as nothing against it
  const near = await bounded(async () => {
    const R = require('./roadData') as typeof import('./roadData');
    const keys = R.tilesAround(p, 200);
    if ((await R.missingTiles(keys)).length) await R.ensureTiles(keys, undefined, 1, false, R.PRIORITY.normal);
    if ((await R.missingTiles(keys)).length) return null; // roads not known here: say nothing about them
    const net = await R.loadNetwork(keys);
    return net.near(p, 160).map((i) => ({ h: net.pieces[i].highway, m: projectToSegment(p, net.pieces[i].a, net.pieces[i].b).dist }));
  }, 12_000);
  return spotWarnings(p, home, near.state === 'done' ? near.value : null);
}
/** Say "battery low" to the people you share with, only if you switched that on. Never how much is left. */
export async function setTellBattery(on: boolean) { await keep({ tellBattery: on }); set({ tellBattery: on }); }
const batteryLow = async () => kept.tellBattery && phoneLow();
export async function phoneLow(): Promise<boolean> {
  try {
    const B = require('expo-battery') as typeof import('expo-battery');
    const r = await bounded(async () => ({ level: await B.getBatteryLevelAsync(), state: await B.getBatteryStateAsync() }), 1500);
    return r.state === 'done' && r.value.level >= 0 && r.value.level <= 0.15 && r.value.state !== B.BatteryState.CHARGING && r.value.state !== B.BatteryState.FULL;
  } catch { return false; }
}
export const block = (user: string, reason?: string) => then(api().block(user, reason));

// ───────────────────────── while the app is open
let watchers = 0;
let timer: ReturnType<typeof setInterval> | null = null;
/** Keep what is shown up to date: every 5 s with a live screen open, seldom otherwise. */
export function useLiveUpdates(close: boolean) {
  const s = useLive();
  const any = s.sessions.length > 0 || s.stopping;
  useEffect(() => { loadLive().then(() => { if (close || kept.sharing.length || Object.keys(kept.codes).length || kept.stops.length) refreshLiveSessions(); }); }, [close]);
  useEffect(() => {
    if (!any && !close) return;
    watchers++;
    const every = close ? 5000 : 20_000;
    const id = setInterval(() => { if (AppState.currentState === 'active' || AppState.currentState == null) { refreshLiveSessions(); stayShown(); if (kept.stops.length) flushStops().catch(() => {}); } }, every);
    timer = id;
    return () => { watchers--; clearInterval(id); if (timer === id) timer = null; };
  }, [any, close]);
}
/** Sharing with the app open but nothing being recorded: the phone's own position is used directly. */
export function useOpenAppPosition() {
  const s = useLive();
  const sharing = s.sessions.some((x) => x.members.some((m) => m.me && m.sharing));
  useEffect(() => {
    if (!sharing) return;
    const L = require('expo-location') as typeof import('expo-location');
    let sub: { remove(): void } | null = null, over = false;
    L.watchPositionAsync({ accuracy: L.Accuracy.High, timeInterval: 5000, distanceInterval: 0, mayShowUserSettingsDialog: false }, (l) => {
      if (store.get().recording?.state !== 'recording') onRecordedFixes([l]);
    }).then((x) => { if (over) x.remove(); else sub = x; }).catch(() => {});
    return () => { over = true; sub?.remove(); };
  }, [sharing]);
}
/** For tests: this phone's memory, as after the app was closed. */
export function forgetLiveMemory() { loading = null; unsaved = []; kept = { mode: 'preview', codes: {}, sharing: [], showTrail: false, stops: [] }; motion = null; last = null; spots = null; areas = null; told = false; early = null; lookedAt = 0; recent = []; checkedAt = 0; busy = false; state = { ...state, sessions: [], codes: {}, mode: 'preview', offline: false, stopping: false, hidden: false, sentAt: null, shown: {} }; }
