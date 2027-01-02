/**
 * The directions, said out loud in the phone's own voice (android/…/VoiceModule.kt, ios/VoiceModule.swift): as guidance, which a car plays over
 * its radio, or out of the phone's own speaker whatever the phone is connected to. Nothing is sent anywhere. In a build without it there is
 * nothing here, and services/voice.ts speaks through expo-speech as before.
 */
export interface VoiceState { /** 0 to 1, of what the phone plays through just now */ volume: number; /** Do Not Disturb lets no sound through at all */ silent: boolean; /** what it is connected to: 'bluetooth', 'wired', 'usb', 'car', 'other' */ outside: string[]; /** Android Auto or CarPlay is on */ car: boolean; /** hearing aids are connected */ aids: boolean; /** music or the like is playing from this phone */ playing: boolean }
/** `said` to the end; `newer` or `stopped`: cut short on purpose; `voice`: the one chosen can't speak; `none`: the phone has no voice; `failed`. */
export interface Said { how: 'said' | 'newer' | 'stopped' | 'voice' | 'none' | 'failed'; /** where it came out, when the phone says: 'phone', or as in `outside` */ from?: string | null; /** how it was done, for the walkthroughs. Android: a private `file` played on the phone's own speaker, or the `live` voice. iPhone: in the `app`'s sound session or the `system`'s. There is never a file there. `clips`: a character's own sounds */ by?: string; /** it was heard to begin */ began?: boolean }
export interface NativeVoice { identifier: string; name: string; language: string; quality: 'Default' | 'Enhanced' }
type Native = {
  state(): Promise<VoiceState>; voices(): Promise<NativeVoice[]>; speaking(): boolean; stop(): Promise<void>;
  /** Files kept on the phone, one after the other. Missing in a build made before it was added */
  play?(files: string[], phone: boolean): Promise<Said>;
  say(text: string, voice: string | null, language: string | null, rate: number, phone: boolean): Promise<Said>;
};
let native: Native | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  native = require('expo-modules-core').requireOptionalNativeModule('RltVoice') as Native | null;
} catch {
  native = null;
}
/** Null where this build hasn't got it. */
export const ownVoice = (): Native | null => native;
