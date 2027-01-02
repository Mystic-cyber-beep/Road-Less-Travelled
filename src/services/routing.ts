import { LonLat, bearing, decodePolyline, haversine, lineLength } from '../core/geo';
import { RoadFact, Route, RouteStep, SpeedLimit, Turn } from '../core/navigation';
import { Via, joinRoutes } from '../core/joinRoutes';
import { ROUTE_CONFIG, RouteConfig } from '../config/routing';
import { NAVIGATION } from '../config/release';
import { USER_AGENT } from './roadData';

/**
 * The one door to whoever works out routes. Screens and the navigation engine only know `RouteProvider`,
 * so the service can be changed, or removed, without touching them. With none chosen there is no route:
 * never a straight line, never a guess.
 */
/** What someone would like the way to be: roads they've never been on, and dirt roads being welcome. */
export interface RoutePrefs { fresh?: boolean; dirt?: boolean }
export interface RouteRequest { prefs?: RoutePrefs; from: LonLat; to: LonLat; /** places to go by way of, in order */ via?: Via[]; /** the way the car is facing, so a new route doesn't begin with a U-turn */ heading?: number | null; walk?: boolean; /** a new route on the way: use only what's already on the phone where that's possible */ again?: boolean }
export interface RouteProvider { /** shown before asking: who is told the start and the end */ name: string; /** worked out here: nobody is told anything */ onPhone?: boolean; route(r: RouteRequest, signal?: AbortSignal, onProgress?: (done: number, of: number) => void): Promise<Route> }

/** Why there's no route, for saying so plainly. */
export class NoRoute extends Error { constructor(public why: 'nobody' | 'offline' | 'none' | 'bad' | 'far' | /** the road servers are slow or too busy */ 'slow', /** squares of map on the phone so far, of how many */ public got = 0, public of = 0) { super(`No route: ${why}`); } }

export function providerFor(c: RouteConfig): RouteProvider | null {
  return c.kind === 'valhalla' ? { name: c.name, route: (r, s) => askValhalla(c.url, c.name, r, s) } : null;
}
/** A route service when a build names one; otherwise, in a test build with directions, the phone itself. */
export const routeProvider = (): RouteProvider | null => providerFor(ROUTE_CONFIG) ?? (NAVIGATION ? (require('./phoneRoutes') as typeof import('./phoneRoutes')).phoneProvider : null);

export async function getRoute(r: RouteRequest, signal?: AbortSignal, by: RouteProvider | null = routeProvider(), onProgress?: (done: number, of: number) => void): Promise<Route> {
  if (!by) throw new NoRoute('nobody');
  if (r.via?.length) {
    const parts: Route[] = [], all = [...r.via.map((v) => v.at), r.to];
    for (const [i, to] of all.entries()) {
      const line = parts[i - 1]?.line, n = line?.length ?? 0, more = all.length - 1 - i;
      // each part begins on the road the last one ended on, going the same way; and only the last one's roads being here means they all are
      parts.push(await getRoute({ ...r, via: undefined, from: line ? line[n - 1] : r.from, to, heading: line ? bearing(line[n - 2], line[n - 1]) : r.heading }, signal, by, onProgress && ((d, of) => onProgress(d, of + more))));
    }
    return joinRoutes(parts, r.via);
  }
  const route = await by.route(r, signal, onProgress);
  if (!believable(route, r)) throw new NoRoute('bad');
  return route;
}

/** How long anybody is left waiting for a route before the app says so and offers another way. */
export const PATIENCE_MS = 60_000;
/**
 * A route, or `NoRoute('slow')` after about a minute. Then nothing new is asked for, but an answer already on
 * its way is still kept, so trying again starts from there. Once the whole road map is here it isn't cut short.
 */
export function routeInTime(r: RouteRequest, signal: AbortSignal | undefined, by: RouteProvider | null, onProgress?: (done: number, of: number) => void, ms = PATIENCE_MS): Promise<Route> {
  return new Promise((ok, no) => {
    const c = new AbortController(), stop = () => c.abort();
    let got = 0, of = 0, late = false;
    const enough = () => { if (of && got >= of) return; c.abort(); no(new NoRoute('slow', got, of)); };
    const timer = setTimeout(() => { late = true; enough(); }, ms);
    if (signal?.aborted) c.abort(); else signal?.addEventListener('abort', stop);
    getRoute(r, c.signal, by, (d, n) => { got = d; of = n; if (!c.signal.aborted) onProgress?.(d, n); if (late) enough(); })
      .then(ok, no).finally(() => { clearTimeout(timer); signal?.removeEventListener('abort', stop); });
  });
}

/** A real route follows roads from about here to about there. Anything else isn't shown. */
export function believable(route: Route, r: RouteRequest): boolean {
  const { line, distance, duration } = route;
  if (line.length < 2 || !line.every(([x, y]) => Math.abs(x) <= 180 && Math.abs(y) <= 90) || !(distance > 0) || !(duration > 0)) return false;
  // two points far apart are a straight line, not a road
  if (line.length === 2 && haversine(line[0], line[1]) > 500) return false;
  const length = lineLength(line);
  if (Math.abs(length - distance) > Math.max(300, distance * 0.15)) return false;
  return haversine(line[0], r.from) < 2000 && haversine(line[line.length - 1], r.to) < 2000;
}

