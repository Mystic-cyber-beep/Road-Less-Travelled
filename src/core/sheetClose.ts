/**
 * What a sheet does when the page under it changes: a link, a notification, a widget or anything else opened
 * another one, which would sit unseen behind the sheet. It closes, once. While somebody has typed something in
 * it that isn't saved it stays, and a link to one of the tabs (which would take the page under it away, and the
 * words with it) waits until the sheet has been closed.
 */
const words = new Set<object>(), open = new Set<object>();
let waiting: (() => void) | null = null;

/** `at`: the page it is over, null while that page isn't the one in front. `where`: what is in front now, null when its own page isn't. */
export function sheetStep(at: string | null, where: string | null, typing: boolean): { at: string | null; close: boolean } {
  return { at: where, close: at !== null && where !== at && !typing };
}
export const typingInSheet = () => words.size > 0;
/** Something typed and not saved, until the returned function is called. */
export function holdWords(): () => void { const k = {}; words.add(k); return () => { words.delete(k); }; }
/** A sheet is up, until the returned function is called. The last one to close lets a waiting link through. */
export function sheetUp(): () => void {
  const k = {}; open.add(k);
  return () => {
    open.delete(k);
    if (open.size || !waiting) return;
    // an iPhone can't change the page while the sheet is still sliding away; and another sheet may follow this one
    setTimeout(() => { if (open.size || !waiting) return; const go = waiting; waiting = null; go(); }, 350);
  };
}
/** Go to a tab now, or once whoever is typing in a sheet has finished with it. */
export function whenTyped(go: () => void): void { if (open.size && words.size) waiting = go; else { waiting = null; go(); } }
