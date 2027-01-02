import { useSyncExternalStore } from 'react';
import { COME, COME_MIN, Fix, betterSpot, isCome, readyToSend, sendAgain } from '../core/comeGetMe';
import type { LiveSession } from '../core/live';
import { bounded } from '../core/bounded';
import { createSession, endSession, isNetwork, liveProblem, liveState, onStop, phoneLow, refreshLiveSessions, setAccess, setSpotPhoto } from './live';

/**
 * The phone of the person waiting. It watches where you are only while the app is open and only from the
 * press until it ends: nothing runs in the background and no journey is recorded. The spot is sent once it
 * is good enough, then again as it gets better; with no signal it keeps trying and says it hasn't been sent.
 */
export interface Come {
  phase: 'idle' | 'finding' | 'unsent' | 'sent';
  id: string | null; best: Fix | null;
  /** what they have now, and when it went */
  sent: { fix: Fix; at: number } | null;
  /** sent before, but the newest hasn't got through */
  behind: boolean;
  low: boolean; /** who was asked (in the preview, which made-up person comes) */ who: string | null; note: string; photo: { uri: string; jpeg: string; sent: boolean } | null;
  startedAt: number; /** why it can't go on, in words */ problem: string | null;
}
const IDLE: Come = { phase: 'idle', id: null, best: null, sent: null, behind: false, low: false, who: null, note: '', photo: null, startedAt: 0, problem: null };
let s: Come = IDLE;
const subs = new Set<() => void>();
const set = (p: Partial<Come>) => { s = { ...s, ...p }; subs.forEach((f) => f()); };
export const come = () => s;
export const useCome = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, come, come);

let lowAt = 0;
let watch: { remove(): void } | null = null, timer: ReturnType<typeof setInterval> | null = null, run = 0, busy = false, tryAt = 0, dirty = false;

async function begin(now: number) {
  const mine = ++run, L = require('expo-location') as typeof import('expo-location');
  watch?.remove(); watch = null;
  if (timer) clearInterval(timer);
  timer = setInterval(() => tick().catch(() => {}), 1000);
  lowAt = now;
  phoneLow().then(async (low) => {
    if (mine !== run) return;
    set({ low });
    // a flat battery can't wait for a better one: the phone's last known spot, if it is recent
    const l = low && !s.best ? await L.getLastKnownPositionAsync({ maxAge: 5 * 60_000, requiredAccuracy: 500 }).catch(() => null) : null;
    if (mine === run && l && !s.best) set({ best: { t: l.timestamp, lat: l.coords.latitude, lon: l.coords.longitude, acc: l.coords.accuracy ?? 500 } });
    tick().catch(() => {});
  }, () => {});
  const ok = await bounded(async () => (await L.getForegroundPermissionsAsync()).granted || (await L.requestForegroundPermissionsAsync()).granted, 60_000);
  if (mine !== run) return;
  if (ok.state !== 'done' || !ok.value) { set({ problem: 'Your phone isn’t letting the app see where you are. Allow location in the phone’s settings, then try again.' }); return; }
  try {
    const w = await L.watchPositionAsync({ accuracy: L.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0, mayShowUserSettingsDialog: false }, (l) => { if (mine === run) take({ t: l.timestamp, lat: l.coords.latitude, lon: l.coords.longitude, acc: l.coords.accuracy ?? 500, speed: l.coords.speed }); });
    if (mine === run) watch = w; else w.remove();
  } catch { if (mine === run) set({ problem: 'Your phone can’t find where you are. Check that location is switched on.' }); }
}
function take(f: Fix) {
  if (Date.now() - f.t > 60_000) return; // an old one handed over late
  set({ best: betterSpot(s.best, f), problem: null });
  tick().catch(() => {});
}

/** One press. */
export function startCome(who: string | null, note = ''): void {
  if (s.phase !== 'idle') return;
  const now = Date.now();
  tryAt = 0; dirty = false;
  set({ ...IDLE, phase: 'finding', startedAt: now, who, note, photo: s.photo ? { ...s.photo, sent: false } : null });
  begin(now).catch(() => {});
}
/** The app was closed or reloaded while waiting: carry on with the one that is still running. One that never got as far as a spot is ended instead. */
export function carryOn(x: LiveSession): void {
  if (s.phase !== 'idle' || !x.host) return;
  const a = x.members.find((m) => m.me && m.sharing)?.access ?? null, now = Date.now();
  if (!a) { endSession(x.id).catch(() => {}); return; }
  set({ ...IDLE, id: x.id, phase: 'sent', startedAt: now, note: a.note ?? '', sent: { at: a.at, fix: { t: a.at - (a.age ?? 0) * 1000, lat: a.lat, lon: a.lon, acc: a.acc ?? 500 } } });
  begin(now).catch(() => {});
}
/** Stop, at once: this phone sends nothing more, and what was sent is deleted (now, or as soon as there is signal). */
export async function stopCome(): Promise<void> {
  const id = s.id, asked = s.phase === 'unsent';
  comeOver();
  if (!id && asked) await refreshLiveSessions(); // one may have been started without us hearing back
  for (const x of liveState().sessions.filter((y) => y.host && isCome(y))) await endSession(x.id);
  if (id && !liveState().sessions.some((y) => y.id === id)) await endSession(id).catch(() => {});
}
/**
 * Stop was pressed somewhere else: on the strip, or its own page. Heard with the press itself. Waiting for an answer to say so took until
 * the next one was asked for, and never came with no signal; meanwhile a better fix or a note would still have gone.
 */
