import type { LonLat } from '../core/geo';

/** Further out than this, following somebody shows them creeping over a map of half the country: go down to the street first. */
export const FOLLOW = { wide: 14, to: 15.5, ms: 900, look: 500 };
/**
 * Starts following. The map's own following keeps whatever height it finds, and stops any other movement as soon as it begins,
 * so coming closer has to be finished first. Before anybody knows where they are, the map is left alone.
 * Gives back how to call it off (a hand on the map, or the trip ending).
 */
export function beginFollow(o: { zoom(): number; /** the trip's newest position */ live(): LonLat | null; /** asked once, when there is none yet */ find(): Promise<LonLat | null>; go(p: LonLat): void; track(): void }): () => void {
  if (o.zoom() >= FOLLOW.wide) { o.track(); return () => {}; }
  let found: LonLat | null = null, off = false, t: ReturnType<typeof setTimeout> | null = null;
  const look = () => {
    if (off) return;
    const p = o.live() ?? found;
    if (!p) { t = setTimeout(look, FOLLOW.look); return; }
    o.go(p); t = setTimeout(() => { if (!off) o.track(); }, FOLLOW.ms + 150);
  };
  if (!o.live()) o.find().then((p) => { found = p; }).catch(() => {});
  look();
  return () => { off = true; if (t) clearTimeout(t); };
}
