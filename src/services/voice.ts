import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { spokenAway } from '../core/navVoice';
import { deviceLocale, unitsAreMiles } from '../core/units';
import { forEar } from '../core/forEar';
import { PhoneVoice, VoiceChoice, pickVoices } from '../core/voices';
import { kvGet, kvSet } from '../data/db';
import { Said, VoiceState, ownVoice } from '../../modules/rlt-voice';
import { TRACING } from './trace';
import { CHARACTERS } from '../config/characters';

/**
 * The spoken directions, in the phone's own voice: nothing is sent anywhere. They go out through our own small part (modules/rlt-voice), as
 * guidance, which turns music down and which a car plays over its radio, or from the phone's own speaker. A build without that part speaks
 * through expo-speech, which on Android is ordinary media: silent in a car that isn't set to play the phone (Kara's first drive, 2 January).
 */
const KEY = 'nav:mute';
/** A build made before the voice was added hasn't got one: the words are on the screen. */
let mod: typeof import('expo-speech') | null | undefined;
const speech = () => { if (mod === undefined) try { mod = require('expo-speech') as typeof import('expo-speech'); } catch { mod = null; } return mod ?? null; };
export const hasVoice = (): boolean => !!ownVoice() || !!speech();
let muted = false, loaded: Promise<void> | null = null;
const subs = new Set<() => void>(), tell = () => subs.forEach((f) => f());
const load = () => (loaded ??= kvGet<boolean>(KEY, false).then((v) => { muted = v === true; tell(); }).catch(() => { loaded = null; }));
export const isMuted = (): boolean => muted;
export function useMuted(): boolean { load(); return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => muted, () => muted); }
export async function setMuted(v: boolean): Promise<void> { await load(); muted = v; tell(); if (v) hush(); await kvSet(KEY, v).catch(() => {}); }

// ——— which voice: one of those already on the phone. Nothing is fetched, and a phone with none chosen is never asked
const PICK = 'nav:voice', WAIT_MS = 1500, FRESH_MS = 60_000;
export interface Picked { id: string; title: string }
let picked: Picked | null = null, pickLoaded: Promise<void> | null = null, has: { at: number; list: PhoneVoice[] } | null = null, asking: Promise<PhoneVoice[]> | null = null;
/** Failed as it spoke: left alone until the person chooses again. */
let failed: string | null = null;
const loadPick = () => (pickLoaded ??= kvGet<Picked | null>(PICK, null).then((v) => { picked = v && typeof v.id === 'string' ? v : null; tell(); }).catch(() => { pickLoaded = null; }));
export const chosenVoice = async (): Promise<Picked | null> => { await loadPick(); return picked; };
export function useChosenVoice(): Picked | null { loadPick(); return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => picked, () => picked); }
/** Null: the phone's own again. */
export async function setVoice(v: Picked | null): Promise<void> { await loadPick(); failed = null; picked = v && { id: v.id, title: v.title }; tell(); await kvSet(PICK, picked).catch(() => {}); }
/** Tests, and a page opened again after the phone's settings: what was heard of its voices is asked for afresh. */
export const forgetVoices = () => { has = null; asking = null; };
/** Everything the phone has, or nothing when it doesn't say within a moment: a direction never waits long for this. */
function phoneVoices(): Promise<PhoneVoice[]> {
  const own = ownVoice(), Speech = own ? null : speech();
  if (!own && !Speech) return Promise.resolve([]);
  const ask = (asking ??= Promise.resolve().then((): Promise<PhoneVoice[]> => (own ? own.voices() : Speech!.getAvailableVoicesAsync())).then((l) => { const list = Array.isArray(l) ? l : []; if (list.length) has = { at: Date.now(), list }; return list; }, () => []).finally(() => { asking = null; }));
  return Promise.race([ask, new Promise<PhoneVoice[]>((r) => { const t: any = setTimeout(() => { if (asking === ask) asking = null; r([]); }, WAIT_MS); t?.unref?.(); ask.then(() => clearTimeout(t)); })]);
}
/** The few worth offering. */
export const voicesToOffer = async (): Promise<VoiceChoice[]> => { await loadPick(); return pickVoices(await phoneVoices(), picked?.id); };
/** The chosen voice while the phone still has it; otherwise nothing, which is the phone's own. */
export async function voiceToUse(): Promise<string | undefined> {
  await loadPick();
  const id = picked?.id;
  if (!id || id === failed) return undefined;
  const old = !!has && Date.now() - has.at > FRESH_MS, list = has ? has.list : await phoneVoices();
  if (old) phoneVoices(); // looked at again for the next direction; this one doesn't wait
  return list.some((v) => v.identifier === id) ? id : undefined;
}