onStop((id, ended) => { if (s.phase === 'idle' || (id && id !== s.id)) return; if (ended) comeOver(); else return stopCome(); });
/** It ended, here or on the other phone. */
export function comeOver(): void {
  run++;
  watch?.remove(); watch = null;
  if (timer) { clearInterval(timer); timer = null; }
  set({ ...IDLE });
}
export function setNote(note: string) { if (note === s.note) return; set({ note }); dirty = true; tryAt = 0; tick().catch(() => {}); }
export function setPhoto(photo: { uri: string; jpeg: string } | null) {
  const had = s.photo?.sent;
  set({ photo: photo ? { ...photo, sent: false } : null });
  if (!photo && had && s.id) setSpotPhoto(s.id, null).catch(() => {});
  tryAt = 0; tick().catch(() => {});
}

async function online() {
  if (liveState().mode !== 'preview') return true; // the server's own answer says it best
  // the preview needs no signal; it is only told, so that "no signal" can be tried in aeroplane mode
  try { return (await (require('@react-native-community/netinfo') as { default?: any; fetch?: any }).fetch()).isConnected !== false; } catch { return true; }
}
async function tick() {
  const now = Date.now(), b = s.best;
  if (s.phase === 'idle' || busy) return;
  // it ended on the other phone, was stopped from another screen, or ran out
  if (s.id && s.sent) {
    const L = liveState(), x = L.sessions.find((y) => y.id === s.id), on = x?.members.some((m) => m.me && m.sharing);
    if (!on && !L.offline && (L.readAt ?? 0) >= s.sent.at) { comeOver(); if (x) await endSession(x.id); return; }
    if (now - s.startedAt > COME_MIN * 60_000 + 5_000) return comeOver();
  }
  if (now - lowAt > 60_000) { lowAt = now; phoneLow().then((low) => { if (low && !s.low && s.phase !== 'idle') { dirty = s.phase === 'sent'; set({ low }); } }, () => {}); }
  if (now < tryAt || !b) return;
  const due = s.phase === 'sent' ? dirty || sendAgain(s.sent, b, now) : readyToSend(b, now - s.startedAt, s.low);
  const photo = s.phase === 'sent' && s.photo && !s.photo.sent ? s.photo : null;
  if (!due && !photo) return;
  const mine = run;
  busy = true;
  try {
    if (!(await online())) throw new Error('network');
    let id = s.id;
    if (!id) {
      // an earlier try may have arrived without us hearing: never start a second one
      if (s.phase === 'unsent') await refreshLiveSessions();
      id = liveState().sessions.find((x) => x.host && isCome(x) && x.endsAt > now)?.id
        ?? await createSession({ kind: 'meet', pickup: 'host_rides', title: COME, minutes: COME_MIN, sharing: true, meeting: null, onFoot: true, who: s.who });
      if (mine !== run) { await endSession(id); return; } // stopped while it was being sent
      set({ id });
    }
    if (due) {
      dirty = false;
      const fix = s.best!, low = s.low;
      await setAccess(id, { lat: fix.lat, lon: fix.lon, name: null, note: s.note.trim() || null, acc: Math.round(fix.acc), age: Math.max(0, Math.round((Date.now() - fix.t) / 1000)), ...(low ? { low } : {}) });
      if (mine !== run) return;
      set({ phase: 'sent', sent: { fix, at: Date.now() }, behind: false, problem: null });
    }
    if (photo) {
      await setSpotPhoto(id, photo.jpeg);
      if (mine === run && s.photo?.uri === photo.uri) set({ photo: { ...photo, sent: true } });
    }
  } catch (e: any) {
    if (mine !== run) return;
    tryAt = Date.now() + 5_000;
    if (due) dirty = s.phase === 'sent';
    if (isNetwork(e)) set(s.phase === 'sent' ? { behind: true } : { phase: 'unsent' });
    else if (/live_ended/.test(String(e?.message))) comeOver();
    else if (photo && !due) set({ photo: null, problem: 'The photo couldn’t be sent. Your spot has been.' });
    else set({ phase: s.phase === 'sent' ? 'sent' : 'unsent', problem: liveProblem(e) });
  } finally { busy = false; }
}

/** A small copy of a photo you just took: enough to recognise the place, with none of the camera's own details in it. */
export async function takePhoto(): Promise<boolean> {
  const P = require('expo-image-picker') as typeof import('expo-image-picker');
  if (!(await P.requestCameraPermissionsAsync()).granted) throw new Error('camera');
  const r = await P.launchCameraAsync({ quality: 0.7, exif: false });
  if (r.canceled || !r.assets[0]) return false;
  const { ImageManipulator, SaveFormat } = require('expo-image-manipulator') as typeof import('expo-image-manipulator');
  const a = r.assets[0];
  for (const [edge, compress] of [[900, 0.5], [640, 0.4]] as const) {
    const ctx = ImageManipulator.manipulate(a.uri).resize(a.width >= a.height ? { width: edge } : { height: edge });
    const out = await (await ctx.renderAsync()).saveAsync({ compress, format: SaveFormat.JPEG, base64: true });
    if (out.base64 && out.base64.length <= 190_000) { setPhoto({ uri: out.uri, jpeg: out.base64 }); return true; }
  }
  throw new Error('photo');
}
