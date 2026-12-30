/**
 * Keep the screen on while somebody is waiting to be seen. The native half is part of Expo itself, so this adds no
 * package; if it is ever missing, the phone's own screen timeout simply applies.
 */
interface Native { activate(tag: string): Promise<unknown>; deactivate(tag: string): Promise<unknown> }
const native = (): Native | null => { try { return (require('expo') as { requireOptionalNativeModule: (n: string) => Native | null }).requireOptionalNativeModule('ExpoKeepAwake'); } catch { return null; } };
let queue: Promise<unknown> = Promise.resolve();
const then = (f: 'activate' | 'deactivate') => { queue = queue.then(() => native()?.[f]('come-and-get-me')).catch(() => {}); };
let holders = 0;
/** Returns what lets the screen sleep again. It lets go by itself after `ms`. */
export function screenOn(ms: number): () => void {
  if (!holders++) then('activate');
  let held = true;
  const free = () => { if (!held) return; held = false; clearTimeout(timer); if (!--holders) then('deactivate'); };
  const timer = setTimeout(free, ms);
  return free;
}
