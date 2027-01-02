/**
 * One question, heard by the phone's own speech recogniser (ios/on, android/…/AskModule.kt). It listens only between `listen` and its
 * answer, makes the phone's own start and stop sounds, and gives back what was heard: no sound is kept and none is handed over.
 * In a build without it (every ordinary one) there is nothing here, and `earState` says so.
 */
export interface EarState { /** there is a recogniser at all */ any: boolean; /** it can work on the phone itself, so no sound leaves it */ onDevice: boolean; allowed: 'yes' | 'no' | 'not asked' }
type Native = { state?(language: string): EarState; allow?(): Promise<boolean>; listen?(language: string, online: boolean, names: string[]): Promise<string[]>; stop?(): Promise<void> };
let native: Native | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  native = require('expo-modules-core').requireOptionalNativeModule('RltAsk') as Native | null;
} catch {
  native = null;
}
export const earState = (language: string): EarState => { try { return native?.state?.(language) ?? { any: false, onDevice: false, allowed: 'no' }; } catch { return { any: false, onDevice: false, allowed: 'no' }; } };
/** The phone's own question about the microphone (and on an iPhone, speech). Only after ours, in plain words. */
export const allowEars = async (): Promise<boolean> => { try { return (await native?.allow?.()) ?? false; } catch { return false; } };
/**
 * What was said, the likeliest first; empty when nothing was. `online`: the phone's maker may be sent the sound, and only when the person
 * said yes to that. Throws "language" when the phone hasn't got the words to do it itself, or "ears" when it couldn't listen.
 */
export async function hearOne(language: string, online: boolean, names: string[]): Promise<string[]> {
  if (!native?.listen) throw new Error('ears');
  try { return await native.listen(language, online, names); } catch (e) { throw new Error(/language/i.test(`${(e as any)?.code} ${(e as any)?.message}`) ? 'language' : 'ears'); }
}
export const stopEars = (): void => { try { native?.stop?.()?.catch?.(() => {}); } catch { /* it wasn't listening */ } };
