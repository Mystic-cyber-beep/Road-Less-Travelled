import { NAVIGATION } from './release';

/**
 * Voices with their own words (core/characters.ts, docs/voices): not chosen, not made and not paid for yet. Only in a test build made with
 * EXPO_PUBLIC_VOICE_CHARACTERS=1, which nothing sets. Any other build leaves the words and the sounds out altogether.
 */
export const CHARACTERS = NAVIGATION && process.env.EXPO_PUBLIC_VOICE_CHARACTERS === '1';
/** Who there is, and their words: data, so a name, a line or a whole character changes there and nowhere else. */
export const characterFile: unknown = process.env.EXPO_PUBLIC_VOICE_CHARACTERS === '1' ? require('../../assets/voices/characters.json') : null;
/** Sounds that come inside the app, by the name a character's `pack` gives. The one here is beeps (tools/voices/beeps.ts), to try the playing with. */
export const SOUND_PACKS: Record<string, number> = process.env.EXPO_PUBLIC_VOICE_CHARACTERS === '1' ? { beeps: require('../../assets/voices/beeps.zip') } : {};
/** For trying it: characters with no sounds of their own use these. */
export const TRY_PACK: string | null = process.env.EXPO_PUBLIC_VOICE_BEEPS === '1' ? 'beeps' : null;