// ——— Valhalla (github.com/valhalla/valhalla, MIT): its own request and answer format ———
const TURNS: Record<number, Turn> = {
  1: 'start', 2: 'start', 3: 'start', 4: 'arrive', 5: 'arrive', 6: 'arrive', 7: 'straight', 8: 'straight', 9: 'slight-right', 10: 'right', 11: 'sharp-right', 12: 'u-turn', 13: 'u-turn',
  14: 'sharp-left', 15: 'left', 16: 'slight-left', 17: 'straight', 18: 'exit-right', 19: 'exit-left', 20: 'exit-right', 21: 'exit-left', 22: 'straight', 23: 'slight-right', 24: 'slight-left',
  25: 'merge', 26: 'roundabout', 28: 'ferry', 37: 'merge', 38: 'merge',
};
export function readValhalla(json: any, by: string, now = Date.now()): Route {
  const leg = json?.trip?.legs?.[0];
  if (!leg?.shape || !leg.summary) throw new NoRoute('none');
  const line = decodePolyline(leg.shape, 6), per = json.trip.units === 'miles' ? 1609.344 : 1000;
  const along = [0];
  for (let i = 1; i < line.length; i++) along.push(along[i - 1] + haversine(line[i - 1], line[i]));
  const steps = (leg.maneuvers ?? []).flatMap((m: any): RouteStep[] => {
    const turn = TURNS[m.type], at = along[m.begin_shape_index];
    // a road that only changes its name, or the way out of a roundabout, needs nothing done
    if (!turn || at == null || m.type === 7) return [];
    const road = (m.begin_street_names ?? m.street_names)?.[0];
    return [{ turn, at, ...(road ? { road } : {}), ...(m.roundabout_exit_count ? { exit: m.roundabout_exit_count } : {}) }];
  });
  const has = (k: string) => (leg.maneuvers ?? []).some((m: any) => m[k] === true);
  const about = ([['rough', 'unsealed'], ['gate', 'gate'], ['toll', 'toll'], ['ferry', 'ferry']] as const).flatMap(([k, f]): RoadFact[] => (has(k) ? [f] : []));
  return { line, distance: leg.summary.length * per, duration: leg.summary.time, steps, notices: [], about, by, credit: '© OpenStreetMap contributors', at: now };
}
/**
 * Speed limits along a route, from Valhalla's `trace_attributes` answer about the same line. They are
 * OpenStreetMap's, so often missing and sometimes out of date: a missing or odd one is left out.
 */
export function readLimits(json: any, line: LonLat[]): SpeedLimit[] {
  const along = [0], per = json?.units === 'miles' ? 1.609344 : 1;
  for (let i = 1; i < line.length; i++) along.push(along[i - 1] + haversine(line[i - 1], line[i]));
  const out: SpeedLimit[] = [];
  for (const e of json?.edges ?? []) {
    const from = along[e.begin_shape_index], to = along[e.end_shape_index], kmh = Math.round(Number(e.speed_limit) * per);
    if (from == null || to == null || !(to > from) || !(kmh >= 5 && kmh <= 140)) continue;
    const last = out[out.length - 1];
    if (last && last.kmh === kmh && Math.abs(last.to - from) < 1) last.to = to; else out.push({ from, to, kmh });
  }
  return out;
}
async function askValhalla(url: string, name: string, r: RouteRequest, signal?: AbortSignal): Promise<Route> {
  const ctrl = new AbortController(), end = () => ctrl.abort(), timer = setTimeout(end, 15_000);
  if (signal?.aborted) end();
  signal?.addEventListener?.('abort', end);
  const at = (p: LonLat) => ({ lat: Number(p[1].toFixed(5)), lon: Number(p[0].toFixed(5)) });
  try {
    const res = await fetch(`${url}/route`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': USER_AGENT }, signal: ctrl.signal,
      body: JSON.stringify({ locations: [{ ...at(r.from), ...(r.heading != null && r.heading >= 0 ? { heading: Math.round(r.heading) } : {}) }, at(r.to)], costing: r.walk ? 'pedestrian' : 'auto', units: 'kilometers' }),
    }).catch(() => { throw new NoRoute('offline'); });
    if (res.status === 400) throw new NoRoute('none'); // Valhalla's answer when no road joins the two
    if (!res.ok) throw new NoRoute('offline');
    const json = await res.json().catch(() => { throw new NoRoute('bad'); }), route = { ...readValhalla(json, name), ...(r.walk ? { walk: true } : {}) };
    if (r.walk) return route;
    // the same service is told nothing new here: it's given its own line back. Without an answer there are just no limits
    const more = await Promise.race([
      fetch(`${url}/trace_attributes`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': USER_AGENT }, signal: ctrl.signal,
        body: JSON.stringify({ encoded_polyline: json.trip.legs[0].shape, shape_match: 'edge_walk', costing: 'auto', filters: { attributes: ['edge.speed_limit', 'edge.begin_shape_index', 'edge.end_shape_index'], action: 'include' } }),
      }).then((x) => (x.ok ? x.json() : null)).catch(() => null),
      new Promise<null>((r) => { const h = setTimeout(() => r(null), 3000); (h as any).unref?.(); }),
    ]);
    return more ? { ...route, limits: readLimits(more, route.line) } : route;
  } finally { clearTimeout(timer); signal?.removeEventListener?.('abort', end); }
}
