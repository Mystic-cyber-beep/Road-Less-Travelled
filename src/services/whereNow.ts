import * as Location from 'expo-location';
import { Place, offAgain, standing } from '../core/moving';

/**
 * The phone's own positions for as long as somebody needs them, new ones only: a phone may first answer with one it had kept. It never
 * asks for permission. `told` hears all of the last minute and a half; `never` when nothing will come. Gives back how to stop.
 */
function listen(told: (heard: Place[]) => void, never: () => void = () => {}): () => void {
  let over = false, sub: { remove: () => void } | null = null, heard: Place[] = [];
  const asked = Date.now();
  (async () => {
    if (!(await Location.getForegroundPermissionsAsync()).granted) return never();
    if (over) return;
    const x = await Location.watchPositionAsync({ accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0, mayShowUserSettingsDialog: false }, ({ timestamp: t, coords: c }) => {
      if (over || t < asked - 1000 || t <= (heard[heard.length - 1]?.t ?? 0)) return;
      heard = [...heard.filter((p) => t - p.t <= 90_000), { t, lat: c.latitude, lon: c.longitude, speed: c.speed != null && c.speed >= 0 ? c.speed : null, acc: c.accuracy }];
      told(heard);
    });
    if (over) x.remove(); else sub = x;
  })().catch(never);
  return () => { over = true; sub?.remove(); sub = null; };
}

/** Where they are standing still, right now; null when it can't be known within `most`, or they are not. */
export function stillAt(most = 40_000): { at: Promise<Place | null>; stop: () => void } {
  let end: (x: Place | null) => void = () => {};
  const at = new Promise<Place | null>((done) => {
    let clock: ReturnType<typeof setTimeout> | undefined, off: () => void = () => {}, over = false;
    end = (x) => { if (over) return; over = true; clearTimeout(clock); off(); done(x); };
    clock = setTimeout(() => end(null), most);
    off = listen((heard) => { if (offAgain(heard)) end(null); else if (standing(heard, Date.now())) end(heard[heard.length - 1]); }, () => end(null));
  });
  return { at, stop: () => end(null) };
}

/** Tells when the phone moves off faster than a stroll (true), and when it is known to be standing again (false). Listens until it is stopped. */
export function watchGoing(tell: (going: boolean) => void): () => void {
  let going = false;
  return listen((heard) => {
    if (offAgain(heard)) { if (!going) { going = true; tell(true); } } else if (going && standing(heard, Date.now())) { going = false; tell(false); }
  });
}
