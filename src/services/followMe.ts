import type { LonLat } from '../core/geo';
import type { TripShape } from '../state/trip';

/** Further out than this, following somebody shows them creeping over a map of half the country: go down to the street first. */
export const FOLLOW = { wide: 14, to: 15.5, ms: 900, look: 500, goes: 3 };
/** Nobody's map is moved for them this soon after they last moved it themselves. */
export const LEAVE_ALONE = 60_000;

/** A trip under way. While the phone is still finding out whether this is a drive or a walk at all, the map stays where it is. */
export const followed = (trip: TripShape | null): boolean => trip?.state === 'recording' && trip.phase !== 'checking';

/** Goes ahead once nobody has touched the map for a minute (at once, if they haven't). Gives back how to call it off. */
export function whenLeftAlone(touchedAt: () => number, go: () => void): () => void {
  let t: ReturnType<typeof setTimeout> | null = null;
  const look = () => { t = null; const gone = Date.now() - touchedAt(); if (gone >= 0 && gone < LEAVE_ALONE) t = setTimeout(look, LEAVE_ALONE - gone); else go(); };
  look();
  return () => { if (t) clearTimeout(t); t = null; };
}

/**
 * Starts following. The map's own following keeps whatever height it finds, and stops any other movement as soon as it begins,
 * so coming closer has to be finished first: it is looked at, and asked for again if the map never heard (it was still opening,
 * or the phone was busy). With the app away nothing is asked: a map nobody sees doesn't move. Before anybody knows where they
 * are, the map is left alone. Gives back how to call it off (a hand on the map, or the trip ending).
 */
export function beginFollow(o: {
  zoom(): number; /** the trip's newest position */ live(): LonLat | null; /** asked once, when there is none yet */ find(): Promise<LonLat | null>;
  /** is the app being looked at; and be told when it is next */ front(): boolean; whenFront(f: () => void): () => void;
  go(p: LonLat): void; track(): void;
}): () => void {
  if (o.zoom() >= FOLLOW.wide) { o.track(); return () => {}; }
  let found: LonLat | null = null, off = false, goes = 0, t: ReturnType<typeof setTimeout> | null = null, unhear: (() => void) | null = null;
  const later = (f: () => void, ms: number) => { t = setTimeout(f, ms); };
  const look = () => {
    t = null;
    if (off) return;
    if (!o.front()) { unhear ??= o.whenFront(() => { if (!o.front()) return; unhear?.(); unhear = null; look(); }); return; }
    if (o.zoom() >= FOLLOW.wide || goes >= FOLLOW.goes) return o.track();
    const p = o.live() ?? found;
    if (!p) return later(look, FOLLOW.look);
    o.go(p);
    later(() => { if (o.front()) goes++; look(); }, FOLLOW.ms + 150);
  };
  if (!o.live()) o.find().then((p) => { found = p; }).catch(() => {});
  look();
  return () => { off = true; if (t) clearTimeout(t); unhear?.(); unhear = null; };
}
