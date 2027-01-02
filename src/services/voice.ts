import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { spokenAway } from '../core/navVoice';
import { deviceLocale, unitsAreMiles } from '../core/units';
import { PhoneVoice, VoiceChoice, pickVoices } from '../core/voices';
import { kvGet, kvSet } from '../data/db';

/**
 * The spoken directions, in the phone's own voice (expo-speech: nothing is sent anywhere). On an iPhone the
 * system gives them their own sound session, which turns music down while they speak and back up after. On
 * Android this package has no such thing, so they are simply spoken over the music.
 */
const KEY = 'nav:mute';
/** A build made before the voice was added hasn't got one: the words are on the screen. */
let mod: typeof import('expo-speech') | null | undefined;
const speech = () => { if (mod === undefined) try { mod = require('expo-speech') as typeof import('expo-speech'); } catch { mod = null; } return mod ?? null; };
export const hasVoice = (): boolean => !!speech();
let muted = false, loaded: Promise<void> | null = null;
const subs = new Set<() => void>(), tell = () => subs.forEach((f) => f());
const load = () => (loaded ??= kvGet<boolean>(KEY, false).then((v) => { muted = v === true; tell(); }).catch(() => { loaded = null; }));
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
  const Speech = speech();
  if (!Speech) return Promise.resolve([]);
  const ask = (asking ??= Promise.resolve().then(() => Speech.getAvailableVoicesAsync()).then((l) => { const list = Array.isArray(l) ? l : []; if (list.length) has = { at: Date.now(), list }; return list; }, () => []).finally(() => { asking = null; }));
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

/** One thing at a time: a newer direction replaces an older one still being said. */
let turn = 0;
/** `asked`: the answer to something they said out loud (services/ask.ts) is heard with the directions muted too. */
export async function say(text: string, asked = false): Promise<void> {
  const mine = ++turn;
  await load();
  if ((muted && !asked) || !text || mine !== turn) return;
  const voice = await voiceToUse();
  if (mine === turn) await speakNow(text, voice, mine);
}
async function speakNow(text: string, voice: string | undefined, mine: number): Promise<void> {
  const Speech = speech();
  if (!Speech) return;
  try {
    await Speech.stop();
    if (mine !== turn) return;
    const here = deviceLocale() ?? '';
    // the words are English, so an English voice; Android picks its own by default. A chosen one that can't speak after all: the same words in the phone's own
    Speech.speak(forEar(text), { rate: 0.97, ...(Platform.OS === 'ios' ? { language: here.startsWith('en-') ? here : 'en-AU', useApplicationAudioSession: false } : {}), ...(voice ? { voice, onError: () => { failed = voice; if (mine === turn) speakNow(text, undefined, mine); } } : {}) });
  } catch { /* no voice on this phone: the words are on the screen */ }
}
/** A real line in this voice (none: the phone's own), for choosing by ear: heard with directions muted too. */
export const tryVoice = (id?: string): Promise<void> => { failed = null; return speakNow(`In ${spokenAway(unitsAreMiles() ? 183 : 200)}, turn left.`, id, ++turn); };
export const speaking = async (): Promise<boolean> => { try { return !!(await speech()?.isSpeakingAsync()); } catch { return false; } };
export function hush(): void { turn++; try { Promise.resolve(speech()?.stop()).catch(() => {}); } catch { /* nothing was being said */ } }

const SHORT: [RegExp, string][] = [[/\bRd\b/g, 'Road'], [/\bAve?\b/g, 'Avenue'], [/\bHwy\b/g, 'Highway'], [/\bTce\b/g, 'Terrace'], [/\bPde\b/g, 'Parade'], [/\bMt\b/g, 'Mount']];
/** Written short, said in full; and a road number is read out letter by letter ("A 1"). */
export const forEar = (s: string): string => SHORT.reduce((x, [a, b]) => x.replace(a, b), s).replace(/\b([ABCM])(\d{1,3})\b/g, '$1 $2');
