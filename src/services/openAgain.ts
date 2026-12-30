import { useEffect, useState } from 'react';
import { Pin, pinAsPlace } from '../core/pins';
import { kvGet, kvSet } from '../data/db';
import { closureFor } from './closures';

/**
 * "Open again" on a pin that was closed when it was last looked at and isn't now. Only ever shown on the card in My
 * Pins, for a month; nobody is notified.
 */
const KEY = 'pins:closed', SHOW_DAYS = 30;
/** pin id → 1 while closed, then the time it was first seen open */
export type SeenClosed = Record<string, number>;

/** What to remember, and which pins say "Open again". Hours of the day don't count: a night closure isn't news in the morning. */
export function openAgain(pins: Pin[], seen: SeenClosed, now = Date.now()): { seen: SeenClosed; again: Set<string> } {
  const next: SeenClosed = {}, again = new Set<string>();
  for (const p of pins) {
    const c = closureFor(pinAsPlace(p), new Date(now));
    if (c?.hold && c.state !== 'times') { next[p.id] = 1; continue; }
    const was = seen[p.id];
    if (!was) continue;
    const since = was === 1 ? now : was;
    if (now - since > SHOW_DAYS * 86_400_000) continue;
    next[p.id] = since;
    if (!p.visitedAt || p.visitedAt < since) again.add(p.id);
  }
  return { seen: next, again };
}

/** The pins to mark "Open again". */
export function useOpenAgain(pins: Pin[], ready = true): Set<string> {
  const [again, setAgain] = useState<Set<string>>(new Set());
  const key = pins.map((p) => `${p.id}${p.visitedAt ? 'v' : ''}`).join();
  useEffect(() => {
    if (!ready) return;
    let on = true;
    (async () => {
      const seen = await kvGet<SeenClosed>(KEY, {}), r = openAgain(pins, seen);
      // the list given may be one board: keep what is remembered about the others
      const ids = new Set(pins.map((p) => p.id)), all = { ...Object.fromEntries(Object.entries(seen).filter(([id]) => !ids.has(id))), ...r.seen };
      if (JSON.stringify(all) !== JSON.stringify(seen)) await kvSet(KEY, all);
      if (on) setAgain(r.again);
    })().catch(() => {});
    return () => { on = false; };
  }, [key, ready]);
  return again;
}