// ——— where it comes out. Our app isn't on the car's screen, so a car may leave its speakers with its radio, or with another app
export type Where = 'phone' | 'car';
const WHERE = 'nav:where';
let where: Where | null = null, whereLoaded: Promise<void> | null = null, onFoot = false;
const loadWhere = () => (whereLoaded ??= kvGet<Where | null>(WHERE, null).then((v) => { where = v === 'phone' || v === 'car' ? v : null; tell(); }).catch(() => { whereLoaded = null; }));
export function useWhere(): Where | null { loadWhere(); return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => where, () => where); }
export async function setWhere(v: Where): Promise<void> { await loadWhere(); where = v; tell(); await kvSet(WHERE, v).catch(() => {}); }
/** A walk is heard in whatever the phone is connected to: a pair of headphones, more likely than a car. */
export const setOnFoot = (v: boolean): void => { onFoot = v; };
/** Can it be chosen here at all. */
export const hasWhere = (): boolean => !!ownVoice();
/**
 * Their own choice first. With none, on a drive: the phone's own speaker, the one place that is heard whatever the car is playing. Not past
 * hearing aids. On an iPhone, CarPlay plays a spoken prompt over its radio, and a car already playing this phone's music is listening to it.
 */
export function placeFor(mine: Where | null, s: VoiceState | null, walk: boolean, ios: boolean): Where {
  if (walk) return 'car';
  if (mine) return mine;
  return s?.aids || (ios && s && (s.car || s.playing)) ? 'car' : 'phone';
}
/** What the phone is connected to, and how loud it is. Never waited for long. */
export async function voiceState(): Promise<VoiceState | null> {
  const own = ownVoice();
  if (!own) return null;
  return Promise.race([Promise.resolve().then(() => own.state()).catch(() => null), new Promise<null>((r) => { const t: any = setTimeout(() => r(null), 800); t?.unref?.(); })]);
}
async function placeNow(walk = onFoot): Promise<Where> { await loadWhere(); return placeFor(where, where || walk ? null : await voiceState(), walk, Platform.OS === 'ios'); }

