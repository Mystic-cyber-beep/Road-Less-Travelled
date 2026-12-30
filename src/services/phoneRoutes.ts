import { haversine } from '../core/geo';
import { phoneWay } from '../core/phoneRoute';
import { RoadNetwork } from '../core/roads';
import { fmtKm } from '../core/units';
import { store } from '../state/store';
import { PRIORITY, ensureTiles, loadNetwork, setRoadFocus, tilesForCorridor } from './roadData';
import { NoRoute, RouteProvider } from './routing';

/**
 * Routes worked out on the phone itself, so no route service exists to be told anything, and a wrong turn
 * with no reception still gets a new route. Before leaving, any missing squares of the road map between
 * here and there (about 5 km each) are fetched from OpenStreetMap's server, as the map does while you look
 * around it: that shows it an area, not a person's position. On the way nothing is fetched at all.
 *
 * The free road-data server is for development only: a paid app needs its own (docs/NAVIGATION_FEASIBILITY.md).
 */
export const PHONE_KM = { drive: 60, walk: 12 };
/** the last road map used, so a new route on the way is quick */
let kept: { keys: string; net: RoadNetwork } | null = null;
export const forgetPhoneRoads = () => { kept = null; };

export const phoneProvider: RouteProvider = {
  name: 'this phone', onPhone: true,
  async route({ from, to, heading, walk, again }, signal, onProgress) {
    const far = haversine(from, to), most = (walk ? PHONE_KM.walk : PHONE_KM.drive) * 1000;
    if (far > most) throw new NoRoute('far');
    const keys = tilesForCorridor(from, to, Math.max(walk ? 1000 : 3000, far * 0.25)), id = [...keys].sort().join();
    let missing = 0;
    if (!again) {
      setRoadFocus(from);
      const gone = await ensureTiles(keys, (d, n) => onProgress?.(d, n), keys.length > 30 ? 2 : 1, false, PRIORITY.now);
      if (signal?.aborted) throw new NoRoute('offline');
      missing = gone.length;
      // with a third of the map missing, a route could be a very long way round
      if (missing > keys.length / 3) throw new NoRoute('offline');
    }
    const net = !missing && kept?.keys === id ? kept.net : await loadNetwork(keys);
    if (signal?.aborted) throw new NoRoute('offline');
    kept = missing ? null : { keys: id, net };
    const way = phoneWay(net, from, to, { walk, heading, allowUnsealed: store.get().settings.allowUnsealed });
    if (!way) throw new NoRoute(missing || (again && !net.pieces.length) ? 'offline' : 'none');
    return {
      line: way.line, distance: way.distance, duration: way.duration, steps: way.steps, limits: way.limits, notices: [], about: way.unsealed ? ['unsealed'] : [],
      walk, by: 'this phone', credit: '© OpenStreetMap contributors', at: Date.now(),
      note: [missing ? 'Some of the road map couldn’t be downloaded, so there may be a better way.' : '',
        walk ? 'It keeps to streets: footpaths, crossings and walking tracks aren’t on the app’s road map yet, and some streets have no footpath.'
          : 'It doesn’t know banned turns, lanes, tolls or closures.'].filter(Boolean).join(' '),
    };
  },
};
/** "Up to 60 km for now", for saying why there's none. */
export const phoneReach = (walk?: boolean): string => fmtKm((walk ? PHONE_KM.walk : PHONE_KM.drive) * 1000, 0);
