/**
 * What a sheet does when the page under it changes: a link, a notification, a widget or anything else opened
 * another one, which would sit unseen behind the sheet. It closes, once. While somebody has typed something in
 * it that isn't saved it stays, and a link to one of the tabs (which would take the page under it away, and the
 * words with it) waits until the sheet has been closed, for a minute and only while no other page is opened.
 */
const words = new Set<object>(), open = new Set<object>(), after = new Set<() => void>();
/** A link kept waiting: where they were when it was tapped, and until when it is still what they want. */
let waiting: { go: () => void; until: number } | null = null, page: string | null = null;
const WAITS = 60_000;

/** `at`: the page it is over, null while that page isn't the one in front. `where`: what is in front now, null when its own page isn't. */
export function sheetStep(at: string | null, where: string | null, typing: boolean): { at: string | null; close: boolean } {
  return { at: where, close: at !== null && where !== at && !typing };
}
export const typingInSheet = () => words.size > 0;
/** Something typed or ticked and not saved, until the returned function is called. */
export function holdWords(): () => void { const k = {}; words.add(k); return () => { words.delete(k); }; }
/** A sheet is up, until the returned function is called. The last one to close lets through what waited. */
export function sheetUp(): () => void {
  const k = {}; open.add(k);
  return () => {
    open.delete(k);
    if (open.size || !(waiting || after.size)) return;
    // an iPhone can't change the page while the sheet is still sliding away; and another sheet may follow this one
    setTimeout(() => {
      if (open.size) return;
      const next = [...after], w = waiting; after.clear(); waiting = null;
      for (const go of next) go();
      if (w && Date.now() < w.until) w.go(); // last: where they asked to go is where they end up
    }, 350);
  };
}
/** Told by the root layout which page is in front. Another one opened since is newer than a link that waited: that one is let go. */
export function pageInFront(key: string): void { if (key !== page) { page = key; waiting = null; } }

/** Go to a tab now, or once whoever is typing in a sheet has finished with it: within a minute, and only if they are still on that page. */
export function whenTyped(go: () => void): void {
  waiting = null;
  if (open.size && words.size) waiting = { go, until: Date.now() + WAITS }; else go();
}
/** For a page that must leave however long it takes: now, or once the sheets are closed. Call what it gives back to take it back. */
export function afterSheets(go: () => void): () => void {
  if (!(open.size && words.size)) { go(); return () => {}; }
  after.add(go); return () => { after.delete(go); };
}
