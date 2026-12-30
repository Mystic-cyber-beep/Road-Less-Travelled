/**
 * Keep the screen on, for TV view while it plays. The native half (expo-keep-awake) is already in every
 * build as a part of Expo itself, so this adds no package. If it is ever missing, the phone's own
 * screen timeout simply applies.
 */
interface Native { activate(tag: string): Promise<unknown>; deactivate(tag: string): Promise<unknown> }
let mod: Native | null | undefined;
function native(): Native | null {
  if (mod === undefined) {
    try { mod = (require('expo') as { requireOptionalNativeModule: (n: string) => Native | null }).requireOptionalNativeModule('ExpoKeepAwake'); } catch { mod = null; }
  }
  return mod ?? null;
}
const TAG = 'trip-tv';
let last: Promise<unknown> = Promise.resolve();
/** One after the other, so a quick play and pause can't end the wrong way round. */
const then = (f: 'activate' | 'deactivate') => { last = last.then(() => native()?.[f](TAG)).catch(() => {}); return last; };
/** Returns what lets the screen go again. `ms`: let go by itself after this long, for a phone left at a stop. */
export function holdAwake(ms?: number): () => void {
  let held = true;
  then('activate');
  const free = () => { if (held) { held = false; if (timer) clearTimeout(timer); then('deactivate'); } };
  const timer = ms ? setTimeout(free, ms) : null;
  return free;
}
