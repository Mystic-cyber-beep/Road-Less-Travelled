import type { LonLat } from '../core/geo';
import type { TripShape } from '../state/trip';

/** Further out than this, following somebody shows them creeping over a map of half the country: go down to the street first. */
export const FOLLOW = { wide: 14, to: 15.5, ms: 900, look: 500, goes: 3, /** how long a tilt takes */ tilt: 600 };
/** Nobody's map is moved for them this soon after they last moved it themselves. */
export const LEAVE_ALONE = 60_000;

/** A trip under way. While the phone is still finding out whether this is a drive or a walk at all, the map stays where it is. */
export const followed = (trip: TripShape | null): boolean => trip?.state === 'recording' && trip.phase !== 'checking';

/**
 * Whether the map follows, and who says so. A trip begun by hand is followed at once. One that began by itself is too, unless
 * somebody has the map in hand: then a minute after they last touched it, and not at all if they touch it again before that.
 * Whatever says to follow or not (a finger, a place opened, the follow button) ends the waiting, so the map never moves by itself later on.
 */
export function follower(apply: (on: boolean) => void) {
  let touched = -Infinity, t: ReturnType<typeof setTimeout> | null = null;
  const stop = () => { if (t) clearTimeout(t); t = null; };
  const touch = () => { touched = Date.now(); stop(); };
  const set = (on: boolean) => { if (on) stop(); else touch(); apply(on); };
  return {
    /** the map was moved or tapped, or something on it opened */ touch, set, stop,
    /** the trip has begun, become certain, stopped for a while or ended */
    trip(now: TripShape | null) {
      stop();
      if (!followed(now)) return;
      const gone = Date.now() - touched;
      if (now!.phase == null || gone < 0 || gone >= LEAVE_ALONE) return apply(true);
      t = setTimeout(() => { t = null; apply(true); }, LEAVE_ALONE - gone);
    },
  };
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
  go(p: LonLat): void; track(): void; /** the map has to be tilted, about here, before it is followed */ tilt?(p: LonLat | null): void;
}): () => void {
  let tilt = o.tilt; // a movement of ours ends the map's own following, so it comes first, and is let finish
  if (!tilt && o.zoom() >= FOLLOW.wide) { o.track(); return () => {}; }
  let found: LonLat | null = null, off = false, goes = 0, t: ReturnType<typeof setTimeout> | null = null, unhear: (() => void) | null = null;
  const later = (f: () => void, ms: number) => { t = setTimeout(f, ms); };
  const look = () => {
    t = null;
    if (off) return;
    if (!o.front()) { unhear ??= o.whenFront(() => { if (!o.front()) return; unhear?.(); unhear = null; look(); }); return; }
    if (tilt && o.zoom() >= FOLLOW.wide) { tilt(o.live()); tilt = undefined; return later(look, FOLLOW.tilt + 150); }
    if (o.zoom() >= FOLLOW.wide || goes >= FOLLOW.goes) return o.track();
    const p = o.live() ?? found;
    if (!p) return later(look, FOLLOW.look);
    o.go(p); tilt = undefined; // it tilts on its way in
    later(() => { if (o.front()) goes++; look(); }, FOLLOW.ms + 150);
  };
  if (!o.live()) o.find().then((p) => { found = p; }).catch(() => {});
  look();
  return () => { off = true; if (t) clearTimeout(t); unhear?.(); unhear = null; };
}
