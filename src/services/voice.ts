import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { deviceLocale } from '../core/units';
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

/** One thing at a time: a newer direction replaces an older one still being said. */
/** `asked`: the answer to something they said out loud (services/ask.ts) is heard with the directions muted too. */
export async function say(text: string, asked = false): Promise<void> {
  await load();
  const Speech = speech();
  if ((muted && !asked) || !text || !Speech) return;
  try {
    await Speech.stop();
    const here = deviceLocale() ?? '';
    // the words are English, so an English voice; Android picks its own by default
    Speech.speak(forEar(text), { rate: 0.97, ...(Platform.OS === 'ios' ? { language: here.startsWith('en-') ? here : 'en-AU', useApplicationAudioSession: false } : {}) });
  } catch { /* no voice on this phone: the words are on the screen */ }
}
export const speaking = async (): Promise<boolean> => { try { return !!(await speech()?.isSpeakingAsync()); } catch { return false; } };
export function hush(): void { try { Promise.resolve(speech()?.stop()).catch(() => {}); } catch { /* nothing was being said */ } }

const SHORT: [RegExp, string][] = [[/\bRd\b/g, 'Road'], [/\bAve?\b/g, 'Avenue'], [/\bHwy\b/g, 'Highway'], [/\bTce\b/g, 'Terrace'], [/\bPde\b/g, 'Parade'], [/\bMt\b/g, 'Mount']];
/** Written short, said in full; and a road number is read out letter by letter ("A 1"). */
export const forEar = (s: string): string => SHORT.reduce((x, [a, b]) => x.replace(a, b), s).replace(/\b([ABCM])(\d{1,3})\b/g, '$1 $2');
