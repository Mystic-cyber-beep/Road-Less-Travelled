import { LonLat, haversine } from '../core/geo';
import type { TripShape } from '../state/trip';

/** Further out than this, following somebody shows them creeping over a map of half the country: go down to the street first. */
export const FOLLOW = { wide: 14, to: 15.5, ms: 900, look: 500, goes: 3, /** the map's middle this near is there */ near: 60, /** how long a tilt takes */ tilt: 600 };
/** Is the map as high up as it should follow from: the height they chose, or close enough to see the street when they haven't yet. */
export const rightHeight = (zoom: number, chosen: number | null): boolean => (chosen == null ? zoom >= FOLLOW.wide : Math.abs(zoom - chosen) < 0.15);
/**
 * The phone keeps them in the middle of the screen, which with the trip's panel open is low on the map you see: most of it is what's
 * ahead. On a small phone, or under a tall panel, the panel would cover them: how much of the bottom the map should leave alone, so they stay clear of it.
 */
export const clearOfPanel = (screen: number, panel: number): number => Math.max(0, Math.min(screen * 0.7, Math.ceil((2 * (panel + 70) - screen) / 20) * 20));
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
 * Starts following. Following keeps whatever height it finds, and the next position stops any other movement, so coming closer has to be finished first: it is looked at, and asked for again if the map never heard (it was still opening,
 * or the phone was busy). With the app away nothing is asked: a map nobody sees doesn't move. Before anybody knows where they
 * are, the map is left alone. Gives back how to call it off (a hand on the map, or the trip ending).
 */
export function beginFollow(o: {
  zoom(): number; /** the trip's newest position */ live(): LonLat | null; /** asked once, when there is none yet */ find(): Promise<LonLat | null>;
  /** is the app being looked at; and be told when it is next */ front(): boolean; whenFront(f: () => void): () => void;
  /** the height they chose, if they have */ chosen?(): number | null;
  /** they pressed for it, and the phone has just said they are here: the map goes there first, however close in it already is */ here?: LonLat | null; /** the middle of the map */ at?(): LonLat;
  go(p: LonLat): void; track(): void; /** the map has to be tilted, about here, before it is followed */ tilt?(p: LonLat | null): void;
}): () => void {
  let tilt = o.tilt; // a movement of ours ends the map's own following, so it comes first, and is let finish
  const to = (!o.live() && o.here) || null; // (a trip has its own newest position)
  const high = () => rightHeight(o.zoom(), o.chosen?.() ?? null), there = () => high() && (!to || !o.at || haversine(o.at(), to) < FOLLOW.near);
  if (!tilt && there()) { o.track(); return () => {}; }
  let found: LonLat | null = null, off = false, goes = 0, t: ReturnType<typeof setTimeout> | null = null, unhear: (() => void) | null = null;
  const later = (f: () => void, ms: number) => { t = setTimeout(f, ms); };
  const look = () => {
    t = null;
    if (off) return;
    if (!o.front()) { unhear ??= o.whenFront(() => { if (!o.front()) return; unhear?.(); unhear = null; look(); }); return; }
    if (tilt && high()) { tilt(o.live() ?? to); tilt = undefined; return later(look, FOLLOW.tilt + 150); }
    if (there() || goes >= FOLLOW.goes) return o.track();
    const p = to ?? o.live() ?? found;
    if (!p) return later(look, FOLLOW.look);
    o.go(p); tilt = undefined; // it tilts on its way in
    later(() => { if (o.front()) goes++; look(); }, FOLLOW.ms + 150);
  };
  if (!to && !o.live()) o.find().then((p) => { found = p; }).catch(() => {});
  look();
  return () => { off = true; if (t) clearTimeout(t); unhear?.(); unhear = null; };
}

/**
 * What a hand on the map means while it follows. One finger that moves it away is letting go; two fingers, or any change of height,
 * is choosing how far up to follow from, however much they slide on the way. It is decided when the fingers are off and the map has
 * come to rest (or `rest` after that), because only then is the height known. Fingers are counted from the screen's own touches; on a
 * device that never reports any, it goes by the height alone.
 */
export const HANDS = { rest: 400, blind: 3000, /** a change of height */ zoomed: 0.05, /** a double tap moves the map just after the finger is off */ tap: 600 };
export function hands(o: { zoom(): number; drag(): void; pinch(zoom: number): void }) {
  let down = 0, most = 0, moved = false, sees = false, from = o.zoom(), lifted = -Infinity, t: ReturnType<typeof setTimeout> | null = null;
  let owes: 'pinch' | 'one' | 'tap' | null = null, waiting: (() => void)[] = [];
  const on = () => down > 0 || owes !== null, clear = () => { if (t) clearTimeout(t); t = null; };
  const free = () => { if (!on()) { const w = waiting; waiting = []; w.forEach((f) => f()); } };
  const decide = () => {
    clear();
    const was = owes, z = o.zoom(); owes = null;
    if (was === 'pinch' || (was && Math.abs(z - from) > HANDS.zoomed)) o.pinch(z); else if (was === 'one') o.drag();
    free();
  };
  const soon = () => { clear(); t = setTimeout(decide, sees ? HANDS.rest : HANDS.blind); };
  return {
    /** how many fingers are on it now */
    touch(n: number) {
      sees = true;
      if (!down && n) { clear(); most = 0; moved = false; from = owes ? NaN : o.zoom(); }
      const was = down; down = n; most = Math.max(most, n);
      if (n || !was) return;
      lifted = Date.now();
      if (moved) owes = most > 1 ? 'pinch' : 'one';
      if (owes) soon(); else free();
    },
    /** the map says somebody is moving it */
    moves() {
      if (down) moved = true;
      else if (owes) return;
      else if (!sees) { from = o.zoom(); owes = 'one'; soon(); }
      else if (Date.now() - lifted < HANDS.tap) { from = o.zoom(); owes = 'tap'; soon(); }
    },
    /** the map has come to rest */
    rests() { if (!down && owes) decide(); },
    /** a hand is on it, or has just left and what it meant isn't known yet */ on,
    /** when no hand is on it */ free: () => (on() ? new Promise<void>((f) => { waiting.push(f); }) : Promise.resolve()),
    stop() { clear(); owes = null; down = 0; free(); },
  };
}