/** The first words of a drive are heard to their end: silence then means there is no sound. Anything else gives way to what's newer. */
const FIRST = /^(Starting|Carrying on)\./, FIRST_MS = 9000;
let first: Promise<unknown> | null = null, open = 0;
/** Through our own part, with what came of it. `voice` and `failed` are tried once more: in the phone's own voice, and the old way. */
async function sayOwn(text: string, voice: string | undefined, rate: number, mine: number, walk?: boolean): Promise<Said> {
  const own = ownVoice()!, at = await placeNow(walk);
  if (mine !== turn) return { how: 'newer' };
  const here = deviceLocale() ?? '', lang = Platform.OS === 'ios' ? (here.startsWith('en-') ? here : 'en-AU') : null;
  open++;
  let r: Said | null = null; const t = Date.now();
  // a character's made voice says the whole line, or none of it (services/characterSounds.ts; switched off)
  if (CHARACTERS && own.play) try { const files = await (require('./characterSounds') as typeof import('./characterSounds')).soundsFor(forEar(text), at); if (files && mine === turn) { r = await own.play(files, at === 'phone'); if (r.how === 'failed') r = null; } } catch { r = null; }
  if (!r && mine !== turn) { open--; return { how: 'newer' }; }
  if (r) open--;
  else try { r = await own.say(forEar(text), voice ?? null, lang, rate, at === 'phone'); } catch { r = { how: 'failed' }; } finally { open--; }
  if (TRACING) { const said = r, ms = Date.now() - t; voiceState().then((state) => (require('./driveCheck') as typeof import('./driveCheck')).spoke({ text, at, chosen: voice ?? null, ms, said, state })).catch(() => {}); }
  if (r.how === 'voice' && voice) { failed = voice; return mine === turn ? sayOwn(text, undefined, rate, mine, walk) : { how: 'newer' }; }
  if (r.how === 'failed' && mine === turn) { try { await theOldWay(text, undefined, mine, rate); } catch { /* the words are on the screen */ } }
  return r;
}
/** Something else of the app's that speaks (services/leftRight.ts), by the same way out. False: this build has no such way. */
export function outLoud(text: string, voice: string | undefined, rate: number): boolean {
  if (!ownVoice()) return false;
  sayOwn(text, voice, rate, ++turn, false).catch(() => {});
  return true;
}
/** One line, said by the very way directions go, and what came of it: to be tried in the parked car. */
export async function hearIt(walk: boolean): Promise<{ said: Said; at: Where; state: VoiceState | null }> {
  const mine = ++turn;
  failed = null;
  const [voice, state] = await Promise.all([voiceToUse(), voiceState()]), at = await placeNow(walk);
  if (ownVoice()) return { said: await sayOwn(tryLine(), voice, RATE, mine, walk), at, state };
  if (!speech()) return { said: { how: 'none' }, at, state };
  await speakNow(tryLine(), voice, mine);
  return { said: { how: 'said' }, at, state };
}

/** One thing at a time: a newer direction replaces an older one still being said. */
let turn = 0;
/** `asked`: the answer to something they said out loud (services/ask.ts) is heard with the directions muted too. */
export async function say(text: string, asked = false): Promise<void> {
  const mine = ++turn;
  await load();
  if ((muted && !asked) || !text || mine !== turn) return;
  if (first) await first;
  if (mine !== turn) return;
  const voice = await voiceToUse();
  if (mine === turn) await speakNow(text, voice, mine);
}
const RATE = 0.97;
async function speakNow(text: string, voice: string | undefined, mine: number): Promise<void> {
  if (!ownVoice()) return theOldWay(text, voice, mine, RATE);
  const said = sayOwn(text, voice, RATE, mine).catch(() => {});
  if (!FIRST.test(text)) return;
  const wait: Promise<unknown> = Promise.race([said, new Promise<void>((r) => { const t: any = setTimeout(r, FIRST_MS); t?.unref?.(); })]).then(() => { if (first === wait) first = null; });
  first = wait;
}
async function theOldWay(text: string, voice: string | undefined, mine: number, rate: number): Promise<void> {
  const Speech = speech();
  if (!Speech) return;
  try {
    await Speech.stop();
    if (mine !== turn) return;
    const here = deviceLocale() ?? '';
    // the words are English, so an English voice; Android picks its own by default. A chosen one that can't speak after all: the same words in the phone's own
    Speech.speak(forEar(text), { rate, ...(Platform.OS === 'ios' ? { language: here.startsWith('en-') ? here : 'en-AU', useApplicationAudioSession: false } : {}), ...(voice ? { voice, onError: () => { failed = voice; if (mine === turn) theOldWay(text, undefined, mine, rate); } } : {}) });
  } catch { /* no voice on this phone: the words are on the screen */ }
}
/** A real line in this voice (none: the phone's own), for choosing by ear: heard with directions muted too. */
const tryLine = () => `In ${spokenAway(unitsAreMiles() ? 183 : 200)}, turn left.`;
export const tryVoice = (id?: string): Promise<void> => { failed = null; return speakNow(tryLine(), id, ++turn); };
export const speaking = async (): Promise<boolean> => { const own = ownVoice(); try { if (open || own?.speaking()) return true; return !!(await speech()?.isSpeakingAsync()); } catch { return false; } };
export function hush(): void { turn++; first = null; try { ownVoice()?.stop().catch(() => {}); } catch { /* nothing was being said */ } try { Promise.resolve(speech()?.stop()).catch(() => {}); } catch { /* nothing was being said */ } }
export { forEar };
