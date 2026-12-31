import * as Location from 'expo-location';
import { Platform } from 'react-native';
import { Place, droveOff, goingOn, offAgain, standing } from '../core/moving';

/** Every reading, moved or not: lying still is what is being asked. On an iPhone that is Apple's own "no filter", -1; with 0 it is only said to tell of a move. Android's is 0. */
const EVERY = Platform.OS === 'ios' ? -1 : 0;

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
    const x = await Location.watchPositionAsync({ accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: EVERY, mayShowUserSettingsDialog: false }, ({ timestamp: t, coords: c }) => {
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

export const BACK = 20_000, SILENT = 60_000;
/**
 * Tells when they drive off (true), and when there has been no new sign of it for twenty seconds (false). A phone that has gone quiet, in a
 * tunnel say, hasn't said that they stopped: then it takes a minute. Listens until it is stopped.
 */
export function watchGoing(tell: (going: boolean) => void): () => void {
  let clock: ReturnType<typeof setInterval> | undefined, sign: { at: number; places: Place[] } | null = null, since = 0, heardLast = 0;
  const back = () => {
    const quiet = Date.now() - sign!.at;
    if (quiet < BACK || (Date.now() - heardLast > 10_000 && quiet < SILENT)) return;
    clearInterval(clock); clock = undefined; since = sign!.places[sign!.places.length - 1].t; sign = null; tell(false); // what was before that sign has been told
  };
  const off = listen((heard) => {
    heardLast = Date.now();
    if (sign ? !goingOn(sign.places, heard) : !droveOff(heard.filter((p) => p.t > since))) return;
    const first = !sign; sign = { at: Date.now(), places: heard };
    if (first) { clock = setInterval(back, 1000); tell(true); }
  });
  return () => { clearInterval(clock); off(); };
}
